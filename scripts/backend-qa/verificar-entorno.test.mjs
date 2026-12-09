/**
 * Pruebas de la guardia de entorno del laboratorio.
 * Se ejecutan con: node --test scripts/backend-qa/*.test.mjs
 *
 * Incluyen casos positivos (destinos legítimos del laboratorio) y negativos
 * (Supabase remoto, hosts ajenos, IPs ofuscadas, credenciales embebidas,
 * puertos reservados). No abren conexiones.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  validarDestino,
  verificarEntorno,
  normalizarHost,
  esHostSupabaseRemoto,
  revisarVariablesEntorno,
  revisarVinculacion,
  etiquetaDestino,
  PUERTOS_LAB,
  ID_PROYECTO_LAB,
} from "./verificar-entorno.mjs";
import { redactar, entornoMinimo } from "./laboratorio.mjs";

test("normalizarHost unifica mayúsculas y punto final", () => {
  assert.equal(normalizarHost("LOCALHOST."), "localhost");
  assert.equal(normalizarHost("127.0.0.1"), "127.0.0.1");
});

test("esHostSupabaseRemoto detecta dominios de Supabase", () => {
  assert.equal(esHostSupabaseRemoto("abcdefgh.supabase.co"), true);
  assert.equal(esHostSupabaseRemoto("db.xyz.supabase.in"), true);
  assert.equal(esHostSupabaseRemoto("127.0.0.1"), false);
  assert.equal(esHostSupabaseRemoto("localhost"), false);
});

test("casos positivos: destinos locales del laboratorio", () => {
  const validos = [
    `postgresql://postgres:postgres@127.0.0.1:${PUERTOS_LAB.db}/postgres`,
    `postgresql://postgres:postgres@localhost:${PUERTOS_LAB.db}/postgres`,
    `http://127.0.0.1:${PUERTOS_LAB.api}`,
    `http://localhost:${PUERTOS_LAB.studio}`,
    `http://[::1]:${PUERTOS_LAB.api}`,
  ];
  for (const destino of validos) {
    const r = validarDestino(destino);
    assert.equal(r.ok, true, `debería aceptarse: ${destino} -> ${JSON.stringify(r)}`);
  }
});

test("negativos: Supabase remoto y hosts ajenos", () => {
  const invalidos = [
    `postgresql://postgres:x@db.abcdefgh.supabase.co:5432/postgres`,
    `https://abcdefgh.supabase.co/rest/v1/`,
    `postgresql://postgres:x@example.com:${PUERTOS_LAB.db}/postgres`,
    `http://10.0.0.5:${PUERTOS_LAB.api}`,
    `http://127.0.0.1.evil.com:${PUERTOS_LAB.api}`,
    `http://localhost.evil.com:${PUERTOS_LAB.api}`,
  ];
  for (const destino of invalidos) {
    assert.equal(validarDestino(destino).ok, false, `debería rechazarse: ${destino}`);
  }
});

test("las IPs ofuscadas se normalizan a 127.0.0.1 (sin vía de evasión)", () => {
  // El analizador WHATWG de Node canonicaliza estas formas antes de compararlas.
  for (const forma of ["2130706433", "0x7f000001", "127.1", "127.000.000.001"]) {
    const r = validarDestino(`http://${forma}:${PUERTOS_LAB.api}`);
    assert.equal(r.ok, true, `debería normalizarse a local: ${forma}`);
    assert.equal(r.host, "127.0.0.1");
  }
});

test("negativos: credenciales que no son las del laboratorio", () => {
  const invalidos = [
    `postgresql://admin:clave@127.0.0.1:${PUERTOS_LAB.db}/postgres`,
    `postgresql://postgres:otra@127.0.0.1:${PUERTOS_LAB.db}/postgres`,
    `http://usuario:clave@evil.com:${PUERTOS_LAB.api}`,
  ];
  for (const destino of invalidos) {
    assert.equal(validarDestino(destino).ok, false, `debería rechazarse: ${destino}`);
  }
});

test("negativos: puertos prohibidos y sin puerto", () => {
  const invalidos = [
    "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
    "http://127.0.0.1:54321",
    "http://localhost:8080",
    "http://127.0.0.1",
  ];
  for (const destino of invalidos) {
    assert.equal(validarDestino(destino).ok, false, `debería rechazarse: ${destino}`);
  }
});

test("negativos: entradas vacías o no textuales", () => {
  for (const entrada of ["", "   ", null, undefined, 42]) {
    assert.equal(validarDestino(entrada).ok, false);
  }
});

test("negativos: protocolos ajenos", () => {
  assert.equal(validarDestino(`file:///etc/passwd`).ok, false);
  assert.equal(validarDestino(`ssh://127.0.0.1:${PUERTOS_LAB.db}`).ok, false);
});

test("verificarEntorno valida el config.toml real del laboratorio", () => {
  const r = verificarEntorno();
  const fallidas = r.comprobaciones.filter((c) => !c.ok);
  assert.deepEqual(fallidas, [], `comprobaciones fallidas: ${JSON.stringify(fallidas)}`);
  assert.equal(r.ok, true);
  const proyecto = r.comprobaciones.find((c) => c.nombre === "project_id del laboratorio");
  assert.match(proyecto.detalle, new RegExp(ID_PROYECTO_LAB));
});

test("verificarEntorno propaga destinos inválidos como fallo", () => {
  const r = verificarEntorno({ destinos: ["https://xyz.supabase.co:443/"] });
  assert.equal(r.ok, false);
});

// ---------------------- variables de entorno sensibles ----------------------

test("un entorno limpio no tiene variables sensibles", () => {
  const r = revisarVariablesEntorno({ PATH: "/usr/bin", HOME: "/home/ficticio" });
  assert.equal(r.ok, true);
  assert.deepEqual(r.hallazgos, []);
});

test("se rechazan variables sensibles de Supabase, PostgreSQL y Docker", () => {
  const casos = [
    { SUPABASE_ACCESS_TOKEN: "ficticio-1" },
    { SUPABASE_DB_URL: "postgresql://ficticio" },
    { PGHOST: "host.ficticio" },
    { PGPASSWORD: "ficticia" },
    { DATABASE_URL: "postgresql://ficticio" },
    { DOCKER_HOST: "tcp://10.0.0.1:2375" },
    { DOCKER_CONTEXT: "ficticio" },
  ];
  for (const env of casos) {
    const r = revisarVariablesEntorno(env);
    assert.equal(r.ok, false, `debería rechazarse: ${JSON.stringify(env)}`);
    assert.equal(r.hallazgos.length, 1);
  }
});

test("los hallazgos nombran la variable pero nunca su valor", () => {
  const secreto = "valor-que-no-debe-aparecer";
  const r = revisarVariablesEntorno({ SUPABASE_ACCESS_TOKEN: secreto });
  const texto = JSON.stringify(r);
  assert.equal(texto.includes(secreto), false);
  assert.match(texto, /SUPABASE_ACCESS_TOKEN/);
});

test("una variable vacía no se considera sensible", () => {
  assert.equal(revisarVariablesEntorno({ PGHOST: "", DOCKER_HOST: "   " }).ok, true);
});

test("el entorno mínimo no hereda variables sensibles ni de IA", () => {
  const env = entornoMinimo({
    PATH: "/usr/bin",
    HOME: "/home/ficticio",
    OPENAI_API_KEY: "ficticia",
    SUPABASE_ACCESS_TOKEN: "ficticio",
    GITHUB_TOKEN: "ficticio",
    DOCKER_HOST: "tcp://10.0.0.1:2375",
  });
  assert.equal(env.PATH, "/usr/bin");
  for (const prohibida of [
    "OPENAI_API_KEY",
    "SUPABASE_ACCESS_TOKEN",
    "GITHUB_TOKEN",
    "DOCKER_HOST",
  ]) {
    assert.equal(prohibida in env, false, `no debería heredarse ${prohibida}`);
  }
  assert.equal("SUPABASE_PROFILE" in env, false);
  assert.match(env.HOME, /\.entorno-cli$/);
  assert.equal(env.HOME, env.USERPROFILE);
});

// --------------------------- estado de vinculación ---------------------------

test("un directorio sin estado de vinculación se considera correcto", () => {
  const dir = mkdtempSync(join(tmpdir(), "lab-vinculacion-"));
  try {
    writeFileSync(join(dir, "config.toml"), 'project_id = "ficticio"\n');
    assert.equal(revisarVinculacion(dir).ok, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("se detecta un project-ref de vinculación", () => {
  const dir = mkdtempSync(join(tmpdir(), "lab-vinculacion-"));
  try {
    writeFileSync(join(dir, "config.toml"), 'project_id = "ficticio"\n');
    mkdirSync(join(dir, ".temp"));
    writeFileSync(join(dir, ".temp", "project-ref"), "abcdefghijklmnop");
    const r = revisarVinculacion(dir);
    assert.equal(r.ok, false);
    assert.match(r.hallazgos.join(" "), /project-ref/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("se detecta una sección [remotes] en la configuración", () => {
  const dir = mkdtempSync(join(tmpdir(), "lab-vinculacion-"));
  try {
    writeFileSync(
      join(dir, "config.toml"),
      '[remotes.ficticio]\nurl = "https://ejemplo.invalid"\n',
    );
    const r = revisarVinculacion(dir);
    assert.equal(r.ok, false);
    assert.match(r.hallazgos.join(" "), /remotes/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// --------------------------------- redacción --------------------------------

test("redactar enmascara claves, JWT, hashes y contraseñas de DSN", () => {
  const texto = [
    "Secret: sb_secret_FICTICIO123",
    "JWT: eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmaWN0aWNpbyJ9.firmaficticia123",
    `hash ${"a".repeat(64)}`,
    "postgresql://postgres:claveficticia@127.0.0.1:54332/postgres",
  ].join("\n");
  const salida = redactar(texto);
  for (const fragmento of [
    "sb_secret_FICTICIO123",
    "firmaficticia123",
    "a".repeat(64),
    "claveficticia",
  ]) {
    assert.equal(salida.includes(fragmento), false, `debería ocultarse: ${fragmento}`);
  }
  assert.match(salida, /<oculto>/);
});

// ------------------------ destinos en la salida -----------------------------

test("etiquetaDestino oculta las credenciales del destino", () => {
  const secreto = "claveficticia";
  const etiqueta = etiquetaDestino(`postgres://postgres:${secreto}@127.0.0.1:54332/postgres`);
  assert.equal(etiqueta.includes(secreto), false);
  assert.equal(etiqueta.includes("postgres://***@"), true);
  assert.equal(etiqueta.length <= 40, true);
});

test("la comprobación de un destino con credenciales no las imprime", () => {
  const secreto = "claveficticia";
  const r = verificarEntorno({
    destinos: [`postgres://usuario:${secreto}@127.0.0.1:54332/postgres`],
  });
  assert.equal(r.ok, false);
  assert.equal(JSON.stringify(r).includes(secreto), false);
});

test("la guardia rechaza un destino remoto desde la línea de órdenes", () => {
  const dir = dirname(fileURLToPath(import.meta.url));
  const r = spawnSync(
    process.execPath,
    [
      join(dir, "verificar-entorno.mjs"),
      "--url",
      "postgres://postgres:claveficticia@127.0.0.1:5432/postgres",
    ],
    { encoding: "utf8", env: entornoMinimo({ PATH: process.env.PATH, HOME: process.env.HOME }) },
  );
  assert.equal(r.status, 1);
  assert.match(r.stdout, /destino permitido/);
  assert.equal(`${r.stdout}${r.stderr}`.includes("claveficticia"), false);
});

test("el orquestador reenvía --url a la guardia en verificar", () => {
  const dir = dirname(fileURLToPath(import.meta.url));
  const r = spawnSync(
    process.execPath,
    [join(dir, "laboratorio.mjs"), "verificar", "--url", "https://xyz.supabase.co:443/"],
    { encoding: "utf8", env: entornoMinimo({ PATH: process.env.PATH, HOME: process.env.HOME }) },
  );
  assert.equal(r.status, 1, `salida: ${r.stdout}${r.stderr}`);
  assert.match(`${r.stdout}${r.stderr}`, /destino permitido/);
});
