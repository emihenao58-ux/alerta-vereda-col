import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { interpretarLockfile } from "../lib/leer-lockfile.mjs";
import { construirSnapshot } from "../generar-snapshot.mjs";
import { verificarPublicable } from "../verificar-snapshot.mjs";

const RAIZ = join(import.meta.dir, "..", "..", "..");
const FIXTURES = join(import.meta.dir, "fixtures");
const WORKFLOW = join(RAIZ, ".github/workflows/dependencias.yml");

const SHA = "17fdb5d1c9a4b6e2f0c3d5a7b9e1f3a5c7d9e1f3";
const REF = "refs/heads/main";
const ID_TRABAJO = "1234-1";
const URL_TRABAJO = "https://github.com/ejemplo/repo/actions/runs/1234/attempts/1";

const leer = (nombre) => readFileSync(join(FIXTURES, nombre), "utf8");
const lock = interpretarLockfile(leer("lock-sintetico.lock"));
const lockLimpio = interpretarLockfile(leer("lock-limpio.lock"));

function snapshotDe(inventario = lockLimpio, extra = {}) {
  return construirSnapshot({
    inventario,
    sha: SHA,
    ref: REF,
    scanned: "2026-12-06T12:00:00.000Z",
    correlator: "alertavereda-bun-lock",
    idTrabajo: ID_TRABAJO,
    htmlUrl: URL_TRABAJO,
    ...extra,
  });
}

const verificar = (snapshot, extra = {}) =>
  verificarPublicable({ snapshot, inventario: lockLimpio, sha: SHA, ref: REF, ...extra });

describe("verificarPublicable", () => {
  test("acepta un snapshot completo y coherente", async () => {
    expect(verificar(snapshotDe())).toEqual([]);
  });

  test("rechaza un inventario incompleto aunque el snapshot sea estructuralmente válido", async () => {
    const inventario = structuredClone(lockLimpio);
    const [purl] = [...inventario.purls.keys()];
    inventario.purls.delete(purl);
    const problemas = verificarPublicable({
      snapshot: snapshotDe(),
      inventario,
      sha: SHA,
      ref: REF,
    });
    expect(problemas.some((p) => p.includes("inventario"))).toBe(true);
  });

  test("rechaza un snapshot con una dependencia inventada", async () => {
    const snapshot = snapshotDe();
    snapshot.manifests["bun.lock"].resolved["pkg:npm/intruso@1.0.0"] = {
      package_url: "pkg:npm/intruso@1.0.0",
    };
    expect(verificar(snapshot).some((p) => p.includes("no está en el inventario"))).toBe(true);
  });

  test("rechaza un snapshot de otro commit", async () => {
    const problemas = verificar(snapshotDe(), { sha: "a".repeat(40) });
    expect(problemas.some((p) => p.includes("procedencia"))).toBe(true);
  });

  test("rechaza una referencia distinta de main", async () => {
    const problemas = verificar(snapshotDe(lockLimpio, { ref: "refs/heads/otra-rama" }));
    expect(problemas.some((p) => p.includes("procedencia"))).toBe(true);
  });

  test("rechaza manifiestos ajenos a bun.lock", async () => {
    const snapshot = snapshotDe();
    snapshot.manifests["package-lock.json"] = snapshot.manifests["bun.lock"];
    expect(verificar(snapshot).some((p) => p.includes("manifiestos"))).toBe(true);
  });

  test("rechaza un lockfile con entradas no interpretables", async () => {
    const problemas = verificarPublicable({
      snapshot: snapshotDe(lock),
      inventario: lock,
      sha: SHA,
      ref: REF,
    });
    expect(problemas.some((p) => p.includes("no interpretables"))).toBe(true);
  });

  test("rechaza un recuento de dependencias que no cuadra con el inventario", async () => {
    const snapshot = snapshotDe();
    const purl = Object.keys(snapshot.manifests["bun.lock"].resolved)[0];
    delete snapshot.manifests["bun.lock"].resolved[purl];
    expect(verificar(snapshot).some((p) => p.includes("dependencias"))).toBe(true);
  });
});

