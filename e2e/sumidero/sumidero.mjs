/**
 * Sumidero local de Supabase para las pruebas de Playwright.
 *
 * El navegador nunca llega aquí: sus peticiones a Supabase las responde la
 * guardia de red dentro de Playwright. Este proceso existe para el caso
 * contrario: cualquier petición que haga el SERVIDOR de render (SSR) durante
 * una prueba aterriza aquí, queda registrada y recibe un estado 599
 * deliberadamente inválido para que el fallo sea visible y no silencioso.
 *
 * Registro: archivo NDJSON en modo append. Nunca se reinicia durante una
 * ejecución. Las líneas marcadas con `controlada: true` provienen de las
 * pruebas negativas controladas y se excluyen de la comprobación de fallo.
 */
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, resolve } from "node:path";

const PUERTO = Number(process.env.SUMIDERO_PUERTO ?? 4318);
const REGISTRO = resolve(process.env.SUMIDERO_REGISTRO ?? "e2e/.salida/sumidero.ndjson");

mkdirSync(dirname(REGISTRO), { recursive: true });
// Único vaciado del registro: al arrancar el proceso de esta ejecución.
// Durante las pruebas el archivo solo crece, sin reinicios intermedios.
writeFileSync(REGISTRO, "");

const servidor = createServer((peticion, respuesta) => {
  const url = new URL(peticion.url ?? "/", `http://127.0.0.1:${PUERTO}`);

  if (peticion.method === "GET" && url.pathname === "/__salud") {
    respuesta.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
    respuesta.end("ok");
    return;
  }

  const controlada = peticion.headers["x-prueba-controlada"] === "1";
  const registro = {
    momento: new Date().toISOString(),
    metodo: peticion.method ?? "DESCONOCIDO",
    url: url.pathname + url.search,
    controlada,
  };
  appendFileSync(REGISTRO, `${JSON.stringify(registro)}\n`);

  // 599 no es un estado válido: quien reciba esto debe tratarlo como error.
  respuesta.writeHead(599, { "content-type": "application/json; charset=utf-8" });
  respuesta.end(
    JSON.stringify({
      error: "solicitud_inesperada_en_el_sumidero",
      mensaje: "Una petición llegó al sumidero en lugar de pasar por la guardia del navegador.",
      controlada,
    }),
  );
});

servidor.listen(PUERTO, "127.0.0.1", () => {
  console.log(`[sumidero] escuchando en http://127.0.0.1:${PUERTO} (registro: ${REGISTRO})`);
});

const cerrar = (senal) => {
  console.log(`[sumidero] cerrando por ${senal}`);
  servidor.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3_000).unref();
};

process.on("SIGTERM", () => cerrar("SIGTERM"));
process.on("SIGINT", () => cerrar("SIGINT"));
