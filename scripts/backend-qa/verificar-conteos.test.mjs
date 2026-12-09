/**
 * Pruebas del verificador de conteos e integridad.
 *
 * Cubren las funciones puras y el comportamiento del ejecutable. Los casos
 * negativos reproducen los falsos positivos detectados en la auditoría
 * independiente de la Etapa 4.1: informes recortados, resúmenes inventados,
 * evidencias ausentes y resultados de pgTAP que no son PASS.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  analizarPgtap,
  analizarResumen,
  analizarTap,
  cargarCodigos,
  cargarConfiguracion,
  compararConEsperado,
  ejecutar,
  validarPgtap,
  validarResumen,
  validarTap,
} from "./verificar-conteos.mjs";

const DIR = fileURLToPath(new URL(".", import.meta.url));
const SCRIPT = resolve(DIR, "verificar-conteos.mjs");

const TAP_OK = [
  "TAP version 13",
  "ok 1 - primera prueba",
  "ok 2 - segunda prueba",
  "1..2",
  "# tests 2",
  "# pass 2",
  "# fail 0",
  "# cancelled 0",
  "# skipped 0",
  "# todo 0",
  "# duration_ms 10",
].join("\n");

const PGTAP_OK = [
  "   lab_10_estructura_test.sql .. ok",
  "   lab_20_crud_test.sql .. ok",
  "All tests successful.",
  "Files=2, Tests=5,  0 wallclock secs ( 0.01 usr +  0.01 sys =  0.02 CPU)",
  "Result: PASS",
  "Target: local stack (127.0.0.1:54332)",
].join("\n");

/**
 * Salida real de `supabase test db` en el runner (run 47933341787): rutas
 * absolutas y puntos de relleno para alinear los resultados. El verificador
 * anterior exigía exactamente dos puntos y solo reconocía una línea.
 */
const PGTAP_REAL = [
  "/home/runner/work/alerta-vereda-col/alerta-vereda-col/scripts/backend-qa/lab/supabase/tests/lab_10_estructura_test.sql ..... ok",
  "/home/runner/work/alerta-vereda-col/alerta-vereda-col/scripts/backend-qa/lab/supabase/tests/lab_20_crud_test.sql ........... ok",
  "/home/runner/work/alerta-vereda-col/alerta-vereda-col/scripts/backend-qa/lab/supabase/tests/lab_30_funciones_test.sql ...... ok",
  "/home/runner/work/alerta-vereda-col/alerta-vereda-col/scripts/backend-qa/lab/supabase/tests/lab_40_rls_test.sql ............ ok",
  "/home/runner/work/alerta-vereda-col/alerta-vereda-col/scripts/backend-qa/lab/supabase/tests/lab_50_transacciones_test.sql .. ok",
  "/home/runner/work/alerta-vereda-col/alerta-vereda-col/scripts/backend-qa/lab/supabase/tests/lab_notas_test.sql ............. ok",
  "All tests successful.",
  "Files=6, Tests=97,  1 wallclock secs ( 0.02 usr  0.01 sys +  0.03 cusr  0.02 csys =  0.08 CPU)",
  "Result: PASS",
  "Target: local stack (127.0.0.1:54332)",
].join("\n");

const API_OK = [
  "OK   la API responde en local",
  "OK   RLS oculta filas ajenas",
  "OK   el rol anon no puede insertar",
  "[api] 3/3 comprobaciones correctas",
].join("\n");

const CONTROLES_OK = [
  "OK   una suite vacía no produce un falso éxito — código 1",
  "OK   el lint bloqueante devuelve código distinto de cero — código 1",
  "OK   un Docker inexistente no se interpreta como cero contenedores — código 1",
  "OK   la API devuelve código 1 cuando una comprobación falla — código 1",
  "[negativos] 4/4 controles con el comportamiento esperado",
].join("\n");

const CODIGOS_OK = "node=0\npgtap=0\napi=0\ncontroles=0\n";

const CONFIG_OK = {
  version: 1,
  node: { pruebas: 2 },
  pgtap: { suites: 2, comprobaciones: 5 },
  api: { comprobaciones: 3 },
  controles: { controles: 4 },
};

/** Crea un directorio temporal con los archivos indicados. */
function prepararDirectorio(archivos) {
  const dir = mkdtempSync(join(tmpdir(), "conteos-"));
  for (const [nombre, contenido] of Object.entries(archivos)) {
    writeFileSync(join(dir, nombre), contenido);
  }
  return dir;
}

