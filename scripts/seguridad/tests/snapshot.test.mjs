import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { construirPurl, interpretarLockfile } from "../lib/leer-lockfile.mjs";
import { verificarInventario, verificarSnapshot } from "../lib/invariantes.mjs";
import { construirSnapshot, detectarSecretos, validarSnapshot } from "../generar-snapshot.mjs";

const FIXTURES = join(import.meta.dir, "fixtures");
const RAIZ = join(import.meta.dir, "..", "..", "..");
const SCRIPT = join(RAIZ, "scripts/seguridad/generar-snapshot.mjs");
const LOCK_REAL = join(RAIZ, "bun.lock");
const PACKAGE_JSON = join(RAIZ, "package.json");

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

  test("el inventario real cumple los invariantes", () => {
    expect(verificarInventario(lock)).toEqual([]);
    expect(lock.estadisticas.rechazadas).toBe(0);
    expect(lock.purls.size).toBeGreaterThan(0);
    expect(lock.purls.size).toBeLessThanOrEqual(lock.entradas);
  });

  test("conserva todas las versiones instaladas de cada paquete, incluidas las múltiples", () => {
    const snapshot = snapshotDe(lock);
    const resueltos = Object.keys(snapshot.manifests["bun.lock"].resolved);
    for (const [nombre, versiones] of lock.paquetes) {
      const esperadas = [...versiones].map((version) => construirPurl(nombre, version));
      const enSnapshot = resueltos.filter((purl) => esperadas.includes(purl));
      expect({ nombre, copias: enSnapshot.length }).toEqual({ nombre, copias: versiones.size });
    }
    expect(verificarSnapshot(lock, snapshot)).toEqual([]);
  });

  // Lectura deliberadamente independiente del parser: recorre el campo de
  // resolución de cada entrada (`nombre@versión`) sin usar interpretarLockfile.
  // Si el parser perdiera o inventara una identidad, los dos conjuntos diferirían.
  test("el inventario coincide con una lectura independiente del lockfile", () => {
    const crudo = Bun.JSONC.parse(readFileSync(LOCK_REAL, "utf8"));
    const independiente = new Set();
    for (const valor of Object.values(crudo.packages)) {
      const resolucion = Array.isArray(valor) ? valor[0] : valor;
      const corte = resolucion.lastIndexOf("@");
      expect(corte).toBeGreaterThan(0);
      independiente.add(`${resolucion.slice(0, corte)}@${resolucion.slice(corte + 1)}`);
    }
    expect(lock.entradas).toBe(Object.keys(crudo.packages).length);
    const delParser = new Set([...lock.purls.values()].map((r) => `${r.nombre}@${r.version}`));
    expect(delParser).toEqual(independiente);
  });

  // Segunda fuente externa: package.json declara qué debe estar instalado. No
  // se deriva del lockfile, así que ancla el inventario a una expectativa
  // escrita por el equipo.
  test("cada dependencia declarada en package.json llega al snapshot con versión compatible", () => {
    const paquete = Bun.JSONC.parse(readFileSync(PACKAGE_JSON, "utf8"));
    const declaradas = { ...paquete.dependencies, ...paquete.devDependencies };
    const snapshot = snapshotDe(lock);
    const resueltos = snapshot.manifests["bun.lock"].resolved;
    expect(Object.keys(declaradas).length).toBeGreaterThan(0);
    for (const [nombre, rango] of Object.entries(declaradas)) {
      const versiones = lock.paquetes.get(nombre);
      expect({ nombre, presente: Boolean(versiones) }).toEqual({ nombre, presente: true });
      const compatibles = [...versiones].filter((v) => Bun.semver.satisfies(v, rango));
      expect({ nombre, compatibles: compatibles.length > 0 }).toEqual({
        nombre,
        compatibles: true,
      });
      for (const version of compatibles) {
        expect(resueltos[construirPurl(nombre, version)]).toBeDefined();
      }
    }
  });

  test("el snapshot estructuralmente válido contiene exactamente las dependencias del inventario", () => {
    const snapshot = snapshotDe(lock);
    expect(validarSnapshot(snapshot)).toEqual([]);
    expect(Object.keys(snapshot.manifests["bun.lock"].resolved)).toHaveLength(lock.purls.size);
    expect(verificarSnapshot(lock, snapshot)).toEqual([]);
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
    const lockReal = interpretarLockfile(readFileSync(LOCK_REAL, "utf8"), { archivo: "bun.lock" });
    expect(resumenA.dependenciasEnSnapshot).toBe(lockReal.purls.size);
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

  // El envío automático no se dispara con cambios en package.json porque el
  // inventario no depende de él. Se comprueba con el generador y no con el
  // texto del workflow: el mismo lock junto a un package.json distinto produce
  // exactamente el mismo snapshot.
  test("un package.json distinto junto al lock no cambia el inventario", () => {
    const soloLock = mkdtempSync(join(tmpdir(), "solo-lock-"));
    writeFileSync(join(soloLock, "bun.lock"), readFileSync(LOCK_REAL, "utf8"));
    writeFileSync(
      join(soloLock, "package.json"),
      JSON.stringify({ name: "fantasma", dependencies: { "@alertavereda/fantasma": "^9.9.9" } }),
    );
    const conReal = join(dir, "independencia-real.json");
    const conOtro = join(dir, "independencia-otro.json");
    const real = ejecutar(["--salida", conReal]);
    const otro = ejecutar(["--salida", conOtro, "--lock", join(soloLock, "bun.lock")]);
    expect(real.codigo).toBe(0);
    expect(otro.codigo).toBe(0);
    expect(JSON.parse(otro.salida).sha256).toBe(JSON.parse(real.salida).sha256);
    expect(readFileSync(conOtro, "utf8")).toBe(readFileSync(conReal, "utf8"));
  });
});

