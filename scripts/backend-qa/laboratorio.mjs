#!/usr/bin/env node
/**
 * Orquestador del laboratorio QA de AlertaVereda.
 *
 * Envuelve la Supabase CLI para que siempre trabaje sobre el laboratorio
 * ficticio (scripts/backend-qa/lab) y nunca sobre el proyecto principal:
 *
 *   1. Resuelve el directorio del laboratorio a partir de este archivo.
 *   2. Ejecuta la guardia (configuración, variables de entorno, vinculación).
 *   3. Prepara la red Docker propia, restringida a localhost.
 *   4. Lanza la CLI con un entorno mínimo y el directorio y la red fijos.
 *   5. Comprueba el resultado: publicaciones y, al detener, que no quede nada.
 *
 * Uso:
 *   node scripts/backend-qa/laboratorio.mjs verificar
 *   node scripts/backend-qa/laboratorio.mjs red
 *   node scripts/backend-qa/laboratorio.mjs arrancar [--con-estudio]
 *   node scripts/backend-qa/laboratorio.mjs estado
 *   node scripts/backend-qa/laboratorio.mjs publicacion
 *   node scripts/backend-qa/laboratorio.mjs pruebas
 *   node scripts/backend-qa/laboratorio.mjs lint
 *   node scripts/backend-qa/laboratorio.mjs estudio encender|apagar
 *   node scripts/backend-qa/laboratorio.mjs reiniciar
 *   node scripts/backend-qa/laboratorio.mjs detener
 *
 * Portabilidad: solo Node.js >= 18 y las CLI de Docker y Supabase.
 */

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  DIR_LABORATORIO,
  etiquetaDestino,
  verificarEntorno,
  revisarVariablesEntorno,
} from "./verificar-entorno.mjs";
import {
  NOMBRE_RED,
  ejecutar as ejecutarDocker,
  prepararRed,
  revisarMotorLocal,
  revisarPublicaciones,
} from "./red-laboratorio.mjs";

const EJECUTABLE = process.env.SUPABASE_BIN ?? "supabase";

/** Servicios que no se arrancan en el modo predeterminado (sin interfaz). */
export const SERVICIOS_SIN_INTERFAZ = Object.freeze(["studio", "postgres-meta"]);

/**
 * Puertos que el laboratorio debe publicar en el host según el modo.
 * Predeterminado: API (54331), PostgreSQL (54332) y Mailpit (54336).
 * Con Studio se añade su puerto (54335). Cualquier otra combinación —un
 * puerto ausente, uno inesperado o uno fuera de loopback— es un fallo.
 */
export const PUERTOS_PUBLICADOS = Object.freeze({
  predeterminado: Object.freeze([54331, 54332, 54336]),
  conEstudio: Object.freeze([54331, 54332, 54336, 54335]),
});

/**
 * Variables que sí se conservan al invocar las CLI. Todo lo demás se descarta:
 * ni credenciales de IA, ni tokens de GitHub, ni destinos de Supabase remoto.
 * En Windows se añaden las mínimas que necesita el sistema para ejecutar `docker`.
 */
const VARIABLES_PERMITIDAS = Object.freeze([
  "PATH",
  "HOME",
  "LANG",
  "LC_ALL",
  "TERM",
  "TMPDIR",
  "SHELL",
  "USER",
  "SystemRoot",
  "SYSTEMROOT",
  "WINDIR",
  "windir",
  "COMSPEC",
  "ComSpec",
  "PATHEXT",
  "USERPROFILE",
  "APPDATA",
  "LOCALAPPDATA",
  "TEMP",
  "TMP",
  "NUMBER_OF_PROCESSORS",
  "PROCESSOR_ARCHITECTURE",
]);

/** Pares de expresión regular y reemplazo aplicados antes de imprimir. */
const REEMPLAZOS_SECRETO = [
  [/sb_(?:secret|publishable)_[A-Za-z0-9_-]+/g, "<oculto>"],
  [/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+/g, "<oculto>"],
  [/\b[0-9a-f]{40,}\b/g, "<oculto>"],
  [/(postgres(?:ql)?:\/\/[^:\s]+:)[^@\s]+(@)/g, "$1<oculto>$2"],
];

// ------------------------------ utilidades ----------------------------------

function abortar(mensaje, codigo = 2) {
  console.error(`[laboratorio] ${mensaje}`);
  process.exit(codigo);
}