/** Ejecuta el verificador con argumentos y devuelve el resultado. */
function verificar(args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });
}

test("cargarConfiguracion acepta una configuración válida", () => {
  const config = cargarConfiguracion(JSON.stringify(CONFIG_OK));
  assert.equal(config.node.pruebas, 2);
  assert.equal(config.pgtap.comprobaciones, 5);
});

test("cargarConfiguracion rechaza JSON inválido", () => {
  assert.throws(() => cargarConfiguracion("{"), /JSON válido/);
});

test("cargarConfiguracion rechaza números en texto", () => {
  const rota = { ...CONFIG_OK, node: { pruebas: "2" } };
  assert.throws(() => cargarConfiguracion(JSON.stringify(rota)), /entero positivo/);
});

test("cargarConfiguracion rechaza secciones ausentes", () => {
  const rota = { version: 1, node: { pruebas: 2 } };
  assert.throws(() => cargarConfiguracion(JSON.stringify(rota)), /falta la sección "pgtap"/);
});

test("analizarTap cuenta las líneas ok y los totales", () => {
  const analisis = analizarTap(TAP_OK);
  assert.equal(analisis.ok, 2);
  assert.equal(analisis.tests, 2);
  assert.equal(analisis.pass, 2);
  assert.equal(analisis.fail, 0);
  assert.deepEqual(validarTap(analisis), []);
});

test("validarTap detecta pruebas fallidas", () => {
  const analisis = analizarTap(TAP_OK.replace("# fail 0", "# fail 1"));
  assert.match(validarTap(analisis).join(" "), /1 pruebas fallidas/);
});

test("validarTap detecta pruebas omitidas", () => {
  const analisis = analizarTap(TAP_OK.replace("# skipped 0", "# skipped 1"));
  assert.match(validarTap(analisis).join(" "), /1 pruebas omitidas/);
});

test("validarTap detecta totales incoherentes", () => {
  const analisis = analizarTap(TAP_OK.replace("# tests 2", "# tests 3"));
  assert.match(validarTap(analisis).join(" "), /declara 3 pruebas y contiene 2 líneas/);
});

test("un informe TAP sin cancelled, skipped ni todo no se acepta", () => {
  const recortado = TAP_OK.replace("# cancelled 0\n", "")
    .replace("# skipped 0\n", "")
    .replace("# todo 0\n", "");
  const problemas = validarTap(analizarTap(recortado)).join(" ");
  assert.match(problemas, /falta la línea '# cancelled N'/);
  assert.match(problemas, /falta la línea '# skipped N'/);
  assert.match(problemas, /falta la línea '# todo N'/);
});

test("analizarPgtap extrae los totales, las evidencias y el objetivo local", () => {
  const analisis = analizarPgtap(PGTAP_OK);
  assert.equal(analisis.archivos, 2);
  assert.equal(analisis.comprobaciones, 5);
  assert.equal(analisis.suitesOk, 2);
  assert.deepEqual(analisis.resultados, ["PASS"]);
  assert.equal(analisis.targetLocal, true);
  assert.deepEqual(validarPgtap(analisis), []);
});

test("validarPgtap detecta una suite fallida", () => {
  const analisis = analizarPgtap(PGTAP_OK.replace("Result: PASS", "Result: FAIL"));
  assert.match(validarPgtap(analisis).join(" "), /Result: FAIL/);
});

test("validarPgtap exige la confirmación de 127.0.0.1", () => {
  const analisis = analizarPgtap(PGTAP_OK.replace("Target: local stack (127.0.0.1:54332)", ""));
  assert.match(validarPgtap(analisis).join(" "), /no confirma que se ejecutó contra 127\.0\.0\.1/);
});

test("un informe pgTAP sin líneas por archivo no se acepta", () => {
  const inventado = PGTAP_OK.split("\n")
    .filter((linea) => !linea.includes(".sql"))
    .join("\n");
  const problemas = validarPgtap(analizarPgtap(inventado)).join(" ");
  assert.match(problemas, /declara 2 archivos y contiene 0 líneas '\.sql \.\. ok'/);
});

test("un informe pgTAP con Result: NOTESTS no se acepta", () => {
  const conNotests = PGTAP_OK.replace("Result: PASS", "Result: NOTESTS\nResult: PASS");
  const problemas = validarPgtap(analizarPgtap(conNotests)).join(" ");
  assert.match(problemas, /Result: NOTESTS/);
});

