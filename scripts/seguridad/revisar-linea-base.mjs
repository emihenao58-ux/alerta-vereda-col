#!/usr/bin/env bun
/**
 * Revisión de cambios de la línea base respecto a la rama base del PR.
 *
 * Objetivo: que un PR no pueda introducir una vulnerabilidad y añadir a la vez
 * la excepción que la silencia. Las excepciones NUEVAS y las AMPLIADAS
 * (severidad mayor o vencimiento más lejano) se señalan y solo se aceptan con
 * aprobación explícita (etiqueta del PR en CI o --aprobada en local).
 * Eliminar excepciones resueltas nunca requiere aprobación.
 *
 * Códigos de salida:
 *   0  sin excepciones nuevas ni ampliadas (puede haber eliminaciones)
 *   1  hay excepciones nuevas o ampliadas sin aprobación
 *   2  no se pudo leer la línea base actual o la de referencia
 *
 * Uso:
 *   bun scripts/seguridad/revisar-linea-base.mjs [opciones]
 *   --ref <ref>            Referencia base (por defecto origin/main)
 *   --base-archivo <ruta>  Compara contra un archivo en lugar de una referencia git (pruebas)
 *   --archivo <ruta>       Línea base actual (por defecto .github/security-baseline.json)
 *   --aprobada             Aprobación explícita (o variable LINEA_BASE_APROBADA=1)
 */

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { claveDe, ESQUEMA_LINEA_BASE } from "./lib/politica.mjs";
import { RANGO_SEVERIDAD } from "./lib/auditoria.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = resolve(AQUI, "..", "..");

function indice(entradas) {
  return new Map(entradas.map((entrada) => [claveDe(entrada), entrada]));
}

/**
 * Compara dos líneas base.
 *
 * @param {{entradas: Array}} base
 * @param {{entradas: Array}} actual
 * @returns {{nuevas: Array, ampliadas: Array, eliminadas: Array, sinCambios: number}}
 */
export function compararLineasBase(base, actual) {
  const antes = indice(base?.entradas ?? []);
  const despues = indice(actual?.entradas ?? []);
  const nuevas = [];
  const ampliadas = [];
  const eliminadas = [];
  let sinCambios = 0;

  for (const [clave, entrada] of despues) {
    const previa = antes.get(clave);
    if (!previa) {
      nuevas.push(entrada);
      continue;
    }
    const motivos = [];
    if (RANGO_SEVERIDAD[entrada.severidad] > RANGO_SEVERIDAD[previa.severidad]) {
      motivos.push(`severidad ${previa.severidad} → ${entrada.severidad}`);
    }
    if (String(entrada.vence) > String(previa.vence)) {
      motivos.push(`vencimiento ${previa.vence} → ${entrada.vence}`);
    }
    if (motivos.length > 0) {
      ampliadas.push({ entrada, motivos });
    } else {
      sinCambios += 1;
    }
  }

  for (const [clave, entrada] of antes) {
    if (!despues.has(clave)) eliminadas.push(entrada);
  }

  return { nuevas, ampliadas, eliminadas, sinCambios };
}

export function formatearResumen({ base, comparacion, aprobada, origen }) {
  const lineas = [];
  const bloqueos = comparacion.nuevas.length + comparacion.ampliadas.length;
  const estado =
    bloqueos === 0
      ? "Sin excepciones nuevas ni ampliadas"
      : aprobada
        ? "Cambios aprobados explícitamente"
        : "Requiere revisión expresa";
  lineas.push(`# Revisión de la línea base — ${estado}`);
  lineas.push("");
  lineas.push(`- Origen de la referencia: ${origen}`);
  lineas.push(`- Aprobación explícita: ${aprobada ? "sí" : "no"}`);
  lineas.push(`- Excepciones en la referencia: ${base?.entradas?.length ?? 0}`);
  lineas.push(`- Excepciones sin cambios: ${comparacion.sinCambios}`);
  lineas.push(`- Excepciones nuevas: ${comparacion.nuevas.length}`);
  lineas.push(`- Excepciones ampliadas: ${comparacion.ampliadas.length}`);
  lineas.push(`- Excepciones eliminadas (resueltas): ${comparacion.eliminadas.length}`);
  lineas.push("");

  if (comparacion.nuevas.length > 0) {
    lineas.push("## Excepciones nuevas");
    lineas.push("");
    lineas.push("| GHSA | Paquete | Versión | Severidad | Vence | Justificación |");
    lineas.push("| --- | --- | --- | --- | --- | --- |");
    for (const entrada of comparacion.nuevas) {
      lineas.push(
        `| ${entrada.ghsa.toUpperCase()} | ${entrada.paquete} | ${entrada.version} | ${entrada.severidad} | ${entrada.vence} | ${entrada.justificacion} |`,
      );
    }
    lineas.push("");
  }

  if (comparacion.ampliadas.length > 0) {
    lineas.push("## Excepciones ampliadas");
    lineas.push("");
    for (const { entrada, motivos } of comparacion.ampliadas) {
      lineas.push(
        `- ${entrada.ghsa.toUpperCase()} en ${entrada.paquete}@${entrada.version}: ${motivos.join("; ")}.`,
      );
    }
    lineas.push("");
  }

  if (comparacion.eliminadas.length > 0) {
    lineas.push("## Excepciones eliminadas (no requieren aprobación)");
    lineas.push("");
    for (const entrada of comparacion.eliminadas) {
      lineas.push(`- ${entrada.ghsa.toUpperCase()} en ${entrada.paquete}@${entrada.version}.`);
    }
    lineas.push("");
  }

  if (bloqueos > 0 && !aprobada) {
    lineas.push("## Cómo aprobar");
    lineas.push("");
    lineas.push(
      "Un mantenedor debe revisar las excepciones anteriores y añadir la etiqueta `linea-base-aprobada` al Pull Request. El job se volverá a ejecutar y aceptará los cambios.",
    );
    lineas.push("");
  }

  return `${lineas.join("\n")}\n`;
}

