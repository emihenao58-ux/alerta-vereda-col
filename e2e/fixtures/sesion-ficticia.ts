import type { Page, Route } from "@playwright/test";

import { VEREDAS_FICTICIAS } from "./datos";
import { ORIGEN_SUMIDERO } from "./guardia-red";

/**
 * Sesión administrativa ficticia para las pruebas de la Etapa 4.6d.1.
 *
 * Reglas, coherentes con el resto de la infraestructura e2e:
 * - Todo ocurre contra el Supabase ficticio (127.0.0.1:4318); ninguna petición
 *   sale del entorno de pruebas.
 * - Los datos son deterministas, sin datos personales y con fechas fijas.
 * - Las rutas no simuladas devuelven 404 explícito, nunca una respuesta
 *   genérica, para que un cambio del contrato salte a la vista.
 * - El fixture no modifica código funcional: solo intercepta HTTP en el
 *   navegador y, cuando hace falta, siembra una sesión en localStorage igual
 *   que la que dejaría un inicio de sesión real.
 */

export type RolFicticio = "superadmin" | "admin_vereda" | "pendiente";

export const CORREO_FICTICIO = "superadmin.ficticio@pruebas.alertavereda.test";
export const CONTRASENA_FICTICIA = "ClaveFicticiaDePruebas123";

/** Clave que usa supabase-js para persistir la sesión (`sb-<host>-auth-token`). */
export const CLAVE_SESION = `sb-${new URL(ORIGEN_SUMIDERO).hostname.split(".")[0]}-auth-token`;

const ID_USUARIO = "00000000-0000-4000-8000-0000000000a1";
const ID_SOLICITUD = "00000000-0000-4000-8000-0000000000b2";
const ID_VEREDA = VEREDAS_FICTICIAS[0]?.id ?? "vereda-el-portento";
const NOMBRE_VEREDA = VEREDAS_FICTICIAS[0]?.nombre ?? "El Portento";
const NOMBRE_SOLICITUD = "Solicitud Ficticia";

const CREADO_EN = "2026-01-15T12:00:00.000Z";

export type PerfilFicticio = {
  id: string;
  nombre: string;
  vereda_id: string | null;
  rol: RolFicticio;
  estado_solicitud: "pendiente" | "aprobada" | "rechazada";
  estado_cuenta: "activa" | "suspendida" | "desactivada";
  vereda_solicitada_id: string | null;
  created_at: string;
};

function perfilDelUsuario(rol: RolFicticio): PerfilFicticio {
  if (rol === "superadmin") {
    return {
      id: ID_USUARIO,
      nombre: "Superadmin Ficticio",
      vereda_id: null,
      rol: "superadmin",
      estado_solicitud: "aprobada",
      estado_cuenta: "activa",
      vereda_solicitada_id: null,
      created_at: CREADO_EN,
    };
  }
  if (rol === "admin_vereda") {
    return {
      id: ID_USUARIO,
      nombre: "Admin Ficticio",
      vereda_id: ID_VEREDA,
      rol: "admin_vereda",
      estado_solicitud: "aprobada",
      estado_cuenta: "activa",
      vereda_solicitada_id: null,
      created_at: CREADO_EN,
    };
  }
  return {
    id: ID_USUARIO,
    nombre: "Solicitante Ficticio",
    vereda_id: null,
    rol: "pendiente",
    estado_solicitud: "pendiente",
    estado_cuenta: "activa",
    vereda_solicitada_id: ID_VEREDA,
    created_at: CREADO_EN,
  };
}

/** Fila de solicitud pendiente que ve el superadmin en su panel. */
export const SOLICITUD_PENDIENTE: PerfilFicticio = {
  id: ID_SOLICITUD,
  nombre: NOMBRE_SOLICITUD,
  vereda_id: null,
  rol: "pendiente",
  estado_solicitud: "pendiente",
  estado_cuenta: "activa",
  vereda_solicitada_id: ID_VEREDA,
  created_at: CREADO_EN,
};

export const NOMBRE_VEREDA_FICTICIA = NOMBRE_VEREDA;
export const NOMBRE_SOLICITUD_FICTICIA = NOMBRE_SOLICITUD;

