import assert from "node:assert/strict";
import { test } from "node:test";
import { getReportPageCount, getReportPageRange } from "../src/lib/admin-report-pagination.ts";
import {
  construirTimelineSolicitud,
  contarSolicitudesPendientes,
  contarSolicitudesRecibidasEsteMes,
  ESTADO_DIALOGO_RECHAZO_CERRADO,
  exigirAccionesSolicitudEnDemo,
  filtrarSolicitudesAdmin,
  normalizarMotivoRechazo,
  obtenerSolicitudesEnBandeja,
  reducirDialogoRechazoSolicitud,
  simularAprobacionSolicitud,
  simularRechazoSolicitud,
} from "../src/lib/admin-solicitudes/logic.ts";

const veredas = new Map([
  ["v-demo-01", "La Esperanza (DEMO)"],
  ["v-demo-02", "El Cedro (DEMO)"],
  ["v-demo-03", "La Palma (DEMO)"],
]);

function crearSolicitud(overrides = {}) {
  const fechaSolicitud = overrides.fechaSolicitud ?? "2026-12-07T10:05:00-05:00";
  const id = overrides.id ?? "demo-pendiente";
  return {
    id,
    nombre: "María Prueba",
    correo: "maria@example.invalid",
    telefono: null,
    cargoComunitario: null,
    veredaSolicitadaId: "v-demo-01",
    fechaSolicitud,
    estado: "pendiente",
    motivoSolicitante: null,
    historial: [{ tipo: "enviada", fecha: fechaSolicitud }],
    ...overrides,
  };
}

const solicitudes = [
  crearSolicitud({ id: "demo-1", nombre: "María Prueba", correo: "maria@example.invalid" }),
  crearSolicitud({
    id: "demo-2",
    nombre: "José Muestra",
    correo: "jose@example.invalid",
    veredaSolicitadaId: "v-demo-02",
    fechaSolicitud: "2026-12-03T16:10:00-05:00",
    estado: "rechazada",
    historial: [
      { tipo: "enviada", fecha: "2026-12-03T16:10:00-05:00" },
      {
        tipo: "rechazada",
        fecha: "2026-12-03T17:05:00-05:00",
        motivo: "Información pendiente de completar.",
      },
    ],
  }),
  crearSolicitud({
    id: "demo-3",
    nombre: "Ángela Aprobada",
    correo: "angela@example.invalid",
    fechaSolicitud: "2026-12-04T09:20:00-05:00",
    estado: "aprobada",
    historial: [
      { tipo: "enviada", fecha: "2026-12-04T09:20:00-05:00" },
      { tipo: "aprobada", fecha: "2026-12-04T10:30:00-05:00" },
    ],
  }),
  crearSolicitud({
    id: "demo-4",
    nombre: "Elena Suspendida",
    veredaSolicitadaId: "v-demo-03",
    fechaSolicitud: "2026-11-30T13:15:00-05:00",
    estado: "suspendida",
    historial: [
      { tipo: "enviada", fecha: "2026-11-30T13:15:00-05:00" },
      { tipo: "aprobada", fecha: "2026-11-30T15:05:00-05:00" },
      { tipo: "suspendida", fecha: "2026-12-02T09:00:00-05:00", motivo: "Prueba" },
      { tipo: "reactivada", fecha: "2026-12-03T09:00:00-05:00" },
    ],
  }),
  crearSolicitud({
    id: "demo-5",
    nombre: "Pablo Retirado",
    fechaSolicitud: "2026-11-29T10:45:00-05:00",
    estado: "retirada",
    historial: [
      { tipo: "enviada", fecha: "2026-11-29T10:45:00-05:00" },
      { tipo: "aprobada", fecha: "2026-11-29T11:30:00-05:00" },
      { tipo: "retirada", fecha: "2026-12-01T08:15:00-05:00", motivo: "Prueba" },
    ],
  }),
];