/**
 * Enmascara credenciales y claves en cualquier texto antes de imprimirlo.
 * @param {string} texto
 * @returns {string}
 */
export function redactar(texto) {
  let salida = String(texto ?? "");
  for (const [patron, reemplazo] of REEMPLAZOS_SECRETO) {
    salida = salida.replace(patron, reemplazo);
  }
  return salida;
}

/**
 * Construye el entorno mínimo con el que se ejecutan las CLI.
 * @param {Record<string,string|undefined>} [origen]
 * @returns {Record<string,string>}
 */
export function entornoMinimo(origen = process.env) {
  const env = {};
  for (const nombre of VARIABLES_PERMITIDAS) {
    if (origen[nombre] !== undefined) env[nombre] = origen[nombre];
  }
  // Directorio personal aislado: la CLI busca su perfil en $HOME/.supabase y
  // como aquí no existe, no puede reutilizar credenciales guardadas de un
  // Supabase remoto. En Windows se fija también USERPROFILE por la misma razón.
  const homeAislado = resolve(DIR_LABORATORIO, "supabase", ".entorno-cli");
  mkdirSync(homeAislado, { recursive: true });
  env.HOME = homeAislado;
  env.USERPROFILE = homeAislado;
  delete env.SUPABASE_PROFILE;
  return env;
}

function comprobarDirectorio() {
  const config = resolve(DIR_LABORATORIO, "supabase", "config.toml");
  if (!existsSync(config)) {
    abortar(`no se encontró ${config}; ¿se ejecuta desde el repositorio correcto?`);
  }
  const principal = resolve(DIR_LABORATORIO, "..", "..", "..", "supabase", "config.toml");
  if (resolve(config) === resolve(principal)) {
    abortar("el directorio resuelto coincide con el supabase/ principal del proyecto");
  }
  return DIR_LABORATORIO;
}

/**
 * Ejecuta la CLI de Supabase con el entorno mínimo.
 * @param {string[]} args
 * @param {{env?: Record<string,string>}} [opciones]
 * @returns {{ok: boolean, status: number, stdout: string, stderr: string}}
 */
function supabase(args, opciones = {}) {
  return ejecutarDocker(
    EJECUTABLE,
    ["--workdir", DIR_LABORATORIO, ...args],
    opciones.env ?? entornoMinimo(),
  );
}

function ejecutarConSalida(programa, args, env) {
  console.log(`[laboratorio] ${programa} ${args.join(" ")}`);
  const r = spawnSync(programa, args, {
    cwd: DIR_LABORATORIO,
    stdio: "pipe",
    encoding: "utf8",
    env,
  });
  // La salida se imprime enmascarada: nunca deben verse claves ni contraseñas.
  const salida = redactar([r.stdout, r.stderr].filter(Boolean).join("\n"));
  if (salida) console.log(salida);
  if (r.error) {
    abortar(
      `no se pudo ejecutar "${programa}": ${r.error.message}. ` +
        "Compruebe que está instalado y en PATH (o defina SUPABASE_BIN).",
    );
  }
  return r.status ?? 1;
}

// --------------------------- identidad del laboratorio -----------------------

/**
 * Obtiene la referencia local del proyecto Supabase del laboratorio.
 * @param {Record<string,string>} env
 * @returns {string|null}
 */
export function referenciaLaboratorio(env = entornoMinimo()) {
  const r = supabase(["status", "--output", "env"], { env });
  const m = r.stdout.match(/^LINKED_PROJECT_REF="?([^"\n]+)"?/m);
  if (m) return m[1].trim();

  // Con una red creada por nosotros, la CLI nombra los contenedores con el
  // project_id mientras `status` sigue calculando otra referencia. Por eso se
  // usa el nombre del contenedor de base de datos de la red del laboratorio,
  // que es la fuente fiable.
  const ps = ejecutarDocker(
    "docker",
    ["ps", "--filter", `network=${NOMBRE_RED}`, "--format", "{{.Names}}"],
    env,
  );
  for (const nombre of ps.stdout.split("\n").filter(Boolean)) {
    const coincidencia = nombre.match(/^supabase_db_(.+)$/);
    if (coincidencia) return coincidencia[1];
  }
  return null;
}

