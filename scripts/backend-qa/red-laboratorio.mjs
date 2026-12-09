/**
 * Red Docker exclusiva del laboratorio QA de AlertaVereda.
 *
 * Objetivo: que los servicios del laboratorio se publiquen únicamente en
 * localhost, usando el mecanismo que documenta la propia guía de desarrollo
 * local de Supabase:
 *
 *   docker network create -o 'com.docker.network.bridge.host_binding_ipv4=127.0.0.1' <red>
 *   supabase start --network-id <red>
 *
 * Además de crear la red, este módulo comprueba su identidad antes de
 * reutilizarla y elige una subred libre, porque ninguna subred fija puede darse
 * por disponible en todos los equipos.
 *
 * No modifica el firewall ni ninguna configuración del sistema.
 */

import { spawnSync } from "node:child_process";

/** Nombre fijo de la red del laboratorio. */
export const NOMBRE_RED = "alertavereda-lab-qa-net";

/** Etiqueta que identifica una red como perteneciente a este laboratorio. */
export const ETIQUETA_PROYECTO = "com.alertavereda.lab";
export const VALOR_PROYECTO = "alertavereda-lab-qa";

/**
 * Opción del controlador que restringe la publicación a localhost. Es la que
 * figura en la documentación oficial de Supabase para equipos en redes no
 * confiables.
 */
export const OPCION_LOCALHOST = "com.docker.network.bridge.host_binding_ipv4";
export const VALOR_LOCALHOST = "127.0.0.1";

/** Subredes candidatas, en orden de preferencia. Se usa la primera libre. */
export const SUBNETES_CANDIDATAS = Object.freeze([
  "172.28.0.0/24",
  "172.29.0.0/24",
  "172.30.0.0/24",
  "172.31.0.0/24",
  "10.201.0.0/24",
  "10.202.0.0/24",
]);

/** Direcciones de escucha admitidas para las publicaciones del laboratorio. */
export const DIRECCIONES_LOCALES = Object.freeze(["127.0.0.1", "::1", "[::1]", "localhost"]);

/**
 * Ejecuta un comando y devuelve su salida, sin lanzar excepciones.
 * @param {string} programa
 * @param {string[]} args
 * @param {Record<string,string>} [env]
 * @returns {{ok: boolean, status: number, stdout: string, stderr: string}}
 */
export function ejecutar(programa, args, env) {
  const r = spawnSync(programa, args, {
    encoding: "utf8",
    env: env ?? process.env,
    timeout: 120_000,
  });
  return {
    ok: !r.error && r.status === 0,
    status: r.status ?? -1,
    stdout: (r.stdout ?? "").trim(),
    stderr: r.error ? String(r.error.message) : (r.stderr ?? "").trim(),
  };
}

// --------------------------- CIDR -------------------------------------------

/**
 * Convierte una dirección IPv4 en entero de 32 bits.
 * @param {string} ip
 * @returns {number|null}
 */
export function ipAEntero(ip) {
  const partes = String(ip).trim().split(".");
  if (partes.length !== 4) return null;
  let n = 0;
  for (const parte of partes) {
    if (!/^\d{1,3}$/.test(parte)) return null;
    const v = Number(parte);
    if (v > 255) return null;
    n = (n << 8) + v;
  }
  return n >>> 0;
}

/**
 * Convierte un CIDR ("172.28.0.0/24") en rango numérico.
 * @param {string} cidr
 * @returns {{inicio: number, fin: number}|null}
 */
export function cidrARango(cidr) {
  const [ip, bitsTexto] = String(cidr).split("/");
  const bits = Number(bitsTexto);
  const base = ipAEntero(ip);
  if (base === null || !Number.isInteger(bits) || bits < 0 || bits > 32) return null;
  const tamano = 2 ** (32 - bits);
  const inicio = Math.floor(base / tamano) * tamano;
  return { inicio, fin: inicio + tamano - 1 };
}

/**
 * Indica si dos rangos CIDR se solapan.
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
export function seSolapan(a, b) {
  const ra = cidrARango(a);
  const rb = cidrARango(b);
  if (!ra || !rb) return true; // ante la duda, se considera conflicto
  return ra.inicio <= rb.fin && rb.inicio <= ra.fin;
}

/**
 * Elige la primera subred candidata que no se solape con ninguna en uso.
 * @param {string[]} enUso
 * @param {string[]} [candidatas]
 * @returns {string|null}
 */
