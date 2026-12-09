import { describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ErrorAuditoria, esFalloTransitorio, ejecutarConReintento } from "../lib/auditoria.mjs";
import { compararLineasBase, formatearResumen } from "../revisar-linea-base.mjs";

const FIXTURES = join(import.meta.dir, "fixtures");
const RAIZ = join(import.meta.dir, "..", "..", "..");
const SCRIPT_AUDITORIA = join(RAIZ, "scripts/seguridad/auditar-dependencias.mjs");
const SCRIPT_REVISION = join(RAIZ, "scripts/seguridad/revisar-linea-base.mjs");
const SCRIPT_SNAPSHOT = join(RAIZ, "scripts/seguridad/generar-snapshot.mjs");
// En CI el checkout está en detached HEAD: el generador no puede deducir el
// commit ni la referencia, así que las pruebas los fijan igual que el workflow.
const SHA = "069f163997adb5db5f4bf8b2c971d88bce2481e3";
const REF = "refs/heads/prueba-local";

const leer = (nombre) => readFileSync(join(FIXTURES, nombre), "utf8");

/**
 * Entorno hermético para las pruebas de CLI: parte del entorno real, elimina las
 * variables que identifican CI o aprueban la línea base y aplica solo los valores
 * pedidos. Una variable vacía no basta, porque Bun puede conservar la del padre.
 */
function entornoAprobacion(aprobada, extra = {}, ruta) {
  const entorno = { ...process.env };
  delete entorno.GITHUB_STEP_SUMMARY;
  delete entorno.GITHUB_ACTIONS;
  delete entorno.LINEA_BASE_APROBADA;
  if (aprobada !== undefined) entorno.LINEA_BASE_APROBADA = aprobada;
  if (ruta) entorno.PATH = ruta;
  return { ...entorno, ...extra };
}
const referencia = JSON.parse(leer("linea-base-referencia.json"));
const clon = () => structuredClone(referencia);

describe("detección de fallos transitorios", () => {
  test("reconoce errores de red e indisponibilidad", () => {
    expect(esFalloTransitorio({ codigoSalida: 2, stderr: "error: fetch failed" })).toBe(true);
    expect(esFalloTransitorio({ codigoSalida: 2, stderr: "read ECONNRESET" })).toBe(true);
    expect(esFalloTransitorio({ codigoSalida: 2, salida: "HTTP 503 Service Unavailable" })).toBe(
      true,
    );
    expect(esFalloTransitorio({ codigoSalida: 2, stderr: "EAI_AGAIN registry.npmjs.org" })).toBe(
      true,
    );
  });

  test("no confunde un incumplimiento ni una respuesta inválida con un fallo transitorio", () => {
    expect(esFalloTransitorio({ codigoSalida: 0 })).toBe(false);
    expect(esFalloTransitorio({ codigoSalida: 1, salida: '{"alfa":[]}' })).toBe(false);
    expect(esFalloTransitorio({ codigoSalida: 2, stderr: "error: 401 Unauthorized" })).toBe(false);
    expect(esFalloTransitorio({ codigoSalida: 2, stderr: "respuesta JSON no interpretable" })).toBe(
      false,
    );
  });
});

describe("reintento único", () => {
  const registrar = () => {};
  const sinEspera = async () => {};

  test("reintenta una vez y devuelve el segundo resultado", async () => {
    const intentos = [];
    const dormidas = [];
    const { resultado, reintentos } = await ejecutarConReintento(
      (intento) => {
        intentos.push(intento);
        return intento === 0
          ? { codigoSalida: 2, stderr: "error: socket hang up", salida: "" }
          : { codigoSalida: 0, salida: '{"alfa":[]}', stderr: "" };
      },
      { esperaMs: 7, dormir: async (ms) => dormidas.push(ms), registrar },
    );
    expect(intentos).toEqual([0, 1]);
    expect(dormidas).toEqual([7]);
    expect(reintentos).toBe(1);
    expect(resultado.codigoSalida).toBe(0);
  });

  test("si el segundo intento también falla, se informa como fallo de auditoría", async () => {
    let llamadas = 0;
    const ejecutar = async () => {
      llamadas += 1;
      return { codigoSalida: 2, stderr: "error: fetch failed", salida: "" };
    };
    try {
      await ejecutarConReintento(ejecutar, { esperaMs: 1, dormir: sinEspera, registrar });
      throw new Error("debería haber fallado");
    } catch (error) {
      expect(error).toBeInstanceOf(ErrorAuditoria);
      expect(error.codigo).toBe("AUDITORIA_FALLIDA");
    }
    expect(llamadas).toBe(2);
  });

  test("un fallo no transitorio no se reintenta", async () => {
    let llamadas = 0;
    const dormidas = [];
    const { reintentos } = await ejecutarConReintento(
      async () => {
        llamadas += 1;
        return { codigoSalida: 2, stderr: "error: 401 Unauthorized", salida: "" };
      },
      { esperaMs: 1, dormir: async (ms) => dormidas.push(ms), registrar },
    );
    expect(llamadas).toBe(1);
    expect(dormidas).toEqual([]);
    expect(reintentos).toBe(0);
  });
});