/**
 * Lista los contenedores que pertenecen específicamente al laboratorio, por
 * etiqueta de proyecto Supabase y por pertenencia a su red. No toca otros.
 *
 * Devuelve un resultado explícito: una consulta fallida NO equivale a «cero
 * contenedores». Si `docker ps` falla, `ok` es falso y el llamador debe tratar
 * el caso como error, no como éxito.
 *
 * @param {{ref?: string|null, env?: Record<string,string>, ejecutar?: Function}} [opciones]
 * @returns {{ok: boolean, nombres: string[], motivo?: string}}
 */
export function contenedoresDelLaboratorio(opciones = {}) {
  const env = opciones.env ?? entornoMinimo();
  const ejecutar = opciones.ejecutar ?? ejecutarDocker;
  const ref = opciones.ref ?? null;
  const nombres = new Set();

  const consultas = [["--filter", `network=${NOMBRE_RED}`]];
  if (ref) consultas.push(["--filter", `label=com.supabase.cli.project=${ref}`]);

  for (const filtros of consultas) {
    const r = ejecutar("docker", ["ps", "-a", ...filtros, "--format", "{{.Names}}"], env);
    if (!r.ok) {
      return {
        ok: false,
        nombres: [...nombres],
        motivo: `docker ps falló (${r.stderr || `código ${r.status}`})`,
      };
    }
    for (const n of r.stdout.split("\n").filter(Boolean)) nombres.add(n);
  }
  return { ok: true, nombres: [...nombres] };
}

/**
 * Decide si una parada fue correcta. Función pura, sin acceso a Docker.
 *
 * Distingue los tres casos que exige la auditoría:
 *   1. consulta correcta y cero contenedores → éxito;
 *   2. consulta correcta con contenedores residuales → error;
 *   3. consulta fallida o no verificable → error.
 *
 * @param {{antes?: {ok: boolean, nombres: string[], motivo?: string},
 *          restantes?: {ok: boolean, nombres: string[], motivo?: string},
 *          codigoCli?: number}} entrada
 * @returns {{ok: boolean, codigo: number, mensaje: string}}
 */
export function evaluarDetencion(entrada = {}) {
  const { antes, restantes, codigoCli = 0 } = entrada;

  if (!antes || !antes.ok) {
    return {
      ok: false,
      codigo: 1,
      mensaje: `no se pudo comprobar el estado antes de parar: ${antes?.motivo ?? "consulta no realizada"}`,
    };
  }
  if (!restantes || !restantes.ok) {
    return {
      ok: false,
      codigo: 1,
      mensaje: `no se pudo verificar la parada: ${restantes?.motivo ?? "consulta no realizada"}. No se informa éxito.`,
    };
  }
  if (restantes.nombres.length > 0) {
    return {
      ok: false,
      codigo: 1,
      mensaje: `quedan ${restantes.nombres.length} contenedores del laboratorio activos: ${restantes.nombres.join(", ")}`,
    };
  }
  if (codigoCli !== 0) {
    return {
      ok: false,
      codigo: codigoCli || 1,
      mensaje: `la CLI terminó con código ${codigoCli} aunque no quedan contenedores`,
    };
  }
  return { ok: true, codigo: 0, mensaje: "0 contenedores del laboratorio" };
}

/**
 * Consulta el estado real de una lista de contenedores.
 *
 * Un fallo de inspección se informa como fallo: solo se considera «detenido» el
 * contenedor que Docker confirma que no existe o que no está en marcha.
 *
 * @param {string[]} nombres
 * @param {Record<string,string>} [env]
 * @param {Function} [ejecutar]
 * @returns {{ok: boolean, corriendo: string[], detenidos: string[], inexistentes: string[], motivo?: string}}
 */
export function estadoContenedores(nombres, env, ejecutar = ejecutarDocker) {
  const corriendo = [];
  const detenidos = [];
  const inexistentes = [];

  for (const nombre of nombres) {
    const r = ejecutar("docker", ["inspect", "-f", "{{.State.Running}}", nombre], env);
    if (!r.ok) {
      const texto = `${r.stderr} ${r.stdout}`.toLowerCase();
      if (texto.includes("no such")) {
        inexistentes.push(nombre);
        continue;
      }
      return {
        ok: false,
        corriendo,
        detenidos,
        inexistentes,
        motivo: `no se pudo inspeccionar ${nombre}: ${r.stderr || `código ${r.status}`}`,
      };
    }
    if (r.stdout.trim() === "true") corriendo.push(nombre);
    else detenidos.push(nombre);
  }

  return { ok: true, corriendo, detenidos, inexistentes };
}

