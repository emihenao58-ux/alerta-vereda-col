/**
 * Pruebas de regresión de `evaluarEstado`.
 *
 * Motivo: la acción `estado` llamaba a la revisión de publicaciones con
 * `obligatorio: false`, de modo que un fallo de inspección (Docker caído,
 * permisos, contexto equivocado) se informaba con código 0. Estas pruebas
 * fijan la regla contraria: solo un estado correcto y una revisión sin errores
 * ni publicaciones externas producen código 0.
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import { evaluarEstado } from "./laboratorio.mjs";

test("un fallo de inspección de publicaciones produce código 1", () => {
  const evaluacion = evaluarEstado({
    estadoOk: true,
    revision: { motivo: "docker ps falló", publicaciones: [], externas: [] },
  });
  assert.equal(evaluacion.codigo, 1);
  assert.match(evaluacion.motivo, /no se pudo revisar la publicación: docker ps falló/);
});

test("una revisión ausente produce código 1", () => {
  assert.equal(evaluarEstado({ estadoOk: true, revision: null }).codigo, 1);
});

test("una publicación fuera de localhost produce código 1", () => {
  const evaluacion = evaluarEstado({
    estadoOk: true,
    revision: { publicaciones: [], externas: [{ direccion: "0.0.0.0" }] },
  });
  assert.equal(evaluacion.codigo, 1);
  assert.match(evaluacion.motivo, /fuera de localhost/);
});

test("un estado de Supabase fallido produce código 1", () => {
  const evaluacion = evaluarEstado({
    estadoOk: false,
    revision: { publicaciones: [], externas: [] },
  });
  assert.equal(evaluacion.codigo, 1);
  assert.match(evaluacion.motivo, /supabase status/);
});

test("un estado correcto y sin publicaciones externas produce código 0", () => {
  const evaluacion = evaluarEstado({
    estadoOk: true,
    revision: {
      publicaciones: [{ direccion: "127.0.0.1", puerto: "54331", destino: "8000/tcp" }],
      externas: [],
    },
  });
  assert.equal(evaluacion.codigo, 0);
  assert.equal(evaluacion.motivo, undefined);
});
