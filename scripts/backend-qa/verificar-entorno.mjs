#!/usr/bin/env node
/**
 * Guardia de entorno del laboratorio QA de AlertaVereda.
 *
 * Objetivo: abortar de forma segura (fail closed) antes de ejecutar cualquier
 * comando del laboratorio si la configuración o un destino de conexión no son
 * exactamente los del laboratorio ficticio y local.
 *
 * Este módulo no abre conexiones: solo analiza textos y decide.
 *
 * Uso:
 *   node scripts/backend-qa/verificar-entorno.mjs
 *   node scripts/backend-qa/verificar-entorno.mjs --url "postgresql://..."
 *
 * Códigos de salida: 0 = todo válido; 1 = alguna comprobación falló; 2 = error
 * de lectura de archivos o de argumentos.
 */

import { readFileSync } from "node:fs";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = dirname(fileURLToPath(import.meta.url));

/** Raíz del laboratorio: <repo>/scripts/backend-qa/lab */
export const DIR_LABORATORIO = resolve(AQUI, "lab");
/** Carpeta que contiene config.toml y migrations/: <lab>/supabase */
export const DIR_SUPABASE_LAB = resolve(DIR_LABORATORIO, "supabase");

/** Identificador obligatorio del proyecto ficticio. */
export const ID_PROYECTO_LAB = "alertavereda-lab-qa";

/**
 * Puertos reservados exclusivamente para el laboratorio.
 * Se eligieron fuera del rango por defecto de Supabase (54321-54324), del
 * mock E2E (54321, 4317, 4318), del preview del proyecto (4178) y de Lovable
 * (8080), para que ninguna combinación choque con las otras líneas.
 */
export const PUERTOS_LAB = Object.freeze({
  api: 54331,
  db: 54332,
  shadow: 54333,
  pooler: 54334,
  studio: 54335,
  smtp: 54336,
  analytics: 54337,
  edgeInspector: 54338,
});

/** Puertos que el laboratorio NUNCA debe usar, con su motivo. */
export const PUERTOS_PROHIBIDOS = Object.freeze({
  54321: "API por defecto de Supabase y URL ficticia del mock E2E del proyecto",
  54322: "Postgres por defecto de Supabase",
  54323: "Studio por defecto de Supabase",
  54324: "SMTP por defecto de Supabase",
  4317: "Servidor de aplicación de las pruebas E2E",
  4318: "Sumidero del mock de Supabase en E2E",
  4178: "Servidor de preview del proyecto",
  8080: "Servidor del entorno Lovable",
});

/** Hosts locales admitidos, ya normalizados. */
const HOSTS_LOCALES = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

/** Dominios que identifican un proyecto remoto de Supabase. */
const PATRON_SUPABASE_REMOTO = /\.supabase\.(co|in|net)$/i;

/**
 * Único par de credenciales admitido: el usuario y la clave por defecto que la
 * CLI asigna al laboratorio local. Cualquier otra credencial se rechaza porque
 * indicaría un destino ajeno al laboratorio.
 */
const CREDENCIALES_LAB = "postgres:postgres";

/**
 * Variables de entorno que podrían desviar la ejecución hacia un proyecto o un
 * motor distinto del laboratorio. Solo se comprueba su presencia: los valores
 * nunca se leen, se muestran ni se registran.
 */
