/**
 * Pruebas del evaluador del DB Lint.
 *
 * Motivo: `supabase db lint --fail-on none` devuelve 0 con y sin hallazgos, así
 * que el código de salida por sí solo no demuestra que el lint se haya
 * ejecutado. Estas pruebas cubren los casos que las auditorías de la Etapa 4.2a
 * señalaron: informe vacío, ilegible, ausente o sin evidencias suficientes, y
 * los cuatro falsos positivos reproducidos después (cabecera sin filas, frase
 * dentro de un mensaje de error, contenido binario y informe contradictorio).
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { evaluarLint, ejecutar } from "./evaluar-lint.mjs";

const SCRIPT = fileURLToPath(new URL("./evaluar-lint.mjs", import.meta.url));

const SIN_HALLAZGOS = "Linting schema: public\nNo schema errors found\n";
const CON_HALLAZGOS = [
  "Linting schema: public",
  "schema | name | type | message | level",
  "-------+------+------+---------+------",
  "public | lab_funcion | function | unused variable | warning",
  "public | lab_otra | function | dead code | warning",
].join("\n");
const CABECERA = "schema | name | type | message | level";

/** Ejecuta el script como programa con argumentos. */
function lanzar(args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });
}

/** Ejecuta el script sobre un informe temporal y devuelve el resultado. */
function lanzarConInforme(contenido, codigo = "0") {
  const dir = mkdtempSync(join(tmpdir(), "lint-"));
  try {
    const informe = join(dir, "lint.txt");
    writeFileSync(informe, contenido);
    return lanzar(["--informe", informe, "--codigo", codigo]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("un informe sin hallazgos y código 0 es correcto", () => {
  const r = evaluarLint(SIN_HALLAZGOS, 0);
  assert.equal(r.ok, true);
  assert.equal(r.hallazgos, 0);
});

test("una tabla de hallazgos y código 0 es correcta y cuenta los hallazgos", () => {
  const r = evaluarLint(CON_HALLAZGOS, 0);
  assert.equal(r.ok, true);
  assert.equal(r.hallazgos, 2);
});

test("una cabecera de tabla sin filas no es evidencia suficiente", () => {
  const r = evaluarLint(CABECERA, 0);
  assert.equal(r.ok, false);
  assert.equal(r.hallazgos, 0);
  assert.match(r.problemas.join(" "), /no tiene ninguna fila válida/);
});

test("una tabla con separadores pero sin filas tampoco es evidencia", () => {
  const r = evaluarLint(`${CABECERA}\n-------+------+------+---------+------`, 0);
  assert.equal(r.ok, false);
  assert.match(r.problemas.join(" "), /no tiene ninguna fila válida/);
});

test("una fila sin nivel reconocido no cuenta como hallazgo", () => {
  const r = evaluarLint(`${CABECERA}\npublic | lab_funcion | function | unused variable | raro`, 0);
  assert.equal(r.ok, false);
  assert.match(r.problemas.join(" "), /no tiene ninguna fila válida/);
});

test("una fila con el mensaje vacío no cuenta como hallazgo", () => {
  const r = evaluarLint(`${CABECERA}\npublic | lab_funcion | function |  | warning`, 0);
  assert.equal(r.ok, false);
  assert.match(r.problemas.join(" "), /no tiene ninguna fila válida/);
});

test("un informe vacío con código 0 es un fallo", () => {
  const r = evaluarLint("", 0);
  assert.equal(r.ok, false);
  assert.match(r.problemas.join(" "), /está vacío/);
});

test("un informe con solo espacios con código 0 es un fallo", () => {
  const r = evaluarLint("  \n\t\n", 0);
  assert.equal(r.ok, false);
  assert.match(r.problemas.join(" "), /está vacío/);
});

test("un texto sin evidencias reconocibles es un fallo aunque el código sea 0", () => {
  const r = evaluarLint("todo va bien\n", 0);
  assert.equal(r.ok, false);
  assert.match(r.problemas.join(" "), /no contiene evidencias reconocibles/);
});

test("la frase «No schema errors found» dentro de un mensaje de error no es evidencia", () => {
  const r = evaluarLint(
    "Connecting to database...\nError: could not read the schema; No schema errors found\n",
    0,
  );
  assert.equal(r.ok, false);
  assert.match(r.problemas.join(" "), /mensaje de error de ejecución/);
});

test("un contenido binario que incluye la frase no es evidencia", () => {
  const r = evaluarLint(`\u0000\u0001binario\nNo schema errors found\n\u0002\n`, 0);
  assert.equal(r.ok, false);
  assert.match(r.problemas.join(" "), /caracteres binarios o de control/);
});

test("un informe que declara ausencia de hallazgos y los contiene es contradictorio", () => {
  const r = evaluarLint(`${SIN_HALLAZGOS}${CON_HALLAZGOS}\n`, 0);
  assert.equal(r.ok, false);
  assert.equal(r.hallazgos, 2);
  assert.match(r.problemas.join(" "), /se contradice/);
});

test("un mensaje informativo antes del resultado no impide aceptarlo", () => {
  const r = evaluarLint(
    "Connecting to database...\nLinting schema: public\nNo schema errors found\n",
    0,
  );
  assert.equal(r.ok, true);
  assert.equal(r.hallazgos, 0);
});

test("un error de ejecución junto a una tabla válida hace fallar el informe", () => {
  const r = evaluarLint(`Error: relation "public.lab_notas" does not exist\n${CON_HALLAZGOS}`, 0);
  assert.equal(r.ok, false);
  assert.match(r.problemas.join(" "), /mensaje de error de ejecución/);
});

test("un código distinto de 0 es un fallo de ejecución aunque el texto sea válido", () => {
  const r = evaluarLint(SIN_HALLAZGOS, 1);
  assert.equal(r.ok, false);
  assert.match(r.problemas.join(" "), /no terminó correctamente \(código 1\)/);
});

test("un código no entero (paso no ejecutado) es un fallo", () => {
  const r = evaluarLint(SIN_HALLAZGOS, undefined);
  assert.equal(r.ok, false);
  assert.match(r.problemas.join(" "), /no hay un código de salida válido/);
});

test("el ejecutable acepta un informe válido con código 0", () => {
  const r = lanzarConInforme(CON_HALLAZGOS);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /2 hallazgos \(consultivo\)/);
});

test("el ejecutable falla con un informe vacío y código 0", () => {
  const r = lanzarConInforme("");
  assert.equal(r.status, 1);
  assert.match(r.stdout, /está vacío/);
});

test("el ejecutable falla con una cabecera sin filas", () => {
  const r = lanzarConInforme(CABECERA);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /no tiene ninguna fila válida/);
});

test("el ejecutable falla con un binario que contiene la frase", () => {
  const r = lanzarConInforme(`\u0000binario\nNo schema errors found\n`);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /caracteres binarios o de control/);
});

test("el ejecutable falla con un informe contradictorio", () => {
  const r = lanzarConInforme(`${SIN_HALLAZGOS}${CON_HALLAZGOS}\n`);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /se contradice/);
});

test("el ejecutable falla si el informe no existe", () => {
  const r = lanzar(["--informe", "/tmp/no-existe-lint.txt", "--codigo", "0"]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /no se pudo leer/);
});

test("el ejecutable rechaza un uso incorrecto con código 2", () => {
  assert.equal(lanzar(["--inventada", "x"]).status, 2);
  assert.equal(lanzar(["--informe", "/tmp/x"]).status, 2);
  assert.equal(lanzar(["--informe", "/tmp/x", "--codigo", "cero"]).status, 2);
  assert.equal(ejecutar(["--ayuda"]).codigo, 0);
});