function leerArgumentos(argv) {
  const opciones = {
    ref: "origin/main",
    baseArchivo: null,
    archivo: resolve(RAIZ, ".github/security-baseline.json"),
    aprobada: process.env.LINEA_BASE_APROBADA === "1" || process.env.LINEA_BASE_APROBADA === "true",
  };
  for (let i = 0; i < argv.length; i += 1) {
    const bandera = argv[i];
    const valor = argv[i + 1];
    if (!bandera.startsWith("--")) continue;
    switch (bandera) {
      case "--ref":
        opciones.ref = valor;
        i += 1;
        break;
      case "--base-archivo":
        opciones.baseArchivo = resolve(valor);
        i += 1;
        break;
      case "--archivo":
        opciones.archivo = resolve(valor);
        i += 1;
        break;
      case "--aprobada":
        opciones.aprobada = true;
        break;
      default:
        break;
    }
  }
  return opciones;
}

function leerJson(ruta, etiqueta) {
  try {
    return JSON.parse(readFileSync(ruta, "utf8"));
  } catch (error) {
    throw new Error(`No se pudo leer ${etiqueta} (${ruta}): ${error.message}`);
  }
}

function leerBaseDesdeGit(ref) {
  const resultado = spawnSync("git", ["show", `${ref}:.github/security-baseline.json`], {
    cwd: RAIZ,
    encoding: "utf8",
  });
  if (resultado.status !== 0) return null;
  return JSON.parse(resultado.stdout);
}

function main() {
  const opciones = leerArgumentos(process.argv.slice(2));
  let actual;
  try {
    actual = leerJson(opciones.archivo, "la línea base actual");
  } catch (error) {
    console.error(`[línea base] ${error.message}`);
    process.exit(2);
  }
  if (actual?.esquema !== ESQUEMA_LINEA_BASE || !Array.isArray(actual?.entradas)) {
    console.error(`[línea base] Esquema no soportado en ${opciones.archivo}.`);
    process.exit(2);
  }

  let base;
  let origen;
  try {
    if (opciones.baseArchivo) {
      base = existsSync(opciones.baseArchivo)
        ? leerJson(opciones.baseArchivo, "la línea base de referencia")
        : null;
      origen = `archivo ${opciones.baseArchivo}`;
    } else {
      base = leerBaseDesdeGit(opciones.ref);
      origen = `git ${opciones.ref}`;
    }
  } catch (error) {
    console.error(`[línea base] ${error.message}`);
    process.exit(2);
  }

  if (!base) {
    console.log(
      `Aviso: la referencia ${origen} no contiene línea base; todas las excepciones se consideran nuevas.`,
    );
    base = { entradas: [] };
  }

  const comparacion = compararLineasBase(base, actual);
  const resumen = formatearResumen({ base, comparacion, aprobada: opciones.aprobada, origen });
  process.stdout.write(resumen);
  if (process.env.GITHUB_STEP_SUMMARY) {
    writeFileSync(process.env.GITHUB_STEP_SUMMARY, resumen, { flag: "a" });
  }

  const bloqueos = comparacion.nuevas.length + comparacion.ampliadas.length;
  if (bloqueos > 0 && !opciones.aprobada) {
    console.error(
      `[línea base] ${bloqueos} excepción(es) nueva(s) o ampliada(s) sin aprobación explícita.`,
    );
    process.exit(1);
  }
  process.exit(0);
}

if (import.meta.main) main();
