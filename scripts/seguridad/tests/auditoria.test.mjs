import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { interpretarLockfile } from "../lib/leer-lockfile.mjs";
import {
  calcularHallazgos,
  ErrorAuditoria,
  interpretarSalidaAuditoria,
} from "../lib/auditoria.mjs";
import { evaluarPolitica, validarLineaBase } from "../lib/politica.mjs";

const FIXTURES = join(import.meta.dir, "fixtures");
const RAIZ = join(import.meta.dir, "..", "..", "..");
const SCRIPT = join(RAIZ, "scripts/seguridad/auditar-dependencias.mjs");

const leer = (nombre) => readFileSync(join(FIXTURES, nombre), "utf8");
const lockSintetico = interpretarLockfile(leer("lock-sintetico.lock"));
const lineaBase = JSON.parse(leer("linea-base.json"));
const HOY = new Date("2026-12-05T12:00:00Z");

function evaluar(archivo, { base = lineaBase, hoy = HOY } = {}) {
  const { avisos } = interpretarSalidaAuditoria(leer(archivo), { codigoSalida: 1 });
  const { hallazgos, sinVersionAfectada, paquetesAusentes } = calcularHallazgos(
    avisos,
    lockSintetico,
  );
  return {
    hallazgos,
    sinVersionAfectada,
    paquetesAusentes,
    evaluacion: evaluarPolitica({ hallazgos, lineaBase: base, hoy }),
  };
}

describe("interpretación del lockfile", () => {
  test("distingue entradas, purls únicos, duplicados, alias y rechazadas", () => {
    const stats = lockSintetico.estadisticas;
    expect(stats.entradas).toBe(11);
    expect(stats.purlsUnicos).toBe(8);
    expect(stats.duplicados).toBe(1);
    expect(stats.alias).toBe(1);
    expect(stats.clavesAnidadas).toBe(2);
    expect(stats.rechazadas).toBe(2);
    expect(stats.paquetesUnicos).toBe(7);
  });

  test("conserva varias versiones del mismo paquete", () => {
    expect([...lockSintetico.paquetes.get("gamma")].sort()).toEqual(["0.9.0", "1.0.0"]);
  });

  test("clasifica orígenes no estándar", () => {
    expect(lockSintetico.origenes).toEqual({ registro: 7, url: 1, git: 1 });
  });

  test("informa del motivo de cada entrada rechazada", () => {
    const motivos = lockSintetico.rechazadas.map((r) => `${r.clave}: ${r.motivo}`);
    expect(motivos.some((m) => m.includes("sin-version") && m.includes("nombre@version"))).toBe(
      true,
    );
    expect(motivos.some((m) => m.includes("version-rara") && m.includes("no semver"))).toBe(true);
  });
});

describe("lectura de la salida del auditor", () => {
  test("un código de salida inesperado es un fallo, no una ausencia de avisos", () => {
    expect(() => interpretarSalidaAuditoria("", { codigoSalida: 7, stderr: "boom" })).toThrow(
      ErrorAuditoria,
    );
    try {
      interpretarSalidaAuditoria("", { codigoSalida: 7 });
    } catch (error) {
      expect(error.codigo).toBe("AUDITORIA_FALLIDA");
    }
  });

  test("una salida sin JSON es un fallo", () => {
    try {
      interpretarSalidaAuditoria("bun audit v1.4.5\nNo vulnerabilities found", { codigoSalida: 0 });
      throw new Error("debería haber fallado");
    } catch (error) {
      expect(error.codigo).toBe("RESPUESTA_INVALIDA");
    }
  });

  test("un JSON roto es un fallo", () => {
    try {
      interpretarSalidaAuditoria('{"alfa": [', { codigoSalida: 1 });
      throw new Error("debería haber fallado");
    } catch (error) {
      expect(error.codigo).toBe("RESPUESTA_INVALIDA");
    }
  });

  test("una respuesta incompleta es un fallo", () => {
    try {
      interpretarSalidaAuditoria(leer("auditoria-incompleta.json"), { codigoSalida: 1 });
      throw new Error("debería haber fallado");
    } catch (error) {
      expect(error.codigo).toBe("RESPUESTA_INCOMPLETA");
    }
  });

  test('un objeto vacío significa "sin avisos"', () => {
    const { avisos } = interpretarSalidaAuditoria(leer("auditoria-vacia.json"), {
      codigoSalida: 0,
    });
    expect(avisos).toHaveLength(0);
  });

  test("código 1 sin avisos es una respuesta inconsistente", () => {
    try {
      interpretarSalidaAuditoria(leer("auditoria-vacia.json"), { codigoSalida: 1 });
      throw new Error("debería haber fallado");
    } catch (error) {
      expect(error.codigo).toBe("RESPUESTA_INCONSISTENTE");
    }
  });

  test("código 0 con avisos es una respuesta inconsistente", () => {
    try {
      interpretarSalidaAuditoria(leer("auditoria-vigente.json"), { codigoSalida: 0 });
      throw new Error("debería haber fallado");
    } catch (error) {
      expect(error.codigo).toBe("RESPUESTA_INCONSISTENTE");
    }
  });
});

