export type AdminPurgePublicationTable = "emergencias" | "vias" | "servicios" | "avisos";

export type AdminPurgeScenario =
  "reporte-rechazado" | "reporte-aprobado-cerrado" | "publicacion-admin-cerrada";

export type AdminPurgePreviewTarget =
  | {
      tipoRegistro: "reporte";
      id: string;
      estado: string;
    }
  | {
      tipoRegistro: "publicacion";
      id: string;
      tabla: AdminPurgePublicationTable;
      estado: string;
      cerradoEn: string | null;
    };

export type AdminPurgePreviewBridge = {
  enabled: boolean;
  scenarioFor(target: AdminPurgePreviewTarget): AdminPurgeScenario | null;
  simulatePurge(target: AdminPurgePreviewTarget, scenario: AdminPurgeScenario): Promise<boolean>;
};

/**
 * Deshabilitado por defecto. Solo la configuración externa del preview DEMO aislado
 * sustituye este módulo por un simulador en memoria; nunca invoca backend ni Storage.
 */
export const adminPurgePreviewBridge: AdminPurgePreviewBridge = Object.freeze({
  enabled: false,
  scenarioFor: (_target: AdminPurgePreviewTarget) => null,
  async simulatePurge(
    _target: AdminPurgePreviewTarget,
    _scenario: AdminPurgeScenario,
  ): Promise<boolean> {
    return false;
  },
});
