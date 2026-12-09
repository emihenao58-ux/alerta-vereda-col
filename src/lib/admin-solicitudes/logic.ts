import type {
  AdminSolicitudAsignacionActiva,
  AdminSolicitudEvento,
  AdminSolicitudEventoTipo,
  AdminSolicitudVista,
} from "./types";

export const ESTADOS_SOLICITUDES_VISIBLES = ["pendiente", "rechazada"] as const;
export type EstadoSolicitudVisible = (typeof ESTADOS_SOLICITUDES_VISIBLES)[number];
export type FiltroEstadoSolicitud = EstadoSolicitudVisible | "todas";

export interface HitoTimelineSolicitud {
  tipo: "enviada" | "revision" | "rechazada";
  fecha: string | null;
  estadoVisual: "completado" | "actual" | "rechazado";
  detalle: string | null;
}

export interface DialogoRechazoSolicitudEstado {
  abierto: boolean;
  solicitudId: string | null;
  motivo: string;
}

export type DialogoRechazoSolicitudAccion =
  | { tipo: "abrir"; solicitudId: string }
  | { tipo: "editar-motivo"; motivo: string }
  | { tipo: "cerrar" };

export const ESTADO_DIALOGO_RECHAZO_CERRADO: DialogoRechazoSolicitudEstado = {
  abierto: false,
  solicitudId: null,
  motivo: "",
};

export function reducirDialogoRechazoSolicitud(
  estado: DialogoRechazoSolicitudEstado,
  accion: DialogoRechazoSolicitudAccion,
): DialogoRechazoSolicitudEstado {
  if (accion.tipo === "abrir") {
    return { abierto: true, solicitudId: accion.solicitudId, motivo: "" };
  }
  if (accion.tipo === "editar-motivo") {
    return estado.abierto ? { ...estado, motivo: accion.motivo } : estado;
  }
  return { ...ESTADO_DIALOGO_RECHAZO_CERRADO };
}

export function normalizarTextoSolicitud(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es-CO")
    .trim();
}

export function normalizarMotivoRechazo(value: string): string {
  return value.trim();
}

export function exigirAccionesSolicitudEnDemo(demoHabilitada: boolean): void {
  if (!demoHabilitada) {
    throw new Error("Las decisiones de Solicitudes solo están habilitadas en la DEMO aislada.");
  }
}

export function obtenerSolicitudesEnBandeja(
  solicitudes: AdminSolicitudVista[],
): AdminSolicitudVista[] {
  return solicitudes.filter(
    (solicitud) => solicitud.estado === "pendiente" || solicitud.estado === "rechazada",
  );
}

export function contarSolicitudesPendientes(solicitudes: AdminSolicitudVista[]): number {
  return solicitudes.filter((solicitud) => solicitud.estado === "pendiente").length;
}

function mesEnColombia(fecha: Date): string | null {
  if (Number.isNaN(fecha.getTime())) return null;
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(fecha);
  const anio = partes.find((parte) => parte.type === "year")?.value;
  const mes = partes.find((parte) => parte.type === "month")?.value;
  return anio && mes ? `${anio}-${mes}` : null;
}

export function contarSolicitudesRecibidasEsteMes(
  solicitudes: AdminSolicitudVista[],
  fechaReferencia: Date = new Date(),
): number {
  const mesActual = mesEnColombia(fechaReferencia);
  if (!mesActual) return 0;
  return solicitudes.filter(
    (solicitud) => mesEnColombia(new Date(solicitud.fechaSolicitud)) === mesActual,
  ).length;
}

export function filtrarSolicitudesAdmin(
  solicitudes: AdminSolicitudVista[],
  options: {
    busqueda: string;
    veredaId: string;
    estado: FiltroEstadoSolicitud;
    veredasPorId: ReadonlyMap<string, string>;
  },
): AdminSolicitudVista[] {
  const busqueda = normalizarTextoSolicitud(options.busqueda);

  return obtenerSolicitudesEnBandeja(solicitudes).filter((solicitud) => {
    if (options.veredaId && solicitud.veredaSolicitadaId !== options.veredaId) return false;
    if (options.estado !== "todas" && solicitud.estado !== options.estado) return false;
    if (!busqueda) return true;

    const vereda = solicitud.veredaSolicitadaId
      ? (options.veredasPorId.get(solicitud.veredaSolicitadaId) ?? "")
      : "";
    const texto = normalizarTextoSolicitud(
      [solicitud.nombre, solicitud.correo ?? "", vereda].join(" "),
    );
    return texto.includes(busqueda);
  });
}