export function elegirSubredLibre(enUso, candidatas = SUBNETES_CANDIDATAS) {
  for (const candidata of candidatas) {
    if (!enUso.some((ocupada) => seSolapan(candidata, ocupada))) return candidata;
  }
  return null;
}

// --------------------------- Docker -----------------------------------------

/**
 * Lista las subredes ya ocupadas: las de todas las redes Docker y las rutas
 * IPv4 del equipo. Así se evita chocar con otras redes del host o de Docker.
 * @param {Record<string,string>} [env]
 * @param {Function} [ejecutarFn] permite inyectar un ejecutor en las pruebas
 * @returns {{ok: boolean, subredes: string[], motivo?: string}}
 */
export function subredesEnUso(env, ejecutarFn = ejecutar) {
  const subredes = new Set();

  const redes = ejecutarFn("docker", ["network", "ls", "-q"], env);
  if (!redes.ok) {
    return {
      ok: false,
      subredes: [],
      motivo: `no se pudieron listar las redes Docker: ${redes.stderr || `código ${redes.status}`}`,
    };
  }
  for (const id of redes.stdout.split("\n").filter(Boolean)) {
    const detalle = ejecutarFn(
      "docker",
      ["network", "inspect", id, "--format", "{{range .IPAM.Config}}{{.Subnet}} {{end}}"],
      env,
    );
    if (!detalle.ok) {
      return {
        ok: false,
        subredes: [],
        motivo: `no se pudo inspeccionar la red ${id}: ${detalle.stderr || `código ${detalle.status}`}`,
      };
    }
    for (const subred of detalle.stdout.split(/\s+/).filter(Boolean)) {
      if (subred.includes("/")) subredes.add(subred);
    }
  }

  const rutas = ejecutarFn("ip", ["-o", "-4", "route", "show"], env);
  if (!rutas.ok) {
    return {
      ok: false,
      subredes: [],
      motivo: `no se pudieron leer las rutas del equipo: ${rutas.stderr || `código ${rutas.status}`}`,
    };
  }
  for (const linea of rutas.stdout.split("\n")) {
    const m = linea.match(/\b(\d{1,3}(?:\.\d{1,3}){3}\/\d{1,2})\b/);
    if (m) subredes.add(m[1]);
  }

  return { ok: true, subredes: [...subredes] };
}

/**
 * Inspecciona la red del laboratorio, si existe.
 * @param {Record<string,string>} [env]
 * @returns {{existe: boolean, id?: string, driver?: string, subred?: string|null,
 *            publicacion?: string|null, etiquetas?: Record<string,string>}}
 */
export function inspeccionarRed(env) {
  const r = ejecutar(
    "docker",
    [
      "network",
      "inspect",
      NOMBRE_RED,
      "--format",
      '{{.Id}}|{{.Driver}}|{{range .IPAM.Config}}{{.Subnet}}{{end}}|{{index .Options "' +
        OPCION_LOCALHOST +
        '"}}|{{index .Labels "' +
        ETIQUETA_PROYECTO +
        '"}}',
    ],
    env,
  );
  if (!r.ok) {
    // «No such network» significa que no existe (caso normal la primera vez).
    // Cualquier otro fallo (motor caído, permiso, contexto equivocado) no puede
    // interpretarse como «no existe»: se informa como error.
    const texto = `${r.stderr} ${r.stdout}`.toLowerCase();
    if (texto.includes("no such network") || texto.includes("not found")) {
      return { existe: false };
    }
    return {
      existe: false,
      error: r.stderr || `docker network inspect falló (código ${r.status})`,
    };
  }

  const [id, driver, subred, publicacion, etiqueta] = r.stdout.split("|");
  return {
    existe: true,
    id,
    driver,
    subred: subred || null,
    publicacion: publicacion || null,
    etiquetas: { [ETIQUETA_PROYECTO]: etiqueta || "" },
  };
}