test("un informe pgTAP con una suite Failed no se acepta", () => {
  const conFallo = PGTAP_OK.replace(
    "   lab_20_crud_test.sql .. ok",
    "   lab_20_crud_test.sql .. Failed 1/3 subtests",
  );
  const problemas = validarPgtap(analizarPgtap(conFallo)).join(" ");
  assert.match(problemas, /1 líneas 'Failed'/);
  assert.match(problemas, /contiene 1 líneas '\.sql \.\. ok'/);
});

test("el formato real de pg_prove con puntos de relleno se acepta", () => {
  const analisis = analizarPgtap(PGTAP_REAL);
  assert.equal(analisis.archivos, 6);
  assert.equal(analisis.comprobaciones, 97);
  assert.equal(analisis.suitesOk, 6);
  assert.equal(analisis.targetLocal, true);
  assert.deepEqual(validarPgtap(analisis), []);
});

test("un informe real con una de las seis líneas ausente no se acepta", () => {
  const incompleto = PGTAP_REAL.split("\n")
    .filter((linea) => !linea.includes("lab_notas_test.sql"))
    .join("\n");
  const problemas = validarPgtap(analizarPgtap(incompleto)).join(" ");
  assert.match(problemas, /declara 6 archivos y contiene 5 líneas/);
});

test("una suite fallida en el formato real no se acepta", () => {
  const conFallo = PGTAP_REAL.replace(
    "lab_40_rls_test.sql ............ ok",
    "lab_40_rls_test.sql ............ Failed 2/13 subtests",
  );
  const problemas = validarPgtap(analizarPgtap(conFallo)).join(" ");
  assert.match(problemas, /1 líneas 'Failed'/);
  assert.match(problemas, /contiene 5 líneas/);
});

test("analizarResumen lee la línea final y las evidencias de la API", () => {
  const analisis = analizarResumen(API_OK, "api");
  assert.equal(analisis.correctas, 3);
  assert.equal(analisis.total, 3);
  assert.equal(analisis.ok, 3);
  assert.deepEqual(analisis.malformadas, []);
  assert.deepEqual(validarResumen(analisis, "api", 3), []);
});

test("un resumen de API sin evidencias individuales no se acepta", () => {
  const soloResumen = "[api] 3/3 comprobaciones correctas";
  const problemas = validarResumen(analizarResumen(soloResumen, "api"), "api", 3).join(" ");
  assert.match(problemas, /contiene 0 líneas OK y se esperaban al menos 3 evidencias/);
});

test("un resumen con texto incorrecto después de los conteos no se acepta", () => {
  const texto = `${API_OK}\n[api] 3/3 comprobaciones dudosas`;
  const problemas = validarResumen(analizarResumen(texto, "api"), "api", 3).join(" ");
  assert.match(problemas, /líneas de resumen con texto inesperado/);
});

test("una línea FALLO indentada se detecta", () => {
  const texto = API_OK.replace("OK   RLS oculta filas ajenas", "   FALLO RLS oculta filas ajenas");
  const problemas = validarResumen(analizarResumen(texto, "api"), "api", 3).join(" ");
  assert.match(problemas, /1 líneas FALLO/);
});

test("los controles negativos comparten la validación estricta", () => {
  const soloResumen = "[negativos] 4/4 controles con el comportamiento esperado";
  const problemas = validarResumen(analizarResumen(soloResumen, "negativos"), "negativos", 4);
  assert.match(problemas.join(" "), /contiene 0 líneas OK/);
  assert.deepEqual(validarResumen(analizarResumen(CONTROLES_OK, "negativos"), "negativos", 4), []);
});

test("cargarCodigos lee el formato categoria=codigo y detecta duplicados", () => {
  assert.deepEqual(cargarCodigos(CODIGOS_OK).codigos, { node: 0, pgtap: 0, api: 0, controles: 0 });
  const malo = cargarCodigos("node=0\nnode=1\ninventada=0\nsin formato\n");
  assert.equal(malo.problemas.length, 3);
});

test("compararConEsperado detecta un conteo distinto", () => {
  const analisis = analizarTap(TAP_OK);
  const problemas = compararConEsperado("node", analisis, { pruebas: 3 });
  assert.match(problemas.join(" "), /se esperaban 3 y el informe declara 2/);
});

