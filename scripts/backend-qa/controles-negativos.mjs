#!/usr/bin/env node
/**
 * Controles negativos del laboratorio QA.
 *
 * Demuestra que las herramientas detectan fallos reales y que no producen
 * falsos verdes. Para cada control se conoce el resultado esperado: si la
 * herramienta no se comporta como debería, el script falla.
 *
 *   pgTAP     · suite deliberadamente incorrecta → FAIL y código ≠ 0
 *             · suite vacía → se detecta como ejecución sin pruebas efectivas
 *   DB Lint   · defecto real introducido y retirado → hallazgo, modo consultivo
 *               con código 0 y modo bloqueante con código ≠ 0
 *   node:test · Docker y Supabase simulados que fallan → el orquestador no
 *               informa éxito
 *   API       · una comprobación forzada a fallar → la suite devuelve código 1
 *
 * Los defectos deliberados nunca tocan las migraciones: el de lint se crea y se
 * borra en la base de datos en marcha, y el de pgTAP vive en tests-negativos/.
 * El de la API tampoco existe como defecto permanente: el propio script tiene
 * un modo `--control-negativo` que añade la comprobación fallida al final y
 * después de limpiar filas y usuarios.
 *
 * Uso: node scripts/backend-qa/controles-negativos.mjs
 */

import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, chmodSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = resolve(fileURLToPath(import.meta.url), "..");
const LAB = resolve(AQUI, "lab");
const RED = "alertavereda-lab-qa-net";
const FUNCION_DEFECTUOSA = "lab_defecto_temporal";

const resultados = [];

/**
 * Ejecuta la CLI de Supabase sobre el laboratorio.
 * @param {string[]} args
 * @returns {{ok: boolean, status: number, salida: string}}
 */
function supabase(args) {
  const r = spawnSync("supabase", ["--workdir", LAB, ...args], {
    encoding: "utf8",
    timeout: 180_000,
  });
  return {
    ok: r.status === 0,
    status: r.status ?? -1,
    salida: `${r.stdout ?? ""}${r.stderr ?? ""}`,
  };
}