function guardia(destinos = []) {
  const entorno = revisarVariablesEntorno(process.env);
  if (!entorno.ok) {
    for (const h of entorno.hallazgos) {
      console.error(
        `FALLO variable sensible ${h.variable}: ${h.motivo}; retírela antes de continuar (su valor no se muestra)`,
      );
    }
    abortar("el entorno del proceso contiene variables sensibles", 1);
  }
  // La guardia revisa el entorno ya saneado: si algo sensible hubiera pasado,
  // la comprobación anterior habría abortado.
  const r = verificarEntorno({ env: entornoMinimo(), destinos });
  if (!r.ok) {
    for (const c of r.comprobaciones.filter((x) => !x.ok)) {
      console.error(`FALLO ${c.nombre}: ${c.detalle}`);
    }
    abortar("la guardia de entorno falló; no se ejecuta ningún comando del laboratorio", 1);
  }
  return r;
}

function imprimirComprobaciones(comprobaciones) {
  for (const c of comprobaciones) {
    console.log(`${c.ok ? "OK  " : "FALLO"} ${c.nombre}: ${c.detalle}`);
  }
}

/**
 * Decide si las publicaciones del laboratorio son exactamente las esperadas.
 * Función pura: no ejecuta nada, para poder probarla con entradas simuladas.
 *
 * Un fallo de inspección, una publicación fuera de loopback, un puerto
 * ausente, uno inesperado o un puerto publicado dos veces producen fallo: la
 * ausencia de datos nunca se interpreta como «todo correcto».
 *
 * @param {{motivo?: string, publicaciones?: Array<object>, externas?: Array<object>}} revision
 * @param {{puertosEsperados?: readonly number[]}} [opciones]
 * @returns {{ok: boolean, problemas: string[]}}
 */
export function evaluarPublicacion(revision, opciones = {}) {
  const esperados = opciones.puertosEsperados ?? PUERTOS_PUBLICADOS.predeterminado;
  if (!revision || revision.motivo) {
    return {
      ok: false,
      problemas: [
        `no se pudo revisar la publicación: ${revision?.motivo ?? "consulta no realizada"}`,
      ],
    };
  }

  const problemas = [];
  const publicaciones = revision.publicaciones ?? [];
  const externas = revision.externas ?? [];

  if (publicaciones.length === 0) {
    problemas.push("no hay ninguna publicación del laboratorio en el host");
  }
  for (const e of externas) {
    problemas.push(
      `publicación fuera de localhost: ${e.direccion}:${e.puerto} -> ${e.destino} (${e.contenedor})`,
    );
  }

  const vecesPorPuerto = new Map();
  for (const p of publicaciones) {
    const puerto = Number(p.puerto);
    vecesPorPuerto.set(puerto, (vecesPorPuerto.get(puerto) ?? 0) + 1);
  }
  for (const [puerto, veces] of vecesPorPuerto) {
    if (veces > 1) problemas.push(`el puerto ${puerto} está publicado ${veces} veces`);
  }

  const encontrados = [...vecesPorPuerto.keys()];
  const faltantes = esperados.filter((puerto) => !encontrados.includes(puerto));
  const inesperados = encontrados.filter((puerto) => !esperados.includes(puerto));
  if (faltantes.length > 0) {
    problemas.push(`faltan publicaciones esperadas: ${faltantes.join(", ")}`);
  }
  if (inesperados.length > 0) {
    problemas.push(`publicaciones no esperadas: ${inesperados.join(", ")}`);
  }

  return { ok: problemas.length === 0, problemas };
}

function comprobarPublicacion(ref, env, { obligatorio = true, puertosEsperados } = {}) {
  const revision = revisarPublicaciones(ref, { env });
  if (revision.motivo) {
    console.error(`[laboratorio] no se pudo revisar la publicación: ${revision.motivo}`);
    return obligatorio ? 1 : 0;
  }
  for (const p of revision.publicaciones) {
    console.log(`${p.direccion}:${p.puerto} -> ${p.destino} (${p.contenedor})`);
  }

  const evaluacion = evaluarPublicacion(revision, { puertosEsperados });
  if (!evaluacion.ok) {
    for (const problema of evaluacion.problemas) {
      console.error(`[laboratorio] ${problema}`);
    }
    console.error("[laboratorio] la publicación no es exactamente la esperada");
    return 1;
  }

  const puertos = (revision.publicaciones ?? []).map((p) => p.puerto).join(", ");
  console.log(
    `[laboratorio] ${revision.publicaciones.length} publicaciones, todas en localhost: puertos ${puertos}`,
  );
  return 0;
}

