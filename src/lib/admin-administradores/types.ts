export type EstadoCuentaAdministrativa = "activo" | "suspendido" | "retirado";
export type EstadoAsignacionAdministrativa = "activa" | "revocada";

export type TipoEventoAdministrativo =
  "aprobada" | "asignada" | "reasignada" | "suspendida" | "reactivada" | "retirada";

export interface EventoAdministrativo {
  id: string;
  tipo: TipoEventoAdministrativo;
  fecha: string;
  veredaId: string | null;
  veredaAnteriorId?: string | null;
  veredaNuevaId?: string | null;
  motivo?: string | null;
}

/** Modelo de presentación sintético; no representa una fila de perfiles ni de auditoría. */
export interface AdministradorVista {
  id: string;
  nombre: string;
  correo: string | null;
  telefono: string | null;
  cargoComunitario: string | null;
  estado: EstadoCuentaAdministrativa;
  fechaSolicitud: string | null;
  fechaAprobacion: string;
  ultimaActividad: string | null;
  reportesGestionados: number | null;
  avisosPublicados: number | null;
  historial: EventoAdministrativo[];
}

export type TipoHitoTimelineAdministrativo = "enviada" | "revision" | TipoEventoAdministrativo;

export interface HitoTimelineAdministrativo {
  id: string;
  tipo: TipoHitoTimelineAdministrativo;
  fecha: string | null;
  veredaId: string | null;
  veredaAnteriorId?: string | null;
  veredaNuevaId?: string | null;
  motivo?: string | null;
}

/** La tabla actual solo confirma los estados activa/revocada y la vigencia temporal. */
export interface AsignacionAdministrativaVista {
  id: string;
  perfilId: string;
  veredaId: string;
  estado: EstadoAsignacionAdministrativa;
  vigenteDesde: string;
  vigenteHasta: string | null;
  motivo: string | null;
}

export interface VeredaAdministrativaVista {
  id: string;
  nombre: string;
  activa: boolean;
}

export interface ReferenciaSolicitudPendiente {
  veredaId: string | null;
}

export interface DatosAdministradores {
  administradores: AdministradorVista[];
  asignaciones: AsignacionAdministrativaVista[];
  veredas: VeredaAdministrativaVista[];
  solicitudesPendientes: ReferenciaSolicitudPendiente[];
}

export type EstadoCoberturaVereda = "cubierta" | "suspendida" | "vacante" | "inconsistente";

export interface CoberturaVeredaVista {
  vereda: VeredaAdministrativaVista;
  estado: EstadoCoberturaVereda;
  administradorActivo: AdministradorVista | null;
  administradoresRelacionados: AdministradorVista[];
  administradoresSuspendidos: AdministradorVista[];
  solicitudesPendientes: number;
  detalleInconsistencia: string | null;
}

export interface RelacionTerritorialAnomala {
  asignacionId: string;
  perfilId: string;
  administradorNombre: string | null;
  veredaId: string;
  veredaNombre: string | null;
  tipo: "vereda-inactiva" | "vereda-desconocida";
}

export type FiltroEstadoAdministrador = EstadoCuentaAdministrativa | "todos";
export type FiltroAsignacionAdministrador = "todas" | "con-asignacion" | "sin-asignacion";
export type OrdenAdministrador = "nombre" | "asignacion-reciente" | "estado";
export type FiltroCobertura = EstadoCoberturaVereda | "todas";
export type OrdenCobertura = "vereda" | "situacion";

export interface FiltrosAdministradores {
  busqueda: string;
  veredaId: string;
  estado: FiltroEstadoAdministrador;
  asignacion: FiltroAsignacionAdministrador;
  orden: OrdenAdministrador;
}

export interface AccionAdministrativaBase {
  perfilId: string;
  motivo: string;
  fecha: string;
}

export type AccionAdministrativa =
  | ({ tipo: "suspender" } & AccionAdministrativaBase)
  | ({ tipo: "retirar" } & AccionAdministrativaBase)
  | ({ tipo: "reactivar" } & AccionAdministrativaBase)
  | ({ tipo: "asignar"; veredaId: string } & AccionAdministrativaBase);

export type TipoAccionAdministrativa = AccionAdministrativa["tipo"];

export interface ResultadoPaginacion<T> {
  elementos: T[];
  pagina: number;
  paginas: number;
  total: number;
  desde: number;
  hasta: number;
}
