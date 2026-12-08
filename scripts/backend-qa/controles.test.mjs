/**
 * Pruebas de regresión de los controles del orquestador (Etapa 3.1).
 *
 * Cubren los defectos que la auditoría independiente reprodujo:
 *   A. falso positivo cuando la consulta de contenedores falla;
 *   B. acciones que no pasaban por la guardia y fallos de inspección tomados
 *      como validación correcta;
 *   C. estado final de Studio no comprobado;
 *   D. argumentos inválidos, incompletos o desconocidos.
 *
 * No abren conexiones ni arrancan contenedores: los casos de integración usan
 * un `docker` y un `supabase` simulados en un directorio temporal.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  analizarArgumentos,
  contenedoresDelLaboratorio,
  describirArgumento,
  entornoMinimo,
  estadoContenedores,
  evaluarDetencion,
} from "./laboratorio.mjs";
import { planificarRed, subredesEnUso } from "./red-laboratorio.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));

// --------------------------- A. parada verificada ---------------------------

test("A: consulta correcta con cero contenedores informa éxito", () => {
  const r = evaluarDetencion({
    antes: { ok: true, nombres: ["a", "b"] },
    restantes: { ok: true, nombres: [] },
    codigoCli: 0,
  });
  assert.equal(r.ok, true);
  assert.equal(r.codigo, 0);
});

test("A: consulta correcta con contenedores residuales es error", () => {
  const r = evaluarDetencion({
    antes: { ok: true, nombres: ["a"] },
    restantes: { ok: true, nombres: ["supabase_db_x"] },
    codigoCli: 0,
  });
  assert.equal(r.ok, false);
  assert.equal(r.codigo, 1);
  assert.match(r.mensaje, /supabase_db_x/);
});

test("A: consulta fallida antes de parar es error y no se interpreta como cero", () => {
  const r = evaluarDetencion({
    antes: { ok: false, nombres: [], motivo: "docker ps falló (código 1)" },
    restantes: { ok: true, nombres: [] },
    codigoCli: 0,
  });
  assert.equal(r.ok, false);
  assert.equal(r.codigo, 1);
  assert.match(r.mensaje, /antes de parar/);
});

test("A: consulta fallida después de parar es error aunque no haya nombres", () => {
  const r = evaluarDetencion({
    antes: { ok: true, nombres: ["a"] },
    restantes: { ok: false, nombres: [], motivo: "docker ps falló (código 1)" },
    codigoCli: 0,
  });
  assert.equal(r.ok, false);
  assert.equal(r.codigo, 1);
  assert.match(r.mensaje, /no se pudo verificar la parada/);
});

test("A: si la CLI falla aunque no queden contenedores, no se informa éxito", () => {
  const r = evaluarDetencion({
    antes: { ok: true, nombres: ["a"] },
    restantes: { ok: true, nombres: [] },
    codigoCli: 3,
  });
  assert.equal(r.ok, false);
  assert.equal(r.codigo, 3);
});

test("A: contenedoresDelLaboratorio propaga el fallo de docker ps", () => {
  const r = contenedoresDelLaboratorio({
    ejecutar: () => ({
      ok: false,
      status: 1,
      stdout: "",
      stderr: "Cannot connect to the Docker daemon",
    }),
  });
  assert.equal(r.ok, false);
  assert.deepEqual(r.nombres, []);
  assert.match(r.motivo, /Docker daemon/);
});

test("A: contenedoresDelLaboratorio une red y etiqueta cuando las consultas funcionan", () => {
  const llamadas = [];
  const r = contenedoresDelLaboratorio({
    ref: "ficticia",
    ejecutar: (programa, args) => {
      llamadas.push(args.join(" "));
      return {
        ok: true,
        status: 0,
        stdout: args.includes("label=com.supabase.cli.project=ficticia")
          ? "supabase_db_ficticia"
          : "supabase_db_ficticia",
        stderr: "",
      };
    },
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.nombres, ["supabase_db_ficticia"]);
  assert.equal(llamadas.length, 2, "debe consultar por red y por etiqueta");
});

test("A: integración — con Docker caído, detener devuelve error y no éxito", () => {
  const entorno = simuladores({ dockerPs: "falla" });
  try {
    const r = ejecutarLaboratorio(["detener"], entorno);
    assert.equal(r.status, 1, `salida: ${r.stdout}${r.stderr}`);
    assert.match(`${r.stdout}${r.stderr}`, /no se pudo (comprobar|verificar)/);
  } finally {
    rmSync(entorno.dir, { recursive: true, force: true });
  }
});

// ------------------------ B. guardia en toda acción -------------------------

test("B: todas las acciones que tocan Docker o Supabase ejecutan la guardia", () => {
  const acciones = [
    ["red"],
    ["estado"],
    ["publicacion"],
    ["pruebas"],
    ["lint"],
    ["reiniciar"],
    ["detener"],
    ["estudio", "encender"],
    ["arrancar"],
  ];
  for (const accion of acciones) {
    const r = spawnSync(process.execPath, [join(AQUI, "laboratorio.mjs"), ...accion], {
      encoding: "utf8",
      env: {
        ...entornoMinimo({ PATH: process.env.PATH, HOME: process.env.HOME }),
        SUPABASE_ACCESS_TOKEN: "ficticio",
      },
    });
    assert.equal(r.status, 1, `"${accion.join(" ")}" debería abortar por la variable sensible`);
    assert.match(r.stderr, /SUPABASE_ACCESS_TOKEN/);
    assert.equal(`${r.stdout}${r.stderr}`.includes("ficticio\n"), false);
  }
});

test("B: un fallo al inspeccionar la red no se toma como «no existe»", () => {
  const plan = planificarRed({
    inspeccionar: () => ({ existe: false, error: "Cannot connect to the Docker daemon" }),
    enUso: ["172.17.0.0/16"],
  });
  assert.equal(plan.accion, "abortar");
  assert.match(plan.motivo, /no se pudo comprobar/);
});

test("B: subredesEnUso informa el fallo de Docker en lugar de devolver una lista vacía", () => {
  const r = subredesEnUso({}, () => ({
    ok: false,
    status: 1,
    stdout: "",
    stderr: "daemon no disponible",
  }));
  assert.equal(r.ok, false);
  assert.deepEqual(r.subredes, []);
  assert.match(r.motivo, /daemon no disponible/);
});

test("B: subredesEnUso informa el fallo al inspeccionar una red concreta", () => {
  let n = 0;
  const r = subredesEnUso({}, (programa, args) => {
    if (args[0] === "network" && args[1] === "ls")
      return { ok: true, status: 0, stdout: "abc", stderr: "" };
    n += 1;
    return { ok: false, status: 1, stdout: "", stderr: "permiso denegado" };
  });
  assert.equal(r.ok, false);
  assert.equal(n, 1);
  assert.match(r.motivo, /permiso denegado/);
});

// --------------------------- C. estado de Studio ----------------------------

test("C: estadoContenedores distingue en marcha, detenido e inexistente", () => {
  const estados = {
    supabase_studio_x: "true",
    supabase_pg_meta_x: "false",
  };
  const r = estadoContenedores(
    ["supabase_studio_x", "supabase_pg_meta_x", "supabase_otro_x"],
    {},
    (p, args) => {
      const nombre = args[args.length - 1];
      if (nombre in estados) return { ok: true, status: 0, stdout: estados[nombre], stderr: "" };
      return { ok: false, status: 1, stdout: "", stderr: `Error: No such object: ${nombre}` };
    },
  );
  assert.equal(r.ok, true);
  assert.deepEqual(r.corriendo, ["supabase_studio_x"]);
  assert.deepEqual(r.detenidos, ["supabase_pg_meta_x"]);
  assert.deepEqual(r.inexistentes, ["supabase_otro_x"]);
});

test("C: un error de inspección de Studio no cuenta como «detenido»", () => {
  const r = estadoContenedores(["supabase_studio_x"], {}, () => ({
    ok: false,
    status: 1,
    stdout: "",
    stderr: "Cannot connect to the Docker daemon",
  }));
  assert.equal(r.ok, false);
  assert.deepEqual(r.corriendo, []);
  assert.match(r.motivo, /no se pudo inspeccionar/);
});

// ----------------------- D. argumentos de la línea de órdenes ---------------

test("D: --url sin valor produce un error claro", () => {
  const r = analizarArgumentos("verificar", ["--url"]);
  assert.equal(r.ok, false);
  assert.match(r.motivo, /necesita un valor/);
});

test("D: --url seguido de otra opción también es un error", () => {
  const r = analizarArgumentos("verificar", ["--url", "--con-estudio"]);
  assert.equal(r.ok, false);
  assert.match(r.motivo, /necesita un valor/);
});

test("D: una opción desconocida produce un error", () => {
  const r = analizarArgumentos("detener", ["--forzar"]);
  assert.equal(r.ok, false);
  assert.match(r.motivo, /no admitida|no reconocido/);
});

test("D: una opción válida en otra acción no se acepta aquí", () => {
  const r = analizarArgumentos("pruebas", ["--con-estudio"]);
  assert.equal(r.ok, false);
  assert.match(r.motivo, /no admitida para "pruebas"/);
});

test("D: un argumento suelto produce un error", () => {
  const r = analizarArgumentos("arrancar", ["encender"]);
  assert.equal(r.ok, false);
  assert.match(r.motivo, /no reconocido/);
});

test("D: las subacciones de estudio se validan", () => {
  assert.equal(analizarArgumentos("estudio", ["encender"]).ok, true);
  assert.equal(analizarArgumentos("estudio", ["apagar"]).ok, true);
  assert.equal(analizarArgumentos("estudio", []).ok, false);
  assert.equal(analizarArgumentos("estudio", ["reiniciar"]).ok, false);
  assert.equal(analizarArgumentos("estudio", ["encender", "apagar"]).ok, false);
});

test("D: los argumentos válidos se aceptan", () => {
  const v = analizarArgumentos("verificar", [
    "--url",
    "postgresql://postgres:postgres@127.0.0.1:54332/postgres",
  ]);
  assert.equal(v.ok, true);
  assert.equal(v.destinos.length, 1);
  const a = analizarArgumentos("arrancar", ["--con-estudio"]);
  assert.equal(a.ok, true);
  assert.equal(a.banderas.has("--con-estudio"), true);
});

test("D: los mensajes de error no exponen credenciales", () => {
  const destino = "postgresql://usuario:claveficticia@127.0.0.1:54332/postgres";
  const r = analizarArgumentos("pruebas", ["--url", destino]);
  assert.equal(r.ok, false);
  assert.equal(r.motivo.includes("claveficticia"), false);
  assert.equal(describirArgumento(destino).includes("claveficticia"), false);
});

test("D: integración — argumentos inválidos terminan con código 2 antes de tocar nada", () => {
  const entorno = simuladores({ dockerPs: "vacio" });
  try {
    for (const args of [["verificar", "--url"], ["detener", "--forzar"], ["estudio"]]) {
      const r = ejecutarLaboratorio(args, entorno);
      assert.equal(r.status, 2, `"${args.join(" ")}" debería terminar con 2`);
      assert.match(r.stderr, /No se ejecuta ninguna operación/);
      assert.equal(`${r.stdout}${r.stderr}`.includes("claveficticia"), false);
    }
  } finally {
    rmSync(entorno.dir, { recursive: true, force: true });
  }
});

// ------------------------------ simuladores ---------------------------------

/**
 * Crea un directorio temporal con un `docker` y un `supabase` simulados, para
 * probar el programa sin tocar el motor real.
 * @param {{dockerPs: "falla"|"vacio"}} opciones
 */
