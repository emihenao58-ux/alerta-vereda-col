#!/usr/bin/env bun
/**
 * Auditoría de dependencias con línea base para AlertaVereda.
 *
 * Ejecuta `bun audit --json` (sin instalar dependencias), cruza los avisos con
 * el inventario de bun.lock y aplica la política de línea base.
 *
 * Reintento: si y solo si el auditor falla por un problema transitorio de red o
 * de indisponibilidad del servicio, se reintenta una vez tras una espera breve.
 * Un incumplimiento de política o una respuesta inválida nunca se reintentan.
 *
 * Códigos de salida:
 *   0  cumple la política
 *   1  incumplimiento de política (aviso nuevo, severidad aumentada, excepción vencida u obsoleta)
 *   2  no se pudieron obtener resultados del auditor (fallo de ejecución o respuesta inválida)
 *   3  lockfile ilegible o no soportado
 *
 * Uso:
 *   bun scripts/seguridad/auditar-dependencias.mjs [opciones]
 *   --linea-base <ruta>      Línea base JSON (por defecto .github/security-baseline.json)
 *   --lock <ruta>            Lockfile a interpretar (por defecto bun.lock)
 *   --auditoria <ruta>       Sustituye la ejecución real por una salida simulada (pruebas).
 *                            Repetible: la primera se usa en el intento inicial y la segunda en el reintento.
 *   --codigo-auditoria <n>   Código de salida simulado (por defecto 1). Repetible como --auditoria.
 *   --hoy <AAAA-MM-DD>       Fecha de evaluación (pruebas de vencimiento)
 *   --resumen <ruta>         Escribe el resumen Markdown en la ruta indicada
 *   --espera-reintento <ms>  Espera antes del reintento (por defecto 2000)
 */

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { interpretarLockfile, ErrorLockfile } from "./lib/leer-lockfile.mjs";
import {
  interpretarSalidaAuditoria,
  calcularHallazgos,
  ErrorAuditoria,
  ejecutarConReintento,
} from "./lib/auditoria.mjs";
import { evaluarPolitica, formatearResumen } from "./lib/politica.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = resolve(AQUI, "..", "..");

function leerArgumentos(argv) {
  const opciones = {
    lineaBase: resolve(RAIZ, ".github/security-baseline.json"),
    lock: resolve(RAIZ, "bun.lock"),
    auditorias: [],
    codigos: [],
    hoy: null,
    resumen: null,
    esperaReintento: 2000,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const bandera = argv[i];
    const valor = argv[i + 1];
    if (!bandera.startsWith("--")) continue;
    switch (bandera) {
      case "--linea-base":
        opciones.lineaBase = resolve(valor);
        i += 1;
        break;
      case "--lock":
        opciones.lock = resolve(valor);
        i += 1;
        break;
      case "--auditoria":
        opciones.auditorias.push(resolve(valor));
        i += 1;
        break;
      case "--codigo-auditoria":
        opciones.codigos.push(Number(valor));
        i += 1;
        break;
      case "--hoy":
        opciones.hoy = valor;
        i += 1;
        break;
      case "--resumen":
        opciones.resumen = resolve(valor);
        i += 1;
        break;
      case "--espera-reintento":
        opciones.esperaReintento = Number(valor);
        i += 1;
        break;
      default:
        break;
    }
  }
  return opciones;
}

function ejecutarAuditorReal(lock) {
  const resultado = spawnSync("bun", ["audit", "--json"], {
    cwd: RAIZ,
    encoding: "utf8",
    timeout: 180_000,
    maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, CI: "true" },
  });
  if (resultado.error) {
    return {
      salida: "",
      stderr: `${resultado.error.code ?? "error"} ${resultado.error.message ?? ""}`,
      codigoSalida: 1,
      origen: `bun audit --json (${lock})`,
    };
  }
  return {
    salida: resultado.stdout ?? "",
    stderr: resultado.stderr ?? "",
    codigoSalida: resultado.status ?? -1,
    origen: `bun audit --json (${lock})`,
  };
}

function ejecutarSimulacion(ruta, codigo) {
  if (!existsSync(ruta)) {
    throw new ErrorAuditoria(
      `No existe el archivo de auditoría simulada: ${ruta}`,
      "SIMULACION_AUSENTE",
    );
  }
  return {
    salida: readFileSync(ruta, "utf8"),
    stderr: "",
    codigoSalida: codigo,
    origen: `simulación (${ruta})`,
  };
}

function construirEjecutor(opciones) {
  const { auditorias, codigos } = opciones;
  if (auditorias.length === 0) return () => ejecutarAuditorReal(opciones.lock);
  return (intento) => {
    const indice = Math.min(intento, auditorias.length - 1);
    const codigo = codigos[indice] ?? codigos[0] ?? 1;
    return ejecutarSimulacion(auditorias[indice], codigo);
  };
}

async function main() {
  const opciones = leerArgumentos(process.argv.slice(2));
  const hoy = opciones.hoy ? new Date(`${opciones.hoy}T12:00:00Z`) : new Date();
  if (Number.isNaN(hoy.getTime())) {
    console.error(`Fecha no válida: ${opciones.hoy}`);
    process.exit(2);
  }

  let inventario;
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
    process.exit(3);
  }

  try {
    const { resultado: salidaAuditor, reintentos } = await ejecutarConReintento(
      construirEjecutor(opciones),
      { esperaMs: opciones.esperaReintento },
    );
    const { avisos } = interpretarSalidaAuditoria(salidaAuditor.salida, salidaAuditor);
    const { hallazgos, sinVersionAfectada, paquetesAusentes } = calcularHallazgos(
      avisos,
      inventario,
    );
    const lineaBase = JSON.parse(readFileSync(opciones.lineaBase, "utf8"));
    const evaluacion = evaluarPolitica({ hallazgos, lineaBase, hoy });

    const resumen = formatearResumen({
      hallazgos,
      evaluacion,
      inventario,
      hoy,
      origen: salidaAuditor.origen,
      reintentos,
    });
    process.stdout.write(resumen);

    if (opciones.resumen) writeFileSync(opciones.resumen, resumen);
    if (process.env.GITHUB_STEP_SUMMARY) {
      writeFileSync(process.env.GITHUB_STEP_SUMMARY, resumen, { flag: "a" });
    }

    if (sinVersionAfectada.length > 0) {
      console.log(
        `Nota: ${sinVersionAfectada.length} aviso(s) no afectan a ninguna versión instalada (paquete presente en el lockfile).`,
      );
    }
    if (paquetesAusentes.length > 0) {
      console.log(
        `Nota: ${paquetesAusentes.length} aviso(s) corresponden a paquetes que no están en el lockfile.`,
      );
    }

    process.exit(evaluacion.errores.length === 0 ? 0 : 1);
  } catch (error) {
    if (error instanceof ErrorAuditoria) {
      console.error(`[auditoría] ${error.codigo}: ${error.message}`);
      process.exit(2);
    }
    throw error;
  }
}

await main();