test("la búsqueda normaliza tildes y busca por nombre, correo y vereda", () => {
  const porNombre = filtrarSolicitudesAdmin(solicitudes, {
    busqueda: "maria",
    veredaId: "",
    estado: "todas",
    veredasPorId: veredas,
  });
  const porCorreo = filtrarSolicitudesAdmin(solicitudes, {
    busqueda: "jose@example.invalid",
    veredaId: "",
    estado: "todas",
    veredasPorId: veredas,
  });
  const porVereda = filtrarSolicitudesAdmin(solicitudes, {
    busqueda: "esperanza",
    veredaId: "",
    estado: "todas",
    veredasPorId: veredas,
  });

  assert.deepEqual(
    porNombre.map(({ id }) => id),
    ["demo-1"],
  );
  assert.deepEqual(
    porCorreo.map(({ id }) => id),
    ["demo-2"],
  );
  assert.deepEqual(
    porVereda.map(({ id }) => id),
    ["demo-1"],
  );
});

test("los filtros de vereda y estado se aplican sobre la bandeja pendiente/rechazada", () => {
  const filtradas = filtrarSolicitudesAdmin(solicitudes, {
    busqueda: "",
    veredaId: "v-demo-02",
    estado: "rechazada",
    veredasPorId: veredas,
  });

  assert.deepEqual(
    filtradas.map(({ id }) => id),
    ["demo-2"],
  );
});

test("la lista conserva la paginación de seis registros por página", () => {
  const sieteSolicitudes = Array.from({ length: 7 }, (_, indice) =>
    crearSolicitud({ id: `pagina-${indice + 1}` }),
  );
  const bandeja = obtenerSolicitudesEnBandeja(sieteSolicitudes);
  const paginas = getReportPageCount(bandeja.length, 6);
  const primera = getReportPageRange(0, 6);
  const segunda = getReportPageRange(1, 6);

  assert.equal(paginas, 2);
  assert.deepEqual(
    bandeja.slice(primera.from, primera.to + 1).map(({ id }) => id),
    ["pagina-1", "pagina-2", "pagina-3", "pagina-4", "pagina-5", "pagina-6"],
  );
  assert.deepEqual(
    bandeja.slice(segunda.from, segunda.to + 1).map(({ id }) => id),
    ["pagina-7"],
  );
});

test("la bandeja excluye aprobadas, suspendidas y retiradas y conserva rechazadas", () => {
  assert.deepEqual(
    obtenerSolicitudesEnBandeja(solicitudes).map(({ id, estado }) => ({ id, estado })),
    [
      { id: "demo-1", estado: "pendiente" },
      { id: "demo-2", estado: "rechazada" },
    ],
  );
});

test("los contadores no dependen de los filtros e incluyen aprobadas recibidas este mes", () => {
  const filtradas = filtrarSolicitudesAdmin(solicitudes, {
    busqueda: "",
    veredaId: "",
    estado: "rechazada",
    veredasPorId: veredas,
  });

  assert.equal(filtradas.length, 1);
  assert.equal(contarSolicitudesPendientes(solicitudes), 1);
  assert.equal(contarSolicitudesRecibidasEsteMes(solicitudes, new Date("2026-12-15T17:00:00Z")), 3);
});

test("el conteo mensual usa el mes calendario de Colombia y omite fechas inválidas", () => {
  const casos = [
    crearSolicitud({ id: "antes", fechaSolicitud: "2026-12-01T04:30:00.000Z" }),
    crearSolicitud({ id: "despues", fechaSolicitud: "2026-12-01T05:30:00.000Z" }),
    crearSolicitud({ id: "invalida", fechaSolicitud: "no-es-fecha" }),
  ];

  assert.equal(contarSolicitudesRecibidasEsteMes(casos, new Date("2026-12-01T05:45:00.000Z")), 1);
});

test("la aprobación DEMO oculta la solicitud de la bandeja, crea asignación y conserva el historial", () => {
  const original = [crearSolicitud({ id: "aprobar-1" })];
  const resultado = simularAprobacionSolicitud(
    original,
    [],
    "aprobar-1",
    "v-demo-01",
    "2026-12-07T16:00:00-05:00",
  );

  assert.equal(original[0].estado, "pendiente", "la entrada original no se muta");
  assert.equal(resultado.solicitudes[0].estado, "aprobada");
  assert.equal(obtenerSolicitudesEnBandeja(resultado.solicitudes).length, 0);
  assert.deepEqual(
    resultado.solicitudes[0].historial.map(({ tipo }) => tipo),
    ["enviada", "aprobada"],
  );
  assert.deepEqual(resultado.asignacionesActivas, [
    { veredaId: "v-demo-01", perfilId: "aprobar-1", vigenteHasta: null },
  ]);
});