export const VARIABLES_SENSIBLES = Object.freeze({
  SUPABASE_ACCESS_TOKEN: "token de acceso a la plataforma Supabase",
  SUPABASE_DB_URL: "cadena de conexión a una base de datos Supabase",
  SUPABASE_DB_PASSWORD: "contraseña de base de datos Supabase",
  SUPABASE_PROJECT_REF: "referencia de un proyecto Supabase",
  SUPABASE_PROJECT_ID: "identificador de un proyecto Supabase",
  SUPABASE_SERVICE_ROLE_KEY: "clave de servicio de Supabase",
  SUPABASE_ANON_KEY: "clave anónima de Supabase",
  SUPABASE_PUBLISHABLE_KEY: "clave publicable de Supabase",
  PGHOST: "host de PostgreSQL",
  PGHOSTADDR: "dirección de PostgreSQL",
  PGPORT: "puerto de PostgreSQL",
  PGUSER: "usuario de PostgreSQL",
  PGPASSWORD: "contraseña de PostgreSQL",
  PGDATABASE: "base de datos de PostgreSQL",
  PGSERVICE: "servicio de PostgreSQL",
  PGSSLMODE: "modo SSL de PostgreSQL",
  DATABASE_URL: "URL de base de datos",
  DOCKER_HOST: "motor Docker alternativo",
  DOCKER_CONTEXT: "contexto Docker alternativo",
  DOCKER_TLS_VERIFY: "verificación TLS de un motor Docker remoto",
  DOCKER_CERT_PATH: "certificados de un motor Docker remoto",
});

/**
 * Revisa el entorno del proceso en busca de variables sensibles.
 * Devuelve únicamente los nombres y su motivo; nunca los valores.
 *
 * @param {Record<string, string|undefined>} [env]
 * @returns {{ok: boolean, hallazgos: Array<{variable: string, motivo: string}>}}
 */
export function revisarVariablesEntorno(env = process.env) {
  const hallazgos = [];
  for (const [variable, motivo] of Object.entries(VARIABLES_SENSIBLES)) {
    const valor = env[variable];
    if (valor !== undefined && String(valor).trim() !== "") {
      hallazgos.push({ variable, motivo });
    }
  }
  return { ok: hallazgos.length === 0, hallazgos };
}

/**
 * Comprueba que el laboratorio no esté vinculado a un proyecto Supabase remoto.
 * La CLI guarda el estado de vinculación en supabase/.temp/project-ref.
 *
 * @param {string} [dirSupabase]
 * @returns {{ok: boolean, hallazgos: string[]}}
 */
export function revisarVinculacion(dirSupabase = DIR_SUPABASE_LAB) {
  const hallazgos = [];
  for (const archivo of ["project-ref", "pooler-url", "storage-version"]) {
    const ruta = resolve(dirSupabase, ".temp", archivo);
    if (existsSync(ruta)) {
      hallazgos.push(
        `existe ${archivo} en .temp/: el laboratorio parece vinculado a un proyecto remoto`,
      );
    }
  }
  const config = resolve(dirSupabase, "config.toml");
  try {
    const texto = readFileSync(config, "utf8");
    if (/^\s*\[remotes(?:\]|\.)/m.test(texto)) {
      hallazgos.push("config.toml contiene una sección [remotes]");
    }
  } catch {
    // Si no se puede leer, la comprobación de configuración ya lo reportará.
  }
  return { ok: hallazgos.length === 0, hallazgos };
}

/**
 * Normaliza un host: minúsculas y sin punto final ("localhost." == "localhost").
 * @param {string} host
 * @returns {string}
 */
export function normalizarHost(host) {
  return String(host ?? "")
    .trim()
    .toLowerCase()
    .replace(/\.$/, "");
}

/**
 * Indica si un host es remoto de Supabase (por dominio) o intenta parecerlo.
 * @param {string} host
 * @returns {boolean}
 */
export function esHostSupabaseRemoto(host) {
  const h = normalizarHost(host);
  return PATRON_SUPABASE_REMOTO.test(h) || h.split(".").includes("supabase");
}

/**
 * Valida un destino de conexión del laboratorio.
 *
 * Rechaza: hosts no locales, dominios de Supabase, credenciales distintas de
 * las del laboratorio, protocolos ajenos y puertos fuera del conjunto del
 * laboratorio.
 *
 * Nota sobre IPs ofuscadas: el analizador WHATWG de Node ya convierte formas
 * como 2130706433, 0x7f000001 o 127.1 en 127.0.0.1, de modo que no existe una
 * vía de evasión por esa representación; las pruebas lo dejan comprobado.
 *
 * @param {string} texto URL o DSN a validar
 * @param {{protocolosPermitidos?: string[]}} [opciones]
 * @returns {{ok: true, protocolo: string, host: string, puerto: number} | {ok: false, motivos: string[]}}
 */