/** Reportes ficticios que alimentan el Centro de Gestión (/admin/gestion). */
export const REPORTES_FICTICIOS: Record<string, unknown>[] = [
  {
    id: "00000000-0000-4000-8000-0000000000d1",
    titulo: "Reporte ficticio de vía",
    categoria: "vias",
    estado: "pendiente",
    vereda_id: ID_VEREDA,
    cerrado_en: null,
    created_at: "2026-01-20T09:00:00.000Z",
  },
  {
    id: "00000000-0000-4000-8000-0000000000d2",
    titulo: "Reporte ficticio de acueducto",
    categoria: "servicios",
    estado: "verificado",
    vereda_id: ID_VEREDA,
    cerrado_en: null,
    created_at: "2026-01-18T08:30:00.000Z",
  },
];

export const TITULO_REPORTE_FICTICIO = "Reporte ficticio de vía";

/** Registro de lo que el navegador pidió al Supabase ficticio. */
export type PeticionInicioSesion = { correo: string; concedida: boolean };
export type SimuladorSupabase = {
  /** Intentos de inicio de sesión recibidos, en orden. */
  inicioSesion: PeticionInicioSesion[];
  /** Rutas consultadas (método y ruta), útiles para diagnósticos. */
  peticiones: string[];
};

function codificarBase64Url(valor: unknown): string {
  return Buffer.from(JSON.stringify(valor), "utf8").toString("base64url");
}

/** JWT ficticio: la firma no se valida en el entorno de pruebas. */
function tokenFicticio(): string {
  const ahora = Math.floor(Date.now() / 1000);
  return [
    codificarBase64Url({ alg: "HS256", typ: "JWT" }),
    codificarBase64Url({
      sub: ID_USUARIO,
      role: "authenticated",
      aud: "authenticated",
      email: CORREO_FICTICIO,
      iat: ahora,
      exp: ahora + 3600,
    }),
    "firma-ficticia-de-pruebas",
  ].join(".");
}

export type SesionFicticia = {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  expires_at: number;
  refresh_token: string;
  user: Record<string, unknown>;
};

export function crearSesion(rol: RolFicticio): SesionFicticia {
  const ahora = Math.floor(Date.now() / 1000);
  const perfil = perfilDelUsuario(rol);
  return {
    access_token: tokenFicticio(),
    token_type: "bearer",
    expires_in: 3600,
    expires_at: ahora + 3600,
    refresh_token: "refresh-ficticio-de-pruebas",
    user: {
      id: ID_USUARIO,
      aud: "authenticated",
      role: "authenticated",
      email: CORREO_FICTICIO,
      email_confirmed_at: CREADO_EN,
      confirmed_at: CREADO_EN,
      phone: "",
      app_metadata: { provider: "email", providers: ["email"] },
      user_metadata: { nombre: perfil.nombre },
      identities: [],
      created_at: CREADO_EN,
      updated_at: CREADO_EN,
      last_sign_in_at: CREADO_EN,
    },
  };
}

const CABECERAS_CORS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers":
    "authorization, apikey, content-type, x-client-info, prefer, accept-profile, content-profile",
  "access-control-allow-methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
  "access-control-expose-headers": "content-range, content-profile",
  vary: "Origin",
};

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
      message: `Ruta de Supabase no simulada para la sesión ficticia (${tipo}): ${detalle}`,
      details: "Cada ruta usada debe declararse en e2e/fixtures/sesion-ficticia.ts.",
      hint: null,
    },
    404,
  );
}

type Fila = Record<string, unknown>;

function filasDe(tabla: string, rol: RolFicticio): Fila[] {
  const perfil = perfilDelUsuario(rol);
  if (tabla === "perfiles")
    return [perfil as unknown as Fila, SOLICITUD_PENDIENTE as unknown as Fila];
  if (tabla === "veredas") {
    return VEREDAS_FICTICIAS.map((v) => ({
      id: v.id,
      nombre: v.nombre,
      activa: v.activa,
      created_at: CREADO_EN,
      updated_at: CREADO_EN,
    }));
  }
  if (tabla === "admin_asignaciones") {
    if (rol !== "admin_vereda") return [];
    return [
      {
        id: "00000000-0000-4000-8000-0000000000c3",
        perfil_id: ID_USUARIO,
        vereda_id: ID_VEREDA,
        estado: "activa",
        vigente_desde: CREADO_EN,
        vigente_hasta: null,
        asignado_por: ID_USUARIO,
        motivo: "Asignación ficticia de pruebas",
        created_at: CREADO_EN,
      },
    ];
  }
  if (tabla === "auditoria_admin") return [];
  if (tabla === "reportes") return REPORTES_FICTICIOS;
  // Publicaciones: el Centro de Gestión cuenta las que siguen abiertas.
  if (tabla === "emergencias" || tabla === "vias" || tabla === "servicios" || tabla === "avisos") {
    return [];
  }
  return [];
}