/**
 * Decide qué hacer con la red: crearla, reutilizarla o abortar.
 *
 * Aborta si existe una red con el mismo nombre pero distinta identidad, para no
 * reutilizar por error una red ajena que casualmente se llame igual.
 *
 * @param {{env?: Record<string,string>, enUso?: string[]}} [opciones]
 * @returns {{accion: 'crear'|'reutilizar'|'abortar', subred?: string, motivo?: string,
 *            existente?: ReturnType<typeof inspeccionarRed>}}
 */
export function planificarRed(opciones = {}) {
  const env = opciones.env ?? process.env;
  const inspeccionar = opciones.inspeccionar ?? (() => inspeccionarRed(env));
  const existente = inspeccionar();

  if (existente.error) {
    return {
      accion: "abortar",
      motivo: `no se pudo comprobar si existe la red ${NOMBRE_RED}: ${existente.error}`,
      existente,
    };
  }

  if (existente.existe) {
    if (existente.etiquetas[ETIQUETA_PROYECTO] !== VALOR_PROYECTO) {
      return {
        accion: "abortar",
        motivo:
          `ya existe una red llamada ${NOMBRE_RED} que no pertenece al laboratorio ` +
          `(falta la etiqueta ${ETIQUETA_PROYECTO}=${VALOR_PROYECTO}); no se reutiliza`,
        existente,
      };
    }
    if (existente.publicacion !== VALOR_LOCALHOST) {
      return {
        accion: "abortar",
        motivo:
          `la red ${NOMBRE_RED} existe pero no está restringida a ${VALOR_LOCALHOST}; ` +
          "elimínela para recrearla con la restricción",
        existente,
      };
    }
    return { accion: "reutilizar", subred: existente.subred ?? undefined, existente };
  }

  let enUso = opciones.enUso;
  if (!enUso) {
    const uso = subredesEnUso(env);
    if (!uso.ok) {
      return {
        accion: "abortar",
        motivo: `no se pudo comprobar qué subredes están en uso: ${uso.motivo}`,
      };
    }
    enUso = uso.subredes;
  }
  const subred = elegirSubredLibre(enUso);
  if (!subred) {
    return {
      accion: "abortar",
      motivo: `ninguna subred candidata está libre (en uso: ${enUso.join(", ")})`,
    };
  }
  return { accion: "crear", subred };
}

/**
 * Crea la red del laboratorio si hace falta y devuelve su subred efectiva.
 * @param {{env?: Record<string,string>, aplicar?: boolean}} [opciones]
 * @returns {{ok: boolean, accion: string, subred?: string|null, motivo?: string}}
 */
export function prepararRed(opciones = {}) {
  const env = opciones.env ?? process.env;
  const plan = planificarRed({ env });
  if (plan.accion === "abortar") {
    return { ok: false, accion: "abortar", motivo: plan.motivo };
  }
  if (plan.accion === "reutilizar") {
    return { ok: true, accion: "reutilizar", subred: plan.subred ?? null };
  }
  if (opciones.aplicar === false) {
    return { ok: true, accion: "crear", subred: plan.subred };
  }

  const creacion = ejecutar(
    "docker",
    [
      "network",
      "create",
      "-o",
      `${OPCION_LOCALHOST}=${VALOR_LOCALHOST}`,
      "--subnet",
      plan.subred,
      "--label",
      `${ETIQUETA_PROYECTO}=${VALOR_PROYECTO}`,
      NOMBRE_RED,
    ],
    env,
  );
  if (!creacion.ok) {
    return {
      ok: false,
      accion: "crear",
      motivo: `no se pudo crear la red: ${creacion.stderr || creacion.stdout}`,
    };
  }

  // La red recién creada se vuelve a inspeccionar: una creación que no deja la
  // restricción a localhost no sirve, y no debe informarse como éxito.
  const comprobacion = inspeccionarRed(env);
  if (!comprobacion.existe) {
    return {
      ok: false,
      accion: "crear",
      motivo: `la red se creó pero no se pudo volver a inspeccionar${comprobacion.error ? `: ${comprobacion.error}` : ""}`,
    };
  }
  if (comprobacion.publicacion !== VALOR_LOCALHOST) {
    return {
      ok: false,
      accion: "crear",
      motivo: `la red se creó sin la restricción a ${VALOR_LOCALHOST} (publicación: ${comprobacion.publicacion ?? "ninguna"})`,
    };
  }
  if (comprobacion.etiquetas[ETIQUETA_PROYECTO] !== VALOR_PROYECTO) {
    return {
      ok: false,
      accion: "crear",
      motivo: "la red se creó sin la etiqueta del laboratorio",
    };
  }
  return { ok: true, accion: "crear", subred: plan.subred };
}

