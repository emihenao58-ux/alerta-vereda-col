import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, LayoutDashboard, Map, Settings2, ShieldCheck, Trees } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Vacio } from "@/components/carta";
import { AdminSidebar } from "@/components/admin/admin-sidebar";
import "@/components/admin/superadmin-navigation-loading.css";
import { SuperadminNotificationControl } from "@/components/admin/superadmin-notification-control";
import { useAuth } from "@/hooks/use-auth";

export type AdminArea = "local" | "governance" | "gestion";
export type AdminAccess = "local" | "superadmin";

const areaCopy: Record<AdminArea, { eyebrow: string; title: string; subtitle: string }> = {
  local: {
    eyebrow: "Operación comunitaria",
    title: "Panel JAC",
    subtitle: "Revisa y actualiza las alertas de la vereda que tienes asignada.",
  },
  governance: {
    eyebrow: "Gobernanza y confianza",
    title: "Panel JAC · Superadmin",
    subtitle: "Aprueba solicitudes, administra asignaciones y conserva la trazabilidad.",
  },
  gestion: {
    eyebrow: "Centro de Gestión",
    title: "Supervisión territorial",
    subtitle: "Opera reportes de todas las veredas desde una vista global y explícita.",
  },
};

function etiquetaSeccionSuperadmin(pathname: string, search: unknown): string | null {
  const ruta = pathname.replace(/\/+$/, "") || "/";
  const contexto =
    search && typeof search === "object"
      ? (search as Record<string, unknown>)["contexto"]
      : undefined;

  if (ruta === "/admin/gestion/reportar") return "Reportar";
  if (ruta === "/admin/gestion/reportes") return "Reportes para revisión";
  if (ruta === "/admin/gestion") return "Centro de Gestión";
  if (ruta === "/admin/reportes") return "Reportes";
  if (ruta === "/admin/veredas") return "Veredas";
  if (ruta === "/admin/mapa") return "Mapa";
  if (ruta === "/admin/configuracion") return "Configuración";
  if (ruta === "/admin/administradores") return "Administradores";
  if (ruta === "/admin/solicitudes") return "Solicitudes";
  if (ruta === "/admin/jac-superadmin") return "Panel JAC superadmin";
  if (ruta === "/mis-reportes") return "Mis reportes";
  if (ruta === "/acerca-de") return "Acerca de AlertaVereda";
  if (ruta === "/configuracion") return "Configuración personal";

  const contextoSuperadmin =
    contexto === "publicaciones" || contexto === "historial" || contexto === "reportes";
  const esRutaReportes =
    ruta === "/reportes" || ruta === "/reportes/todos" || /^\/reportes\/[^/]+$/.test(ruta);
  if (!esRutaReportes || !contextoSuperadmin) return null;

  if (contexto === "historial") return "Historial";
  if (contexto === "publicaciones") return "Publicaciones";
  return "Reportes";
}

function useIndicadorCargaSuperadmin() {
  const navegacion = useRouterState({
    select: (state) => ({
      pendiente: state.isLoading,
      destinoHref: state.location.href,
      destino: {
        pathname: state.location.pathname,
        search: state.location.search as Record<string, unknown>,
      },
      origen: state.resolvedLocation
        ? {
            pathname: state.resolvedLocation.pathname,
            search: state.resolvedLocation.search as Record<string, unknown>,
          }
        : null,
    }),
  });
  const etiquetaDestino = etiquetaSeccionSuperadmin(
    navegacion.destino.pathname,
    navegacion.destino.search,
  );
  const etiquetaOrigen = navegacion.origen
    ? etiquetaSeccionSuperadmin(navegacion.origen.pathname, navegacion.origen.search)
    : null;
  const transicionSuperadmin = Boolean(
    navegacion.pendiente && etiquetaOrigen && etiquetaDestino && etiquetaOrigen !== etiquetaDestino,
  );
  const [destinoVisible, setDestinoVisible] = useState<{
    href: string;
    etiqueta: string;
  } | null>(null);

  useEffect(() => {
    if (!transicionSuperadmin || !etiquetaDestino) {
      setDestinoVisible(null);
      return;
    }

    setDestinoVisible(null);
    const timeoutId = window.setTimeout(() => {
      setDestinoVisible({ href: navegacion.destinoHref, etiqueta: etiquetaDestino });
    }, 1000);

    return () => window.clearTimeout(timeoutId);
  }, [etiquetaDestino, navegacion.destinoHref, transicionSuperadmin]);

  return transicionSuperadmin && destinoVisible?.href === navegacion.destinoHref
    ? destinoVisible.etiqueta
    : null;
}