describe("reintento en el CLI de auditoría", () => {
  const dir = mkdtempSync(join(tmpdir(), "reintento-"));
  const salidaLimpia = join(FIXTURES, "auditoria-vacia.json");
  // Línea base vacía: la prueba mide el reintento, no la política.
  const baseVacia = join(dir, "linea-base-vacia.json");
  writeFileSync(
    baseVacia,
    JSON.stringify({
      esquema: 1,
      actualizada: "2026-12-05",
      nota: "Línea base vacía para pruebas de reintento.",
      entradas: [],
    }),
  );

  /** Crea un `bun` falso: falla siempre con `mensaje` o, si `recupera`, solo la primera vez. */
  const bunFalso = (nombre, mensaje, { recupera = false } = {}) => {
    const carpeta = join(dir, nombre);
    mkdirSync(carpeta, { recursive: true });
    const contador = join(carpeta, "contador");
    const ruta = join(carpeta, "bun");
    writeFileSync(
      ruta,
      `#!/bin/sh
n=$(cat "${contador}" 2>/dev/null || echo 0)
n=$((n + 1))
echo "$n" > "${contador}"
if [ "${recupera}" = "true" ] && [ "$n" -gt "1" ]; then
  cat "${salidaLimpia}"
  exit 0
fi
printf '%s\\n' "${mensaje}" >&2
exit 2
`,
    );
    chmodSync(ruta, 0o755);
    return { carpeta, contador };
  };

  const ejecutar = ({ carpeta, contador }) => {
    writeFileSync(contador, "0");
    const resultado = Bun.spawnSync({
      cmd: [
        process.execPath,
        SCRIPT_AUDITORIA,
        "--lock",
        join(FIXTURES, "lock-limpio.lock"),
        "--linea-base",
        baseVacia,
        "--espera-reintento",
        "1",
      ],
      cwd: RAIZ,
      // process.execPath evita que el propio CLI se lance con el `bun` falso del PATH.
      env: entornoAprobacion(undefined, {}, `${carpeta}:${process.env.PATH}`),
      stdout: "pipe",
      stderr: "pipe",
    });
    return {
      codigo: resultado.exitCode,
      salida: resultado.stdout.toString(),
      error: resultado.stderr.toString(),
      llamadas: Number(readFileSync(contador, "utf8")),
    };
  };

  test("fallo transitorio y recuperación: código 0 con un reintento registrado", () => {
    const { codigo, salida, llamadas } = ejecutar(
      bunFalso("transitorio", "error: fetch failed", { recupera: true }),
    );
    expect(llamadas).toBe(2);
    expect(codigo).toBe(0);
    expect(salida).toContain("Reintentos por fallo transitorio: 1");
  });

  test("fallo transitorio persistente: dos llamadas y código 2", () => {
    const { codigo, error, llamadas } = ejecutar(bunFalso("persistente", "error: ETIMEDOUT"));
    expect(llamadas).toBe(2);
    expect(codigo).toBe(2);
    expect(error).toContain("AUDITORIA_FALLIDA");
  });

  test("fallo no transitorio: código 2 y una sola llamada", () => {
    const { codigo, llamadas, error } = ejecutar(
      bunFalso("autorizacion", "error: 401 Unauthorized"),
    );
    expect(llamadas).toBe(1);
    expect(codigo).toBe(2);
    expect(error).toContain("AUDITORIA_FALLIDA");
  });
});