describe("estructura del workflow dependencias.yml", () => {
  const workflow = Bun.YAML.parse(readFileSync(WORKFLOW, "utf8"));
  const generar = workflow.jobs.generar;
  const publicar = workflow.jobs.publicar;
  const texto = readFileSync(WORKFLOW, "utf8");

  test("se dispara a mano, al cambiar el inventario en main y por respaldo semanal", () => {
    expect(Object.keys(workflow.on)).toEqual(["workflow_dispatch", "push", "schedule"]);
  });

  test("el envío automático se limita a push a main y nunca a etiquetas", () => {
    expect(workflow.on.push.branches).toEqual(["main"]);
    expect(workflow.on.push["branches-ignore"]).toBeUndefined();
    expect(workflow.on.push.tags).toBeUndefined();
    expect(workflow.on.push["tags-ignore"]).toBeUndefined();
  });

  test("las rutas del push son exactamente las entradas del inventario", () => {
    // Si cambia cualquiera de los cuatro archivos, el inventario puede cambiar.
    // package.json no entra: el generador solo lee bun.lock (ver la prueba
    // dinámica de independencia en snapshot.test.mjs).
    expect(workflow.on.push.paths).toEqual([
      "bun.lock",
      ".github/workflows/dependencias.yml",
      "scripts/seguridad/generar-snapshot.mjs",
      "scripts/seguridad/verificar-snapshot.mjs",
    ]);
  });

  test("no se dispara desde PR ni desde forks", () => {
    expect(workflow.on.pull_request).toBeUndefined();
    expect(workflow.on.pull_request_target).toBeUndefined();
    expect(texto).not.toContain("pull_request_target");
  });

  test("el respaldo semanal no coincide con la auditoría de seguridad", () => {
    const crons = workflow.on.schedule.map((entrada) => entrada.cron);
    expect(crons).toHaveLength(1);
    // Formato de cron de GitHub: minuto hora día-del-mes mes día-de-la-semana.
    expect(crons[0]).toMatch(/^\d{1,2} \d{1,2} \* \* [0-7]$/);
    const seguridad = Bun.YAML.parse(
      readFileSync(join(RAIZ, ".github/workflows/security.yml"), "utf8"),
    );
    const otras = (seguridad.on.schedule ?? []).map((entrada) => entrada.cron);
    expect(otras.length).toBeGreaterThan(0);
    expect(otras).not.toContain(crons[0]);
  });

  test("los tres disparadores pasan por el control de main antes de nada", () => {
    const control = generar.steps[0];
    expect(control.name).toBe("Comprobar que la ejecución es de main");
    for (const evento of ["workflow_dispatch", "push", "schedule"])
      expect(control.run).toContain(evento);
    expect(control.run).toContain("GITHUB_EVENT_NAME");
    expect(publicar.if).toContain("github.ref == 'refs/heads/main'");
  });

  test("la generación empieza comprobando que la ejecución es de main", async () => {
    expect(generar.steps[0].name).toBe("Comprobar que la ejecución es de main");
    expect(generar.steps[0].run).toContain("refs/heads/main");
    expect(generar.steps[0].run).toContain("GITHUB_REF");
  });

  test("separa los permisos entre generación y publicación", async () => {
    expect(workflow.permissions).toEqual({ contents: "read" });
    expect(generar.permissions).toEqual({ contents: "read" });
    // Solo contents: write. La descarga del artefacto de la misma ejecución usa
    // el token de runtime del runner, no el GITHUB_TOKEN.
    expect(publicar.permissions).toEqual({ contents: "write" });
  });

  test("el job de publicación no depende de PR y solo corre desde main", async () => {
    expect(publicar.if).toContain("github.ref == 'refs/heads/main'");
    expect(publicar.needs).toBe("generar");
    expect(texto).not.toContain("pull_request_target");
  });

  test("todas las acciones están fijadas por SHA completo", async () => {
    const usos = [];
    for (const job of Object.values(workflow.jobs)) {
      for (const paso of job.steps ?? []) if (paso.uses) usos.push(paso.uses);
    }
    expect(usos.length).toBeGreaterThan(0);
    for (const uso of usos) expect(uso).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
  });

  test("solo usa acciones permitidas por la política del repositorio", async () => {
    const permitidas = new Set([
      "actions/checkout",
      "actions/upload-artifact",
      "actions/download-artifact",
      "oven-sh/setup-bun",
    ]);
    for (const job of Object.values(workflow.jobs)) {
      for (const paso of job.steps ?? []) {
        if (paso.uses) expect(permitidas.has(paso.uses.split("@")[0])).toBe(true);
      }
    }
  });

  test("las acciones de artefactos son de los repositorios oficiales autorizados", async () => {
    const oficiales = new Set(["actions/upload-artifact", "actions/download-artifact"]);
    const usos = [];
    for (const job of Object.values(workflow.jobs)) {
      for (const paso of job.steps ?? []) if (paso.uses) usos.push(paso.uses);
    }
    for (const uso of usos) {
      const [repositorio, sha] = uso.split("@");
      if (!oficiales.has(repositorio)) continue;
      expect(sha).toMatch(/^[0-9a-f]{40}$/);
    }
    // Las dos están presentes, cada una una sola vez.
    const repos = usos.map((uso) => uso.split("@")[0]);
    for (const oficial of oficiales) {
      expect(repos.filter((r) => r === oficial)).toHaveLength(1);
    }
  });

  test("cada acción de artefactos está en el job que le corresponde", async () => {
    const usosDe = (job) => (job.steps ?? []).filter((paso) => paso.uses).map((p) => p.uses);
    expect(usosDe(generar).some((u) => u.startsWith("actions/upload-artifact@"))).toBe(true);
    expect(usosDe(generar).some((u) => u.startsWith("actions/download-artifact@"))).toBe(false);
    expect(usosDe(publicar).some((u) => u.startsWith("actions/download-artifact@"))).toBe(true);
    expect(usosDe(publicar).some((u) => u.startsWith("actions/upload-artifact@"))).toBe(false);
  });

  test("la descarga se limita a la ejecución y el repositorio actuales", async () => {
    const descarga = publicar.steps.find((paso) =>
      paso.uses?.startsWith("actions/download-artifact"),
    );
    expect(descarga.with).toEqual({
      name: "dependencias-snapshot",
      path: "${{ runner.temp }}/dependencias",
      "digest-mismatch": "error",
    });
    for (const prohibido of ["run-id", "repository", "github-token"]) {
      expect(descarga.with[prohibido]).toBeUndefined();
    }
    // La validación estricta de digest se fija explícitamente, sin depender del
    // valor por defecto de versiones futuras.
    expect(descarga.with["digest-mismatch"]).toBe("error");
    expect(descarga.with["skip-decompress"]).toBeUndefined();
  });

  test("la subida conserva el artefacto comprimido convencional", async () => {
    const subida = generar.steps.find((paso) => paso.uses?.startsWith("actions/upload-artifact"));
    expect(subida.with.name).toBe("dependencias-snapshot");
    // Sin archive: false ni compression-level: se usa el ZIP por defecto.
    expect(subida.with.archive).toBeUndefined();
    expect(subida.with["compression-level"]).toBeUndefined();
    expect(subida.with.overwrite).toBe(true);
  });

  test("el reintento parcial se comprueba antes de la integridad", async () => {
    const nombres = publicar.steps.map((paso) => paso.name);
    expect(nombres.indexOf("Rechazar un reintento parcial")).toBeGreaterThan(
      nombres.indexOf("Descargar el snapshot validado"),
    );
    expect(nombres.indexOf("Rechazar un reintento parcial")).toBeLessThan(
      nombres.indexOf("Comprobar integridad y procedencia del snapshot"),
    );
  });

  test("la huella viaja como salida del job, fuera del artefacto", async () => {
    expect(generar.outputs).toEqual({ huella: "${{ steps.verificar.outputs.huella }}" });
    const verificacion = generar.steps.find((paso) => paso.id === "verificar");
    expect(verificacion.name).toBe("Verificar el snapshot contra el inventario");
    expect(verificacion.run).toContain('>> "$GITHUB_OUTPUT"');
    const integridad = publicar.steps.find(
      (paso) => paso.name === "Comprobar integridad y procedencia del snapshot",
    );
    expect(integridad.env.HUELLA_ESPERADA).toBe("${{ needs.generar.outputs.huella }}");
  });

  test("el job privilegiado no hace checkout ni ejecuta código del repositorio", async () => {
    expect(publicar.steps.some((paso) => paso.uses?.startsWith("actions/checkout"))).toBe(false);
    for (const paso of publicar.steps) {
      expect(paso.run ?? "").not.toContain("bun ");
    }
    expect(generar.steps.some((paso) => paso.uses?.startsWith("actions/checkout"))).toBe(true);
  });

  test("no instala dependencias en ningún job", async () => {
    for (const job of Object.values(workflow.jobs)) {
      for (const paso of job.steps ?? []) expect(paso.run ?? "").not.toContain("bun install");
    }
  });

  test("el artefacto se transfiere con retención de un día", async () => {
    const subida = generar.steps.find((paso) => paso.uses?.startsWith("actions/upload-artifact"));
    expect(subida.with["retention-days"]).toBe(1);
    expect(subida.with["if-no-files-found"]).toBe("error");
  });

  test("la concurrencia no cancela una publicación en curso", async () => {
    expect(workflow.concurrency.group).toContain("dependencias-");
    expect(workflow.concurrency["cancel-in-progress"]).toBe(false);
  });

  test("GH_TOKEN solo se declara explícitamente en los pasos que hablan con la API", async () => {
    const conToken = publicar.steps.filter((paso) => paso.env?.GH_TOKEN);
    expect(conToken.map((paso) => paso.name)).toEqual([
      "Comprobar que main no ha avanzado",
      "Enviar el snapshot a la Dependency Submission API",
    ]);
    for (const job of Object.values(workflow.jobs)) {
      for (const paso of job.steps ?? []) {
        if (paso.uses) expect(paso.with?.token).toBeUndefined();
      }
    }
  });
});

