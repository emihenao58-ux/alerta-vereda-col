import { existsSync, readFileSync } from "node:fs";

import type { BrowserContext, Page } from "@playwright/test";

import { responderSupabase } from "./supabase-mock";

/** Origen del servidor de desarrollo bajo pruebas. */
export const ORIGEN_APP = "http://127.0.0.1:4317";
/** Origen ficticio de Supabase; el navegador nunca debe salir de aquí. */
export const ORIGEN_SUMIDERO = "http://127.0.0.1:4318";
/** Archivo donde el sumidero deja constancia de lo que recibe. */
export const REGISTRO_SUMIDERO = "e2e/.salida/sumidero.ndjson";

/** Código de cierre con el que la guardia corta un WebSocket no autorizado. */
export const CODIGO_CIERRE_BLOQUEADO = 1008;

/**
 * Excepciones de red documentadas. Las fuentes de Google se sustituyen por una
 * hoja vacía: se evita la dependencia externa y se mantiene un renderizado
 * determinista. No hay más excepciones externas.
 */
const ORIGENES_FUENTES = ["https://fonts.googleapis.com", "https://fonts.gstatic.com"];

/** Orígenes WebSocket propios del servidor bajo pruebas (recarga en caliente). */
const ORIGENES_WS_APP = ["ws://127.0.0.1:4317", "ws://localhost:4317"];

export type Violacion = {
  tipo: "http" | "websocket";
  metodo: string;
  url: string;
};

export type LineaSumidero = {
  momento: string;
  metodo: string;
  url: string;
  controlada: boolean;
};

export type RegistroGuardia = {
  violaciones: () => Violacion[];
  violacionesEsperadas: () => Violacion[];
  esperarViolacion: (patron: RegExp | string) => void;
  peticionesSupabase: () => number;
  cerrar: () => void;
};

/** ¿La URL coincide con el patrón declarado en una expectativa? */
export function coincideConPatron(patron: RegExp | string, url: string): boolean {
  return typeof patron === "string" ? url.includes(patron) : patron.test(url);
}

/**
 * Consume la primera expectativa que coincida. Solo consume UNA por petición:
 * una expectativa declarada no cubre dos peticiones distintas ni una segunda
 * petición a la misma URL, de modo que no puede enmascarar violaciones ajenas.
 */
export function consumirPrimeraEsperada(esperadas: (RegExp | string)[], url: string): boolean {
  const indice = esperadas.findIndex((patron) => coincideConPatron(patron, url));
  if (indice === -1) return false;
  esperadas.splice(indice, 1);
  return true;
}

export async function instalarGuardia(
  contexto: BrowserContext,
  _pagina: Page,
): Promise<RegistroGuardia> {
  const violaciones: Violacion[] = [];
  const violacionesEsperadas: Violacion[] = [];
  const esperadas: (RegExp | string)[] = [];
  let peticionesSupabase = 0;

  const registrar = (tipo: Violacion["tipo"], metodo: string, url: string): void => {
    const violacion: Violacion = { tipo, metodo, url };
    if (consumirPrimeraEsperada(esperadas, url)) violacionesEsperadas.push(violacion);
    else violaciones.push(violacion);
  };

  await contexto.route("**/*", async (route) => {
    const peticion = route.request();
    const url = peticion.url();

    if (
      url.startsWith("data:") ||
      url.startsWith("blob:") ||
      url.startsWith("about:") ||
      url.startsWith(ORIGEN_APP)
    ) {
      return route.continue();
    }

    if (url.startsWith(ORIGEN_SUMIDERO)) {
      peticionesSupabase += 1;
      return responderSupabase(route);
    }

    if (ORIGENES_FUENTES.some((origen) => url.startsWith(origen))) {
      return route.fulfill({
        status: 200,
        headers: { "content-type": "text/css; charset=utf-8" },
        body: "",
      });
    }

    registrar("http", peticion.method(), url);
    return route.abort("blockedbyclient");
  });

  // Los WebSocket no pasan por `route`: se interceptan aparte y, a diferencia
  // del registro pasivo de versiones anteriores, se CIERRAN sin llegar al
  // servidor. Solo se conectan los del propio servidor de pruebas.
  await contexto.routeWebSocket(/^wss?:\/\//, (socket) => {
    const url = socket.url();
    if (ORIGENES_WS_APP.some((origen) => url.startsWith(origen))) {
      socket.connectToServer();
      return;
    }
    registrar("websocket", "WS", url);
    socket.close({ code: CODIGO_CIERRE_BLOQUEADO, reason: "Bloqueado por la guardia e2e" });
  });

  return {
    violaciones: () => [...violaciones],
    violacionesEsperadas: () => [...violacionesEsperadas],
    esperarViolacion: (patron) => {
      esperadas.push(patron);
    },
    peticionesSupabase: () => peticionesSupabase,
    // Las rutas viven en el contexto, que Playwright crea y destruye por
    // prueba; no queda estado que limpiar entre pruebas.
    cerrar: () => undefined,
  };
}

export function leerSumidero(): LineaSumidero[] {
  if (!existsSync(REGISTRO_SUMIDERO)) return [];
  return readFileSync(REGISTRO_SUMIDERO, "utf8")
    .split("\n")
    .filter((linea) => linea.trim().length > 0)
    .flatMap((linea) => {
      try {
        return [JSON.parse(linea) as LineaSumidero];
      } catch {
        return [];
      }
    });
}

/** Peticiones que llegaron al sumidero sin ser parte de una prueba controlada. */
export function peticionesInesperadasEnSumidero(): LineaSumidero[] {
  return leerSumidero().filter((linea) => !linea.controlada);
}