export function validarDestino(texto, opciones = {}) {
  const protocolosPermitidos = opciones.protocolosPermitidos ?? [
    "postgresql:",
    "postgres:",
    "http:",
    "https:",
  ];
  const motivos = [];

  if (typeof texto !== "string" || texto.trim() === "") {
    return { ok: false, motivos: ["destino vacío o no textual"] };
  }

  let url;
  try {
    url = new URL(texto.trim());
  } catch {
    return { ok: false, motivos: ["destino no analizable como URL"] };
  }

  if (!protocolosPermitidos.includes(url.protocol)) {
    motivos.push(`protocolo no permitido: ${url.protocol}`);
  }
  const credenciales =
    url.username || url.password
      ? `${decodeURIComponent(url.username)}:${decodeURIComponent(url.password)}`
      : "";
  if (credenciales !== "" && credenciales !== CREDENCIALES_LAB) {
    motivos.push("el destino incluye credenciales distintas de las del laboratorio");
  }

  const host = normalizarHost(url.hostname);
  if (!HOSTS_LOCALES.has(host)) {
    motivos.push(`host no local: ${host || "(vacío)"}`);
  }
  if (esHostSupabaseRemoto(host)) {
    motivos.push(`dominio de Supabase remoto: ${host}`);
  }

  const puerto = url.port === "" ? Number.NaN : Number(url.port);
  if (!Number.isInteger(puerto)) {
    motivos.push("el destino no declara puerto explícito");
  } else if (PUERTOS_PROHIBIDOS[puerto]) {
    motivos.push(`puerto ${puerto} reservado: ${PUERTOS_PROHIBIDOS[puerto]}`);
  } else if (!Object.values(PUERTOS_LAB).includes(puerto)) {
    motivos.push(`puerto ${puerto} fuera del rango del laboratorio`);
  }

  if (motivos.length > 0) return { ok: false, motivos };
  return { ok: true, protocolo: url.protocol, host, puerto };
}

/**
 * Lee del config.toml del laboratorio solo lo imprescindible, sin dependencias.
 * @param {string} ruta
 * @returns {{projectId: string|null, puertos: Record<string, number|null>}}
 */
export function leerConfigLaboratorio(ruta) {
  const texto = readFileSync(ruta, "utf8");

  const proyecto = texto.match(/^\s*project_id\s*=\s*"([^"]*)"/m);
  const seccion = (nombre) => {
    const bloque = texto.split(new RegExp(`^\\[${nombre.replace(".", "\\.")}\\]$`, "m"))[1];
    return bloque ? bloque.split(/^\[/m)[0] : "";
  };
  const puertoDe = (nombre, clave = "port") => {
    const m = seccion(nombre).match(new RegExp(`^\\s*${clave}\\s*=\\s*(\\d+)`, "m"));
    return m ? Number(m[1]) : null;
  };

  return {
    projectId: proyecto ? proyecto[1] : null,
    puertos: {
      api: puertoDe("api"),
      db: puertoDe("db"),
      shadow: puertoDe("db", "shadow_port"),
      pooler: puertoDe("db.pooler"),
      studio: puertoDe("studio"),
      smtp: puertoDe("local_smtp"),
      analytics: puertoDe("analytics"),
      edgeInspector: puertoDe("edge_runtime", "inspector_port"),
    },
  };
}

/**
 * Ejecuta todas las comprobaciones estáticas del laboratorio.
 * @param {{dirSupabase?: string, destinos?: string[]}} [opciones]
 * @returns {{ok: boolean, comprobaciones: Array<{nombre: string, ok: boolean, detalle: string}>}}
 */