describe("revisión de cambios de la línea base", () => {
  test("sin cambios", () => {
    const comparacion = compararLineasBase(referencia, clon());
    expect(comparacion.nuevas).toHaveLength(0);
    expect(comparacion.ampliadas).toHaveLength(0);
    expect(comparacion.eliminadas).toHaveLength(0);
    expect(comparacion.sinCambios).toBe(2);
  });

  test("detecta una excepción nueva y una eliminada", () => {
    const actual = clon();
    actual.entradas.pop();
    actual.entradas.push({
      ghsa: "GHSA-cccc-3333-cccc",
      paquete: "gamma",
      version: "3.0.0",
      severidad: "critical",
      justificacion: "Excepción sintética añadida por la prueba de revisión.",
      condicionRevision: "Revisar en la siguiente etapa.",
      vence: "2026-12-31",
    });
    const comparacion = compararLineasBase(referencia, actual);
    expect(comparacion.nuevas.map((e) => e.ghsa)).toEqual(["GHSA-cccc-3333-cccc"]);
    expect(comparacion.eliminadas.map((e) => e.ghsa)).toEqual(["ghsa-bbbb-2222-bbbb"]);
    expect(comparacion.ampliadas).toHaveLength(0);
  });

  test("distingue ampliaciones de severidad y de vencimiento", () => {
    const severidad = clon();
    severidad.entradas[0].severidad = "critical";
    expect(compararLineasBase(referencia, severidad).ampliadas[0].motivos[0]).toContain(
      "severidad",
    );

    const vencimiento = clon();
    vencimiento.entradas[1].vence = "2027-06-30";
    expect(compararLineasBase(referencia, vencimiento).ampliadas[0].motivos[0]).toContain(
      "vencimiento",
    );

    const reducido = clon();
    reducido.entradas[0].severidad = "moderate";
    reducido.entradas[0].vence = "2026-06-30";
    const comparacion = compararLineasBase(referencia, reducido);
    expect(comparacion.ampliadas).toHaveLength(0);
    expect(comparacion.sinCambios).toBe(2);
  });

  test("el resumen señala las excepciones nuevas y cómo aprobarlas", () => {
    const actual = clon();
    actual.entradas[0].severidad = "critical";
    const resumen = formatearResumen({
      base: referencia,
      comparacion: compararLineasBase(referencia, actual),
      aprobada: false,
      origen: "prueba",
    });
    expect(resumen).toContain("Requiere revisión expresa");
    expect(resumen).toContain("## Excepciones ampliadas");
    expect(resumen).toContain("linea-base-aprobada");
  });

  describe("CLI (códigos de salida)", () => {
    const dir = mkdtempSync(join(tmpdir(), "revision-"));
    const escribir = (nombre, contenido) => {
      const ruta = join(dir, nombre);
      writeFileSync(ruta, JSON.stringify(contenido, null, 2));
      return ruta;
    };
    const ejecutar = (args) => {
      const resultado = Bun.spawnSync({
        cmd: ["bun", SCRIPT_REVISION, ...args],
        cwd: RAIZ,
        env: entornoAprobacion(),
        stdout: "pipe",
        stderr: "pipe",
      });
      return {
        codigo: resultado.exitCode,
        salida: resultado.stdout.toString(),
        error: resultado.stderr.toString(),
      };
    };
    const base = escribir("referencia.json", referencia);

    test("eliminar una excepción resuelta no requiere aprobación: código 0", () => {
      const actual = clon();
      actual.entradas.pop();
      const { codigo, salida } = ejecutar([
        "--base-archivo",
        base,
        "--archivo",
        escribir("actual-elimina.json", actual),
      ]);
      expect(codigo).toBe(0);
      expect(salida).toContain("Excepciones eliminadas (resueltas): 1");
    });

    test("una excepción nueva sin aprobación: código 1", () => {
      const actual = clon();
      actual.entradas.push({
        ghsa: "GHSA-dddd-4444-dddd",
        paquete: "delta",
        version: "4.0.0",
        severidad: "high",
        justificacion: "Excepción sintética que no debería colarse sin revisión.",
        condicionRevision: "Revisar en la siguiente etapa.",
        vence: "2026-12-31",
      });
      const { codigo, error } = ejecutar([
        "--base-archivo",
        base,
        "--archivo",
        escribir("actual-nueva.json", actual),
      ]);
      expect(codigo).toBe(1);
      expect(error).toContain("sin aprobación explícita");
    });

    test("la misma excepción nueva con aprobación explícita: código 0", () => {
      const actual = clon();
      actual.entradas[0].severidad = "critical";
      const archivo = escribir("actual-ampliada.json", actual);
      expect(ejecutar(["--base-archivo", base, "--archivo", archivo, "--aprobada"]).codigo).toBe(0);
      const porVariable = Bun.spawnSync({
        cmd: ["bun", SCRIPT_REVISION, "--base-archivo", base, "--archivo", archivo],
        cwd: RAIZ,
        env: entornoAprobacion("1"),
        stdout: "pipe",
        stderr: "pipe",
      });
      expect(porVariable.exitCode).toBe(0);
    });

    test("sin línea base en la referencia, todas las excepciones son nuevas: código 1", () => {
      const { codigo, salida } = ejecutar([
        "--base-archivo",
        join(dir, "no-existe.json"),
        "--archivo",
        escribir("actual-completa.json", clon()),
      ]);
      expect(codigo).toBe(1);
      expect(salida).toContain("no contiene línea base");
    });

    test("una línea base actual con esquema inválido: código 2", () => {
      const { codigo } = ejecutar([
        "--base-archivo",
        base,
        "--archivo",
        escribir("actual-invalida.json", { esquema: 9, entradas: [] }),
      ]);
      expect(codigo).toBe(2);
    });
  });
});