function EstadoCargaAdministrativa() {
  return (
    <main className="grid min-h-screen place-items-center bg-[color:var(--background)] p-4 text-[color:var(--foreground)]">
      <div className="w-full max-w-xl" role="status" aria-live="polite">
        <Vacio texto="Cargando tu acceso administrativo…" />
      </div>
    </main>
  );
}

export function AdminShell({
  area,
  children,
  compactHeader = false,
  headerContent,
}: {
  area: AdminArea;
  children: ReactNode;
  compactHeader?: boolean;
  headerContent?: ReactNode;
}) {
  const { esAdminVereda, esSuperadmin, cargandoAcceso } = useAuth();
  const copy = areaCopy[area];

  if (cargandoAcceso) return <EstadoCargaAdministrativa />;

  // Si el usuario es Superadmin, proporcionamos la experiencia de layout con barra lateral dedicada
  if (esSuperadmin) {
    return (
      <SuperadminWorkspace area={area} compactHeader={compactHeader}>
        {children}
      </SuperadminWorkspace>
    );
  }

  return (
    <AppShell wide adminPanelActive>
      <div className={`admin-workspace admin-workspace-${area}`}>
        {headerContent ?? (
          <header className="admin-workspace-header">
            <div className="admin-workspace-heading">
              <div className="admin-workspace-eyebrow">
                {area === "local" ? (
                  <Trees size={15} aria-hidden="true" />
                ) : (
                  <ShieldCheck size={15} aria-hidden="true" />
                )}
                <span>{copy.eyebrow}</span>
              </div>
              <h1 className="admin-workspace-title">{copy.title}</h1>
              <p className="admin-workspace-subtitle">{copy.subtitle}</p>
            </div>
            <div className="admin-workspace-scope" aria-label="Alcance de la cuenta">
              <span className="admin-scope-dot" aria-hidden="true" />
              {esSuperadmin
                ? "Superadmin"
                : esAdminVereda
                  ? "Administrador de vereda"
                  : "Acceso administrativo"}
            </div>
          </header>
        )}

        <nav className="admin-area-nav" aria-label="Espacios administrativos">
          {esAdminVereda && (
            <Link
              to="/admin/jac"
              className="admin-area-link"
              activeProps={{ className: "admin-area-link admin-area-link-active" }}
            >
              <Trees size={16} aria-hidden="true" />
              <span>Mi Panel JAC</span>
            </Link>
          )}
          {area === "local" && esAdminVereda && (
            <span
              className="admin-area-link admin-area-link-upcoming"
              aria-disabled="true"
              aria-label="Mapa administrativo. Consulta y gestión territorial de tu vereda. Próximamente."
            >
              <Map size={16} aria-hidden="true" />
              <span className="admin-jac-map-copy">
                <span>Mapa administrativo</span>
                <span className="admin-jac-map-description">
                  Consulta y gestión territorial de tu vereda
                </span>
              </span>
              <small>Próximamente</small>
            </span>
          )}
          {esSuperadmin && (
            <>
              <Link
                to="/admin/jac-superadmin"
                className="admin-area-link"
                activeProps={{ className: "admin-area-link admin-area-link-active" }}
              >
                <ShieldCheck size={16} aria-hidden="true" />
                <span>Panel JAC superadmin</span>
              </Link>
              <Link
                to="/admin/gestion"
                className="admin-area-link"
                activeProps={{ className: "admin-area-link admin-area-link-active" }}
              >
                <LayoutDashboard size={16} aria-hidden="true" />
                <span>Centro de Gestión</span>
              </Link>
              <Link
                to="/admin/configuracion"
                className="admin-area-link"
                activeProps={{ className: "admin-area-link admin-area-link-active" }}
              >
                <Settings2 size={16} aria-hidden="true" />
                <span>Configuración del sistema</span>
              </Link>
            </>
          )}
        </nav>

        <div className="admin-workspace-content">{children}</div>
      </div>
    </AppShell>
  );
}

