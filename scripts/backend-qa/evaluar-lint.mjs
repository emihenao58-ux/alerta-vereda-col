/**
 * Evalúa el informe del DB Lint del laboratorio.
 *
 * Problema que resuelve: `supabase db lint --fail-on none` devuelve código 0
 * tanto cuando no hay hallazgos como cuando los hay; por eso el código de
 * salida, solo, no demuestra que el lint se haya ejecutado. Un informe vacío,
 * recortado, ilegible o con texto que no corresponde a una salida real de la
 * herramienta no puede pasar por «sin hallazgos».
 *
 * Reglas (cada una nace de un falso positivo reproducido en auditoría):
 *   - Código de salida distinto de 0 → fallo de ejecución (el carácter
 *     consultivo del lint se aplica solo a hallazgos válidamente comprobados).
 *   - Informe vacío o solo con espacios → fallo.
 *   - Caracteres binarios o de control → fallo: no es una salida de texto.
 *   - «No schema errors found» solo cuenta como evidencia cuando es una línea
 *     propia; dentro de otro texto (por ejemplo, un mensaje de error) no vale.
 *   - Una cabecera de tabla sin filas válidas no es evidencia: cada hallazgo
 *     debe traer nombre, tipo, mensaje y un nivel reconocido.
 *   - Un informe que declara ausencia de hallazgos y a la vez los contiene es
 *     contradictorio y falla.
 *   - Mensajes informativos antes del resultado (por ejemplo, la conexión) se
 *     permiten; los que indican un error de ejecución hacen fallar.
 *   - Con evidencias válidas → correcto; el número de hallazgos se informa, no
 *     bloquea.
 *
 * Uso:
 *   node scripts/backend-qa/evaluar-lint.mjs --informe informe-lint.txt --codigo 0
 *
 * Códigos de salida: 0 = correcto; 1 = fallo o informe ilegible; 2 = uso.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Línea exacta que imprime la CLI cuando el esquema no tiene errores. */
const SIN_HALLAZGOS = /^no schema errors found\.?$/i;

/** Cabecera de la tabla de hallazgos, con o sin columna `schema`. */
const CABECERA_TABLA =
  /^\|?\s*(?:schema\s*\|\s*)?name\s*\|\s*type\s*\|\s*message\s*\|\s*level\s*\|?$/i;

/** Línea que solo contiene separadores de tabla (|---+---|). */
const SEPARADOR = /^[\s|+-]+$/;

/** Niveles que la herramienta puede informar en la columna `level`. */
const NIVELES = new Set(["error", "warning", "info", "notice"]);

