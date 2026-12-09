import assert from "node:assert/strict";
import test from "node:test";
import {
  administradorSinAsignacion,
  analizarReactivacion,
  construirCoberturaVeredas,
  construirTimelineAdministrativo,
  calcularIndicadoresAdministradores,
  filtrarAdministradores,
  filtrarCobertura,
  obtenerRelacionesTerritorialesAnomalas,
  obtenerAsignacionesVigentes,
  obtenerVeredasDisponibles,
  paginarLista,
  simularAccionAdministrativa,
} from "../src/lib/admin-administradores/logic.ts";

const fecha = "2026-12-07T12:00:00.000Z";
const village = (id, nombre = id) => ({ id, nombre, activa: true });
const admin = (id, estado = "activo", historial = []) => ({
  id,
  nombre: id,
  correo: `${id.toLowerCase()}@example.invalid`,
  telefono: null,
  cargoComunitario: "Cargo ficticio",
  estado,
  fechaSolicitud: "2025-12-31T12:00:00.000Z",
  fechaAprobacion: "2026-01-01T12:00:00.000Z",
  ultimaActividad: null,
  reportesGestionados: null,
  avisosPublicados: null,
  historial,
});
const assignment = (id, perfilId, veredaId, estado = "activa", vigenteHasta = null) => ({
  id,
  perfilId,
  veredaId,
  estado,
  vigenteDesde: "2026-01-02T12:00:00.000Z",
  vigenteHasta,
  motivo: null,
});
const dataBase = {
  administradores: [],
  asignaciones: [],
  veredas: [],
  solicitudesPendientes: [],
};

function action(tipo, perfilId, extra = {}) {
  return { tipo, perfilId, motivo: "Motivo sintético de prueba", fecha, ...extra };
}

test("el timeline agrupa la asignación inicial con la aprobación y conserva acciones posteriores ordenadas", () => {
  const perfil = admin("timeline", "retirado", [
    {
      id: "retirada",
      tipo: "retirada",
      fecha: "2026-01-07T12:00:00.000Z",
      veredaId: "v2",
      motivo: "Cierre del acceso.",
    },
    {
      id: "asignacion-inicial",
      tipo: "asignada",
      fecha: "2026-01-02T12:05:00.000Z",
      veredaId: "v1",
    },
    {
      id: "reasignacion",
      tipo: "reasignada",
      fecha: "2026-01-05T12:00:00.000Z",
      veredaId: "v2",
      veredaAnteriorId: "v1",
      veredaNuevaId: "v2",
      motivo: "Reorganización territorial.",
    },
    {
      id: "reactivacion",
      tipo: "reactivada",
      fecha: "2026-01-04T12:00:00.000Z",
      veredaId: "v1",
    },
    {
      id: "suspension",
      tipo: "suspendida",
      fecha: "2026-01-03T12:00:00.000Z",
      veredaId: "v1",
      motivo: "Revisión temporal.",
    },
    {
      id: "aprobacion",
      tipo: "aprobada",
      fecha: "2026-01-02T12:00:00.000Z",
      veredaId: "v1",
    },
  ]);
  perfil.fechaSolicitud = "2026-01-01T12:00:00.000Z";

  const timeline = construirTimelineAdministrativo(perfil);

  assert.deepEqual(
    timeline.map(({ tipo }) => tipo),
    ["enviada", "revision", "aprobada", "suspendida", "reactivada", "reasignada", "retirada"],
  );
  assert.equal(timeline[0]?.fecha, perfil.fechaSolicitud);
  assert.equal(timeline[1]?.fecha, null);
  assert.equal(timeline[2]?.fecha, "2026-01-02T12:00:00.000Z");
  assert.equal(timeline[2]?.veredaId, "v1");
  assert.equal(
    timeline.some(({ id }) => id === "asignacion-inicial"),
    false,
  );
  assert.equal(timeline[5]?.veredaAnteriorId, "v1");
  assert.equal(timeline[5]?.veredaNuevaId, "v2");
});

test("la cobertura cuenta veredas únicas con una sola asignación activa y excluye suspendidos", () => {
  const data = {
    ...dataBase,
    administradores: [admin("active"), admin("suspended", "suspendido")],
    asignaciones: [assignment("a1", "active", "v1"), assignment("a2", "suspended", "v2")],
    veredas: [village("v1"), village("v2"), village("v3")],
  };
  const metrics = calcularIndicadoresAdministradores(data);
  assert.equal(metrics.totalVeredas, 3);
  assert.equal(metrics.veredasCubiertas, 1);
  assert.equal(metrics.veredasSinCoberturaActiva, 2);
  assert.ok(Math.abs(metrics.porcentajeCobertura - 100 / 3) < 1e-10);
  assert.equal(metrics.suspendidas, 1);
});