test("el ejecutable acepta informes completos, correctos y con códigos 0", () => {
  const dir = prepararDirectorio({
    "config.json": JSON.stringify(CONFIG_OK),
    "node.tap": TAP_OK,
    "pgtap.txt": PGTAP_OK,
    "api.txt": API_OK,
    "controles.txt": CONTROLES_OK,
    "codigos.txt": CODIGOS_OK,
  });
  try {
    const r = verificar([
      "--config",
      join(dir, "config.json"),
      "--node",
      join(dir, "node.tap"),
      "--pgtap",
      join(dir, "pgtap.txt"),
      "--api",
      join(dir, "api.txt"),
      "--controles",
      join(dir, "controles.txt"),
      "--codigos",
      join(dir, "codigos.txt"),
    ]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /5\/5 categorías correctas/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("un informe vacío no se interpreta como éxito", () => {
  const dir = prepararDirectorio({ "config.json": JSON.stringify(CONFIG_OK), "node.tap": "" });
  try {
    const r = verificar(["--config", join(dir, "config.json"), "--node", join(dir, "node.tap")]);
    assert.equal(r.status, 1);
    assert.match(r.stdout, /no aparece la línea '# tests N'|falta la línea '# tests N'/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("un informe inexistente produce código 1, no 0", () => {
  const dir = prepararDirectorio({ "config.json": JSON.stringify(CONFIG_OK) });
  try {
    const r = verificar([
      "--config",
      join(dir, "config.json"),
      "--node",
      join(dir, "no-existe.tap"),
    ]);
    assert.equal(r.status, 1);
    assert.match(r.stdout, /no se pudo leer/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("un conteo distinto produce código 1", () => {
  const dir = prepararDirectorio({
    "config.json": JSON.stringify({ ...CONFIG_OK, api: { comprobaciones: 13 } }),
    "api.txt": API_OK,
  });
  try {
    const r = verificar(["--config", join(dir, "config.json"), "--api", join(dir, "api.txt")]);
    assert.equal(r.status, 1);
    assert.match(r.stdout, /se esperaban 13 y el informe declara 3/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("un código de salida distinto de 0 produce fallo", () => {
  const dir = prepararDirectorio({
    "config.json": JSON.stringify(CONFIG_OK),
    "api.txt": API_OK,
    "codigos.txt": "api=1\n",
  });
  try {
    const r = verificar([
      "--config",
      join(dir, "config.json"),
      "--api",
      join(dir, "api.txt"),
      "--codigos",
      join(dir, "codigos.txt"),
    ]);
    assert.equal(r.status, 1);
    assert.match(r.stdout, /código de salida de api: 1/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("un informe sin su código de salida registrado produce fallo", () => {
  const dir = prepararDirectorio({
    "config.json": JSON.stringify(CONFIG_OK),
    "api.txt": API_OK,
    "codigos.txt": "node=0\n",
  });
  try {
    const r = verificar([
      "--config",
      join(dir, "config.json"),
      "--api",
      join(dir, "api.txt"),
      "--codigos",
      join(dir, "codigos.txt"),
    ]);
    assert.equal(r.status, 1);
    assert.match(r.stdout, /falta el código de salida de api/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("una opción desconocida produce código 2", () => {
  const { codigo, lineas } = ejecutar(["--inventada", "x"]);
  assert.equal(codigo, 2);
  assert.match(lineas.join(" "), /opción no reconocida/);
});

test("una configuración inválida produce código 2", () => {
  const dir = prepararDirectorio({ "config.json": "{}", "api.txt": API_OK });
  try {
    const r = verificar(["--config", join(dir, "config.json"), "--api", join(dir, "api.txt")]);
    assert.equal(r.status, 2);
    assert.match(r.stdout, /configuración inválida/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("--resumen escribe un JSON con el detalle por categoría", () => {
  const dir = prepararDirectorio({
    "config.json": JSON.stringify(CONFIG_OK),
    "node.tap": TAP_OK,
    "salida.json": "",
  });
  try {
    const r = verificar([
      "--config",
      join(dir, "config.json"),
      "--node",
      join(dir, "node.tap"),
      "--resumen",
      join(dir, "salida.json"),
    ]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const resumen = JSON.parse(readFileSync(join(dir, "salida.json"), "utf8"));
    assert.equal(resumen.ok, true);
    assert.equal(resumen.categorias.node.ok, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("--json imprime el resultado completo en JSON", () => {
  const dir = prepararDirectorio({
    "config.json": JSON.stringify(CONFIG_OK),
    "controles.txt": CONTROLES_OK,
  });
  try {
    const r = verificar([
      "--config",
      join(dir, "config.json"),
      "--controles",
      join(dir, "controles.txt"),
      "--json",
    ]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const resumen = JSON.parse(r.stdout);
    assert.equal(resumen.categorias.controles.ok, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