/**
 * Comprueba que todas las publicaciones del laboratorio estén en loopback.
 * Usa `docker ps` con la etiqueta del proyecto Supabase, de modo que funciona
 * igual en Linux, WSL 2 y Windows.
 *
 * @param {string|null} referencia referencia local del proyecto Supabase
 * @param {{env?: Record<string,string>}} [opciones]
 * @returns {{ok: boolean, publicaciones: Array<{contenedor: string, direccion: string,
 *            puerto: string, destino: string}>, externas: Array<object>}}
 */
export function revisarPublicaciones(referencia, opciones = {}) {
  const env = opciones.env ?? process.env;
  const filtros = referencia
    ? ["--filter", `label=com.supabase.cli.project=${referencia}`]
    : ["--filter", `network=${NOMBRE_RED}`];

  const r = ejecutar("docker", ["ps", ...filtros, "--format", "{{.Names}}|{{.Ports}}"], env);
  if (!r.ok) {
    return { ok: false, publicaciones: [], externas: [], motivo: r.stderr || "docker ps falló" };
  }
  return interpretarPublicaciones(r.stdout);
}

/**
 * Interpreta la salida de `docker ps --format '{{.Names}}|{{.Ports}}'` y separa
 * las publicaciones locales de las externas. Función pura: no ejecuta nada.
 * @param {string} salida
 * @returns {{ok: boolean, publicaciones: Array<object>, externas: Array<object>}}
 */
export function interpretarPublicaciones(salida) {
  const publicaciones = [];
  const externas = [];

  for (const linea of String(salida ?? "")
    .split("\n")
    .filter(Boolean)) {
    const [contenedor, puertos] = linea.split("|");
    if (!puertos) continue;
    for (const mapa of puertos
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean)) {
      // "8000/tcp" significa expuesto dentro de la red, no publicado en el host:
      // no crea ninguna vía de acceso desde fuera y por eso no se evalúa.
      if (/^\d+(?:-\d+)?\/(?:tcp|udp)$/.test(mapa)) continue;
      // Formato publicado: "127.0.0.1:54331->8000/tcp" o "[::]:54331->8000/tcp"
      const m = mapa.match(/^(\[[^\]]+\]|[^:]+):(\d+)->(.+)$/);
      if (!m) {
        // Cualquier otra forma no reconocida se trata como externa (conservador).
        externas.push({ contenedor, direccion: "(sin dirección)", puerto: "?", destino: mapa });
        continue;
      }
      const [, direccion, puerto, destino] = m;
      const entrada = { contenedor, direccion, puerto, destino };
      publicaciones.push(entrada);
      if (!DIRECCIONES_LOCALES.includes(direccion.toLowerCase())) externas.push(entrada);
    }
  }

  return { ok: externas.length === 0, publicaciones, externas };
}

/**
 * Comprueba que el motor Docker sea el local: contexto por defecto y sin
 * DOCKER_HOST apuntando a otra máquina.
 * @param {Record<string,string>} [env]
 * @returns {{ok: boolean, contexto?: string, motivo?: string}}
 */
export function revisarMotorLocal(env) {
  if (
    env &&
    env.DOCKER_HOST &&
    !/^(unix:\/\/\/var\/run\/docker\.sock|npipe:)/.test(env.DOCKER_HOST)
  ) {
    return { ok: false, motivo: "DOCKER_HOST apunta a un motor no local" };
  }
  const contexto = ejecutar("docker", ["context", "show"], env);
  if (!contexto.ok) {
    return { ok: false, motivo: "no se pudo determinar el contexto de Docker" };
  }
  if (contexto.stdout !== "default") {
    return {
      ok: false,
      contexto: contexto.stdout,
      motivo: `el contexto Docker activo es "${contexto.stdout}", no "default"`,
    };
  }
  return { ok: true, contexto: "default" };
}