// ------------------------------ acciones ------------------------------------

/** Opciones admitidas por cada acción. Cualquier otra produce error. */
export const OPCIONES_POR_ACCION = Object.freeze({
  verificar: ["--url"],
  arrancar: ["--con-estudio"],
  red: [],
  estado: [],
  publicacion: [],
  pruebas: [],
  api: [],
  lint: [],
  reiniciar: [],
  detener: [],
  estudio: [],
});

/** Subacciones admitidas de `estudio`. */
export const SUBACCIONES_ESTUDIO = Object.freeze(["encender", "apagar"]);

/**
 * Describe un argumento para un mensaje de error sin exponer credenciales.
 * @param {string} valor
 * @returns {string}
 */
export function describirArgumento(valor) {
  const texto = String(valor ?? "");
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(texto)) return etiquetaDestino(texto);
  return texto.length > 40 ? `${texto.slice(0, 37)}...` : texto;
}

/**
 * Analiza los argumentos de una acción. Rechaza opciones desconocidas,
 * opciones que no corresponden a la acción y `--url` sin valor.
 *
 * @param {string} accion
 * @param {string[]} resto
 * @returns {{ok: boolean, motivo?: string, banderas?: Set<string>, destinos?: string[], estudio?: string|null}}
 */
export function analizarArgumentos(accion, resto = []) {
  const permitidas = OPCIONES_POR_ACCION[accion];
  if (!permitidas) return { ok: false, motivo: `acción sin definición de argumentos: ${accion}` };

  if (accion === "estudio") {
    if (resto.length !== 1) {
      return { ok: false, motivo: "uso: estudio encender|apagar" };
    }
    if (!SUBACCIONES_ESTUDIO.includes(resto[0])) {
      return {
        ok: false,
        motivo: `subacción no válida: ${describirArgumento(resto[0])}. Opciones: ${SUBACCIONES_ESTUDIO.join(", ")}`,
      };
    }
    return { ok: true, banderas: new Set(), destinos: [], estudio: resto[0] };
  }

  const banderas = new Set();
  const destinos = [];
  for (let i = 0; i < resto.length; i += 1) {
    const arg = resto[i];
    if (!arg.startsWith("--")) {
      return { ok: false, motivo: `argumento no reconocido: ${describirArgumento(arg)}` };
    }
    if (!permitidas.includes(arg)) {
      return {
        ok: false,
        motivo:
          `opción no admitida para "${accion}": ${describirArgumento(arg)}` +
          (permitidas.length
            ? `. Opciones: ${permitidas.join(", ")}`
            : ". Esta acción no admite opciones"),
      };
    }
    if (arg === "--url") {
      const valor = resto[i + 1];
      if (valor === undefined || valor.startsWith("--")) {
        return {
          ok: false,
          motivo:
            "la opción --url necesita un valor, por ejemplo " +
            "--url postgresql://postgres:postgres@127.0.0.1:54332/postgres",
        };
      }
      destinos.push(valor);
      i += 1;
      continue;
    }
    banderas.add(arg);
  }
  return { ok: true, banderas, destinos, estudio: null };
}

function accionVerificar(destinos = []) {
  const r = guardia(destinos);
  imprimirComprobaciones(r.comprobaciones);
  const motor = revisarMotorLocal(entornoMinimo());
  console.log(
    `${motor.ok ? "OK  " : "FALLO"} motor Docker local: ${motor.ok ? motor.contexto : motor.motivo}`,
  );
  const red = prepararRed({ aplicar: false });
  console.log(
    `${red.ok ? "OK  " : "FALLO"} red del laboratorio: ${red.accion}` +
      (red.subred ? ` (subred ${red.subred})` : "") +
      (red.motivo ? ` — ${red.motivo}` : ""),
  );
  return r.ok && motor.ok && red.ok ? 0 : 1;
}