/** Tablas que el simulador conoce: el resto devuelve 404 explícito. */
const TABLAS_CONOCIDAS = [
  "perfiles",
  "veredas",
  "admin_asignaciones",
  "auditoria_admin",
  "reportes",
  "emergencias",
  "vias",
  "servicios",
  "avisos",
];

/** Aplica los filtros `eq.`, `in.` e `is.`, el orden y el límite de PostgREST. */
function filtrar(filas: Fila[], parametros: URLSearchParams): Fila[] {
  let resultado = filas;
  for (const [clave, valor] of parametros.entries()) {
    if (valor.startsWith("eq.")) {
      const esperado = valor.slice(3);
      resultado = resultado.filter((fila) => String(fila[clave] ?? "") === esperado);
    } else if (valor.startsWith("in.(")) {
      const permitidos = valor
        .slice(4, -1)
        .split(",")
        .map((v) => v.trim().replace(/^"|"$/g, ""));
      resultado = resultado.filter((fila) => permitidos.includes(String(fila[clave] ?? "")));
    } else if (valor === "is.null") {
      resultado = resultado.filter((fila) => fila[clave] === null || fila[clave] === undefined);
    } else if (valor === "is.not.null") {
      resultado = resultado.filter((fila) => fila[clave] !== null && fila[clave] !== undefined);
    }
  }

  const orden = parametros.getAll("order");
  if (orden.length > 0) {
    const criterios = orden.map((c) => {
      const [columna, direccion] = c.split(".");
      return { columna: columna ?? "", descendente: direccion === "desc" };
    });
    resultado = [...resultado].sort((a, b) => {
      for (const { columna, descendente } of criterios) {
        const va = String(a[columna] ?? "");
        const vb = String(b[columna] ?? "");
        if (va === vb) continue;
        const comparacion = va < vb ? -1 : 1;
        return descendente ? -comparacion : comparacion;
      }
      return 0;
    });
  }

  const limite = Number(parametros.get("limit") ?? "0");
  return limite > 0 ? resultado.slice(0, limite) : resultado;
}

function atenderTabla(route: Route, tabla: string, rol: RolFicticio): Promise<void> {
  const filas = filasDe(tabla, rol);
  if (filas.length === 0 && !TABLAS_CONOCIDAS.includes(tabla)) {
    return rutaNoSimulada(route, "tabla", tabla);
  }
  const url = new URL(route.request().url());
  const peticion = route.request();
  const seleccion = filtrar(filas, url.searchParams);
  const aceptaObjeto = (peticion.headers()["accept"] ?? "").includes("vnd.pgrst.object+json");
  const conConteo = (peticion.headers()["prefer"] ?? "").includes("count=exact");
  const esCabeza = peticion.method() === "HEAD";
  const cabeceras = conConteo
    ? {
        ...CABECERAS_CORS,
        "content-range": `0-${Math.max(seleccion.length - 1, 0)}/${seleccion.length}`,
      }
    : CABECERAS_CORS;

  if (conConteo || esCabeza) {
    return route.fulfill({ status: 200, headers: cabeceras, body: "" });
  }

  if (aceptaObjeto) {
    if (seleccion.length !== 1) {
      return responderJson(
        route,
        {
          code: "PGRST116",
          message: `Se esperaba una fila en ${tabla} y se obtuvieron ${seleccion.length}`,
          details: "Resultado inesperado para una consulta maybeSingle.",
          hint: null,
        },
        406,
      );
    }
    return responderJson(route, seleccion[0]);
  }
  return responderJson(route, seleccion);
}

