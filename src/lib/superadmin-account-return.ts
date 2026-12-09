import {
  normalizarContextoAdminReportes,
  normalizarFiltroVereda,
} from "@/lib/reportes-contexto-admin";

export interface SuperadminReturnTarget {
  href: string;
  label: string;
}

const FALLBACK_RETURN_TARGET: SuperadminReturnTarget = {
  href: "/admin/gestion",
  label: "Centro de Gestión",
};

const RETURN_URL_BASE = "https://alertavereda.invalid";
const MAX_RETURN_TO_LENGTH = 2048;

function crearHref(pathname: string, params = new URLSearchParams(), hash = ""): string {
  const search = params.toString();
  return `${pathname}${search ? `?${search}` : ""}${hash ? `#${hash}` : ""}`;
}

function parametroVereda(params: URLSearchParams): URLSearchParams {
  const resultado = new URLSearchParams();
  const veredaId = normalizarFiltroVereda(params.get("veredaId"));
  if (veredaId) resultado.set("veredaId", veredaId);
  return resultado;
}

/** Acepta únicamente destinos administrativos internos conocidos y sus filtros permitidos. */
export function normalizarRetornoSuperadmin(value: unknown): SuperadminReturnTarget | undefined {
  if (typeof value !== "string" || value.length === 0 || value.length > MAX_RETURN_TO_LENGTH) {
    return undefined;
  }

  let url: URL;
  try {
    url = new URL(value, RETURN_URL_BASE);
  } catch {
    return undefined;
  }

  if (url.origin !== RETURN_URL_BASE) return undefined;

  switch (url.pathname) {
    case "/admin/gestion":
      return { href: "/admin/gestion", label: "Centro de Gestión" };
    case "/admin/reportes":
      return {
        href: crearHref(url.pathname, parametroVereda(url.searchParams)),
        label: "Reportes",
      };
    case "/admin/veredas":
      return {
        href: crearHref(url.pathname, parametroVereda(url.searchParams)),
        label: "Veredas",
      };
    case "/admin/mapa":
      return { href: "/admin/mapa", label: "Mapa" };
    case "/admin/gestion/reportar":
      return { href: "/admin/gestion/reportar", label: "Reportar" };
    case "/admin/configuracion":
      return { href: "/admin/configuracion", label: "Configuración administrativa" };
    case "/admin/solicitudes":
      return { href: "/admin/solicitudes", label: "Solicitudes" };
    case "/admin/jac-superadmin": {
      const hash = url.hash.slice(1);
      if (hash && hash !== "administradores" && hash !== "solicitudes") return undefined;
      const label =
        hash === "administradores"
          ? "Administradores"
          : hash === "solicitudes"
            ? "Solicitudes"
            : "Panel JAC superadmin";
      return { href: crearHref(url.pathname, new URLSearchParams(), hash), label };
    }
    case "/reportes": {
      const contexto = normalizarContextoAdminReportes(url.searchParams.get("contexto"));
      if (contexto !== "publicaciones") return undefined;
      const params = new URLSearchParams({ contexto });
      const veredaId = normalizarFiltroVereda(url.searchParams.get("veredaId"));
      if (veredaId) params.set("veredaId", veredaId);
      return { href: crearHref(url.pathname, params), label: "Publicaciones" };
    }
    case "/reportes/todos": {
      const contexto = normalizarContextoAdminReportes(url.searchParams.get("contexto"));
      if (contexto !== "publicaciones" && contexto !== "historial") return undefined;
      const params = new URLSearchParams({ contexto });
      const veredaId = normalizarFiltroVereda(url.searchParams.get("veredaId"));
      if (veredaId) params.set("veredaId", veredaId);
      return {
        href: crearHref(url.pathname, params),
        label: contexto === "historial" ? "Historial" : "Publicaciones",
      };
    }
    default:
      return undefined;
  }
}

export function validarBusquedaCuentaSuperadmin(search: Record<string, unknown>): {
  returnTo?: string;
} {
  const destino = normalizarRetornoSuperadmin(search["returnTo"]);
  return destino ? { returnTo: destino.href } : {};
}

export function resolverRetornoSuperadmin(value: unknown): SuperadminReturnTarget {
  return normalizarRetornoSuperadmin(value) ?? FALLBACK_RETURN_TARGET;
}