test("distingue vacante, asignación suspendida y asociación inconsistente", () => {
  const data = {
    ...dataBase,
    administradores: [
      admin("suspended", "suspendido"),
      admin("active"),
      admin("retired", "retirado"),
    ],
    asignaciones: [
      assignment("a1", "suspended", "v-suspended"),
      assignment("a2", "active", "v-conflict"),
      assignment("a3", "retired", "v-conflict"),
    ],
    veredas: [village("v-vacant"), village("v-suspended"), village("v-conflict")],
  };
  const coverage = construirCoberturaVeredas(data);
  assert.equal(coverage.find((item) => item.vereda.id === "v-vacant")?.estado, "vacante");
  assert.equal(coverage.find((item) => item.vereda.id === "v-suspended")?.estado, "suspendida");
  assert.equal(coverage.find((item) => item.vereda.id === "v-conflict")?.estado, "inconsistente");
  assert.equal(coverage.find((item) => item.vereda.id === "v-conflict")?.administradorActivo, null);
});

test("Cobertura conserva todas las cuentas conocidas vinculadas a una vereda inconsistente", () => {
  const data = {
    ...dataBase,
    administradores: [
      admin("active"),
      admin("suspended", "suspendido"),
      admin("retired", "retirado"),
    ],
    asignaciones: [
      assignment("a1", "active", "v1"),
      assignment("a2", "suspended", "v1"),
      assignment("a3", "retired", "v1"),
    ],
    veredas: [village("v1")],
  };
  const row = construirCoberturaVeredas(data)[0];
  assert.equal(row?.estado, "inconsistente");
  assert.deepEqual(
    row?.administradoresRelacionados.map((item) => item.id),
    ["active", "suspended", "retired"],
  );
});

test("una asignación vigente sin perfil conocido se marca como inconsistente", () => {
  const coverage = construirCoberturaVeredas({
    ...dataBase,
    asignaciones: [assignment("orphan", "unknown", "v1")],
    veredas: [village("v1")],
  });
  assert.equal(coverage[0]?.estado, "inconsistente");
  assert.match(coverage[0]?.detalleInconsistencia ?? "", /sin perfil/);
});

test("la búsqueda por correo/vereda, filtros y paginación se aplican sobre el conjunto filtrado", () => {
  const data = {
    ...dataBase,
    administradores: [admin("Ana Pérez"), admin("Bruno Ejemplo"), admin("Carolina")],
    asignaciones: [
      { ...assignment("a1", "Ana Pérez", "v1"), motivo: null },
      { ...assignment("a2", "Bruno Ejemplo", "v2"), motivo: null },
    ],
    veredas: [village("v1", "La Esperanza"), village("v2", "El Cedro")],
  };
  data.administradores[1].correo = "bruno@ejemplo.invalid";
  const filtered = filtrarAdministradores(data, {
    busqueda: "CEDRO",
    veredaId: "",
    estado: "activo",
    asignacion: "todas",
    orden: "nombre",
  });
  assert.deepEqual(
    filtered.map((item) => item.id),
    ["Bruno Ejemplo"],
  );
  const paged = paginarLista(
    Array.from({ length: 13 }, (_, index) => index),
    1,
    6,
  );
  assert.equal(paged.pagina, 1);
  assert.equal(paged.paginas, 3);
  assert.equal(paged.desde, 7);
  assert.equal(paged.elementos.length, 6);
  assert.equal(administradorSinAsignacion(data, data.administradores[2]), true);
});

test("la cobertura se filtra y ordena sin convertir los pendientes en cobertura", () => {
  const data = {
    ...dataBase,
    administradores: [admin("active")],
    asignaciones: [assignment("a1", "active", "v1")],
    veredas: [village("v1", "La Palma"), village("v2", "La Esperanza")],
    solicitudesPendientes: [{ veredaId: "v2" }],
  };
  const results = filtrarCobertura(construirCoberturaVeredas(data), {
    busqueda: "la",
    estado: "vacante",
    orden: "vereda",
  });
  assert.equal(results.length, 1);
  assert.equal(results[0]?.solicitudesPendientes, 1);
  assert.equal(results[0]?.estado, "vacante");
});

test("la reactivación se bloquea cuando otra cuenta mantiene una asignación en la vereda", () => {
  const data = {
    ...dataBase,
    administradores: [admin("suspended", "suspendido"), admin("active")],
    asignaciones: [assignment("a1", "suspended", "v1"), assignment("a2", "active", "v1")],
    veredas: [village("v1", "La Palma")],
  };
  const evaluation = analizarReactivacion(data, data.administradores[0]);
  assert.equal(evaluation.permitida, false);
  assert.match(evaluation.motivo ?? "", /otro administrador activo/);
  assert.throws(
    () => simularAccionAdministrativa(data, action("reactivar", "suspended")),
    /otro administrador activo/,
  );
});

