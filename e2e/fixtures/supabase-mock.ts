import type { Route } from "@playwright/test";

import { PUBLICACIONES_FICTICIAS, VEREDAS_FICTICIAS, type PublicacionFicticia } from "./datos";

/**
 * Simulador de Supabase dentro del contexto del navegador.
 *
 * Dos reglas importantes:
 * 1. Las rutas conocidas responden con datos deterministas y aplican de
 *    verdad los parámetros de búsqueda, categoría, vereda y paginación. Si
 *    la simulación devolviera siempre lo mismo, un fallo del filtrado real
 *    pasaría desapercibido.
 * 2. Las rutas desconocidas NO reciben una respuesta genérica: devuelven 404
 *    con un mensaje explícito, para que el error salte a la vista.
 */

export type ParametrosCartelera = {
  p_vereda_id?: string | null;
  p_busqueda?: string | null;
  p_categoria?: string | null;
  p_limit?: number | null;
  p_offset?: number | null;
  p_excluir_nivel_normal?: boolean | null;
};

export type ParametrosHistorial = {
  p_vereda_id?: string | null;
  p_busqueda?: string | null;
  p_categoria?: string | null;
  p_limit?: number | null;
  p_offset?: number | null;
};

const CABECERAS_CORS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers":
    "authorization, apikey, content-type, x-client-info, prefer, accept-profile, content-profile",
  "access-control-allow-methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
  "access-control-expose-headers": "content-range, content-profile",
  vary: "Origin",
};

function textoComparable(valor: string | null | undefined): string {
  return (valor ?? "").toLocaleLowerCase("es-CO");
}

function fechaDe(publicacion: PublicacionFicticia): number {
  const fecha = Date.parse(publicacion.fecha_evento ?? publicacion.created_at);
  return Number.isFinite(fecha) ? fecha : 0;
}

/**
 * Reproduce el contrato de la RPC `mi_vereda_cartelera`: filtra por vereda,
 * categoría y búsqueda, aplica la exclusión de nivel normal y pagina.
 */
export function filtrarCartelera(
  publicaciones: readonly PublicacionFicticia[],
  parametros: ParametrosCartelera,
): PublicacionFicticia[] {
  const busqueda = (parametros.p_busqueda ?? "").trim();
  const categoria = parametros.p_categoria ?? null;
  const vereda = parametros.p_vereda_id ?? null;

  const filtradas = publicaciones
    .filter((publicacion) => (vereda ? publicacion.vereda_id === vereda : true))
    .filter((publicacion) => (categoria ? publicacion.categoria === categoria : true))
    .filter((publicacion) => {
      if (!busqueda) return true;
      const texto = `${textoComparable(publicacion.titulo)} ${textoComparable(publicacion.descripcion)}`;
      return texto.includes(textoComparable(busqueda));
    })
    .filter((publicacion) =>
      parametros.p_excluir_nivel_normal ? publicacion.nivel !== "normal" : true,
    )
    .slice()
    .sort((a, b) => fechaDe(b) - fechaDe(a));

  const offset = Math.max(0, parametros.p_offset ?? 0);
  const limite = parametros.p_limit ?? filtradas.length;
  return filtradas.slice(offset, offset + Math.max(0, limite));
}

function responderJson(route: Route, cuerpo: unknown, estado = 200): Promise<void> {
  return route.fulfill({
    status: estado,
    headers: { ...CABECERAS_CORS, "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify(cuerpo),
  });
}

function rutaNoSimulada(route: Route, tipo: string, detalle: string): Promise<void> {
  return responderJson(
    route,
    {
      code: "PGRST202",
      message: `Ruta de Supabase no simulada (${tipo}): ${detalle}`,
      details: "La guardia de red exige una simulación explícita para cada ruta usada.",
      hint: null,
    },
    404,
  );
}

function leerParametros(route: Route): ParametrosCartelera {
  try {
    const cuerpo = route.request().postDataJSON() as unknown;
    if (cuerpo && typeof cuerpo === "object") return cuerpo as ParametrosCartelera;
  } catch {
    // Un cuerpo que no es JSON también es una anomalía: se deja sin parámetros
    // para que la respuesta no oculte el problema.
  }
  return {};
}

function atenderRpc(route: Route, nombre: string): Promise<void> {
  if (nombre === "mi_vereda_cartelera") {
    return responderJson(route, filtrarCartelera(PUBLICACIONES_FICTICIAS, leerParametros(route)));
  }
  if (nombre === "mi_vereda_historial") {
    return responderJson(route, []);
  }
  return rutaNoSimulada(route, "rpc", nombre);
}

function atenderTabla(route: Route, tabla: string): Promise<void> {
  if (tabla === "veredas") {
    return responderJson(
      route,
      [...VEREDAS_FICTICIAS].sort((a, b) => a.nombre.localeCompare(b.nombre, "es-CO")),
    );
  }
  if (tabla === "mi_vereda_publicaciones") {
    return responderJson(route, []);
  }
  return rutaNoSimulada(route, "tabla", tabla);
}

function atenderAuth(route: Route, ruta: string, metodo: string): Promise<void> {
  if (ruta.endsWith("/logout") && metodo === "POST") {
    return route.fulfill({ status: 204, headers: CABECERAS_CORS });
  }
  if (ruta.endsWith("/user") && metodo === "GET") {
    return responderJson(route, { message: "No hay sesión en las pruebas." }, 401);
  }
  if (ruta.endsWith("/token")) {
    return responderJson(
      route,
      { error: "invalid_grant", error_description: "Credenciales ficticias de pruebas." },
      400,
    );
  }
  return rutaNoSimulada(route, "auth", ruta);
}

export function responderSupabase(route: Route): Promise<void> {
  const peticion = route.request();
  const url = new URL(peticion.url());
  const metodo = peticion.method();

  if (metodo === "OPTIONS") {
    return route.fulfill({ status: 204, headers: CABECERAS_CORS });
  }

  if (url.pathname.startsWith("/rest/v1/rpc/")) {
    return atenderRpc(route, url.pathname.slice("/rest/v1/rpc/".length));
  }
  if (url.pathname.startsWith("/rest/v1/")) {
    return atenderTabla(route, url.pathname.slice("/rest/v1/".length));
  }
  if (url.pathname.startsWith("/auth/v1/")) {
    return atenderAuth(route, url.pathname, metodo);
  }
  if (url.pathname.startsWith("/storage/v1/")) {
    return rutaNoSimulada(route, "storage", url.pathname);
  }
  if (url.pathname.startsWith("/realtime/")) {
    return rutaNoSimulada(route, "realtime", url.pathname);
  }
  return rutaNoSimulada(route, "desconocida", `${metodo} ${url.pathname}`);
}
