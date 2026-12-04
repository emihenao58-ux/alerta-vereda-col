/** Sesión de solo presentación para el laboratorio aislado; no autentica a nadie. */
export function useAuth() {
  return {
    session: null,
    usuario: null,
    perfil: {
      id: "fixture-superadmin-no-persistida",
      nombre: "Superadmin de prueba",
      vereda_id: null,
      rol: "superadmin" as const,
      estado_solicitud: "aprobada" as const,
      estado_cuenta: "activa" as const,
      vereda_solicitada_id: null,
    },
    veredaAsignadaId: null,
    esAdmin: true,
    esSuperadmin: true,
    esAdminVereda: false,
    solicitudPendiente: false,
    cargando: false,
    cargandoAcceso: false,
    salir: () => undefined,
  };
}