describe("cruce de avisos con versiones instaladas", () => {
  test("solo marca las versiones que satisfacen el rango afectado", () => {
    const { hallazgos } = evaluar("auditoria-vigente.json");
    const gamma = hallazgos.filter((h) => h.paquete === "gamma");
    expect(gamma).toHaveLength(1);
    expect(gamma[0].version).toBe("0.9.0");
    expect(hallazgos).toHaveLength(3);
  });
});

describe("política de línea base", () => {
  test("la auditoría vigente cumple la política", () => {
    const { evaluacion } = evaluar("auditoria-vigente.json");
    expect(evaluacion.errores).toEqual([]);
    expect(evaluacion.resumen).toMatchObject({ total: 3, preexistentes: 3, nuevos: 0 });
  });

  test("detecta un aviso nuevo", () => {
    const { evaluacion } = evaluar("auditoria-nueva.json");
    const tipos = evaluacion.errores.map((e) => e.tipo);
    expect(tipos).toContain("aviso-nuevo");
    expect(
      evaluacion.errores.some((e) => e.detalle.toLowerCase().includes("ghsa-dddd-4444-dddd")),
    ).toBe(true);
  });

  test("detecta un incremento de severidad", () => {
    const { evaluacion } = evaluar("auditoria-severidad.json");
    const tipos = evaluacion.errores.map((e) => e.tipo);
    expect(tipos).toContain("severidad-aumentada");
  });

  test("detecta excepciones vencidas", () => {
    const { evaluacion } = evaluar("auditoria-vigente.json", {
      hoy: new Date("2027-06-01T12:00:00Z"),
    });
    expect(evaluacion.errores.filter((e) => e.tipo === "excepcion-vencida")).toHaveLength(3);
  });

  test("detecta excepciones que ya no corresponden a un hallazgo", () => {
    const base = structuredClone(lineaBase);
    base.entradas.push({
      ghsa: "GHSA-eeee-5555-eeee",
      paquete: "zeta",
      version: "0.0.1",
      severidad: "low",
      justificacion: "Excepción sintética que ya no aplica a ningún hallazgo vigente.",
      condicionRevision: "Retirar cuando se confirme.",
      vence: "2027-03-31",
    });
    const { evaluacion } = evaluar("auditoria-vigente.json", { base });
    const tipos = evaluacion.errores.map((e) => e.tipo);
    expect(tipos).toContain("excepcion-obsoleta");
  });

  test("rechaza una línea base sin justificación", () => {
    const base = structuredClone(lineaBase);
    base.entradas[0].justificacion = "corta";
    expect(validarLineaBase(base).length).toBeGreaterThan(0);
    const { evaluacion } = evaluar("auditoria-vigente.json", { base });
    expect(evaluacion.errores[0].tipo).toBe("linea-base-invalida");
  });
});

describe("CLI de auditoría (códigos de salida)", () => {
  const dir = mkdtempSync(join(tmpdir(), "auditoria-"));
  const ejecutar = (args) => {
    const resultado = Bun.spawnSync({
      cmd: ["bun", SCRIPT, "--lock", join(FIXTURES, "lock-limpio.lock"), ...args],
      cwd: RAIZ,
      env: { ...process.env, GITHUB_STEP_SUMMARY: "" },
      stdout: "pipe",
      stderr: "pipe",
    });
    return {
      codigo: resultado.exitCode,
      salida: resultado.stdout.toString(),
      error: resultado.stderr.toString(),
    };
  };

  test("cumple: código 0", () => {
    const { codigo } = ejecutar([
      "--linea-base",
      join(FIXTURES, "linea-base.json"),
      "--auditoria",
      join(FIXTURES, "auditoria-vigente.json"),
      "--hoy",
      "2026-12-05",
    ]);
    expect(codigo).toBe(0);
  });

  test("incumple: código 1", () => {
    const { codigo, salida } = ejecutar([
      "--linea-base",
      join(FIXTURES, "linea-base.json"),
      "--auditoria",
      join(FIXTURES, "auditoria-nueva.json"),
      "--hoy",
      "2026-12-05",
    ]);
    expect(codigo).toBe(1);
    expect(salida.toLowerCase()).toContain("ghsa-dddd-4444-dddd");
  });

  test("respuesta inválida: código 2", () => {
    const { codigo } = ejecutar([
      "--linea-base",
      join(FIXTURES, "linea-base.json"),
      "--auditoria",
      join(FIXTURES, "auditoria-incompleta.json"),
    ]);
    expect(codigo).toBe(2);
  });

  test("fallo de ejecución del auditor: código 2", () => {
    const { codigo } = ejecutar([
      "--linea-base",
      join(FIXTURES, "linea-base.json"),
      "--auditoria",
      join(FIXTURES, "auditoria-vigente.json"),
      "--codigo-auditoria",
      "7",
    ]);
    expect(codigo).toBe(2);
  });

  test("lockfile con versión no soportada: código 3", () => {
    const ruta = join(dir, "lock-v9.lock");
    writeFileSync(ruta, '{"lockfileVersion": 9, "packages": {}}');
    const { codigo, error } = ejecutar([
      "--linea-base",
      join(FIXTURES, "linea-base.json"),
      "--lock",
      ruta,
    ]);
    expect(codigo).toBe(3);
    expect(error).toContain("LOCKFILE_VERSION_NO_SOPORTADA");
  });
});