// --- Ejecución real del bash que corre en el runner -------------------------

const workflow = Bun.YAML.parse(readFileSync(WORKFLOW, "utf8"));
const pasoPublicar = (nombre) => workflow.jobs.publicar.steps.find((p) => p.name === nombre);
const dir = mkdtempSync(join(tmpdir(), "publicacion-"));

const resumen = join(dir, "resumen.md");
const snapshot = snapshotDe();
const archivoSnapshot = join(dir, "snapshot.json");
writeFileSync(archivoSnapshot, `${JSON.stringify(snapshot, null, 2)}\n`);
const huella = createHash("sha256").update(readFileSync(archivoSnapshot)).digest("hex");
const archivoHuella = join(dir, "snapshot.sha256");
writeFileSync(archivoHuella, `${huella}\n`);

async function ejecutar(nombre, entorno) {
  const paso = pasoPublicar(nombre);
  const resultado = Bun.spawn({
    cmd: ["bash", "-c", paso.run],
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      GITHUB_SHA: SHA,
      GITHUB_REPOSITORY: "emihenao58-ux/alerta-vereda-col",
      GITHUB_STEP_SUMMARY: resumen,
      SNAPSHOT: archivoSnapshot,
      HUELLA_ARCHIVO: archivoHuella,
      HUELLA_ESPERADA: huella,
      ID_TRABAJO,
      URL_TRABAJO,
      GH_TOKEN: "token-de-prueba",
      ...entorno,
    },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [salida, error] = await Promise.all([
    new Response(resultado.stdout).text(),
    new Response(resultado.stderr).text(),
  ]);
  return { codigo: await resultado.exited, salida: `${salida}${error}` };
}

// Escribe una variante del snapshot con su archivo de huella coherente, para que
// el rechazo provenga de la comprobación que se quiere probar y no de la huella.
function variante(nombre, cambio) {
  const copia = snapshotDe();
  cambio(copia);
  const ruta = join(dir, `${nombre}.json`);
  writeFileSync(ruta, `${JSON.stringify(copia, null, 2)}\n`);
  const h = createHash("sha256").update(readFileSync(ruta)).digest("hex");
  const rutaHuella = join(dir, `${nombre}.sha256`);
  writeFileSync(rutaHuella, `${h}\n`);
  return { SNAPSHOT: ruta, HUELLA_ARCHIVO: rutaHuella, HUELLA_ESPERADA: h };
}

describe("control de rama del job de generación", () => {
  const PASO = workflow.jobs.generar.steps[0];
  const correr = (ref, evento = "push") =>
    Bun.spawnSync({
      cmd: ["bash", "-c", PASO.run],
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        GITHUB_REF: ref,
        GITHUB_EVENT_NAME: evento,
      },
      stdout: "pipe",
      stderr: "pipe",
    });

  test("acepta main con los tres disparadores autorizados", () => {
    for (const evento of ["workflow_dispatch", "push", "schedule"]) {
      expect({ evento, codigo: correr("refs/heads/main", evento).exitCode }).toEqual({
        evento,
        codigo: 0,
      });
    }
  });

  test("rechaza cualquier otra rama", () => {
    for (const ref of [
      "refs/heads/otra",
      "refs/heads/feat/dependency-submission",
      "refs/tags/v1",
    ]) {
      const resultado = correr(ref);
      expect(resultado.exitCode).toBe(1);
      expect(resultado.stdout.toString()).toContain("solo se autoriza desde main");
    }
  });

  test("rechaza un evento no autorizado aunque sea de main", () => {
    for (const evento of ["pull_request", "issues", ""]) {
      const resultado = correr("refs/heads/main", evento);
      expect(resultado.exitCode).toBe(1);
      expect(resultado.stdout.toString()).toContain("Evento no autorizado");
    }
  });

  // La validación usa el valor original: limpiar antes de comparar convertiría
  // «push!» en «push» y lo aceptaría. Solo se limpia lo que se imprime.
  test("rechaza variantes de un evento válido que la limpieza haría pasar", () => {
    for (const evento of [
      "push!",
      "PUSH",
      "Push",
      "push ",
      " push",
      "push\n",
      "push2",
      "workflow_dispatch!",
      "schedule!",
    ]) {
      const resultado = correr("refs/heads/main", evento);
      expect({ evento, codigo: resultado.exitCode }).toEqual({ evento, codigo: 1 });
      expect(resultado.stdout.toString()).toContain("Evento no autorizado");
    }
  });

  test("un evento inesperado no puede inyectar comandos en el mensaje", () => {
    const resultado = correr("refs/heads/main", "push::error::falso");
    expect(resultado.exitCode).toBe(1);
    expect(resultado.stdout.toString()).not.toContain("::error::falso");
  });
});