/** Lee el cuerpo del inicio de sesión (formulario o JSON) sin dar nada por válido. */
function credencialesDelCuerpo(cuerpo: string | null): { correo: string; contrasena: string } {
  const texto = cuerpo ?? "";
  if (texto.trim().startsWith("{")) {
    try {
      const json = JSON.parse(texto) as { email?: unknown; password?: unknown };
      return { correo: String(json.email ?? ""), contrasena: String(json.password ?? "") };
    } catch {
      return { correo: "", contrasena: "" };
    }
  }
  const formulario = new URLSearchParams(texto);
  return {
    correo: formulario.get("email") ?? "",
    contrasena: formulario.get("password") ?? "",
  };
}

function atenderAuth(
  route: Route,
  ruta: string,
  metodo: string,
  rol: RolFicticio,
  simulador: SimuladorSupabase,
): Promise<void> {
  if (ruta === "/auth/v1/token" && metodo === "POST") {
    // El simulador solo entrega sesión a las credenciales ficticias declaradas;
    // cualquier otra combinación se rechaza como lo haría el Supabase real.
    const { correo, contrasena } = credencialesDelCuerpo(route.request().postData());
    const concedida = correo === CORREO_FICTICIO && contrasena === CONTRASENA_FICTICIA;
    simulador.inicioSesion.push({ correo, concedida });
    if (!concedida) {
      return responderJson(
        route,
        {
          error: "invalid_grant",
          error_description: "Credenciales ficticias no válidas",
        },
        400,
      );
    }
    return responderJson(route, crearSesion(rol));
  }
  if (ruta === "/auth/v1/user" && metodo === "GET") {
    return responderJson(route, crearSesion(rol).user);
  }
  if (ruta === "/auth/v1/logout" && metodo === "POST") {
    return route.fulfill({ status: 204, headers: CABECERAS_CORS });
  }
  return rutaNoSimulada(route, "auth", `${metodo} ${ruta}`);
}

/**
 * Intercepta Supabase en la página con una sesión y un perfil ficticios.
 * Debe llamarse antes de navegar; las rutas de página tienen prioridad sobre
 * la guardia de red del contexto, que sigue vigilando todo lo demás.
 */
export async function simularSupabaseConSesion(
  page: Page,
  rol: RolFicticio,
): Promise<SimuladorSupabase> {
  const simulador: SimuladorSupabase = { inicioSesion: [], peticiones: [] };
  await page.route(`${ORIGEN_SUMIDERO}/**`, async (route) => {
    const peticion = route.request();
    const url = new URL(peticion.url());
    simulador.peticiones.push(`${peticion.method()} ${url.pathname}`);

    if (peticion.method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: CABECERAS_CORS });
    }
    if (url.pathname.startsWith("/auth/v1/")) {
      return atenderAuth(route, url.pathname, peticion.method(), rol, simulador);
    }
    if (url.pathname === "/rest/v1/rpc/obtener_uso_espacio") {
      return responderJson(route, {
        storage_bytes: 1_048_576,
        storage_limite_bytes: 1_073_741_824,
        storage_porcentaje: 0.1,
        bd_bytes: 524_288,
        bd_limite_bytes: 536_870_912,
        bd_porcentaje: 0.1,
      });
    }
    if (url.pathname.startsWith("/rest/v1/rpc/")) {
      return rutaNoSimulada(route, "rpc", url.pathname.slice("/rest/v1/rpc/".length));
    }
    if (url.pathname.startsWith("/rest/v1/")) {
      return atenderTabla(route, url.pathname.slice("/rest/v1/".length), rol);
    }
    return rutaNoSimulada(route, "desconocida", `${peticion.method()} ${url.pathname}`);
  });
  return simulador;
}

/**
 * Siembra una sesión ya iniciada en localStorage, como la dejaría un inicio de
 * sesión real. Sirve para los casos en que el usuario tiene sesión pero su rol
 * no autoriza el espacio (por ejemplo, una solicitud aún sin aprobar).
 */
export async function sembrarSesion(page: Page, rol: RolFicticio): Promise<SimuladorSupabase> {
  const simulador = await simularSupabaseConSesion(page, rol);
  const sesion = JSON.stringify(crearSesion(rol));
  await page.addInitScript(
    ([clave, valor]) => {
      window.localStorage.setItem(clave, valor);
    },
    [CLAVE_SESION, sesion] as const,
  );
  return simulador;
}