test("la aprobación DEMO rechaza veredas ocupadas sin cambiar estado ni asignaciones", () => {
  const original = [crearSolicitud({ id: "ocupada-1" })];
  const asignaciones = [{ veredaId: "v-demo-01", perfilId: "admin-existente", vigenteHasta: null }];

  assert.throws(
    () =>
      simularAprobacionSolicitud(
        original,
        asignaciones,
        "ocupada-1",
        "v-demo-01",
        "2026-12-07T16:00:00Z",
      ),
    /asignación activa/,
  );
  assert.equal(original[0].estado, "pendiente");
  assert.equal(asignaciones.length, 1);
});

test("el rechazo DEMO exige motivo no vacío, conserva el historial y registra el motivo confirmado", () => {
  const original = [crearSolicitud({ id: "rechazar-1" })];
  const resultado = simularRechazoSolicitud(
    original,
    "rechazar-1",
    "  Falta completar la información.  ",
    "2026-12-07T16:10:00-05:00",
  );

  assert.equal(original[0].estado, "pendiente");
  assert.equal(resultado[0].estado, "rechazada");
  assert.deepEqual(resultado[0].historial, [
    { tipo: "enviada", fecha: original[0].fechaSolicitud },
    {
      tipo: "rechazada",
      fecha: "2026-12-07T16:10:00-05:00",
      motivo: "Falta completar la información.",
    },
  ]);
  assert.equal(obtenerSolicitudesEnBandeja(resultado).length, 1);
  assert.equal(normalizarMotivoRechazo("   "), "");
  assert.throws(
    () => simularRechazoSolicitud(original, "rechazar-1", "  ", "2026-12-07T16:10:00Z"),
    /motivo/,
  );
});

test("cancelar el diálogo limpia su estado sin generar una acción de rechazo", () => {
  const abierto = reducirDialogoRechazoSolicitud(ESTADO_DIALOGO_RECHAZO_CERRADO, {
    tipo: "abrir",
    solicitudId: "cancelar-1",
  });
  const conMotivo = reducirDialogoRechazoSolicitud(abierto, {
    tipo: "editar-motivo",
    motivo: "Motivo que no debe confirmarse",
  });
  const cancelado = reducirDialogoRechazoSolicitud(conMotivo, { tipo: "cerrar" });

  assert.deepEqual(cancelado, ESTADO_DIALOGO_RECHAZO_CERRADO);
});

test("En revisión es un hito visual sin fecha ni evento ficticio y se completa al decidir", () => {
  const timeline = construirTimelineSolicitud(solicitudes[0]);
  assert.deepEqual(
    timeline.map(({ tipo }) => tipo),
    ["enviada", "revision"],
  );
  assert.equal(timeline[0].fecha, solicitudes[0].fechaSolicitud);
  assert.equal(timeline[1].fecha, null);
  assert.equal(timeline[1].estadoVisual, "actual");
  assert.equal(
    solicitudes[0].historial.some(({ tipo }) => tipo === "revision"),
    false,
  );

  const rechazada = crearSolicitud({
    id: "rechazo-con-historial",
    estado: "rechazada",
    historial: [
      { tipo: "enviada", fecha: "2026-12-01T10:00:00-05:00" },
      { tipo: "rechazada", fecha: "2026-12-01T12:00:00-05:00", motivo: "Motivo visible" },
    ],
  });
  const timelineRechazo = construirTimelineSolicitud(rechazada);

  assert.deepEqual(
    timelineRechazo.map(({ tipo }) => tipo),
    ["enviada", "revision", "rechazada"],
  );
  assert.equal(timelineRechazo[1].fecha, null);
  assert.equal(timelineRechazo[1].estadoVisual, "completado");
  assert.equal(timelineRechazo[2].fecha, "2026-12-01T12:00:00-05:00");
  assert.equal(timelineRechazo[2].detalle, "Motivo visible");
  assert.equal(rechazada.historial.length, 2, "no se inventa un evento de revisión");
});

test("las mutaciones de Solicitudes se permiten en DEMO y fallan cerradas fuera de ella", () => {
  assert.doesNotThrow(() => exigirAccionesSolicitudEnDemo(true));
  assert.throws(
    () => exigirAccionesSolicitudEnDemo(false),
    /solo están habilitadas en la DEMO aislada/,
  );
});