describe("rechazo de reintentos parciales", () => {
  const PASO = "Rechazar un reintento parcial";

  test("acepta el snapshot del intento actual", async () => {
    const { codigo, salida } = await ejecutar(PASO, {});
    expect(codigo).toBe(0);
    expect(salida).toBe("");
  });

  test("rechaza un snapshot generado en un intento anterior", async () => {
    // Un reintento solo del job privilegiado incrementa run_attempt y conserva
    // el artefacto y la salida del job de generación anterior.
    const { codigo, salida } = await ejecutar(PASO, { ID_TRABAJO: "1234-2" });
    expect(codigo).toBe(1);
    expect(salida).toContain("Reintento parcial");
    expect(salida).toContain("ejecución completa nueva desde main");
  });

  test("rechaza un snapshot ilegible sin inventarse un intento", async () => {
    const roto = join(dir, "roto.json");
    writeFileSync(roto, "no es json");
    const { codigo, salida } = await ejecutar(PASO, { SNAPSHOT: roto });
    expect(codigo).toBe(1);
    expect(salida).toContain("No se pudo leer job.id");
  });
});

describe("paso de integridad del job privilegiado", () => {
  const PASO = "Comprobar integridad y procedencia del snapshot";

  test("acepta el snapshot íntegro", async () => {
    const { codigo } = await ejecutar(PASO, {});
    expect(codigo).toBe(0);
  });

  test("rechaza un archivo manipulado después de calcular la huella", async () => {
    const copia = join(dir, "manipulado.json");
    const alterado = JSON.parse(readFileSync(archivoSnapshot, "utf8"));
    alterado.manifests["bun.lock"].resolved["pkg:npm/intruso@1.0.0"] = {
      package_url: "pkg:npm/intruso@1.0.0",
    };
    writeFileSync(copia, JSON.stringify(alterado, null, 2));
    const { codigo, salida } = await ejecutar(PASO, { SNAPSHOT: copia });
    expect(codigo).toBe(1);
    expect(salida).toContain("huella");
  });

  test("rechaza una huella esperada que no viene del job de generación", async () => {
    const { codigo, salida } = await ejecutar(PASO, { HUELLA_ESPERADA: "" });
    expect(codigo).toBe(1);
    expect(salida).toContain("forma de SHA-256");
  });

  test("rechaza una huella esperada que no corresponde al archivo", async () => {
    const { codigo, salida } = await ejecutar(PASO, { HUELLA_ESPERADA: "d".repeat(64) });
    expect(codigo).toBe(1);
    expect(salida).toContain("no coincide con la que registró");
  });

  test("rechaza un artefacto sin el archivo de huella", async () => {
    const { codigo, salida } = await ejecutar(PASO, {
      HUELLA_ARCHIVO: join(dir, "no-existe.sha256"),
    });
    expect(codigo).toBe(1);
    expect(salida).toContain("no trae el archivo de huella");
  });

  test("rechaza un archivo de huella que no coincide con la salida del job", async () => {
    const otra = join(dir, "otra.sha256");
    writeFileSync(otra, `${"e".repeat(64)}\n`);
    const { codigo, salida } = await ejecutar(PASO, { HUELLA_ARCHIVO: otra });
    expect(codigo).toBe(1);
    expect(salida).toContain("El archivo de huella del artefacto no coincide");
  });

  test("rechaza un snapshot de otro commit", async () => {
    const { codigo, salida } = await ejecutar(PASO, { GITHUB_SHA: "b".repeat(40) });
    expect(codigo).toBe(1);
    expect(salida).toContain("condiciones de publicación");
  });

  test("rechaza un snapshot de otra ejecución", async () => {
    const entorno = variante("otra-ejecucion", (copia) => {
      copia.job.id = "9999-1";
    });
    const { codigo, salida } = await ejecutar(PASO, entorno);
    expect(codigo).toBe(1);
    expect(salida).toContain("condiciones de publicación");
  });

  test("rechaza un snapshot con la URL de otra ejecución", async () => {
    const entorno = variante("otra-url", (copia) => {
      copia.job.html_url = "https://github.com/ejemplo/repo/actions/runs/9999/attempts/1";
    });
    const { codigo } = await ejecutar(PASO, entorno);
    expect(codigo).toBe(1);
  });

  test("rechaza una referencia distinta de main", async () => {
    const entorno = variante("otra-rama", (copia) => {
      copia.ref = "refs/heads/otra";
    });
    const { codigo } = await ejecutar(PASO, entorno);
    expect(codigo).toBe(1);
  });

  test("rechaza un manifiesto cuyo nombre no coincide con su clave", async () => {
    const entorno = variante("manifiesto-renombrado", (copia) => {
      copia.manifests["bun.lock"].name = "package-lock.json";
    });
    const { codigo } = await ejecutar(PASO, entorno);
    expect(codigo).toBe(1);
  });
});