function eventoPorTipo(
  eventos: AdminSolicitudEvento[],
  tipo: AdminSolicitudEventoTipo,
): AdminSolicitudEvento | undefined {
  return eventos.find((evento) => evento.tipo === tipo);
}

export function construirTimelineSolicitud(
  solicitud: AdminSolicitudVista,
): HitoTimelineSolicitud[] {
  const eventos = solicitud.historial ?? [];
  const enviada = eventoPorTipo(eventos, "enviada");
  const rechazada = eventoPorTipo(eventos, "rechazada");
  const hitos: HitoTimelineSolicitud[] = [
    {
      tipo: "enviada",
      fecha: enviada?.fecha ?? solicitud.fechaSolicitud,
      estadoVisual: "completado",
      detalle: null,
    },
    {
      tipo: "revision",
      fecha: null,
      estadoVisual: solicitud.estado === "pendiente" ? "actual" : "completado",
      detalle: null,
    },
  ];

  if (solicitud.estado === "rechazada") {
    hitos.push({
      tipo: "rechazada",
      fecha: rechazada?.fecha ?? null,
      estadoVisual: "rechazado",
      detalle: rechazada?.motivo?.trim() || null,
    });
  }

  return hitos;
}

export function simularAprobacionSolicitud(
  solicitudes: AdminSolicitudVista[],
  asignacionesActivas: AdminSolicitudAsignacionActiva[],
  perfilId: string,
  veredaSolicitadaId: string,
  fecha: string,
): { solicitudes: AdminSolicitudVista[]; asignacionesActivas: AdminSolicitudAsignacionActiva[] } {
  if (!perfilId || !veredaSolicitadaId) {
    throw new Error("No se puede aprobar una solicitud sin perfil y vereda solicitada.");
  }

  const solicitud = solicitudes.find((item) => item.id === perfilId);
  if (!solicitud || solicitud.estado !== "pendiente") {
    throw new Error("La solicitud DEMO ya no está pendiente.");
  }
  if (solicitud.veredaSolicitadaId !== veredaSolicitadaId) {
    throw new Error("La simulación solo permite asignar la vereda solicitada.");
  }
  if (asignacionesActivas.some((asignacion) => asignacion.veredaId === veredaSolicitadaId)) {
    throw new Error(
      "La vereda ficticia ya tiene una asignación activa; no se realizó el reemplazo.",
    );
  }

  return {
    solicitudes: solicitudes.map((item) =>
      item.id === perfilId
        ? {
            ...item,
            estado: "aprobada" as const,
            historial: [
              ...item.historial.map((evento) => ({ ...evento })),
              { tipo: "aprobada" as const, fecha },
            ],
          }
        : item,
    ),
    asignacionesActivas: [
      ...asignacionesActivas,
      { veredaId: veredaSolicitadaId, perfilId, vigenteHasta: null },
    ],
  };
}

export function simularRechazoSolicitud(
  solicitudes: AdminSolicitudVista[],
  perfilId: string,
  motivo: string,
  fecha: string,
): AdminSolicitudVista[] {
  const motivoLimpio = normalizarMotivoRechazo(motivo);
  if (!perfilId || !motivoLimpio) {
    throw new Error("Para rechazar una solicitud debes indicar un motivo.");
  }

  const solicitud = solicitudes.find((item) => item.id === perfilId);
  if (!solicitud || solicitud.estado !== "pendiente") {
    throw new Error("La solicitud DEMO ya no está pendiente.");
  }

  return solicitudes.map((item) =>
    item.id === perfilId
      ? {
          ...item,
          estado: "rechazada" as const,
          historial: [
            ...item.historial.map((evento) => ({ ...evento })),
            { tipo: "rechazada" as const, fecha, motivo: motivoLimpio },
          ],
        }
      : item,
  );
}