function accionRed() {
  guardia();
  const env = entornoMinimo();
  const motor = revisarMotorLocal(env);
  if (!motor.ok) abortar(`motor Docker no local: ${motor.motivo}`, 1);
  const red = prepararRed({ env, aplicar: true });
  if (!red.ok) abortar(red.motivo ?? "no se pudo preparar la red", 1);
  console.log(`[laboratorio] red ${NOMBRE_RED}: ${red.accion} (subred ${red.subred})`);
  return 0;
}

function accionArrancar(conEstudio) {
  guardia();
  const env = entornoMinimo();
  const motor = revisarMotorLocal(env);
  if (!motor.ok) abortar(`motor Docker no local: ${motor.motivo}`, 1);

  const red = prepararRed({ env, aplicar: true });
  if (!red.ok) abortar(red.motivo ?? "no se pudo preparar la red", 1);
  console.log(`[laboratorio] red ${NOMBRE_RED}: ${red.accion} (subred ${red.subred})`);

  const args = ["start", "--network-id", NOMBRE_RED];
  if (!conEstudio) args.push("--exclude", SERVICIOS_SIN_INTERFAZ.join(","));
  console.log(
    `[laboratorio] modo: ${conEstudio ? "visual (con Studio)" : "sin interfaz (sin Studio ni pg-meta)"}`,
  );

  const codigo = ejecutarConSalida(EJECUTABLE, ["--workdir", DIR_LABORATORIO, ...args], env);
  if (codigo !== 0) return codigo;

  const ref = referenciaLaboratorio(env);
  return comprobarPublicacion(ref, env, {
    puertosEsperados: conEstudio
      ? PUERTOS_PUBLICADOS.conEstudio
      : PUERTOS_PUBLICADOS.predeterminado,
  });
}

/**
 * Decide el código de salida de `estado`.
 *
 * Regla: un fallo de inspección nunca se informa como éxito, ni siquiera cuando
 * el laboratorio está detenido. Solo un estado de Supabase correcto y una
 * revisión de publicaciones sin errores ni direcciones externas producen 0.
 * Función pura: no ejecuta nada, para poder probarla con entradas simuladas.
 *
 * @param {{estadoOk: boolean, revision: {motivo?: string, publicaciones?: object[],
 *          externas?: object[]}|null}} entrada
 * @returns {{codigo: number, motivo?: string}}
 */
export function evaluarEstado({ estadoOk, revision }) {
  if (!revision || revision.motivo) {
    return {
      codigo: 1,
      motivo: `no se pudo revisar la publicación: ${revision?.motivo ?? "sin datos"}`,
    };
  }
  if ((revision.externas ?? []).length > 0) {
    return { codigo: 1, motivo: "hay servicios publicados fuera de localhost" };
  }
  if (!estadoOk) return { codigo: 1, motivo: "supabase status no terminó correctamente" };
  return { codigo: 0 };
}

function accionEstado() {
  guardia();
  const env = entornoMinimo();
  const r = supabase(["status", "--output", "env"], { env });
  console.log(redactar(r.stdout || r.stderr));
  const ref = referenciaLaboratorio(env);
  const revision = revisarPublicaciones(ref, { env });

  if (!revision.motivo) {
    for (const p of revision.publicaciones) {
      console.log(`${p.direccion}:${p.puerto} -> ${p.destino} (${p.contenedor})`);
    }
    for (const e of revision.externas) {
      console.error(
        `PUBLICACIÓN EXTERNA ${e.direccion}:${e.puerto} -> ${e.destino} (${e.contenedor})`,
      );
    }
    if (revision.externas.length === 0) {
      console.log(
        `[laboratorio] ${revision.publicaciones.length} publicaciones, todas en localhost`,
      );
    }
  }

  const evaluacion = evaluarEstado({ estadoOk: r.ok, revision });
  if (evaluacion.motivo) console.error(`[laboratorio] ${evaluacion.motivo}`);
  return evaluacion.codigo;
}

function accionPublicacion() {
  guardia();
  const env = entornoMinimo();
  const ref = referenciaLaboratorio(env);
  if (!ref) abortar("el laboratorio no está en marcha; no hay publicaciones que revisar", 1);
  return comprobarPublicacion(ref, env);
}

function accionPruebas() {
  guardia();
  return ejecutarConSalida(
    EJECUTABLE,
    ["--workdir", DIR_LABORATORIO, "test", "db", "--network-id", NOMBRE_RED],
    entornoMinimo(),
  );
}

