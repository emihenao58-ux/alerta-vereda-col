/**
 * Pruebas del módulo de red del laboratorio.
 * Todas usan datos ficticios; ninguna crea redes ni contenedores.
 *
 * Ejecutar con: node --test scripts/backend-qa/
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  ipAEntero,
  cidrARango,
  seSolapan,
  elegirSubredLibre,
  planificarRed,
  interpretarPublicaciones,
  OPCION_LOCALHOST,
  VALOR_LOCALHOST,
  ETIQUETA_PROYECTO,
  VALOR_PROYECTO,
  NOMBRE_RED,
} from "./red-laboratorio.mjs";

test("ipAEntero convierte direcciones válidas y rechaza las inválidas", () => {
  assert.equal(ipAEntero("0.0.0.0"), 0);
  assert.equal(ipAEntero("172.28.0.1"), 0xac1c0001);
  assert.equal(ipAEntero("256.1.1.1"), null);
  assert.equal(ipAEntero("172.28.0"), null);
  assert.equal(ipAEntero("abc"), null);
});

test("cidrARango calcula el rango de una subred", () => {
  const r = cidrARango("172.28.0.0/24");
  assert.equal(r.inicio, ipAEntero("172.28.0.0"));
  assert.equal(r.fin, ipAEntero("172.28.0.255"));
  assert.equal(cidrARango("no-es-cidr"), null);
});

test("seSolapan detecta solapamientos reales y no inventa conflictos", () => {
  assert.equal(seSolapan("172.28.0.0/24", "172.28.0.0/16"), true);
  assert.equal(seSolapan("172.28.0.0/24", "172.29.0.0/24"), false);
  assert.equal(seSolapan("172.28.0.0/24", "10.0.0.0/8"), false);
  // Ante entradas inválidas se asume conflicto (criterio conservador).
  assert.equal(seSolapan("172.28.0.0/24", "basura"), true);
});

test("elegirSubredLibre evita subredes ocupadas y avisa cuando no hay ninguna", () => {
  assert.equal(elegirSubredLibre(["172.17.0.0/16", "127.0.0.0/8"]), "172.28.0.0/24");
  assert.equal(
    elegirSubredLibre(["172.28.0.0/16"]),
    "172.29.0.0/24",
    "si la primera candidata está contenida en una red en uso, debe pasar a la siguiente",
  );
  assert.equal(
    elegirSubredLibre([
      "172.28.0.0/24",
      "172.29.0.0/24",
      "172.30.0.0/24",
      "172.31.0.0/24",
      "10.201.0.0/24",
      "10.202.0.0/24",
    ]),
    null,
  );
});

test("planificarRed reutiliza una red propia ya existente", () => {
  const plan = planificarRed({
    inspeccionar: () => ({
      existe: true,
      id: "ficticia",
      driver: "bridge",
      subred: "172.28.0.0/24",
      publicacion: VALOR_LOCALHOST,
      etiquetas: { [ETIQUETA_PROYECTO]: VALOR_PROYECTO },
    }),
  });
  assert.equal(plan.accion, "reutilizar");
  assert.equal(plan.subred, "172.28.0.0/24");
});

test("planificarRed aborta si la red homónima no es del laboratorio", () => {
  const plan = planificarRed({
    inspeccionar: () => ({
      existe: true,
      driver: "bridge",
      subred: "172.28.0.0/24",
      publicacion: VALOR_LOCALHOST,
      etiquetas: {},
    }),
  });
  assert.equal(plan.accion, "abortar");
  assert.match(plan.motivo, new RegExp(NOMBRE_RED));
});

test("planificarRed aborta si la red existe pero publica fuera de localhost", () => {
  const plan = planificarRed({
    inspeccionar: () => ({
      existe: true,
      driver: "bridge",
      subred: "172.28.0.0/24",
      publicacion: "0.0.0.0",
      etiquetas: { [ETIQUETA_PROYECTO]: VALOR_PROYECTO },
    }),
  });
  assert.equal(plan.accion, "abortar");
  assert.match(plan.motivo, /restrecha|restringida|127\.0\.0\.1/);
});

test("planificarRed crea con subred libre cuando no existe", () => {
  const plan = planificarRed({
    inspeccionar: () => ({ existe: false }),
    enUso: ["172.17.0.0/16"],
  });
  assert.equal(plan.accion, "crear");
  assert.equal(plan.subred, "172.28.0.0/24");
});

test("planificarRed aborta si no queda ninguna subred libre", () => {
  const plan = planificarRed({
    inspeccionar: () => ({ existe: false }),
    enUso: ["172.0.0.0/8", "10.0.0.0/8"],
  });
  assert.equal(plan.accion, "abortar");
  assert.match(plan.motivo, /subred candidata/);
});

test("interpretarPublicaciones acepta solo direcciones locales", () => {
  const salida = [
    "supabase_kong_x|127.0.0.1:54331->8000/tcp",
    "supabase_db_x|127.0.0.1:54332->5432/tcp, [::1]:54332->5432/tcp",
    "supabase_studio_x|0.0.0.0:54335->3000/tcp",
  ].join("\n");
  const r = interpretarPublicaciones(salida);
  assert.equal(r.publicaciones.length, 4);
  assert.equal(r.externas.length, 1);
  assert.equal(r.externas[0].direccion, "0.0.0.0");
  assert.equal(r.ok, false);
});

test("interpretarPublicaciones acepta una salida totalmente local", () => {
  const salida =
    "supabase_kong_x|127.0.0.1:54331->8000/tcp\nsupabase_db_x|127.0.0.1:54332->5432/tcp";
  const r = interpretarPublicaciones(salida);
  assert.equal(r.ok, true);
  assert.equal(r.externas.length, 0);
});

test("los puertos solo expuestos no cuentan como publicados", () => {
  const salida = [
    "supabase_kong_x|127.0.0.1:54331->8000/tcp, 8001/tcp, 8443-8444/tcp",
    "supabase_rest_x|3000/tcp",
  ].join("\n");
  const r = interpretarPublicaciones(salida);
  assert.equal(r.ok, true);
  assert.equal(r.publicaciones.length, 1);
  assert.equal(r.externas.length, 0);
});

test("interpretarPublicaciones tolera entradas vacías y sin puertos", () => {
  assert.equal(interpretarPublicaciones("").ok, true);
  assert.equal(interpretarPublicaciones("contenedor|").ok, true);
});

test("la opción de localhost usada es la que documenta Supabase", () => {
  assert.equal(OPCION_LOCALHOST, "com.docker.network.bridge.host_binding_ipv4");
  assert.equal(VALOR_LOCALHOST, "127.0.0.1");
});
