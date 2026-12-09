export type AdminSolicitudEstado =
  "pendiente" | "aprobada" | "rechazada" | "suspendida" | "retirada";

export type AdminSolicitudEventoTipo =
  "enviada" | "aprobada" | "rechazada" | "suspendida" | "retirada" | "reactivada";

export interface AdminSolicitudEvento {
  tipo: AdminSolicitudEventoTipo;
  fecha: string | null;
  motivo?: string | null;
}

/** Modelo exclusivo de presentación; no representa una fila ni añade columnas a Supabase. */
export interface AdminSolicitudVista {
  id: string;
  nombre: string;
  correo: string | null;
  telefono: string | null;
  cargoComunitario: string | null;
  veredaSolicitadaId: string | null;
  fechaSolicitud: string;
  estado: AdminSolicitudEstado;
  motivoSolicitante: string | null;
  historial: AdminSolicitudEvento[];
  notaContexto?: string | null;
}

export interface AdminSolicitudVereda {
  id: string;
  nombre: string;
  activa: boolean;
}

export interface AdminSolicitudAsignacionActiva {
  veredaId: string;
  perfilId: string;
  vigenteHasta: string | null;
}

export interface AdminSolicitudDatos {
  solicitudes: AdminSolicitudVista[];
  veredas: AdminSolicitudVereda[];
  asignacionesActivas: AdminSolicitudAsignacionActiva[];
  /** null significa que el contrato cliente no permite calcular un total confiable. */
  totalMes: number | null;
}

export interface RegistroSolicitudDemo {
  nombre: string;
  correo: string;
  telefono: string;
  cargo: string;
  otroCargo: string;
  veredaSolicitadaId: string;
  motivo: string;
}