test("suspender conserva su asignación e historial previo y agrega un evento", () => {
  const data = {
    ...dataBase,
    administradores: [
      admin("active", "activo", [{ id: "approved", tipo: "aprobada", fecha, veredaId: null }]),
    ],
    asignaciones: [assignment("a1", "active", "v1")],
    veredas: [village("v1")],
  };
  const result = simularAccionAdministrativa(data, action("suspender", "active"));
  assert.equal(result.administradores[0]?.estado, "suspendido");
  assert.equal(obtenerAsignacionesVigentes(result.asignaciones).length, 1);
  assert.equal(result.administradores[0]?.historial.length, 2);
  assert.equal(result.administradores[0]?.historial[0]?.tipo, "aprobada");
  assert.equal(result.administradores[0]?.historial[1]?.tipo, "suspendida");
});

test("retirar conserva el perfil/historial y finaliza la asignación sin borrar datos", () => {
  const data = {
    ...dataBase,
    administradores: [
      admin("active", "activo", [{ id: "approved", tipo: "aprobada", fecha, veredaId: null }]),
    ],
    asignaciones: [assignment("a1", "active", "v1")],
    veredas: [village("v1")],
  };
  const result = simularAccionAdministrativa(data, action("retirar", "active"));
  assert.equal(result.administradores.length, 1);
  assert.equal(result.administradores[0]?.estado, "retirado");
  assert.equal(result.administradores[0]?.historial.length, 2);
  assert.equal(result.asignaciones[0]?.estado, "revocada");
  assert.equal(result.asignaciones[0]?.vigenteHasta, fecha);
});

test("reasignar cierra la relación anterior, crea otra y conserva la línea temporal", () => {
  const data = {
    ...dataBase,
    administradores: [
      admin("active", "activo", [{ id: "approved", tipo: "aprobada", fecha, veredaId: null }]),
    ],
    asignaciones: [assignment("a1", "active", "v1")],
    veredas: [village("v1"), village("v2")],
  };
  const result = simularAccionAdministrativa(data, action("asignar", "active", { veredaId: "v2" }));
  assert.equal(result.asignaciones.length, 2);
  assert.equal(result.asignaciones[0]?.estado, "revocada");
  assert.equal(result.asignaciones[1]?.veredaId, "v2");
  assert.equal(result.administradores[0]?.historial.length, 2);
  assert.equal(result.administradores[0]?.historial[1]?.tipo, "reasignada");
  assert.equal(result.administradores[0]?.historial[1]?.veredaAnteriorId, "v1");
});

test("asignar/reasignar nunca crea una ocupación duplicada y el motivo es obligatorio", () => {
  const data = {
    ...dataBase,
    administradores: [admin("a1"), admin("a2")],
    asignaciones: [assignment("current", "a2", "v2")],
    veredas: [village("v1"), village("v2")],
  };
  assert.throws(
    () => simularAccionAdministrativa(data, action("asignar", "a1", { veredaId: "v2" })),
    /no se creó una asignación duplicada/,
  );
  assert.throws(
    () => simularAccionAdministrativa(data, action("asignar", "a2", { veredaId: "v2" })),
    /ya es la asignación vigente/,
  );
  assert.throws(
    () =>
      simularAccionAdministrativa(data, {
        ...action("asignar", "a1", { veredaId: "v1" }),
        motivo: " ",
      }),
    /motivo/,
  );
});

test("el selector excluye la vereda actual y bloquea perfiles con relaciones múltiples", () => {
  const data = {
    ...dataBase,
    administradores: [admin("a1"), admin("a2")],
    asignaciones: [assignment("a1-current", "a1", "v1"), assignment("a2-current", "a2", "v2")],
    veredas: [village("v1"), village("v2"), village("v3")],
  };
  assert.deepEqual(
    obtenerVeredasDisponibles(data, "a1").map((item) => item.id),
    ["v3"],
  );
  data.asignaciones.push(assignment("a1-duplicate", "a1", "v3"));
  assert.deepEqual(obtenerVeredasDisponibles(data, "a1"), []);
});

test("no permite reactivar una cuenta retirada como si estuviera suspendida", () => {
  const data = { ...dataBase, administradores: [admin("retired", "retirado")] };
  const result = analizarReactivacion(data, data.administradores[0]);
  assert.equal(result.permitida, false);
  assert.match(result.motivo ?? "", /nueva decisión administrativa/);
});