/** Indicios de que el lint no llegó a completarse. */
const ERROR_EJECUCION =
  /^(?:error|fatal|failed|failure|cannot|can't|could not|unable to|panic)\b|error:/i;

/** Caracteres de control que no aparecen en una salida de texto legítima. */
const BINARIO = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

/**
 * Separa una línea de tabla en celdas.
 * @param {string} linea
 * @returns {string[]}
 */
function celdas(linea) {
  return linea
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((celda) => celda.trim());
}

/**
 * Localiza las columnas de la cabecera.
 * @param {string} linea
 * @returns {{name: number, type: number, message: number, level: number}}
 */
function columnasCabecera(linea) {
  const nombres = celdas(linea).map((celda) => celda.toLowerCase());
  return {
    name: nombres.indexOf("name"),
    type: nombres.indexOf("type"),
    message: nombres.indexOf("message"),
    level: nombres.indexOf("level"),
  };
}

/**
 * Indica si una línea es un hallazgo válido: las cuatro columnas obligatorias
 * existen, tienen contenido y el nivel es uno de los que informa la CLI.
 * @param {string} linea
 * @param {{name: number, type: number, message: number, level: number}} columnas
 * @returns {boolean}
 */
function esHallazgoValido(linea, columnas) {
  if (!linea.includes("|")) return false;
  if (SEPARADOR.test(linea.trim())) return false;
  if (CABECERA_TABLA.test(linea.trim())) return false;
  const valores = celdas(linea);
  const valor = (indice) => (indice >= 0 && indice < valores.length ? valores[indice] : "");
  if (columnas.name < 0 || columnas.type < 0 || columnas.message < 0 || columnas.level < 0) {
    return false;
  }
  return (
    valor(columnas.name) !== "" &&
    valor(columnas.type) !== "" &&
    valor(columnas.message) !== "" &&
    NIVELES.has(valor(columnas.level).toLowerCase())
  );
}

/**
 * Evalúa el contenido del informe y el código de salida original.
 * @param {string} texto
 * @param {number} codigo
 * @returns {{ok: boolean, hallazgos: number, problemas: string[]}}
 */
export function evaluarLint(texto, codigo) {
  const problemas = [];
  const contenido = String(texto ?? "");

  if (!Number.isInteger(codigo)) {
    problemas.push("no hay un código de salida válido: el paso no llegó a ejecutarse");
  } else if (codigo !== 0) {
    problemas.push(`el DB Lint no terminó correctamente (código ${codigo})`);
  }

  const lineas = contenido.split("\n");
  if (lineas.every((linea) => linea.trim() === "")) {
    problemas.push("el informe del DB Lint está vacío");
    return { ok: false, hallazgos: 0, problemas };
  }

  if (BINARIO.test(contenido)) {
    problemas.push(
      "el informe contiene caracteres binarios o de control: no es una salida de texto del DB Lint",
    );
    return { ok: false, hallazgos: 0, problemas };
  }

  const indiceCabecera = lineas.findIndex((linea) => CABECERA_TABLA.test(linea.trim()));
  const columnas = indiceCabecera >= 0 ? columnasCabecera(lineas[indiceCabecera]) : null;
  const filas = indiceCabecera >= 0 ? lineas.slice(indiceCabecera + 1) : [];
  const hallazgos = columnas
    ? filas.filter((linea) => esHallazgoValido(linea, columnas)).length
    : 0;

  const declaradas = lineas.filter((linea) => SIN_HALLAZGOS.test(linea.trim())).length;

  // Un mensaje de error de ejecución invalida el informe, aunque haya filas.
  const errores = lineas.filter(
    (linea) =>
      !(columnas && esHallazgoValido(linea, columnas)) && ERROR_EJECUCION.test(linea.trim()),
  );
  if (errores.length > 0) {
    problemas.push(
      `el informe contiene un mensaje de error de ejecución («${errores[0].trim()}»): ` +
        "el lint no se completó correctamente",
    );
  }

  if (declaradas > 0 && hallazgos > 0) {
    const cuenta = hallazgos === 1 ? "1 hallazgo" : `${hallazgos} hallazgos`;
    problemas.push(
      `el informe se contradice: declara «No schema errors found» y a la vez contiene ${cuenta}`,
    );
  }

  if (declaradas === 0 && hallazgos === 0) {
    if (indiceCabecera >= 0) {
      problemas.push(
        "la tabla de hallazgos no tiene ninguna fila válida: se exigen nombre, tipo, mensaje y un " +
          "nivel reconocido (error, warning, info o notice)",
      );
    } else {
      problemas.push(
        "el informe no contiene evidencias reconocibles del DB Lint " +
          "(ni una línea «No schema errors found» ni una tabla de hallazgos válida)",
      );
    }
  }

  return { ok: problemas.length === 0, hallazgos, problemas };
}

const AYUDA = `Uso: node scripts/backend-qa/evaluar-lint.mjs --informe ARCHIVO --codigo N

  --informe ARCHIVO   Salida completa de \`supabase db lint\`
  --codigo N          Código de salida original del comando
  --ayuda             Muestra esta ayuda

Códigos de salida: 0 correcto, 1 fallo o informe ilegible, 2 uso incorrecto.
`;

/**
 * Ejecuta el evaluador.
 * @param {string[]} argv
 * @returns {{codigo: number, lineas: string[]}}
 */
export function ejecutar(argv) {
  let informe = null;
  let codigoTexto = null;

  for (let i = 0; i < argv.length; i += 1) {
    const opcion = argv[i];
    if (opcion === "--ayuda" || opcion === "-h") return { codigo: 0, lineas: [AYUDA] };
    if (opcion !== "--informe" && opcion !== "--codigo") {
      return { codigo: 2, lineas: [`[lint] ERROR: opción no reconocida: ${opcion}`] };
    }
    const valor = argv[i + 1];
    if (valor === undefined) {
      return { codigo: 2, lineas: [`[lint] ERROR: ${opcion} necesita un valor`] };
    }
    i += 1;
    if (opcion === "--informe") informe = valor;
    else codigoTexto = valor;
  }

  if (!informe || codigoTexto === null) {
    return {
      codigo: 2,
      lineas: ["[lint] ERROR: indique --informe y --codigo"],
    };
  }

  const codigo = Number(codigoTexto);
  if (!Number.isInteger(codigo)) {
    return { codigo: 2, lineas: [`[lint] ERROR: el código no es un entero: ${codigoTexto}`] };
  }

  let texto;
  try {
    texto = readFileSync(informe, "utf8");
  } catch (error) {
    return {
      codigo: 1,
      lineas: [`FALLO DB Lint: no se pudo leer ${informe}: ${error.message}`],
    };
  }

  const evaluacion = evaluarLint(texto, codigo);
  if (evaluacion.ok) {
    return {
      codigo: 0,
      lineas: [`OK   DB Lint: código 0, ${evaluacion.hallazgos} hallazgos (consultivo)`],
    };
  }
  return {
    codigo: 1,
    lineas: ["FALLO DB Lint:", ...evaluacion.problemas.map((problema) => `       - ${problema}`)],
  };
}

const esEjecutable = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (esEjecutable) {
  const { codigo, lineas } = ejecutar(process.argv.slice(2));
  for (const linea of lineas) console.log(linea);
  process.exit(codigo);
}