function accionLint() {
  guardia();
  return ejecutarConSalida(
    EJECUTABLE,
    ["--workdir", DIR_LABORATORIO, "db", "lint", "--fail-on", "none", "--level", "warning"],
    entornoMinimo(),
  );
}

/**
 * Prueba de integración por la API local (PostgREST + GoTrue) con usuarios
 * ficticios. Complementa a pgTAP: comprueba que RLS se aplica también cuando
 * la petición entra por HTTP y no por psql.
 */
function accionApi() {
  guardia();
  const env = entornoMinimo();
  const ref = referenciaLaboratorio(env);
  if (!ref) abortar("el laboratorio no está en marcha; arránquelo antes de la prueba de API", 1);
  return ejecutarConSalida(
    process.execPath,
    [resolve(DIR_LABORATORIO, "..", "pruebas-api.mjs")],
    env,
  );
}

function accionReiniciar() {
  guardia();
  const env = entornoMinimo();
  const red = prepararRed({ env, aplicar: true });
  if (!red.ok) abortar(red.motivo ?? "no se pudo preparar la red", 1);
  return ejecutarConSalida(
    EJECUTABLE,
    ["--workdir", DIR_LABORATORIO, "db", "reset", "--network-id", NOMBRE_RED],
    env,
  );
}

/**
 * Enciende o apaga Studio y pg-meta sin recrear la base de datos.
 * Primero intenta arrancar o detener los contenedores ya existentes; si no
 * existen (porque se excluyeron al arrancar), recurre a un `supabase start`
 * sin exclusión, que conserva el volumen con los datos ficticios.
 */
function accionEstudio(estado) {
  if (estado !== "encender" && estado !== "apagar") {
    abortar("uso: estudio encender|apagar", 2);
  }
  guardia();
  const env = entornoMinimo();
  const ref = referenciaLaboratorio(env);
  if (!ref) abortar("el laboratorio no está en marcha; arránquelo antes de cambiar de modo", 1);

  // Los contenedores se llaman supabase_<sufijo>_<ref>; pg-meta usa pg_meta.
  const SUFIJOS = { studio: "studio", "postgres-meta": "pg_meta" };
  const nombres = SERVICIOS_SIN_INTERFAZ.map((s) => `supabase_${SUFIJOS[s]}_${ref}`);

  if (estado === "encender") {
    const previo = estadoContenedores(nombres, env);
    if (!previo.ok) abortar(`no se pudo comprobar el estado de Studio: ${previo.motivo}`, 1);
    const existentes = previo.corriendo.length + previo.detenidos.length;
    if (existentes === nombres.length) {
      const r = ejecutarDocker("docker", ["start", ...nombres], env);
      console.log(redactar(r.stdout || r.stderr));
      if (!r.ok) return 1;
      console.log("[laboratorio] Studio y pg-meta activados sin reiniciar la base de datos");
    } else {
      // La CLI no añade servicios a una pila ya arrancada, así que se hace un
      // reinicio controlado: parada y arranque sin exclusión. El volumen con
      // los datos ficticios se conserva.
      console.log(
        "[laboratorio] Studio no existe todavía: reinicio controlado (los datos se conservan)",
      );
      const parada = ejecutarConSalida(EJECUTABLE, ["--workdir", DIR_LABORATORIO, "stop"], env);
      if (parada !== 0) return parada;
      const codigo = ejecutarConSalida(
        EJECUTABLE,
        ["--workdir", DIR_LABORATORIO, "start", "--network-id", NOMBRE_RED],
        env,
      );
      if (codigo !== 0) return codigo;
    }
    // Estado final: los dos servicios tienen que estar en marcha de verdad.
    const final = estadoContenedores(nombres, env);
    if (!final.ok) {
      console.error(
        `[laboratorio] no se pudo comprobar el estado final de Studio: ${final.motivo}`,
      );
      return 1;
    }
    if (final.corriendo.length !== nombres.length) {
      console.error(
        `[laboratorio] Studio no quedó completo: en marcha ${final.corriendo.length} de ${nombres.length}` +
          ` (detenidos: ${final.detenidos.join(", ") || "ninguno"})`,
      );
      return 1;
    }
    console.log(`[laboratorio] estado final: ${final.corriendo.join(", ")} en marcha`);
    return comprobarPublicacion(ref, env, { puertosEsperados: PUERTOS_PUBLICADOS.conEstudio });
  }

  const previo = estadoContenedores(nombres, env);
  if (!previo.ok) abortar(`no se pudo comprobar el estado de Studio: ${previo.motivo}`, 1);
  const aDetener = previo.corriendo;
  if (aDetener.length > 0) {
    const r = ejecutarDocker("docker", ["stop", ...aDetener], env);
    console.log(redactar(r.stdout || r.stderr));
    if (!r.ok) return 1;
  }

  // Estado final: Studio y pg-meta detenidos y la base de datos en marcha, para
  // que las validaciones sigan funcionando en el modo sin interfaz.
  const final = estadoContenedores([...nombres, `supabase_db_${ref}`], env);
  if (!final.ok) {
    console.error(`[laboratorio] no se pudo comprobar el estado final: ${final.motivo}`);
    return 1;
  }
  if (final.corriendo.some((n) => nombres.includes(n))) {
    console.error(`[laboratorio] Studio sigue en marcha: ${final.corriendo.join(", ")}`);
    return 1;
  }
  if (!final.corriendo.includes(`supabase_db_${ref}`)) {
    console.error(
      "[laboratorio] la base de datos no está en marcha; las validaciones no podrían ejecutarse",
    );
    return 1;
  }
  console.log(
    "[laboratorio] Studio detenido; la base de datos y sus datos ficticios siguen intactos",
  );
  return 0;
}

