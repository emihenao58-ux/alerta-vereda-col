#!/usr/bin/env bun
/**
 * Generador local de snapshots para la Dependency Submission API de GitHub.
 *
 * Genera y valida el snapshot en disco. NO envía nada: no contiene código de
 * envío ni realiza solicitudes de red. El envío se diseñará e implementará en una
 * etapa posterior y deberá rechazar un snapshot con entradas no interpretables.
 *
 * Uso:
 *   bun scripts/seguridad/generar-snapshot.mjs [opciones]
 *   --lock <ruta>            Lockfile (por defecto bun.lock)
 *   --salida <ruta>          Archivo JSON de salida (por defecto no escribe)
 *   --sha <sha>              Commit (por defecto: git rev-parse HEAD)
 *   --ref <refs/...>         Referencia (por defecto: refs/heads/<rama actual>)
 *   --scanned <ISO-8601>     Marca de tiempo (por defecto: ahora; fijarla da reproducibilidad)
 *   --correlator <texto>     Correlator del job (por defecto alertavereda-bun-lock)
 *   --detector-version <v>   Versión del detector (por defecto 0.1.0)
 *   --id-trabajo <texto>     Identificador del job (por defecto local)
 *   --html-url <url>         URL de la ejecución (por defecto, la del detector + id-trabajo)
 *   --permitir-rechazadas    Solo diagnóstico local: genera el snapshot aun con entradas
 *                            no interpretables. Se rechaza si se ejecuta en CI.
 *   --imprimir               Escribe el snapshot completo en stdout
 */

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { interpretarLockfile, purlValida, ErrorLockfile } from "./lib/leer-lockfile.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = resolve(AQUI, "..", "..");

export const DETECTOR = {
  name: "alertavereda-bun-lock",
  version: "0.1.0",
  url: "https://github.com/emihenao58-ux/alerta-vereda-col",
};

const PATRONES_SECRETO = [
  { nombre: "token de GitHub", patron: /gh[pousr]_[A-Za-z0-9]{20,}/ },
  { nombre: "token de grano fino", patron: /github_pat_[A-Za-z0-9_]{20,}/ },
  { nombre: "JWT", patron: /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\./ },
  { nombre: "clave publishable de Supabase", patron: /sb_publishable_[A-Za-z0-9_-]{8,}/ },
  { nombre: "service_role", patron: /service_role/i },
];

/** Construye el objeto snapshot a partir del inventario ya interpretado. */
export function construirSnapshot({
  inventario,
  sha,
  ref,
  scanned,
  correlator,
  idTrabajo,
  htmlUrl,
  detector = DETECTOR,
}) {
  const resueltos = {};
  for (const [purl] of inventario.purls) {
    resueltos[purl] = { package_url: purl };
  }
  return {
    version: 0,
    sha,
    ref,
    job: {
      id: idTrabajo,
      correlator,
      html_url: htmlUrl ?? `${detector.url}/actions/runs/${idTrabajo}`,
    },
    detector: { ...detector },
    scanned,
    manifests: {
      "bun.lock": {
        name: "bun.lock",
        file: { source_location: "bun.lock" },
        resolved: resueltos,
      },
    },
  };
}

