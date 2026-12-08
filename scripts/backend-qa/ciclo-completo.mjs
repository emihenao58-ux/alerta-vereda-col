#!/usr/bin/env node
/**
 * Ciclo completo del laboratorio (Etapa 3.5).
 *
 * Recorre el ciclo de vida entero —arranque sin Studio, pruebas, API,
 * reconstrucción, Studio encendido y apagado, parada— y registra para cada paso
 * el código de salida y la duración. Falla si un paso no termina con el código
 * esperado, de modo que el propio ciclo sirve como prueba de repetibilidad.
 *
 * Uso: node scripts/backend-qa/ciclo-completo.mjs
 */

import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = resolve(fileURLToPath(import.meta.url), "..");
const ORQUESTADOR = resolve(AQUI, "laboratorio.mjs");
const RED = "alertavereda-lab-qa-net";

const pasos = [];

/**
 * Ejecuta una acción del orquestador y anota su resultado.
 * @param {string} nombre
 * @param {string[]} args
 * @param {{mostrar?: RegExp}} [opciones]
 */
function paso(nombre, args, opciones = {}) {
  const inicio = Date.now();
  const r = spawnSync(process.execPath, [ORQUESTADOR, ...args], {
    encoding: "utf8",
    timeout: 900_000,
    cwd: resolve(AQUI, "..", ".."),
  });
  const segundos = Number(((Date.now() - inicio) / 1000).toFixed(1));
  const salida = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  const codigo = r.status ?? -1;

  if (opciones.mostrar) {
    for (const linea of salida.split("\n")) {
      if (opciones.mostrar.test(linea)) console.log(`      ${linea.trim()}`);
    }
  }

  pasos.push({ nombre, args: args.join(" "), codigo, segundos });
  console.log(`${codigo === 0 ? "OK   " : "FALLO"} ${nombre} — código ${codigo}, ${segundos} s`);
  return codigo;
}

/** Memoria de los contenedores del laboratorio, en MiB. */
function memoria() {
  // `docker stats` no admite el filtro de red: primero se listan los
  // contenedores conectados a la red del laboratorio y luego se miden.
  const lista = spawnSync("docker", ["ps", "-q", "--filter", `network=${RED}`], {
    encoding: "utf8",
  });
  const ids = (lista.stdout ?? "").split("\n").filter(Boolean);
  if (ids.length === 0) return { contenedores: 0, mib: 0 };
  const r = spawnSync(
    "docker",
    ["stats", "--no-stream", "--format", "{{.Name}}\t{{.MemUsage}}", ...ids],
    { encoding: "utf8" },
  );
  const lineas = (r.stdout ?? "").split("\n").filter(Boolean);
  let total = 0;
  for (const l of lineas) {
    const m = l.split("\t")[1]?.match(/^([\d.]+)\s*([KMGi]+B)/i);
    if (!m) continue;
    const valor = Number(m[1]);
    const unidad = m[2].toLowerCase();
    total += unidad.startsWith("g") ? valor * 1024 : unidad.startsWith("k") ? valor / 1024 : valor;
  }
  return { contenedores: lineas.length, mib: Math.round(total) };
}

// ------------------------------ ciclo ----------------------------------------

console.log(`Ciclo completo del laboratorio — ${new Date().toISOString()}\n`);

paso("parada inicial (estado limpio)", ["detener"]);

paso("arranque sin Studio", ["arrancar"], { mostrar: /publicaciones, todas en localhost/ });
paso("pruebas pgTAP tras el arranque", ["pruebas"], { mostrar: /^(Files=|Result:|Target:)/ });
paso("pruebas de API tras el arranque", ["api"], { mostrar: /\[api\]/ });

console.log("\n-- repetibilidad inmediata --");
paso("segunda ejecución de pgTAP", ["pruebas"], { mostrar: /^(Files=|Result:)/ });
paso("segunda ejecución de la API", ["api"], { mostrar: /\[api\]/ });

console.log("\n-- reconstrucción desde las migraciones --");
paso("reiniciar (db reset)", ["reiniciar"]);
paso("pgTAP después de reconstruir", ["pruebas"], { mostrar: /^(Files=|Result:)/ });
paso("API después de reconstruir", ["api"], { mostrar: /\[api\]/ });

console.log("\n-- Studio bajo demanda --");
paso("estudio encender", ["estudio", "encender"], { mostrar: /publicaciones, todas en localhost/ });
paso("pgTAP con Studio", ["pruebas"], { mostrar: /^(Files=|Result:)/ });
const conStudio = memoria();
console.log(
  `      memoria con Studio: ${conStudio.contenedores} contenedores, ${conStudio.mib} MiB`,
);

paso("estudio apagar", ["estudio", "apagar"]);
paso("pgTAP sin Studio", ["pruebas"], { mostrar: /^(Files=|Result:)/ });

const antesParar = memoria();
console.log(
  `      memoria antes de parar: ${antesParar.contenedores} contenedores, ${antesParar.mib} MiB`,
);

console.log("\n-- parada --");
paso("detener y verificar", ["detener"]);

const ps = spawnSync("docker", ["ps", "-aq"], { encoding: "utf8" });
const restantes = (ps.stdout ?? "").split("\n").filter(Boolean).length;
console.log(`\nContenedores tras el ciclo: ${restantes}`);

// ------------------------------ resumen --------------------------------------

const fallidos = pasos.filter((p) => p.codigo !== 0);
const total = pasos.reduce((s, p) => s + p.segundos, 0);

console.log("\nRESUMEN");
console.log("| Paso | Código | Duración |");
console.log("| --- | --- | --- |");
for (const p of pasos) console.log(`| ${p.nombre} | ${p.codigo} | ${p.segundos} s |`);
console.log(`\nDuración total del ciclo: ${total.toFixed(1)} s`);

if (fallidos.length || restantes !== 0) {
  console.error(
    `\n[cierre] el ciclo no terminó limpio: ${fallidos.length} pasos fallidos, ${restantes} contenedores restantes`,
  );
  process.exit(1);
}
console.log(
  "\n[cierre] ciclo completo correcto: todos los pasos con código 0 y ningún contenedor activo",
);