function accionDetener() {
  guardia();
  const env = entornoMinimo();
  const ref = referenciaLaboratorio(env);
  const antes = contenedoresDelLaboratorio({ ref, env });
  if (!antes.ok) {
    abortar(
      `no se pudo comprobar el estado antes de parar: ${antes.motivo}. No se ejecuta la parada.`,
      1,
    );
  }
  console.log(
    `[laboratorio] contenedores del laboratorio antes de parar: ${antes.nombres.length}` +
      (antes.nombres.length ? ` (${antes.nombres.join(", ")})` : ""),
  );

  const codigoCli = ejecutarConSalida(EJECUTABLE, ["--workdir", DIR_LABORATORIO, "stop"], env);

  const restantes = contenedoresDelLaboratorio({ ref, env });
  const veredicto = evaluarDetencion({ antes, restantes, codigoCli });
  if (!veredicto.ok) {
    console.error(`[laboratorio] ${veredicto.mensaje}`);
    console.error(
      "[laboratorio] no se informa éxito. Revise con: docker ps --filter network=" + NOMBRE_RED,
    );
    return veredicto.codigo;
  }

  const red = ejecutarDocker("docker", ["network", "inspect", NOMBRE_RED], env);
  console.log(
    `[laboratorio] verificación posterior: ${veredicto.mensaje}` +
      `${red.ok ? "; la red sigue existiendo y se reutilizará" : "; la red fue retirada por la CLI"}`,
  );
  return veredicto.codigo;
}

// ------------------------------- programa -----------------------------------

function main() {
  const [accion, ...resto] = process.argv.slice(2);
  const permitidas = new Set(Object.keys(OPCIONES_POR_ACCION));
  if (!accion || !permitidas.has(accion)) {
    abortar(`acción no válida. Opciones: ${[...permitidas].join(", ")}`, 2);
  }

  const argumentos = analizarArgumentos(accion, resto);
  if (!argumentos.ok) {
    abortar(`${argumentos.motivo}. No se ejecuta ninguna operación.`, 2);
  }

  comprobarDirectorio();

  switch (accion) {
    case "verificar":
      process.exit(accionVerificar(argumentos.destinos));
    case "red":
      process.exit(accionRed());
    case "arrancar":
      process.exit(accionArrancar(argumentos.banderas.has("--con-estudio")));
    case "estado":
      process.exit(accionEstado());
    case "publicacion":
      process.exit(accionPublicacion());
    case "pruebas":
      process.exit(accionPruebas());
    case "api":
      process.exit(accionApi());
    case "lint":
      process.exit(accionLint());
    case "reiniciar":
      process.exit(accionReiniciar());
    case "estudio":
      process.exit(accionEstudio(argumentos.estudio));
    case "detener":
      process.exit(accionDetener());
    default:
      abortar("acción no contemplada", 2);
  }
}

// Solo se ejecuta como programa; al importarlo desde las pruebas no hace nada.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