/** Valida la estructura del snapshot contra los campos que exige la API. */
export function validarSnapshot(snapshot) {
  const errores = [];
  if (snapshot === null || typeof snapshot !== "object") return ["El snapshot no es un objeto."];
  if (snapshot.version !== 0)
    errores.push(`version debe ser 0 (recibido ${JSON.stringify(snapshot.version)}).`);
  if (typeof snapshot.sha !== "string" || !/^[0-9a-f]{40}([0-9a-f]{24})?$/i.test(snapshot.sha)) {
    errores.push("sha debe ser un SHA de 40 o 64 caracteres hexadecimales.");
  }
  if (typeof snapshot.ref !== "string" || !snapshot.ref.startsWith("refs/")) {
    errores.push('ref debe comenzar por "refs/".');
  }
  if (!snapshot.job || typeof snapshot.job.id !== "string" || snapshot.job.id === "")
    errores.push("job.id es obligatorio.");
  if (
    !snapshot.job ||
    typeof snapshot.job.correlator !== "string" ||
    snapshot.job.correlator === ""
  ) {
    errores.push("job.correlator es obligatorio.");
  }
  if (
    !snapshot.detector ||
    typeof snapshot.detector.name !== "string" ||
    typeof snapshot.detector.version !== "string"
  ) {
    errores.push("detector.name y detector.version son obligatorios.");
  }
  if (typeof snapshot.detector?.url !== "string" || !/^https?:\/\//.test(snapshot.detector.url)) {
    errores.push("detector.url debe ser una URL.");
  }
  if (typeof snapshot.scanned !== "string" || Number.isNaN(Date.parse(snapshot.scanned))) {
    errores.push("scanned debe ser una fecha ISO-8601.");
  }

  const manifiestos = Object.entries(snapshot.manifests ?? {});
  if (manifiestos.length === 0) errores.push("manifests no puede estar vacío.");
  for (const [clave, manifiesto] of manifiestos) {
    if (typeof manifiesto?.name !== "string" || manifiesto.name === "")
      errores.push(`manifests["${clave}"].name es obligatorio.`);
    if (typeof manifiesto?.file?.source_location !== "string") {
      errores.push(`manifests["${clave}"].file.source_location es obligatorio.`);
    }
    const resueltos = Object.entries(manifiesto?.resolved ?? {});
    if (resueltos.length === 0)
      errores.push(`manifests["${clave}"].resolved no puede estar vacío.`);
    for (const [llave, dependencia] of resueltos) {
      if (!purlValida(dependencia?.package_url ?? ""))
        errores.push(`Package URL no válida en ${llave}: ${dependencia?.package_url}`);
    }
  }

  const texto = JSON.stringify(snapshot);
  for (const { nombre, patron } of PATRONES_SECRETO) {
    if (patron.test(texto)) errores.push(`El snapshot contiene un posible secreto (${nombre}).`);
  }

  return errores;
}

/** Busca credenciales o tokens en un texto cualquiera. */
export function detectarSecretos(texto) {
  return PATRONES_SECRETO.filter(({ patron }) => patron.test(texto)).map(({ nombre }) => nombre);
}

function leerArgumentos(argv) {
  const opciones = {
    lock: resolve(RAIZ, "bun.lock"),
    salida: null,
    sha: null,
    ref: null,
    scanned: null,
    correlator: "alertavereda-bun-lock",
    detectorVersion: DETECTOR.version,
    idTrabajo: "local",
    htmlUrl: null,
    permitirRechazadas: false,
    imprimir: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const bandera = argv[i];
    const valor = argv[i + 1];
    if (!bandera.startsWith("--")) continue;
    switch (bandera) {
      case "--lock":
        opciones.lock = resolve(valor);
        i += 1;
        break;
      case "--salida":
        opciones.salida = resolve(valor);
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
      case "--scanned":
        opciones.scanned = valor;
        i += 1;
        break;
      case "--correlator":
        opciones.correlator = valor;
        i += 1;
        break;
      case "--detector-version":
        opciones.detectorVersion = valor;
        i += 1;
        break;
      case "--id-trabajo":
        opciones.idTrabajo = valor;
        i += 1;
        break;
      case "--html-url":
        opciones.htmlUrl = valor;
        i += 1;
        break;
      case "--permitir-rechazadas":
        opciones.permitirRechazadas = true;
        break;
      case "--imprimir":
        opciones.imprimir = true;
        break;
      default:
        break;
    }
  }
  return opciones;
}

function git(...argumentos) {
  const resultado = spawnSync("git", argumentos, { cwd: RAIZ, encoding: "utf8" });
  if (resultado.status !== 0) return null;
  return (resultado.stdout ?? "").trim();
}

