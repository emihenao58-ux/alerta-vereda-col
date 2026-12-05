import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { construirPurl, interpretarLockfile } from "../lib/leer-lockfile.mjs";
import { construirSnapshot, detectarSecretos, validarSnapshot } from "../generar-snapshot.mjs";

const FIXTURES = join(import.meta.dir, "fixtures");
const RAIZ = join(import.meta.dir, "..", "..", "..");
const SCRIPT = join(RAIZ, "scripts/seguridad/generar-snapshot.mjs");
const LOCK_REAL = join(RAIZ, "bun.lock");

const leer = (nombre) => readFileSync(join(FIXTURES, nombre), "utf8");
const SHA = "069f163997adb5db5f4bf8b2c971d88bce2481e3";
const REF = "refs/heads/chore/security-infrastructure";
const SCANNED = "2026-12-05T20:00:00.000Z";

function snapshotDe(lock, extra = {}) {
  return construirSnapshot({
    inventario: lock,
    sha: SHA,
    ref: REF,
    scanned: SCANNED,
    correlator: "alertavereda-bun-lock",
    idTrabajo: "pruebas",
    ...extra,
  });
}

describe("package URLs", () => {
  test("codifica el scope y conserva la versión", () => {
    expect(construirPurl("@tanstack/react-router", "1.168.0")).toBe(
      "pkg:npm/%40tanstack/react-router@1.168.0",
    );
    expect(construirPurl("zod", "3.24.2")).toBe("pkg:npm/zod@3.24.2");
  });
});

describe("generador con el lockfile real", () => {
  const lock = interpretarLockfile(readFileSync(LOCK_REAL, "utf8"), { archivo: "bun.lock" });

  test("inventario real: 565 entradas, 550 purls únicos, 15 duplicados", () => {
    expect(lock.estadisticas.entradas).toBe(565);
    expect(lock.estadisticas.purlsUnicos).toBe(550);
    expect(lock.estadisticas.duplicados).toBe(15);
    expect(lock.estadisticas.rechazadas).toBe(0);
  });

  test("conserva varias versiones de un mismo paquete", () => {
    const versiones = [...lock.paquetes.get("seroval")].sort();
    expect(versiones).toEqual(["1.5.6", "1.6.8"]);
  });

  test("el snapshot estructuralmente válido contiene 550 dependencias", () => {
    const snapshot = snapshotDe(lock);
    expect(validarSnapshot(snapshot)).toEqual([]);
    expect(Object.keys(snapshot.manifests["bun.lock"].resolved)).toHaveLength(550);
    expect(snapshot.manifests["bun.lock"].file.source_location).toBe("bun.lock");
  });

  test("es reproducible byte a byte con la misma marca de tiempo", () => {
    const a = JSON.stringify(snapshotDe(lock));
    const b = JSON.stringify(snapshotDe(lock));
    expect(a).toBe(b);
  });
});

describe("generador con el lockfile sintético", () => {
  const lock = interpretarLockfile(leer("lock-sintetico.lock"));

  test("incluye el alias bajo su identidad real", () => {
    const snapshot = snapshotDe(lock);
    expect(snapshot.manifests["bun.lock"].resolved["pkg:npm/delta@2.0.1-rc.20"]).toBeDefined();
    expect(snapshot.manifests["bun.lock"].resolved["pkg:npm/alias-v2@2.0.1-rc.20"]).toBeUndefined();
  });

  test("deduplica la copia anidada de alfa", () => {
    const snapshot = snapshotDe(lock);
    expect(
      Object.keys(snapshot.manifests["bun.lock"].resolved).filter((p) =>
        p.startsWith("pkg:npm/alfa@"),
      ),
    ).toHaveLength(1);
  });
});

describe("validación estructural", () => {
  const lock = interpretarLockfile(leer("lock-sintetico.lock"));

  test("rechaza un SHA que no es hexadecimal", () => {
    const errores = validarSnapshot(snapshotDe(lock, { sha: "no-es-un-sha" }));
    expect(errores.some((e) => e.includes("sha"))).toBe(true);
  });

  test("rechaza una referencia sin refs/", () => {
    const errores = validarSnapshot(snapshotDe(lock, { ref: "main" }));
    expect(errores.some((e) => e.includes("ref"))).toBe(true);
  });

  test("rechaza un manifiesto vacío", () => {
    const snapshot = snapshotDe(lock);
    snapshot.manifests["bun.lock"].resolved = {};
    expect(validarSnapshot(snapshot).some((e) => e.includes("resolved"))).toBe(true);
  });

  test("detecta posibles credenciales", () => {
    expect(detectarSecretos("ghp_abcdefghijklmnopqrstuvwxyz0123")).toContain("token de GitHub");
    expect(detectarSecretos("sb_publishable_ci_dummy_0000000000000000")).toContain(
      "clave publishable de Supabase",
    );
    expect(detectarSecretos("pkg:npm/zod@3.24.2")).toEqual([]);
  });
});

describe("CLI del generador (sin envío)", () => {
  const dir = mkdtempSync(join(tmpdir(), "snapshot-"));

  // Entorno local explícito: el generador debe comportarse igual dentro de
  // GitHub Actions, así que las pruebas de este bloque eliminan las variables
  // que lo identifican como CI. El rechazo en CI tiene sus propias pruebas.
  const entornoLocal = { ...process.env };
  delete entornoLocal.GITHUB_ACTIONS;
  delete entornoLocal.GITHUB_STEP_SUMMARY;

  const ejecutar = (args) => {
    const resultado = Bun.spawnSync({
      cmd: ["bun", SCRIPT, "--sha", SHA, "--ref", REF, "--scanned", SCANNED, ...args],
      cwd: RAIZ,
      env: entornoLocal,
      stdout: "pipe",
      stderr: "pipe",
    });
    return {
      codigo: resultado.exitCode,
      salida: resultado.stdout.toString(),
      error: resultado.stderr.toString(),
    };
  };

  test("genera el snapshot real, lo escribe y es reproducible", () => {
    const a = join(dir, "a.json");
    const b = join(dir, "b.json");
    const primero = ejecutar(["--salida", a]);
    const segundo = ejecutar(["--salida", b]);
    expect(primero.codigo).toBe(0);
    expect(segundo.codigo).toBe(0);
    const resumenA = JSON.parse(primero.salida);
    const resumenB = JSON.parse(segundo.salida);
    expect(resumenA.sha256).toBe(resumenB.sha256);
    expect(readFileSync(a, "utf8")).toBe(readFileSync(b, "utf8"));
    expect(resumenA.dependenciasEnSnapshot).toBe(550);
  });

  test("aborta con entradas no interpretables salvo autorización expresa", () => {
    const sinPermiso = ejecutar(["--lock", join(FIXTURES, "lock-sintetico.lock")]);
    expect(sinPermiso.codigo).toBe(1);
    const conPermiso = ejecutar([
      "--lock",
      join(FIXTURES, "lock-sintetico.lock"),
      "--permitir-rechazadas",
    ]);
    expect(conPermiso.codigo).toBe(0);
    expect(JSON.parse(conPermiso.salida).rechazadas).toBe(2);
  });

  test("rechaza un lockfile con versión no soportada", () => {
    const ruta = join(dir, "lock-v9.lock");
    writeFileSync(ruta, '{"lockfileVersion": 9, "packages": {}}');
    const { codigo, error } = ejecutar(["--lock", ruta]);
    expect(codigo).toBe(3);
    expect(error).toContain("LOCKFILE_VERSION_NO_SOPORTADA");
  });
});