function SuperadminWorkspace({
  area,
  children,
  compactHeader,
}: {
  area: AdminArea;
  children: ReactNode;
  compactHeader: boolean;
}) {
  const copy = areaCopy[area];
  const etiquetaCarga = useIndicadorCargaSuperadmin();

  return (
    <AppShell
      wide
      variant="superadmin"
      adminPanelActive
      headerActions={<SuperadminNotificationControl />}
    >
      <div className="superadmin-layout-root">
        <AdminSidebar />
        <div className="superadmin-layout-main">
          <div className={`admin-workspace admin-workspace-${area} superadmin-surface`}>
            {!etiquetaCarga && !compactHeader && (
              <header className="admin-workspace-header">
                <div className="admin-workspace-heading">
                  <div className="admin-workspace-eyebrow">
                    <ShieldCheck size={15} aria-hidden="true" />
                    <span>{copy.eyebrow}</span>
                  </div>
                  <h1 className="admin-workspace-title">{copy.title}</h1>
                  <p className="admin-workspace-subtitle">{copy.subtitle}</p>
                </div>
                <div className="admin-workspace-scope" aria-label="Alcance de la cuenta">
                  <span className="admin-scope-dot" aria-hidden="true" />
                  <span>Superadministrador</span>
                </div>
              </header>
            )}

            <div className="admin-workspace-content" aria-busy={Boolean(etiquetaCarga)}>
              {etiquetaCarga ? (
                <div className="superadmin-navigation-loading" role="status" aria-live="polite">
                  <span className="superadmin-navigation-loading-spinner" aria-hidden="true" />
                  <p className="superadmin-navigation-loading-label">Cargando {etiquetaCarga}...</p>
                </div>
              ) : (
                children
              )}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

export function AdminGate({ access, children }: { access: AdminAccess; children: ReactNode }) {
  const { usuario, esAdminVereda, esSuperadmin, solicitudPendiente, cargandoAcceso } = useAuth();

  if (cargandoAcceso) {
    return <EstadoCargaAdministrativa />;
  }

  if (!usuario) {
    return (
      <AppShell>
        <section className="admin-access-card">
          <p className="admin-workspace-eyebrow">Acceso protegido</p>
          <h1 className="admin-workspace-title">Inicia sesión para continuar</h1>
          <p className="admin-workspace-subtitle">
            Este espacio está reservado para administradores autorizados.
          </p>
          <Link to="/auth" className="admin-primary-action">
            Iniciar sesión
          </Link>
        </section>
      </AppShell>
    );
  }

  const autorizado = access === "superadmin" ? esSuperadmin : esAdminVereda;
  if (!autorizado) {
    return (
      <AppShell>
        <section className="admin-access-card">
          <p className="admin-workspace-eyebrow">Acceso no disponible</p>
          <h1 className="admin-workspace-title">
            {solicitudPendiente
              ? "Solicitud en revisión"
              : "Este espacio no corresponde a tu cuenta"}
          </h1>
          <p className="admin-workspace-subtitle">
            {solicitudPendiente
              ? "El superadmin debe aprobar tu solicitud y asignarte una vereda antes de habilitar herramientas administrativas."
              : "La navegación visible no cambia tus permisos. Las políticas del sistema siguen siendo la autoridad de acceso."}
          </p>
          <Link to="/" className="admin-secondary-action">
            <ArrowLeft size={16} aria-hidden="true" />
            Volver a la cartelera
          </Link>
        </section>
      </AppShell>
    );
  }

  return <>{children}</>;
}