function main() {
  const opciones = leerArgumentos(process.argv.slice(2));

  let inventario;
  if (opciones.permitirRechazadas && process.env.GITHUB_ACTIONS === "true") {
    console.error(
      "Se rechaza --permitir-rechazadas en CI: el workflow de envío nunca debe publicar un snapshot incompleto.",
    );
    process.exit(2);
  }

  try {
    inventario = interpretarLockfile(readFileSync(opciones.lock, "utf8"), {
      archivo: opciones.lock.split("/").pop(),
    });
  } catch (error) {
    if (error instanceof ErrorLockfile) {
      console.error(`[lockfile] ${error.codigo}: ${error.message}`);
      process.exit(3);
    }
    throw error;
  }

  if (inventario.rechazadas.length > 0) {
    console.error(`[lockfile] ${inventario.rechazadas.length} entrada(s) no interpretables:`);
    for (const rechazada of inventario.rechazadas)
      console.error(`  - ${rechazada.clave}: ${rechazada.motivo}`);
    if (!opciones.permitirRechazadas) {
      console.error("Se aborta: un snapshot que omite dependencias en silencio no es aceptable.");
      process.exit(1);
    }
  }

  const sha = opciones.sha ?? git("rev-parse", "HEAD");
  if (!sha) {
    console.error("No se pudo determinar el commit (usa --sha).");
    process.exit(1);
  }
  const rama = git("rev-parse", "--abbrev-ref", "HEAD");
  const ref = opciones.ref ?? (rama && rama !== "HEAD" ? `refs/heads/${rama}` : null);
  if (!ref) {
    console.error("No se pudo determinar la referencia (usa --ref).");
    process.exit(1);
  }

  const snapshot = construirSnapshot({
    inventario,
    sha,
    ref,
    scanned: opciones.scanned ?? new Date().toISOString(),
    correlator: opciones.correlator,
    idTrabajo: opciones.idTrabajo,
    htmlUrl: opciones.htmlUrl,
    detector: { ...DETECTOR, version: opciones.detectorVersion },
  });

  const errores = validarSnapshot(snapshot);
  if (snapshot.job.html_url !== undefined && !/^https?:\/\//.test(String(snapshot.job.html_url))) {
    errores.push("job.html_url debe ser una URL.");
  }
  const texto = `${JSON.stringify(snapshot, null, 2)}\n`;
  const huella = createHash("sha256").update(texto).digest("hex");

  const noEstandar = Object.entries(inventario.origenes)
    .filter(([tipo]) => tipo !== "registro")
    .map(([tipo, cantidad]) => `${tipo}: ${cantidad}`);

  const resumen = {
    archivo: opciones.lock.split("/").pop(),
    lockfileVersion: inventario.lockfileVersion,
    entradas: inventario.estadisticas.entradas,
    purlsUnicos: inventario.estadisticas.purlsUnicos,
    duplicados: inventario.estadisticas.duplicados,
    alias: inventario.estadisticas.alias,
    clavesAnidadas: inventario.estadisticas.clavesAnidadas,
    paquetesUnicos: inventario.estadisticas.paquetesUnicos,
    origenesNoEstandar: noEstandar,
    rechazadas: inventario.rechazadas.length,
    sha,
    ref,
    scanned: snapshot.scanned,
    correlator: snapshot.job.correlator,
    manifiestos: Object.keys(snapshot.manifests),
    dependenciasEnSnapshot: Object.keys(snapshot.manifests["bun.lock"].resolved).length,
    sha256: huella,
    valido: errores.length === 0,
    errores,
  };

  if (opciones.salida) writeFileSync(opciones.salida, texto);
  if (opciones.imprimir) process.stdout.write(texto);
  console.log(JSON.stringify(resumen, null, 2));

  process.exit(errores.length === 0 ? 0 : 2);
}

if (import.meta.main) main();
