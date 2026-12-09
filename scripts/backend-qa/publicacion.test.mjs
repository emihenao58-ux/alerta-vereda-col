/**
 * Pruebas de la evaluación estricta de publicaciones.
 *
 * Motivo: en la Etapa 4.2a solo se comprobaba que no hubiera publicaciones
 * fuera de loopback. La auditoría independiente pidió exigir exactamente los
 * puertos esperados del modo: API 54331, PostgreSQL 54332 y Mailpit 54336
 * (más Studio 54335 cuando se activa), y rechazar ausencias, sorpresas y
 * publicaciones no verificables.
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import { PUERTOS_PUBLICADOS, evaluarPublicacion } from "./laboratorio.mjs";

/** Construye una revisión con los puertos indicados, todos en 127.0.0.1. */
function revision(puertos, extra = {}) {
  return {
    publicaciones: puertos.map((puerto) => ({
      contenedor: `supabase_servicio_${puerto}`,
      direccion: "127.0.0.1",
      puerto: String(puerto),
      destino: "8000/tcp",
    })),
    externas: [],
    ...extra,
  };
}

test("los tres puertos predeterminados en loopback son correctos", () => {
  const r = evaluarPublicacion(revision([54331, 54332, 54336]));
  assert.equal(r.ok, true);
  assert.deepEqual(r.problemas, []);
});

test("un puerto esperado ausente es un fallo", () => {
  const r = evaluarPublicacion(revision([54331, 54332]));
  assert.equal(r.ok, false);
  assert.match(r.problemas.join(" "), /faltan publicaciones esperadas: 54336/);
});

test("un puerto inesperado es un fallo", () => {
  const r = evaluarPublicacion(revision([54331, 54332, 54336, 54321]));
  assert.equal(r.ok, false);
  assert.match(r.problemas.join(" "), /publicaciones no esperadas: 54321/);
});

test("una publicación fuera de loopback es un fallo", () => {
  const r = evaluarPublicacion(
    revision([54331, 54332, 54336], {
      externas: [
        {
          contenedor: "supabase_api_x",
          direccion: "0.0.0.0",
          puerto: "54331",
          destino: "8000/tcp",
        },
      ],
    }),
  );
  assert.equal(r.ok, false);
  assert.match(r.problemas.join(" "), /fuera de localhost/);
});

test("no tener ninguna publicación es un fallo", () => {
  const r = evaluarPublicacion(revision([]));
  assert.equal(r.ok, false);
  assert.match(r.problemas.join(" "), /no hay ninguna publicación/);
});

test("un fallo de inspección no se interpreta como correcto", () => {
  assert.equal(evaluarPublicacion({ motivo: "docker ps falló" }).ok, false);
  assert.equal(evaluarPublicacion(undefined).ok, false);
});

test("un puerto publicado dos veces es un fallo", () => {
  const r = evaluarPublicacion(revision([54331, 54331, 54332, 54336]));
  assert.equal(r.ok, false);
  assert.match(r.problemas.join(" "), /el puerto 54331 está publicado 2 veces/);
});

test("el modo con Studio exige su cuarto puerto", () => {
  const esperados = PUERTOS_PUBLICADOS.conEstudio;
  assert.deepEqual([...esperados], [54331, 54332, 54336, 54335]);
  assert.equal(
    evaluarPublicacion(revision([54331, 54332, 54336]), { puertosEsperados: esperados }).ok,
    false,
  );
  assert.equal(
    evaluarPublicacion(revision([54331, 54332, 54336, 54335]), { puertosEsperados: esperados }).ok,
    true,
  );
});