describe("invariantes: detección real de omisiones, duplicados y versiones perdidas", () => {
  const lock = interpretarLockfile(leer("lock-sintetico.lock"));

  test("el lockfile sintético cumple y sus cifras conocidas se mantienen", () => {
    expect(verificarInventario(lock)).toEqual([]);
    expect(lock.estadisticas).toMatchObject({
      entradas: 11,
      purlsUnicos: 8,
      duplicados: 1,
      rechazadas: 2,
      alias: 1,
      clavesAnidadas: 2,
      paquetesUnicos: 7,
    });
  });

  test("detecta una dependencia omitida del inventario", () => {
    const roto = structuredClone(lock);
    roto.purls.delete("pkg:npm/gamma@0.9.0");
    roto.estadisticas.purlsUnicos = roto.purls.size;
    const problemas = verificarInventario(roto);
    expect(problemas.some((p) => p.includes("gamma") && p.includes("no tiene purl"))).toBe(true);
  });

  test("detecta un duplicado inventado", () => {
    const roto = structuredClone(lock);
    const [purl, registro] = [...roto.purls].find(([, r]) => r.claves.length === 1);
    registro.claves = [...registro.claves, `${purl}-copia-falsa`];
    const problemas = verificarInventario(roto);
    expect(problemas.some((p) => p.includes("claves interpretadas"))).toBe(true);
    expect(problemas.some((p) => p.includes("duplicados"))).toBe(true);
  });

  test("detecta un recuento de duplicados incorrecto", () => {
    const roto = structuredClone(lock);
    roto.estadisticas.duplicados = 0;
    expect(verificarInventario(roto).some((p) => p.includes("duplicados"))).toBe(true);
  });

  test("detecta la pérdida de una versión de un paquete con varias copias", () => {
    const roto = structuredClone(lock);
    roto.paquetes.get("gamma").delete("1.0.0");
    const problemas = verificarInventario(roto);
    expect(problemas.some((p) => p.includes("1.0.0") && p.includes("gamma"))).toBe(true);
  });

  test("detecta un purl que no corresponde a su nombre y versión", () => {
    const roto = structuredClone(lock);
    const [clave] = [...roto.purls.keys()];
    const registro = roto.purls.get(clave);
    roto.purls.delete(clave);
    roto.purls.set("pkg:npm/otro@9.9.9", registro);
    expect(verificarInventario(roto).some((p) => p.includes("no corresponde"))).toBe(true);
  });

  test("el snapshot omiso o inflado se detecta", () => {
    const snapshot = snapshotDe(lock);
    const purl = Object.keys(snapshot.manifests["bun.lock"].resolved)[0];
    delete snapshot.manifests["bun.lock"].resolved[purl];
    expect(verificarSnapshot(lock, snapshot).some((p) => p.includes("omite"))).toBe(true);

    const inflado = snapshotDe(lock);
    inflado.manifests["bun.lock"].resolved["pkg:npm/intruso@1.0.0"] = {
      package_url: "pkg:npm/intruso@1.0.0",
    };
    expect(
      verificarSnapshot(lock, inflado).some((p) => p.includes("no está en el inventario")),
    ).toBe(true);
  });
});