const FECHA = "2026-12-06T20:00:00Z";

describe("pasos de red con respuestas simuladas", () => {
  const PETICIONES = [];
  let respuesta = {
    estado: 201,
    cuerpo: {
      id: 42,
      result: "SUCCESS",
      message: "The snapshot was created successfully.",
      created_at: FECHA,
    },
  };
  let mainSha = SHA;

  const servidor = Bun.serve({
    port: 0,
    async fetch(peticion) {
      const url = new URL(peticion.url);
      const cuerpo = await peticion.text();
      PETICIONES.push({
        metodo: peticion.method,
        ruta: url.pathname,
        autorizacion: peticion.headers.get("authorization"),
        cuerpo,
      });
      if (url.pathname.endsWith("/git/ref/heads/main")) {
        if (mainSha === "error") return new Response("boom", { status: 500 });
        return Response.json({ ref: "refs/heads/main", object: { sha: mainSha } });
      }
      return new Response(JSON.stringify(respuesta.cuerpo), {
        status: respuesta.estado,
        headers: { "content-type": "application/json" },
      });
    },
  });
  const API = `http://127.0.0.1:${servidor.port}`;

  test("el envío con SUCCESS termina en éxito y envía el archivo sin transformar", async () => {
    respuesta = {
      estado: 201,
      cuerpo: {
        id: 42,
        result: "SUCCESS",
        message: "The snapshot was created successfully.",
        created_at: FECHA,
      },
    };
    const { codigo, salida } = await ejecutar("Enviar el snapshot a la Dependency Submission API", {
      GITHUB_API_URL: API,
    });
    expect(codigo).toBe(0);
    expect(salida).toContain("grafo actualizado");
    expect(salida).not.toContain("::warning::");
    const ultima = PETICIONES.at(-1);
    expect(ultima.metodo).toBe("POST");
    expect(ultima.ruta).toBe("/repos/emihenao58-ux/alerta-vereda-col/dependency-graph/snapshots");
    expect(ultima.cuerpo).toBe(readFileSync(archivoSnapshot, "utf8"));
    expect(ultima.cuerpo).not.toContain("token-de-prueba");
  });

  test("el envío con ACCEPTED no falla pero avisa de que el grafo no se actualizó", async () => {
    respuesta = {
      estado: 201,
      cuerpo: {
        id: 43,
        result: "ACCEPTED",
        message: "The snapshot was accepted.",
        created_at: FECHA,
      },
    };
    const { codigo, salida } = await ejecutar("Enviar el snapshot a la Dependency Submission API", {
      GITHUB_API_URL: API,
    });
    expect(codigo).toBe(0);
    expect(salida).toContain("::warning::");
    expect(salida).toContain("no actualizó el grafo");
    expect(salida).toContain("Aceptado no es lo mismo que incorporado");
    expect(readFileSync(resumen, "utf8")).toContain("| grafo | no actualizado |");
  });

  const fallos = [
    [403, { message: "Resource not accessible by integration" }, "permisos"],
    [422, { message: "Invalid snapshot" }, "inválido"],
    [429, { message: "rate limit" }, "Límite de solicitudes"],
    [500, { message: "server error" }, "no está disponible"],
    [418, { message: "teapot" }, "inesperada"],
  ];

  for (const [estado, cuerpo, esperado] of fallos) {
    test(`rechaza la respuesta ${estado}`, async () => {
      respuesta = { estado, cuerpo };
      const { codigo, salida } = await ejecutar(
        "Enviar el snapshot a la Dependency Submission API",
        {
          GITHUB_API_URL: API,
        },
      );
      expect(codigo).toBe(1);
      expect(salida.toLowerCase()).toContain(esperado.toLowerCase());
    });
  }

  test("rechaza un resultado INVALID aunque el código sea 201", async () => {
    respuesta = {
      estado: 201,
      cuerpo: {
        id: 44,
        result: "INVALID",
        message: "The snapshot was malformed.",
        created_at: FECHA,
      },
    };
    const { codigo, salida } = await ejecutar("Enviar el snapshot a la Dependency Submission API", {
      GITHUB_API_URL: API,
    });
    expect(codigo).toBe(1);
    expect(salida).toContain("inválido");
  });

  test("rechaza un resultado desconocido", async () => {
    respuesta = {
      estado: 201,
      cuerpo: { id: 45, result: "REJECTED", message: "nope", created_at: FECHA },
    };
    const { codigo, salida } = await ejecutar("Enviar el snapshot a la Dependency Submission API", {
      GITHUB_API_URL: API,
    });
    expect(codigo).toBe(1);
    expect(salida).toContain("Resultado desconocido");
  });

  test("rechaza un 201 sin campo result", async () => {
    respuesta = { estado: 201, cuerpo: { id: 46 } };
    const { codigo, salida } = await ejecutar("Enviar el snapshot a la Dependency Submission API", {
      GITHUB_API_URL: API,
    });
    expect(codigo).toBe(1);
    expect(salida).toContain("esquema documentado");
  });

  const cuerposInvalidos = [
    ["id textual", { id: "42", created_at: FECHA, result: "SUCCESS", message: "" }],
    ["id cero", { id: 0, created_at: FECHA, result: "SUCCESS", message: "" }],
    ["id negativo", { id: -3, created_at: FECHA, result: "SUCCESS", message: "" }],
    ["id decimal", { id: 4.5, created_at: FECHA, result: "SUCCESS", message: "" }],
    ["sin created_at", { id: 50, result: "SUCCESS", message: "" }],
    ["created_at vacío", { id: 50, created_at: "", result: "SUCCESS", message: "" }],
    ["result no textual", { id: 51, created_at: FECHA, result: 1, message: "" }],
    ["message no textual", { id: 52, created_at: FECHA, result: "SUCCESS", message: 42 }],
    ["sin message", { id: 53, created_at: FECHA, result: "ACCEPTED" }],
  ];

  for (const [caso, cuerpo] of cuerposInvalidos) {
    test(`rechaza un 201 con ${caso}`, async () => {
      respuesta = { estado: 201, cuerpo };
      const { codigo, salida } = await ejecutar(
        "Enviar el snapshot a la Dependency Submission API",
        {
          GITHUB_API_URL: API,
        },
      );
      expect(codigo).toBe(1);
      expect(salida).toContain("esquema documentado");
      expect(salida).not.toContain("grafo actualizado");
    });
  }

  test("un resultado desconocido se imprime saneado", async () => {
    respuesta = {
      estado: 201,
      cuerpo: { id: 54, created_at: FECHA, result: "OK\n::add-mask::x", message: "" },
    };
    const { codigo, salida } = await ejecutar("Enviar el snapshot a la Dependency Submission API", {
      GITHUB_API_URL: API,
    });
    expect(codigo).toBe(1);
    expect(salida).toContain("Resultado desconocido");
    expect(salida).not.toContain("::add-mask::");
  });

  const resultadosQueParecenValidos = [
    ["un NUL dentro de SUCCESS", "SUC\u0000CESS"],
    ["un carácter de borrado al final", "SUCCESS\u007f"],
    ["espacios alrededor", " SUCCESS"],
  ];

  for (const [caso, result] of resultadosQueParecenValidos) {
    test(`rechaza un result con ${caso}`, async () => {
      // Si la limpieza se aplicara antes de comparar, este valor se convertiría
      // en un SUCCESS válido. Debe rechazarse con el valor original.
      respuesta = { estado: 201, cuerpo: { id: 55, created_at: FECHA, result, message: "" } };
      const { codigo, salida } = await ejecutar(
        "Enviar el snapshot a la Dependency Submission API",
        {
          GITHUB_API_URL: API,
        },
      );
      expect(codigo).toBe(1);
      expect(salida).toContain("Resultado desconocido");
      expect(salida).not.toContain("grafo actualizado");
    });
  }

  test("un snapshot superado por otro más reciente queda como aviso, no como fallo", async () => {
    respuesta = {
      estado: 201,
      cuerpo: {
        id: 47,
        result: "ACCEPTED",
        message:
          "The snapshot was accepted, but it is superseded by a newer snapshot from the same detector and correlator.",
        created_at: FECHA,
      },
    };
    const { codigo, salida } = await ejecutar("Enviar el snapshot a la Dependency Submission API", {
      GITHUB_API_URL: API,
    });
    expect(codigo).toBe(0);
    expect(salida).toContain("::warning::");
    expect(salida).toContain("superseded");
  });

  test("un snapshot aceptado que no es de la rama por defecto queda como aviso", async () => {
    respuesta = {
      estado: 201,
      cuerpo: {
        id: 48,
        result: "ACCEPTED",
        message: "The snapshot was accepted, but it is not for the default branch.",
        created_at: FECHA,
      },
    };
    const { codigo, salida } = await ejecutar("Enviar el snapshot a la Dependency Submission API", {
      GITHUB_API_URL: API,
    });
    expect(codigo).toBe(0);
    expect(salida).toContain("default branch");
  });

  test("la respuesta de la API no puede inyectar comandos del runner", async () => {
    respuesta = {
      estado: 201,
      cuerpo: {
        id: 49,
        result: "ACCEPTED",
        message: "ok\n::add-mask::secreto\n::set-output name=x::y",
        created_at: FECHA,
      },
    };
    const { codigo, salida } = await ejecutar("Enviar el snapshot a la Dependency Submission API", {
      GITHUB_API_URL: API,
    });
    expect(codigo).toBe(0);
    expect(salida).not.toContain("::add-mask::");
    expect(salida).not.toContain("::set-output");
    expect(salida).toContain("add-mask");
    const tabla = readFileSync(resumen, "utf8");
    expect(tabla).not.toContain("::add-mask::");
    expect(tabla).not.toContain("::set-output");
    expect(tabla).toContain("add-mask");
  });

  test("rechaza una respuesta que no es JSON", async () => {
    respuesta = { estado: 201, cuerpo: "texto plano" };
    const { codigo } = await ejecutar("Enviar el snapshot a la Dependency Submission API", {
      GITHUB_API_URL: API,
    });
    expect(codigo).toBe(1);
  });

  test("falla sin respuesta de red, sin convertirla en éxito", async () => {
    const { codigo, salida } = await ejecutar("Enviar el snapshot a la Dependency Submission API", {
      GITHUB_API_URL: "http://127.0.0.1:1",
    });
    expect(codigo).toBe(1);
    expect(salida).toContain("No hubo respuesta");
  });

  test("el control de obsolescencia acepta main sin cambios", async () => {
    mainSha = SHA;
    const { codigo } = await ejecutar("Comprobar que main no ha avanzado", { GITHUB_API_URL: API });
    expect(codigo).toBe(0);
  });

  test("el control de obsolescencia descarta un snapshot de un commit antiguo", async () => {
    mainSha = "c".repeat(40);
    const { codigo, salida } = await ejecutar("Comprobar que main no ha avanzado", {
      GITHUB_API_URL: API,
    });
    expect(codigo).toBe(1);
    expect(salida).toContain("obsoleto");
  });

  const shasQueParecenValidos = [
    ["un salto de línea y un comando", `${SHA}\n::add-mask::x`],
    ["un NUL al final", `${SHA}\u0000`],
    ["un espacio al final", `${SHA} `],
  ];

  for (const [caso, sha] of shasQueParecenValidos) {
    test(`no acepta un SHA de main con ${caso}`, async () => {
      // Si se limpiara antes de comparar, este valor coincidiría con el SHA de
      // la ejecución y se publicaría sobre un main que no está confirmado.
      mainSha = sha;
      const { codigo, salida } = await ejecutar("Comprobar que main no ha avanzado", {
        GITHUB_API_URL: API,
      });
      expect(codigo).toBe(1);
      expect(salida).toContain("obsoleto");
      expect(salida).not.toContain("::add-mask::");
    });
  }

  test("el control de obsolescencia falla si no puede consultar main", async () => {
    mainSha = "error";
    const { codigo } = await ejecutar("Comprobar que main no ha avanzado", { GITHUB_API_URL: API });
    expect(codigo).toBe(1);
  });

  test("ninguna petición lleva el token en el cuerpo", async () => {
    for (const peticion of PETICIONES) expect(peticion.cuerpo).not.toContain("token-de-prueba");
    servidor.stop(true);
  });
});
