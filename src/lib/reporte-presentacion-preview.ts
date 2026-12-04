import {
  Activity,
  Ban,
  CheckCircle2,
  CircleHelp,
  Construction,
  HeartPulse,
  History,
  ShieldAlert,
  Skull,
  TriangleAlert,
  UserSearch,
  Waves,
  type LucideIcon,
} from "lucide-react";

/** Opciones exclusivamente presentacionales para el preview aislado; no son un contrato persistente. */
export const ESTADOS_VIA_PREVIEW = [
  { value: "habilitada", label: "Habilitada", Icon: CheckCircle2 },
  { value: "precaucion", label: "Precaución", Icon: TriangleAlert },
  { value: "cerrada", label: "Cerrada", Icon: Ban },
  { value: "sin_confirmar", label: "Sin confirmar", Icon: CircleHelp },
] as const satisfies readonly { value: string; label: string; Icon: LucideIcon }[];

export type EstadoViaPreview = (typeof ESTADOS_VIA_PREVIEW)[number]["value"];

/** «Afectada» se conserva solo como antecedente histórico; no es una condición vial actual. */
export const ANTECEDENTE_VIA_HISTORICO_PREVIEW = {
  label: "Afectada · antecedente histórico",
  Icon: History,
} as const;

/** Valores actuales del flujo real de Servicios; «sin_confirmar» no pertenece a este contrato. */
export const ESTADOS_SERVICIO_CONTRATO_ACTUAL = [
  { value: "Normal", label: "Normal", Icon: CheckCircle2 },
  { value: "Intermitente", label: "Intermitente", Icon: Activity },
  { value: "Interrumpido", label: "Interrumpido", Icon: Ban },
] as const satisfies readonly { value: string; label: string; Icon: LucideIcon }[];

export type EstadoServicioContratoActual =
  (typeof ESTADOS_SERVICIO_CONTRATO_ACTUAL)[number]["value"];

/** El laboratorio añade una cuarta opción exclusivamente efímera. */
export const ESTADOS_SERVICIO_PREVIEW = [
  ...ESTADOS_SERVICIO_CONTRATO_ACTUAL,
  { value: "sin_confirmar", label: "Sin confirmar", Icon: CircleHelp },
] as const satisfies readonly { value: string; label: string; Icon: LucideIcon }[];

export type EstadoServicioPreview = (typeof ESTADOS_SERVICIO_PREVIEW)[number]["value"];

export const AFECTACIONES_PREVIEW = [
  { value: "danos_materiales", label: "Daños materiales", Icon: Construction },
  { value: "personas_heridas", label: "Personas heridas", Icon: HeartPulse },
  { value: "personas_desaparecidas", label: "Personas desaparecidas", Icon: UserSearch },
  { value: "personas_fallecidas", label: "Personas fallecidas", Icon: Skull },
  { value: "personas_en_riesgo", label: "Personas en situación de riesgo", Icon: ShieldAlert },
  { value: "afectaciones_ambientales", label: "Afectaciones ambientales", Icon: Waves },
] as const satisfies readonly { value: string; label: string; Icon: LucideIcon }[];

export type AfectacionPreview = (typeof AFECTACIONES_PREVIEW)[number]["value"];

export const OPCIONES_ESPECIALES_AFECTACIONES_PREVIEW = [
  { value: "sin_afectaciones", label: "Sin afectaciones", Icon: CheckCircle2 },
  {
    value: "afectaciones_sin_confirmar",
    label: "Afectaciones sin confirmar",
    Icon: CircleHelp,
  },
] as const satisfies readonly { value: string; label: string; Icon: LucideIcon }[];

export type EstadoAfectacionesEspecialesPreview =
  (typeof OPCIONES_ESPECIALES_AFECTACIONES_PREVIEW)[number]["value"];