function simuladores({ dockerPs }) {
  const dir = mkdtempSync(join(tmpdir(), "lab-sim-"));
  const bin = join(dir, "bin");
  mkdirSync(bin);

  writeFileSync(
    join(bin, "docker"),
    `#!/usr/bin/env bash
case "$1" in
  context) echo default ;;
  ps) ${dockerPs === "falla" ? 'echo "Cannot connect to the Docker daemon" >&2; exit 1' : "exit 0"} ;;
  network) if [ "$2" = "inspect" ]; then echo "no such network" >&2; exit 1; fi; exit 0 ;;
  inspect) echo "false"; exit 0 ;;
  *) exit 0 ;;
esac
`,
  );
  writeFileSync(join(bin, "supabase"), "#!/usr/bin/env bash\nexit 0\n");
  chmodSync(join(bin, "docker"), 0o755);
  chmodSync(join(bin, "supabase"), 0o755);

  return {
    dir,
    env: {
      ...entornoMinimo({ PATH: `${bin}:${process.env.PATH}`, HOME: process.env.HOME }),
      SUPABASE_BIN: join(bin, "supabase"),
    },
  };
}

function ejecutarLaboratorio(args, entorno) {
  return spawnSync(process.execPath, [join(AQUI, "laboratorio.mjs"), ...args], {
    encoding: "utf8",
    env: entorno.env,
    cwd: join(AQUI, "..", ".."),
  });
}
