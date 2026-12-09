export type ContextoAdminReportes = "reportes" | "publicaciones" | "historial";
export type TipoRegistroAdminHistorial = "publicacion" | "reporte";

export function normalizarFiltroVereda(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const veredaId = value.trim();
  return veredaId.length > 0 && veredaId.length <= 128 ? veredaId : undefined;
}

export function normalizarContextoAdminReportes(value: unknown): ContextoAdminReportes | undefined {
  return value === "reportes" || value === "publicaciones" || value === "historial"
    ? value
    : undefined;
}

export function normalizarTipoRegistroAdminHistorial(
  value: unknown,
): TipoRegistroAdminHistorial | undefined {
  return value === "publicacion" || value === "reporte" ? value : undefined;
}

export function validarBusquedaReportesAdmin(search: Record<string, unknown>): {
  contexto?: ContextoAdminReportes | undefined;
  veredaId?: string | undefined;
} {
  const contexto = normalizarContextoAdminReportes(search["contexto"]);
  const veredaId = normalizarFiltroVereda(search["veredaId"]);
  return {
    ...(contexto === undefined ? {} : { contexto }),
    ...(contexto === "publicaciones" || contexto === "historial"
      ? veredaId === undefined
        ? {}
        : { veredaId }
      : {}),
  };
}
