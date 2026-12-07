/**
 * Pruebas de los auxiliares de la prueba de integración por API.
 *
 * No hacen ninguna petición HTTP: comprueban la firma del JWT local y la
 * construcción de cabeceras, que es donde se podría filtrar una clave.
 *
 * También cubren `evaluarLimpieza`, que es la que decide si la limpieza fue
 * correcta: una consulta fallida no puede pasar por «no queda nada».
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import { cabeceras, evaluarLimpieza, firmarJwt, resumen } from "./pruebas-api.mjs";

const SECRETO = "secreto-ficticio-de-pruebas";

const SIN_FILAS = { estado: 200, cuerpo: [] };
const SIN_USUARIOS = { estado: 200, cuerpo: { users: [] } };
const CON_UN_USUARIO = {
  estado: 200,
  cuerpo: { users: [{ id: "1", email: "prueba@ejemplo.invalid" }] },
};

test("firmarJwt produce un JWT de tres partes", () => {
  const jwt = firmarJwt(SECRETO, "http://127.0.0.1:54331/auth/v1", "anon");
  assert.equal(jwt.split(".").length, 3);
  assert.equal(jwt.startsWith("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9."), true);
});

test("firmarJwt incluye el rol y el emisor indicados", () => {
  const jwt = firmarJwt(SECRETO, "http://127.0.0.1:54331/auth/v1", "service_role");
  const cuerpo = JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString("utf8"));
  assert.equal(cuerpo.role, "service_role");
  assert.equal(cuerpo.iss, "http://127.0.0.1:54331/auth/v1");
  assert.equal(cuerpo.ref, "alertavereda-lab-qa");
  assert.equal(cuerpo.exp > cuerpo.iat, true);
});

test("firmarJwt cambia la firma si cambia el secreto", () => {
  const a = firmarJwt(SECRETO, "emisor", "anon");
  const b = firmarJwt(`${SECRETO}-otro`, "emisor", "anon");
  assert.notEqual(a.split(".")[2], b.split(".")[2]);
});

test("cabeceras no incluye Authorization sin token", () => {
  const h = cabeceras("clave-anonima-ficticia");
  assert.equal(h.apikey, "clave-anonima-ficticia");
  assert.equal("Authorization" in h, false);
});

test("cabeceras incluye el token cuando existe", () => {
  const h = cabeceras("clave-anonima-ficticia", "token-ficticio");
  assert.equal(h.Authorization, "Bearer token-ficticio");
});

test("resumen conserva estado y cuerpo", () => {
  const r = resumen({ status: 201 }, [{ id: 1 }]);
  assert.deepEqual(r, { estado: 201, cuerpo: [{ id: 1 }] });
});

test("limpieza correcta solo si las dos consultas responden y no queda nada", () => {
  assert.deepEqual(evaluarLimpieza(SIN_FILAS, SIN_USUARIOS), {
    estado: "limpia",
    detalle: "0 filas, 0 usuarios",
  });
});

test("quedan filas: se informa de residuos, no de limpieza", () => {
  const r = evaluarLimpieza({ estado: 200, cuerpo: [{ propietario: "x" }] }, SIN_USUARIOS);
  assert.equal(r.estado, "residuos");
  assert.equal(r.detalle, "1 filas, 0 usuarios");
});

test("quedan usuarios ficticios: se informa de residuos", () => {
  const r = evaluarLimpieza(SIN_FILAS, CON_UN_USUARIO);
  assert.equal(r.estado, "residuos");
  assert.equal(r.detalle, "0 filas, 1 usuarios");
});

test("un usuario que no es ficticio no cuenta como residuo", () => {
  const r = evaluarLimpieza(SIN_FILAS, {
    estado: 200,
    cuerpo: { users: [{ email: "otro@ejemplo.com" }] },
  });
  assert.equal(r.estado, "limpia");
});

test("una consulta de usuarios fallida no se interpreta como limpieza", () => {
  const r = evaluarLimpieza(SIN_FILAS, { estado: 401, cuerpo: { message: "no autorizado" } });
  assert.equal(r.estado, "no-verificable");
  assert.match(r.detalle, /consulta de usuarios fallida \(HTTP 401\)/);
});

test("una consulta de filas fallida no se interpreta como limpieza", () => {
  const r = evaluarLimpieza({ estado: 500, cuerpo: null }, SIN_USUARIOS);
  assert.equal(r.estado, "no-verificable");
  assert.match(r.detalle, /consulta de filas fallida \(HTTP 500\)/);
});

test("una respuesta de usuarios sin lista se considera no verificable", () => {
  for (const cuerpo of [null, {}, { users: "no es una lista" }, []]) {
    const r = evaluarLimpieza(SIN_FILAS, { estado: 200, cuerpo });
    assert.equal(r.estado, "no-verificable", `cuerpo: ${JSON.stringify(cuerpo)}`);
  }
});

test("una respuesta de filas que no es lista se considera no verificable", () => {
  const r = evaluarLimpieza({ estado: 200, cuerpo: { message: "algo" } }, SIN_USUARIOS);
  assert.equal(r.estado, "no-verificable");
});

test("sin clave de servicio no se puede verificar la limpieza", () => {
  assert.equal(evaluarLimpieza(null, null).estado, "no-verificable");
});

test("un estado no numérico o ausente no se interpreta como éxito", () => {
  assert.equal(
    evaluarLimpieza({ estado: undefined, cuerpo: [] }, SIN_USUARIOS).estado,
    "no-verificable",
  );
  assert.equal(evaluarLimpieza(SIN_FILAS, { cuerpo: { users: [] } }).estado, "no-verificable");
});
