import type { AccionAdministrativa, DatosAdministradores } from "./types";

/** Se activa únicamente mediante alias en una configuración de preview DEMO externa al repositorio. */
export const administradoresDemoHabilitada = false;

export async function cargarAdministradoresDemo(): Promise<DatosAdministradores> {
  throw new Error(
    "Los datos sintéticos de Administradores solo están disponibles en el preview DEMO aislado.",
  );
}

export async function aplicarAccionAdministrativaDemo(
  _accion: AccionAdministrativa,
): Promise<void> {
  throw new Error(
    "Las acciones de Administradores están bloqueadas fuera del preview DEMO aislado.",
  );
}