/** Ejecuta SQL en el contenedor de base de datos del laboratorio. */
function psql(sql) {
  const r = spawnSync(
    "docker",
    [
      "exec",
      "supabase_db_alertavereda-lab-qa",
      "psql",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      sql,
    ],
    { encoding: "utf8", timeout: 60_000 },
  );
  return { ok: r.status === 0, salida: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}

function control(nombre, correcto, detalle) {
  resultados.push({ nombre, correcto, detalle });
  console.log(`${correcto ? "OK  " : "FALLO"} ${nombre}${detalle ? ` — ${detalle}` : ""}`);
}

// ------------------------- 1. pgTAP: suite incorrecta ------------------------

function controlPgtap() {
  console.log("\n== pgTAP · suite deliberadamente incorrecta");
  const r = supabase([
    "test",
    "db",
    resolve(LAB, "supabase", "tests-negativos"),
    "--network-id",
    RED,
  ]);
  const falla = /Failed test|Result: FAIL/.test(r.salida);
  control(
    "pgTAP informa FAIL y devuelve código distinto de cero",
    !r.ok && falla,
    `código ${r.status}${falla ? ", informe FAIL presente" : ", SIN informe de fallo"}`,
  );
  // pg_prove solo imprime las pruebas fallidas; el informe debe señalar
  // exactamente la número 2 y ninguna otra.
  const fallidas = [...r.salida.matchAll(/Failed test (\d+)/g)].map((m) => Number(m[1]));
  const soloLaEsperada = fallidas.length > 0 && fallidas.every((n) => n === 2);
  control(
    "solo falla la comprobación deliberadamente incorrecta",
    soloLaEsperada,
    fallidas.length
      ? `fallidas: ${[...new Set(fallidas)].join(", ")}`
      : "no se identificó ninguna prueba fallida",
  );
}

// --------------------------- 2. pgTAP: suite vacía ---------------------------

function controlSuiteVacia() {
  console.log("\n== pgTAP · suite vacía");
  const dir = mkdtempSync(join(tmpdir(), "lab-vacia-"));
  try {
    writeFileSync(join(dir, "LEEME.md"), "Sin archivos .sql a propósito.\n");
    const r = supabase(["test", "db", dir, "--network-id", RED]);
    const sinPruebas = /No subtests run|Files=0|Tests=0/i.test(r.salida);
    // Lo correcto es que la herramienta NO informe éxito con cero pruebas.
    control(
      "una suite vacía no produce un falso éxito",
      !r.ok || sinPruebas,
      `código ${r.status}${sinPruebas ? ", se detecta que no se ejecutó ninguna prueba" : ", no se detecta la ausencia de pruebas"}`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// ------------------------------ 3. DB Lint -----------------------------------

function controlLint() {
  console.log("\n== DB Lint · defecto real introducido y retirado");

  const creacion = psql(
    `create or replace function public.${FUNCION_DEFECTUOSA}() returns int language plpgsql as $$
     declare
       v_sin_usar int;
     begin
       return 1;
     end;
     $$;`,
  );
  control(
    "se crea la función defectuosa temporal",
    creacion.ok,
    creacion.ok ? "" : creacion.salida.trim(),
  );

  try {
    const consultivo = supabase([
      "db",
      "lint",
      "--fail-on",
      "none",
      "--level",
      "warning",
      "--schema",
      "public",
    ]);
    const informa = new RegExp(FUNCION_DEFECTUOSA).test(consultivo.salida);
    control(
      "el lint consultivo informa el hallazgo y no bloquea",
      consultivo.ok && informa,
      `código ${consultivo.status}${informa ? ", hallazgo presente" : ", sin hallazgo"}`,
    );

    const bloqueante = supabase([
      "db",
      "lint",
      "--fail-on",
      "warning",
      "--level",
      "warning",
      "--schema",
      "public",
    ]);
    control(
      "el lint bloqueante devuelve código distinto de cero",
      !bloqueante.ok,
      `código ${bloqueante.status}`,
    );
  } finally {
    const retirada = psql(`drop function if exists public.${FUNCION_DEFECTUOSA}();`);
    control("se retira la función defectuosa", retirada.ok);
  }

  const resto = psql(
    `select count(*) from pg_proc where proname = '${FUNCION_DEFECTUOSA}' and pronamespace = 'public'::regnamespace;`,
  );
  control(
    "no queda ningún defecto en la base de datos",
    resto.ok && /^\s*0\s*$/m.test(resto.salida),
    resto.salida.trim(),
  );
}

// --------------------- 4. node:test con CLI simuladas -----------------------

function simuladores() {
  const dir = mkdtempSync(join(tmpdir(), "lab-neg-"));
  const bin = join(dir, "bin");
  mkdirSync(bin);

  const escribir = (nombre, contenido) => {
    writeFileSync(join(bin, nombre), contenido);
    chmodSync(join(bin, nombre), 0o755);
  };

  escribir(
    "docker",
    `#!/usr/bin/env bash
case "$1" in
  context) echo default ;;
  ps) exit 0 ;;
  network) exit 0 ;;
  inspect) echo "false"; exit 0 ;;
  *) exit 0 ;;
esac
`,
  );
  escribir(
    "supabase-falla-start",
    "#!/usr/bin/env bash\necho 'fallo simulado de arranque' >&2\nexit 1\n",
  );
  escribir(
    "supabase-falla-pruebas",
    "#!/usr/bin/env bash\necho 'fallo simulado de pruebas' >&2\nexit 1\n",
  );

  return { dir, bin };
}

function ejecutarLaboratorio(args, bin, supabaseBin) {
  const entorno = {
    PATH: `${bin}:${process.env.PATH}`,
    HOME: process.env.HOME,
    LANG: process.env.LANG ?? "C.UTF-8",
    SUPABASE_BIN: supabaseBin,
  };
  const r = spawnSync(process.execPath, [join(AQUI, "laboratorio.mjs"), ...args], {
    encoding: "utf8",
    env: entorno,
    cwd: resolve(AQUI, "..", ".."),
  });
  return { status: r.status ?? -1, salida: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}

function controlNodeTest() {
  console.log("\n== node:test · fallos simulados de Docker y Supabase");
  const { dir, bin } = simuladores();
  try {
    const falloArranque = ejecutarLaboratorio(["arrancar"], bin, join(bin, "supabase-falla-start"));
    control(
      "un fallo de arranque de Supabase no se informa como éxito",
      falloArranque.status !== 0,
      `código ${falloArranque.status}`,
    );

    const falloPruebas = ejecutarLaboratorio(["pruebas"], bin, join(bin, "supabase-falla-pruebas"));
    control(
      "un fallo de las pruebas no se informa como éxito",
      falloPruebas.status !== 0,
      `código ${falloPruebas.status}`,
    );

    const falloDocker = ejecutarLaboratorio(
      ["detener"],
      join(dir, "no-existe"),
      join(bin, "supabase-falla-start"),
    );
    control(
      "un Docker inexistente no se interpreta como «cero contenedores»",
      falloDocker.status !== 0,
      `código ${falloDocker.status}`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// ------------------------------ 5. API ---------------------------------------

/**
 * API · una comprobación forzada a fallar debe devolver código 1.
 *
 * Se ejecuta la misma suite con `--control-negativo`, que añade una comprobación
 * fallida al final y después de la limpieza: así se recorre el camino de error
 * sin dejar filas, usuarios ni defectos en el código.
 */
function controlApi() {
  console.log("\n== api · comprobación forzada a fallar");
  const r = spawnSync(process.execPath, [resolve(AQUI, "pruebas-api.mjs"), "--control-negativo"], {
    encoding: "utf8",
    timeout: 180_000,
  });
  const salida = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  control(
    "la API devuelve código 1 cuando una comprobación falla",
    r.status === 1 && /fallaron: .*control negativo/.test(salida),
    `código ${r.status ?? -1}`,
  );
}

/**
 * API · una consulta de verificación fallida no puede pasar por limpieza correcta.
 *
 * Con `--simular-fallo-admin` la consulta de verificación se hace con una clave
 * inválida (el borrado sigue usando la buena, así que no deja residuos). La
 * suite debe terminar con código 1 y decir que no pudo verificar la limpieza.
 */
function controlApiConsultaFallida() {
  console.log("\n== api · consulta administrativa fallida");
  const r = spawnSync(
    process.execPath,
    [resolve(AQUI, "pruebas-api.mjs"), "--simular-fallo-admin"],
    {
      encoding: "utf8",
      timeout: 180_000,
    },
  );
  const salida = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  const noVerificable =
    /FALLO se eliminan las filas y los usuarios ficticios: consulta de (filas|usuarios) fallida/.test(
      salida,
    );
  control(
    "un fallo de la consulta administrativa no se interpreta como limpieza correcta",
    r.status === 1 && noVerificable,
    `código ${r.status ?? -1}${noVerificable ? "" : ", no se informó como no verificable"}`,
  );
}

// ---------------------------- 6. higiene final ------------------------------

function controlHigiene() {
  console.log("\n== higiene");
  control(
    "la suite normal no contiene la prueba deliberadamente incorrecta",
    !existsSync(resolve(LAB, "supabase", "tests", "prueba_fallida_test.sql")),
  );
}

// ------------------------------- programa -----------------------------------

controlPgtap();
controlSuiteVacia();
controlLint();
controlNodeTest();
controlApi();
controlApiConsultaFallida();
controlHigiene();

const fallidos = resultados.filter((r) => !r.correcto);
console.log(
  `\n[negativos] ${resultados.length - fallidos.length}/${resultados.length} controles con el comportamiento esperado`,
);
if (fallidos.length) {
  console.error(
    `[negativos] no se comportaron como se esperaba: ${fallidos.map((f) => f.nombre).join("; ")}`,
  );
  process.exit(1);
}
process.exit(0);