test("el filtro territorial separa asignaciones vigentes del estado de cuenta", () => {
  const data = {
    ...dataBase,
    administradores: [
      admin("Activo con asignación"),
      admin("Activo sin asignación"),
      admin("Suspendido con relación", "suspendido"),
      admin("Retirado sin relación", "retirado"),
      admin("Retirado con relación inconsistente", "retirado"),
    ],
    asignaciones: [
      assignment("a-activo", "Activo con asignación", "v-esperanza"),
      assignment("a-suspendido", "Suspendido con relación", "v-cedro"),
      assignment("a-retirado", "Retirado con relación inconsistente", "v-palma"),
    ],
    veredas: [
      village("v-esperanza", "La Esperanza"),
      village("v-cedro", "El Cedro"),
      village("v-palma", "La Palma"),
    ],
  };
  const filtros = {
    busqueda: "",
    veredaId: "",
    estado: "todos",
    asignacion: "con-asignacion",
    orden: "nombre",
  };

  assert.deepEqual(
    filtrarAdministradores(data, filtros).map((item) => item.id),
    ["Activo con asignación", "Retirado con relación inconsistente", "Suspendido con relación"],
  );
  assert.deepEqual(
    filtrarAdministradores(data, { ...filtros, asignacion: "sin-asignacion" }).map(
      (item) => item.id,
    ),
    ["Activo sin asignación", "Retirado sin relación"],
  );
  assert.deepEqual(
    filtrarAdministradores(data, {
      ...filtros,
      busqueda: "cedro",
      veredaId: "v-cedro",
    }).map((item) => item.id),
    ["Suspendido con relación"],
  );
});

test("Cobertura maneja catálogo vacío, completa y nula sin alterar el denominador activo", () => {
  const vacio = { ...dataBase, veredas: [] };
  assert.deepEqual(construirCoberturaVeredas(vacio), []);
  assert.equal(calcularIndicadoresAdministradores(vacio).porcentajeCobertura, 0);

  const completaConCatalogo = {
    ...dataBase,
    administradores: [admin("active")],
    asignaciones: [assignment("a1", "active", "v1")],
    veredas: [village("v1"), { id: "v-inactiva", nombre: "Vereda Inactiva", activa: false }],
  };
  assert.deepEqual(
    construirCoberturaVeredas(completaConCatalogo).map((item) => item.vereda.id),
    ["v1"],
  );
  assert.equal(calcularIndicadoresAdministradores(completaConCatalogo).totalVeredas, 1);
  assert.equal(calcularIndicadoresAdministradores(completaConCatalogo).porcentajeCobertura, 100);

  const nula = {
    ...dataBase,
    veredas: [village("v1"), village("v2")],
  };
  const indicadoresNulos = calcularIndicadoresAdministradores(nula);
  assert.equal(indicadoresNulos.totalVeredas, 2);
  assert.equal(indicadoresNulos.veredasCubiertas, 0);
  assert.equal(indicadoresNulos.porcentajeCobertura, 0);
});

test("asignaciones duplicadas en una vereda se identifican como inconsistentes", () => {
  const data = {
    ...dataBase,
    administradores: [admin("a1"), admin("a2")],
    asignaciones: [assignment("a1-v1", "a1", "v1"), assignment("a2-v1", "a2", "v1")],
    veredas: [village("v1")],
  };
  const coverage = construirCoberturaVeredas(data);

  assert.equal(coverage.length, 1);
  assert.equal(coverage[0]?.estado, "inconsistente");
  assert.equal(calcularIndicadoresAdministradores(data).veredasCubiertas, 0);
  assert.equal(calcularIndicadoresAdministradores(data).porcentajeCobertura, 0);
});

test("relaciones con veredas inactivas o desconocidas se advierten sin aumentar el denominador", () => {
  const data = {
    ...dataBase,
    administradores: [admin("inactiva"), admin("desconocida")],
    asignaciones: [
      assignment("a-inactiva", "inactiva", "v-inactiva"),
      assignment("a-desconocida", "desconocida", "v-no-catalogada"),
    ],
    veredas: [village("v-activa"), { id: "v-inactiva", nombre: "Vereda Inactiva", activa: false }],
  };
  const anomalies = obtenerRelacionesTerritorialesAnomalas(data);
  const metrics = calcularIndicadoresAdministradores(data);

  assert.deepEqual(
    anomalies.map((item) => ({ tipo: item.tipo, veredaId: item.veredaId })),
    [
      { tipo: "vereda-inactiva", veredaId: "v-inactiva" },
      { tipo: "vereda-desconocida", veredaId: "v-no-catalogada" },
    ],
  );
  assert.equal(metrics.totalVeredas, 1);
  assert.deepEqual(
    construirCoberturaVeredas(data).map((item) => item.vereda.id),
    ["v-activa"],
  );
});
