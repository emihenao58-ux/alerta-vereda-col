import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export type Rol = "pendiente" | "habitante" | "admin_vereda" | "superadmin";

export type Perfil = {
  id: string;
  nombre: string | null;
  vereda_id: string | null;
  rol: Rol;
  estado_solicitud: "pendiente" | "aprobada" | "rechazada";
  estado_cuenta: "activa" | "suspendida" | "desactivada";
  vereda_solicitada_id: string | null;
};

type EstadoAuth = {
  session: Session | null;
  perfil: Perfil | null;
  veredaAsignadaId: string | null;
  cargando: boolean;
  cargandoPerfil: boolean;
};

type AuthContextValue = {
  session: Session | null;
  usuario: Session["user"] | null;
  perfil: Perfil | null;
  veredaAsignadaId: string | null;
  esAdmin: boolean;
  esSuperadmin: boolean;
  esAdminVereda: boolean;
  solicitudPendiente: boolean;
  cargando: boolean;
  cargandoAcceso: boolean;
  salir: typeof supabase.auth.signOut;
};

const ESTADO_INICIAL: EstadoAuth = {
  session: null,
  perfil: null,
  veredaAsignadaId: null,
  cargando: true,
  cargandoPerfil: false,
};

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Fuente compartida de sesión, perfil y asignación administrativa.
 * Las reglas de autorización reales continúan en RLS y en las RPC existentes.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<EstadoAuth>(ESTADO_INICIAL);
  const sesionActualRef = useRef<Session | null>(null);
  const solicitudPerfilRef = useRef(0);

  useEffect(() => {
    let activo = true;
    let eventoAuthRecibido = false;

    const aplicarSesion = (nuevaSesion: Session | null) => {
      const idAnterior = sesionActualRef.current?.user.id ?? null;
      const idNuevo = nuevaSesion?.user.id ?? null;
      sesionActualRef.current = nuevaSesion;

      if (idAnterior !== idNuevo) {
        solicitudPerfilRef.current += 1;
        setEstado({
          session: nuevaSesion,
          perfil: null,
          veredaAsignadaId: null,
          cargando: false,
          cargandoPerfil: Boolean(idNuevo),
        });
        return;
      }

      setEstado((actual) =>
        idNuevo
          ? { ...actual, session: nuevaSesion, cargando: false }
          : {
              session: null,
              perfil: null,
              veredaAsignadaId: null,
              cargando: false,
              cargandoPerfil: false,
            },
      );
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_evento, nuevaSesion) => {
      if (!activo) return;
      eventoAuthRecibido = true;
      aplicarSesion(nuevaSesion);
    });

    void supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!activo || eventoAuthRecibido) return;
        aplicarSesion(data.session);
      })
      .catch(() => {
        if (!activo || eventoAuthRecibido) return;
        aplicarSesion(null);
      });

    return () => {
      activo = false;
      solicitudPerfilRef.current += 1;
      subscription.unsubscribe();
    };
  }, []);

  const userId = estado.session?.user.id;

  useEffect(() => {
    if (!userId) return;

    const solicitudId = ++solicitudPerfilRef.current;
    let activo = true;
    const sigueVigente = () =>
      activo &&
      solicitudPerfilRef.current === solicitudId &&
      sesionActualRef.current?.user.id === userId;

    const completar = (perfil: Perfil | null, asignacionVeredaId: string | null) => {
      setEstado((actual) =>
        sigueVigente() && actual.session?.user.id === userId
          ? {
              ...actual,
              perfil,
              veredaAsignadaId: asignacionVeredaId,
              cargandoPerfil: false,
            }
          : actual,
      );
    };

    void (async () => {
      try {
        const { data: perfilConsultado, error } = await supabase
          .from("perfiles")
          .select(
            "id, nombre, vereda_id, rol, estado_solicitud, estado_cuenta, vereda_solicitada_id",
          )
          .eq("id", userId)
          .maybeSingle();

        if (!sigueVigente()) return;

        if (error) {
          console.error("Error cargando perfil.");
          completar(null, null);
          return;
        }

        const perfilActual = perfilConsultado as Perfil | null;
        if (
          !perfilActual ||
          perfilActual.rol !== "admin_vereda" ||
          perfilActual.estado_cuenta !== "activa"
        ) {
          completar(perfilActual, null);
          return;
        }

        const { data: asignacion, error: errorAsignacion } = await supabase
          .from("admin_asignaciones")
          .select("vereda_id")
          .eq("perfil_id", userId)
          .eq("estado", "activa")
          .is("vigente_hasta", null)
          .maybeSingle();

        if (!sigueVigente()) return;

        if (errorAsignacion) {
          console.error("Error cargando asignación administrativa.");
          completar(perfilActual, null);
          return;
        }

        completar(perfilActual, asignacion?.vereda_id ?? null);
      } catch {
        if (!sigueVigente()) return;
        console.error("Error cargando perfil.");
        completar(null, null);
      }
    })();

    return () => {
      activo = false;
    };
  }, [userId]);

  const salir = useCallback(() => supabase.auth.signOut(), []);

  const valor = useMemo<AuthContextValue>(() => {
    const esSuperadmin =
      estado.perfil?.rol === "superadmin" && estado.perfil.estado_cuenta === "activa";
    const esAdminVereda =
      estado.perfil?.rol === "admin_vereda" &&
      estado.perfil.estado_cuenta === "activa" &&
      estado.veredaAsignadaId !== null;
    const solicitudPendiente =
      estado.perfil?.rol === "pendiente" || estado.perfil?.estado_solicitud === "pendiente";

    return {
      session: estado.session,
      usuario: estado.session?.user ?? null,
      perfil: estado.perfil,
      veredaAsignadaId: estado.veredaAsignadaId,
      esAdmin: Boolean(esSuperadmin || esAdminVereda),
      esSuperadmin,
      esAdminVereda,
      solicitudPendiente,
      cargando: estado.cargando,
      cargandoAcceso:
        estado.cargando || (Boolean(estado.session?.user.id) && estado.cargandoPerfil),
      salir,
    };
  }, [estado, salir]);

  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>;
}

/** Mantiene la API consumida por los componentes existentes de AlertaVereda. */
export function useAuth() {
  const contexto = useContext(AuthContext);
  if (!contexto) {
    throw new Error("useAuth debe utilizarse dentro de AuthProvider.");
  }
  return contexto;
}