export function verificarEntorno(opciones = {}) {
  const dirSupabase = opciones.dirSupabase ?? DIR_SUPABASE_LAB;
  const comprobaciones = [];
  const anotar = (nombre, ok, detalle) => comprobaciones.push({ nombre, ok, detalle });

  const entorno = revisarVariablesEntorno(opciones.env ?? process.env);
  for (const h of entorno.hallazgos) {
    anotar(`variable sensible ${h.variable}`, false, `${h.motivo}; debe retirarse del entorno`);
  }
  if (entorno.ok) {
    anotar(
      "sin variables sensibles en el entorno",
      true,
      `${Object.keys(VARIABLES_SENSIBLES).length} nombres revisados`,
    );
  }

  const vinculacion = revisarVinculacion(dirSupabase);
  anotar(
    "laboratorio no vinculado a un proyecto remoto",
    vinculacion.ok,
    vinculacion.ok ? "no hay estado de vinculación" : vinculacion.hallazgos.join("; "),
  );

  let config;
  try {
    config = leerConfigLaboratorio(resolve(dirSupabase, "config.toml"));
  } catch (error) {
    anotar("config.toml legible", false, String(error.message ?? error));
    return { ok: false, comprobaciones };
  }
  anotar("config.toml legible", true, resolve(dirSupabase, "config.toml"));

  anotar(
    "project_id del laboratorio",
    config.projectId === ID_PROYECTO_LAB,
    `encontrado: ${config.projectId ?? "(ninguno)"}; esperado: ${ID_PROYECTO_LAB}`,
  );

  for (const [nombre, esperado] of Object.entries(PUERTOS_LAB)) {
    const obtenido = config.puertos[nombre];
    anotar(
      `puerto ${nombre}`,
      obtenido === esperado,
      `encontrado: ${obtenido ?? "(ninguno)"}; esperado: ${esperado}`,
    );
  }

  for (const destino of opciones.destinos ?? []) {
    const resultado = validarDestino(destino);
    anotar(
      `destino permitido (${etiquetaDestino(destino)})`,
      resultado.ok,
      resultado.ok
        ? `${resultado.protocolo}//${resultado.host}:${resultado.puerto}`
        : resultado.motivos.join("; "),
    );
  }

  return { ok: comprobaciones.every((c) => c.ok), comprobaciones };
}

/**
 * Prepara un destino para mostrarlo sin revelar sus credenciales.
 *
 * La guardia nunca debe imprimir una contraseña, ni siquiera la de un destino que
 * acaba de rechazar. Se sustituye la parte `usuario:clave@` por `***@` y se
 * recorta el resultado para que quepa en una línea.
 *
 * @param {string} texto
 * @returns {string}
 */
export function etiquetaDestino(texto) {
  const sinCredenciales = String(texto ?? "").replace(/\/\/[^/@\s]*@/g, "//***@");
  return sinCredenciales.length > 40 ? `${sinCredenciales.slice(0, 37)}...` : sinCredenciales;
}

// ---------------------------- CLI -------------------------------------------

function argumentos(argv) {
  const destinos = [];
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--url" && argv[i + 1]) {
      destinos.push(argv[i + 1]);
      i += 1;
    }
  }
  return { destinos };
}

function esEjecucionDirecta() {
  const entrada = process.argv[1] ? resolve(process.argv[1]) : "";
  return entrada === fileURLToPath(import.meta.url);
}

if (esEjecucionDirecta()) {
  try {
    const { destinos } = argumentos(process.argv.slice(2));
    const resultado = verificarEntorno({ destinos });
    for (const c of resultado.comprobaciones) {
      console.log(`${c.ok ? "OK  " : "FALLO"} ${c.nombre}: ${c.detalle}`);
    }
    console.log(
      resultado.ok
        ? "\nEntorno del laboratorio válido. Se puede continuar."
        : "\nEntorno NO válido: se aborta antes de ejecutar nada.",
    );
    process.exit(resultado.ok ? 0 : 1);
  } catch (error) {
    console.error(`Error al verificar el entorno: ${error.message ?? error}`);
    process.exit(2);
  }
}
