#!/usr/bin/env bun
/**
 * Verificación independiente de un snapshot ya escrito en disco, antes de que
 * salga del job de generación hacia el job privilegiado de publicación.
 *
 * No confía en el resumen del generador: vuelve a leer el archivo, lo compara
 * con el inventario recalculado desde el lockfile y exige que el commit y la
 * referencia sean los esperados. El job de publicación repite después una
 * comprobación mínima (SHA, referencia, correlator y huella) con `jq`, de modo
 * que ninguno de los dos extremos depende de la palabra del otro.
 *
 * Uso:
 *   bun scripts/seguridad/verificar-snapshot.mjs --snapshot <ruta> [opciones]
 *   --snapshot <ruta>       Snapshot JSON a verificar (obligatorio)
 *   --lock <ruta>           Lockfile de referencia (por defecto bun.lock)
 *   --sha <sha>             Commit esperado (obligatorio)
 *   --ref <refs/...>        Referencia esperada (por defecto refs/heads/main)
 *   --huella <ruta>         Escribe la huella SHA-256 del archivo en esa ruta
 *
 * Códigos de salida: 0 válido, 1 inválido o ilegible.
 */

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { interpretarLockfile } from "./lib/leer-lockfile.mjs";
import { verificarInventario, verificarSnapshot } from "./lib/invariantes.mjs";
import { validarSnapshot } from "./generar-snapshot.mjs";

const RAIZ = resolve(import.meta.dir, "..", "..");

/**
 * Comprueba que un snapshot puede publicarse: estructura válida, inventario
 * coherente y procedencia esperada.
 *
 * @param {object} opciones
 * @param {object} opciones.snapshot Snapshot ya parseado.
 * @param {object} opciones.inventario Inventario recalculado del lockfile.
 * @param {string} opciones.sha Commit esperado.
 * @param {string} opciones.ref Referencia esperada.
 * @returns {string[]} Problemas encontrados (vacío si es publicable).
 */
export function verificarPublicable({ snapshot, inventario, sha, ref }) {
  const errores = [];

  errores.push(...validarSnapshot(snapshot).map((e) => `estructura: ${e}`));

  const inventarioErrores = verificarInventario(inventario);
  errores.push(...inventarioErrores.map((e) => `inventario: ${e}`));

  const snapshotErrores = verificarSnapshot(inventario, snapshot);
  errores.push(...snapshotErrores.map((e) => `snapshot: ${e}`));

  if (snapshot?.sha !== sha) {
    errores.push(`procedencia: el snapshot pertenece a ${snapshot?.sha} y se esperaba ${sha}.`);
  }
  if (snapshot?.ref !== ref) {
    errores.push(`procedencia: el snapshot declara ${snapshot?.ref} y se esperaba ${ref}.`);
  }
  const manifiestos = Object.keys(snapshot?.manifests ?? {});
  if (manifiestos.length !== 1 || manifiestos[0] !== "bun.lock") {
    errores.push(
      `manifiestos: se esperaba solo bun.lock y hay ${manifiestos.join(", ") || "ninguno"}.`,
    );
  }
  const resueltos = Object.keys(snapshot?.manifests?.["bun.lock"]?.resolved ?? {});
  if (resueltos.length !== inventario.purls.size) {
    errores.push(
      `manifiestos: el snapshot declara ${resueltos.length} dependencias y el inventario tiene ${inventario.purls.size}.`,
    );
  }
  if (inventario.rechazadas.length > 0) {
    errores.push(
      `inventario: ${inventario.rechazadas.length} entrada(s) no interpretables; un snapshot incompleto no se publica.`,
    );
  }

  return errores;
}

function leerArgumentos(argv) {
  const opciones = {
    snapshot: null,
    lock: resolve(RAIZ, "bun.lock"),
    sha: null,
    ref: "refs/heads/main",
    huella: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const valor = argv[i + 1];
    switch (argv[i]) {
      case "--snapshot":
        opciones.snapshot = resolve(valor);
        i += 1;
        break;
      case "--lock":
        opciones.lock = resolve(valor);
        i += 1;
        break;
      case "--sha":
        opciones.sha = valor;
        i += 1;
        break;
      case "--ref":
        opciones.ref = valor;
        i += 1;
        break;
      case "--huella":
        opciones.huella = resolve(valor);
        i += 1;
        break;
      default:
        break;
    }
  }
  return opciones;
}

function main() {
  const opciones = leerArgumentos(process.argv.slice(2));
  if (!opciones.snapshot || !opciones.sha) {
    console.error(
      "Uso: verificar-snapshot.mjs --snapshot <ruta> --sha <sha> [--ref refs/heads/main]",
    );
    process.exit(1);
  }

  let texto;
  let snapshot;
  try {
    texto = readFileSync(opciones.snapshot, "utf8");
    snapshot = JSON.parse(texto);
  } catch (error) {
    console.error(`[snapshot] no se pudo leer: ${error.message}`);
    process.exit(1);
  }

  let inventario;
  try {
    inventario = interpretarLockfile(readFileSync(opciones.lock, "utf8"), {
      archivo: opciones.lock.split("/").pop(),
    });
  } catch (error) {
    console.error(`[lockfile] ${error.message}`);
    process.exit(1);
  }

  const errores = verificarPublicable({
    snapshot,
    inventario,
    sha: opciones.sha,
    ref: opciones.ref,
  });
  const huella = createHash("sha256").update(texto).digest("hex");

  if (errores.length === 0 && opciones.huella) writeFileSync(opciones.huella, `${huella}\n`);

  console.log(
    JSON.stringify(
      {
        snapshot: opciones.snapshot,
        sha: snapshot.sha,
        ref: snapshot.ref,
        dependencias: Object.keys(snapshot.manifests?.["bun.lock"]?.resolved ?? {}).length,
        inventario: inventario.purls.size,
        huella,
        publicable: errores.length === 0,
        errores,
      },
      null,
      2,
    ),
  );

  process.exit(errores.length === 0 ? 0 : 1);
}

if (import.meta.main) main();
