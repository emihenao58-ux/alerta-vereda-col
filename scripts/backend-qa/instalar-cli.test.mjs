/**
 * Pruebas del instalador de la CLI.
 *
 * No descargan el binario real (65 MB): construyen un paquete tar.gz con un
 * `supabase` falso que imprime su versión. Así se prueba la lógica de checksum,
 * extracción, comprobación de versión e instalación, incluidos los casos que
 * deben fallar.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const DIR = fileURLToPath(new URL(".", import.meta.url));
const SCRIPT = resolve(DIR, "instalar-cli.sh");

/**
 * Construye un paquete falso con su archivo de checksums.
 * @param {{version?: string, arch?: string}} [opciones]
 */
function prepararPaquete({ version = "3.5.0", arch = "amd64" } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "cli-"));
  const pkg = join(dir, "pkg");
  mkdirSync(pkg);
  const bin = join(pkg, "supabase");
  writeFileSync(bin, `#!/usr/bin/env bash\necho "${version}"\n`);
  chmodSync(bin, 0o755);

  const tarball = join(dir, `supabase_3.5.0_linux_${arch}.tar.gz`);
  const tar = spawnSync("tar", ["-czf", tarball, "-C", pkg, "supabase"], { encoding: "utf8" });
  assert.equal(tar.status, 0, tar.stderr);

  const sha = spawnSync("sha256sum", [tarball], { encoding: "utf8" }).stdout.split(" ")[0];
  const shaFile = join(dir, "cli.sha256");
  writeFileSync(shaFile, `# archivo de prueba\n3.5.0 ${arch} ${sha}\n`);

  return { dir, tarball, shaFile, destino: join(dir, "bin") };
}

/** Ejecuta el instalador y devuelve el resultado. */
function instalar(args) {
  return spawnSync("bash", [SCRIPT, ...args], { encoding: "utf8" });
}

test("instala el binario cuando el checksum y la versión coinciden", () => {
  const p = prepararPaquete();
  try {
    const r = instalar([
      "--tarball",
      p.tarball,
      "--sha256-file",
      p.shaFile,
      "--arquitectura",
      "amd64",
      "--destino",
      p.destino,
    ]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.ok(existsSync(join(p.destino, "supabase")));
    const version = spawnSync(join(p.destino, "supabase"), ["--version"], { encoding: "utf8" });
    assert.equal(version.stdout.trim(), "3.5.0");
  } finally {
    rmSync(p.dir, { recursive: true, force: true });
  }
});

test("--verificar comprueba el paquete sin instalar nada", () => {
  const p = prepararPaquete();
  try {
    const r = instalar([
      "--tarball",
      p.tarball,
      "--sha256-file",
      p.shaFile,
      "--arquitectura",
      "amd64",
      "--destino",
      p.destino,
      "--verificar",
    ]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /no se instaló nada/);
    assert.ok(!existsSync(join(p.destino, "supabase")));
  } finally {
    rmSync(p.dir, { recursive: true, force: true });
  }
});

test("un checksum incorrecto impide la instalación", () => {
  const p = prepararPaquete();
  try {
    writeFileSync(p.shaFile, `3.5.0 amd64 ${"0".repeat(64)}\n`);
    const r = instalar([
      "--tarball",
      p.tarball,
      "--sha256-file",
      p.shaFile,
      "--arquitectura",
      "amd64",
      "--destino",
      p.destino,
    ]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /checksum incorrecto/);
    assert.ok(!existsSync(join(p.destino, "supabase")));
  } finally {
    rmSync(p.dir, { recursive: true, force: true });
  }
});

test("una arquitectura desconocida se rechaza con código 2", () => {
  const p = prepararPaquete();
  try {
    const r = instalar([
      "--tarball",
      p.tarball,
      "--sha256-file",
      p.shaFile,
      "--arquitectura",
      "mips",
    ]);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /arquitectura no válida/);
  } finally {
    rmSync(p.dir, { recursive: true, force: true });
  }
});

test("un checksum ausente para la arquitectura pedida es un error", () => {
  const p = prepararPaquete({ arch: "arm64" });
  try {
    const r = instalar([
      "--tarball",
      p.tarball,
      "--sha256-file",
      p.shaFile,
      "--arquitectura",
      "amd64",
      "--destino",
      p.destino,
    ]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /se esperaba exactamente un checksum/);
    assert.ok(!existsSync(join(p.destino, "supabase")));
  } finally {
    rmSync(p.dir, { recursive: true, force: true });
  }
});

test("una versión distinta a la esperada no se instala", () => {
  const p = prepararPaquete({ version: "9.9.9" });
  try {
    const r = instalar([
      "--tarball",
      p.tarball,
      "--sha256-file",
      p.shaFile,
      "--arquitectura",
      "amd64",
      "--destino",
      p.destino,
    ]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /el binario informa la versión '9\.9\.9'/);
    assert.ok(!existsSync(join(p.destino, "supabase")));
  } finally {
    rmSync(p.dir, { recursive: true, force: true });
  }
});

test("la descarga por URL construye la ruta del release y verifica", () => {
  const p = prepararPaquete();
  try {
    const version = join(p.dir, "v3.5.0");
    mkdirSync(version);
    const destinoPaquete = join(version, "supabase_3.5.0_linux_amd64.tar.gz");
    const copia = spawnSync("cp", [p.tarball, destinoPaquete], { encoding: "utf8" });
    assert.equal(copia.status, 0, copia.stderr);

    const r = instalar([
      "--base-url",
      `file://${p.dir}`,
      "--sha256-file",
      p.shaFile,
      "--arquitectura",
      "amd64",
      "--destino",
      p.destino,
    ]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.ok(existsSync(join(p.destino, "supabase")));
  } finally {
    rmSync(p.dir, { recursive: true, force: true });
  }
});