describe("restricción de --permitir-rechazadas", () => {
  const ejecutar = (env, args = []) => {
    const resultado = Bun.spawnSync({
      cmd: [
        "bun",
        SCRIPT_SNAPSHOT,
        "--lock",
        join(FIXTURES, "lock-sintetico.lock"),
        "--sha",
        SHA,
        "--ref",
        REF,
        ...args,
      ],
      cwd: RAIZ,
      env: entornoAprobacion(undefined, env),
      stdout: "pipe",
      stderr: "pipe",
    });
    return { codigo: resultado.exitCode, error: resultado.stderr.toString() };
  };

  test("en CI la bandera se rechaza: código 2", () => {
    const { codigo, error } = ejecutar({ GITHUB_ACTIONS: "true" }, ["--permitir-rechazadas"]);
    expect(codigo).toBe(2);
    expect(error).toContain("Se rechaza --permitir-rechazadas en CI");
  });

  test("en CI sin la bandera, las entradas rechazadas siguen bloqueando: código 1", () => {
    expect(ejecutar({ GITHUB_ACTIONS: "true" }).codigo).toBe(1);
  });

  test("en local la bandera sigue disponible para diagnóstico: código 0", () => {
    expect(ejecutar({}, ["--permitir-rechazadas"]).codigo).toBe(0);
  });
});

describe("conexión entre el workflow y el script de revisión", () => {
  const workflow = Bun.YAML.parse(
    readFileSync(join(RAIZ, ".github/workflows/security.yml"), "utf8"),
  );
  const pasos = workflow.jobs.seguridad.steps;
  const pasoRevision = pasos.find((paso) => paso.name === "Revisar cambios de la línea base");
  const pasoPruebas = pasos.find(
    (paso) => paso.name === "Probar el mecanismo de seguridad (fixtures sintéticos)",
  );

  test("todos los eventos de etiqueta relanzan el job completo", () => {
    expect(workflow.on.pull_request.types).toEqual(
      expect.arrayContaining(["opened", "synchronize", "reopened", "labeled", "unlabeled"]),
    );
  });

  // Decisión del 5 de diciembre de 2026: no se omite el job por etiquetas.
  // GitHub contabiliza un job omitido como éxito frente a comprobaciones
  // obligatorias y eso debilitaría el futuro control de seguridad (Etapa 4.7).
  // Si alguien reintroduce un `if` de job o un `continue-on-error`, estas
  // pruebas fallan y obligan a discutirlo.
  test("el job no se omite por etiquetas ni silencia errores", () => {
    expect(workflow.jobs.seguridad.if).toBeUndefined();
    expect(workflow.jobs.seguridad["continue-on-error"]).toBeUndefined();
    for (const paso of pasos) {
      expect(paso["continue-on-error"]).toBeUndefined();
    }
  });

  test("solo el paso de revisión depende del tipo de evento", () => {
    const condicionales = pasos.filter((paso) => paso.if !== undefined);
    expect(condicionales).toHaveLength(1);
    expect(condicionales[0].name).toBe("Revisar cambios de la línea base");
  });

  test("la aprobación llega como variable de entorno desde la etiqueta del PR", () => {
    expect(pasoRevision).toBeDefined();
    expect(pasoRevision.if).toContain("github.event_name == 'pull_request'");
    expect(pasoRevision.env.LINEA_BASE_APROBADA).toContain("github.event.pull_request.labels");
    expect(pasoRevision.env.LINEA_BASE_APROBADA).toContain("linea-base-aprobada");
    expect(pasoRevision.env.LINEA_BASE_APROBADA).toContain("'1'");
  });

  test("la revisión compara con el punto de divergencia y usa el script del repositorio", () => {
    expect(pasoRevision.run).toContain("git merge-base HEAD origin/main");
    expect(pasoRevision.run).toContain("scripts/seguridad/revisar-linea-base.mjs");
  });

  test("las pruebas del mecanismo se ejecutan antes de la revisión, para que no dependan de la etiqueta", () => {
    expect(pasos.indexOf(pasoPruebas)).toBeLessThan(pasos.indexOf(pasoRevision));
  });

  test("el job conserva permisos de solo lectura y acciones fijadas por SHA", () => {
    expect(workflow.permissions).toEqual({ contents: "read" });
    for (const paso of pasos.filter((p) => p.uses)) {
      expect(paso.uses).toMatch(/@[0-9a-f]{40}$/);
    }
  });
});
