/**
 * Verificador de conteos e integridad de las suites del laboratorio QA.
 *
 * Problema que resuelve: en un runner, una suite que no se ejecuta, que se
 * omite, que cambia de tamaño o cuyo informe se recorta puede terminar en
 * verde. Este verificador exige, además de los números de `conteo-esperado.json`,
 * las evidencias individuales de cada herramienta:
 *
 *   - node --test: las seis líneas de resumen (# tests, # pass, # fail,
 *     # cancelled, # skipped, # todo), todas a cero salvo las dos primeras,
 *     y tantas líneas `ok` como pruebas declaradas.
 *   - pgTAP: una línea `… .sql .. ok` por archivo, `Files`/`Tests` iguales a lo
 *     esperado, toda línea `Result:` con valor PASS y el objetivo 127.0.0.1.
 *   - API y controles: la línea final exacta y una línea `OK` por comprobación,
 *     sin ninguna línea `FALLO` (ni siquiera indentada).
 *
 * Uso:
 *   node scripts/backend-qa/verificar-conteos.mjs \
 *     --node informe-node.tap --pgtap informe-pgtap.txt \
 *     --api informe-api.txt --controles informe-negativos.txt \
 *     --codigos codigos.txt
 *
 * Opciones:
 *   --node ARCHIVO        Salida TAP de `node --test --test-reporter=tap`.
 *   --pgtap ARCHIVO       Salida de `laboratorio.mjs pruebas` (pg_prove).
 *   --api ARCHIVO         Salida de `laboratorio.mjs api`.
 *   --controles ARCHIVO   Salida de `controles-negativos.mjs`.
 *   --codigos ARCHIVO     Códigos de salida originales, una línea por suite
 *                         con el formato `categoria=codigo`. El verificador no
 *                         los sustituye: exige que existan y que sean 0.
 *   --config ARCHIVO      Conteos esperados (por defecto, conteo-esperado.json).
 *   --resumen ARCHIVO     Escribe el resultado en JSON.
 *   --json                Imprime el resultado en JSON en lugar del resumen.
 *   --ayuda               Muestra esta ayuda.
 *
 * Códigos de salida:
 *   0  todas las comprobaciones coinciden
 *   1  alguna comprobación falla, o un informe no se pudo leer
 *   2  uso incorrecto o configuración inválida
 *
 * Un informe ilegible o vacío produce código 1: la ausencia de datos no se
 * interpreta como éxito.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DIR_SCRIPT = dirname(fileURLToPath(import.meta.url));
const CONFIG_POR_DEFECTO = resolve(DIR_SCRIPT, "conteo-esperado.json");

const CATEGORIAS = Object.freeze(["node", "pgtap", "api", "controles"]);

/** Texto exacto que debe seguir a los conteos en cada resumen. */
const TEXTO_RESUMEN = Object.freeze({
  api: "comprobaciones correctas",
  negativos: "controles con el comportamiento esperado",
});

/**
 * Valida y normaliza el contenido de `conteo-esperado.json`.
 * Lanza un Error con un mensaje legible si el archivo no sirve.
 * @param {string} texto
 * @returns {{node: {pruebas: number}, pgtap: {suites: number, comprobaciones: number},
 *            api: {comprobaciones: number}, controles: {controles: number}}}
 */
export function cargarConfiguracion(texto) {
  let datos;
  try {
    datos = JSON.parse(texto);
  } catch (error) {
    throw new Error(`la configuración no es JSON válido: ${error.message}`);
  }
  if (datos === null || typeof datos !== "object" || Array.isArray(datos)) {
    throw new Error("la configuración debe ser un objeto JSON");
  }
  if (datos.version !== 1) {
    throw new Error(`versión de configuración no admitida: ${datos.version}`);
  }

  const enteroPositivo = (valor, etiqueta) => {
    if (!Number.isInteger(valor) || valor <= 0) {
      throw new Error(`${etiqueta} debe ser un entero positivo`);
    }
    return valor;
  };
  const seccion = (nombre) => {
    const valor = datos[nombre];
    if (valor === null || typeof valor !== "object" || Array.isArray(valor)) {
      throw new Error(`falta la sección "${nombre}" de la configuración`);
    }
    return valor;
  };

  const node = seccion("node");
  const pgtap = seccion("pgtap");
  const api = seccion("api");
  const controles = seccion("controles");

  return {
    node: { pruebas: enteroPositivo(node.pruebas, "node.pruebas") },
    pgtap: {
      suites: enteroPositivo(pgtap.suites, "pgtap.suites"),
      comprobaciones: enteroPositivo(pgtap.comprobaciones, "pgtap.comprobaciones"),
    },
    api: { comprobaciones: enteroPositivo(api.comprobaciones, "api.comprobaciones") },
    controles: { controles: enteroPositivo(controles.controles, "controles.controles") },
  };
}

/**
 * Extrae los totales de la salida TAP de `node --test`.
 * @param {string} texto
 * @returns {{ok: number, notOk: number, tests: number|null, pass: number|null,
 *            fail: number|null, skipped: number|null, todo: number|null,
 *            cancelled: number|null}}
 */
export function analizarTap(texto) {
  const lineas = String(texto ?? "").split("\n");
  const totales = {};
  let ok = 0;
  let notOk = 0;

  for (const linea of lineas) {
    const resumen = linea.match(/^# (tests|pass|fail|skipped|todo|cancelled) (\d+)$/);
    if (resumen) {
      totales[resumen[1]] = Number(resumen[2]);
      continue;
    }
    if (/^ok \d+/.test(linea)) ok += 1;
    if (/^not ok \d+/.test(linea)) notOk += 1;
  }

  return {
    ok,
    notOk,
    tests: totales.tests ?? null,
    pass: totales.pass ?? null,
    fail: totales.fail ?? null,
    skipped: totales.skipped ?? null,
    todo: totales.todo ?? null,
    cancelled: totales.cancelled ?? null,
  };
}

/**
 * Comprueba que el análisis TAP sea coherente consigo mismo.
 * Las seis líneas de resumen son obligatorias: Node las imprime siempre, y su
 * ausencia indica un informe recortado.
 * @param {ReturnType<typeof analizarTap>} analisis
 * @returns {string[]}
 */
export function validarTap(analisis) {
  const problemas = [];
  const { ok, notOk, tests, pass, fail, skipped, todo, cancelled } = analisis;

  const requeridos = { tests, pass, fail, skipped, todo, cancelled };
  for (const [nombre, valor] of Object.entries(requeridos)) {
    if (valor === null) problemas.push(`falta la línea '# ${nombre} N'`);
  }
  if (fail !== null && fail !== 0) problemas.push(`el informe declara ${fail} pruebas fallidas`);
  if (notOk > 0) problemas.push(`hay ${notOk} líneas 'not ok'`);
  if (skipped !== null && skipped !== 0) {
    problemas.push(`el informe declara ${skipped} pruebas omitidas`);
  }
  if (todo !== null && todo !== 0) problemas.push(`el informe declara ${todo} pruebas pendientes`);
  if (cancelled !== null && cancelled !== 0) {
    problemas.push(`el informe declara ${cancelled} pruebas canceladas`);
  }
  if (tests !== null && ok !== tests) {
    problemas.push(`el informe declara ${tests} pruebas y contiene ${ok} líneas 'ok'`);
  }
  if (pass !== null && tests !== null && pass !== tests) {
    problemas.push(`el informe declara ${pass} aprobadas de ${tests} pruebas`);
  }

  return problemas;
}

/**
 * Extrae los totales y las evidencias de la salida de pg_prove
 * (`supabase test db`).
 * @param {string} texto
 * @returns {{archivos: number|null, comprobaciones: number|null, suitesOk: number,
 *            resultados: string[], noOk: number, fallidas: number, targetLocal: boolean}}
 */
export function analizarPgtap(texto) {
  const lineas = String(texto ?? "").split("\n");
  const archivos = new Set();
  const comprobaciones = new Set();
  const resultados = [];
  let suitesOk = 0;
  let noOk = 0;
  let fallidas = 0;

  for (const linea of lineas) {
    const totales = linea.match(/Files=(\d+),\s*Tests=(\d+)/);
    if (totales) {
      archivos.add(Number(totales[1]));
      comprobaciones.add(Number(totales[2]));
    }
    // Una línea por archivo: "<ruta>/lab_x_test.sql ..... ok". pg_prove alinea
    // las columnas con puntos de relleno, así que se admiten dos o más.
    if (/^\s*\S+\.sql\s+\.{2,}\s+ok\s*$/.test(linea)) suitesOk += 1;
    if (/^\s*not ok\b/.test(linea)) noOk += 1;
    if (/\bFailed\b/.test(linea)) fallidas += 1;
    const resultado = linea.match(/^\s*Result:\s*(\S+)\s*$/);
    if (resultado) resultados.push(resultado[1]);
  }

  const unico = (conjunto) => {
    const valores = [...conjunto];
    if (valores.length === 0) return null;
    if (valores.length > 1) return Number.NaN; // cifras contradictorias
    return valores[0];
  };

  return {
    archivos: unico(archivos),
    comprobaciones: unico(comprobaciones),
    suitesOk,
    resultados,
    noOk,
    fallidas,
    targetLocal: /Target: local stack \(127\.0\.0\.1:\d+\)/.test(String(texto ?? "")),
  };
}

/**
 * Comprueba que el análisis de pgTAP sea coherente consigo mismo.
 * @param {ReturnType<typeof analizarPgtap>} analisis
 * @returns {string[]}
 */
export function validarPgtap(analisis) {
  const problemas = [];
  const { archivos, comprobaciones, suitesOk, resultados, noOk, fallidas, targetLocal } = analisis;

  if (archivos === null) problemas.push("no aparece la línea 'Files=N, Tests=M'");
  if (comprobaciones === null) problemas.push("no aparece el total de comprobaciones");
  if (Number.isNaN(archivos) || Number.isNaN(comprobaciones)) {
    problemas.push("el informe contiene totales contradictorios (dos ejecuciones distintas)");
  }
  if (archivos !== null && !Number.isNaN(archivos) && suitesOk !== archivos) {
    problemas.push(
      `el informe declara ${archivos} archivos y contiene ${suitesOk} líneas '.sql .. ok'`,
    );
  }
  if (resultados.length === 0) {
    problemas.push("el informe no contiene ninguna línea 'Result:'");
  }
  const noPass = resultados.filter((valor) => valor !== "PASS");
  if (noPass.length > 0) {
    problemas.push(`el informe contiene Result: ${[...new Set(noPass)].join(", ")}`);
  }
  if (noOk > 0) problemas.push(`el informe contiene ${noOk} líneas 'not ok'`);
  if (fallidas > 0) problemas.push(`el informe contiene ${fallidas} líneas 'Failed'`);
  if (!targetLocal) problemas.push("el informe no confirma que se ejecutó contra 127.0.0.1");

  return problemas;
}

/**
 * Extrae el resumen de las suites de API y de controles negativos.
 * La línea de resumen debe coincidir exactamente con el texto esperado; las
 * líneas `FALLO` se detectan aunque estén indentadas.
 * @param {string} texto
 * @param {"api"|"negativos"} etiqueta
 * @returns {{correctas: number|null, total: number|null, ok: number, fallos: number,
 *            malformadas: string[]}}
 */
export function analizarResumen(texto, etiqueta) {
  const contenido = String(texto ?? "");
  const lineas = contenido.split("\n");
  const textoEsperado = TEXTO_RESUMEN[etiqueta];
  const patron = new RegExp(`^\\[${etiqueta}\\] (\\d+)/(\\d+) ${textoEsperado}\\s*$`);
  const inicio = `[${etiqueta}] `;

  let correctas = null;
  let total = null;
  const malformadas = [];
  for (const linea of lineas) {
    if (!linea.startsWith(inicio)) continue;
    const coincidencia = linea.match(patron);
    if (!coincidencia) {
      malformadas.push(linea.trim());
      continue;
    }
    correctas = Number(coincidencia[1]);
    total = Number(coincidencia[2]);
  }

  const ok = lineas.filter((linea) => /^OK\b/.test(linea)).length;
  const fallos = lineas.filter((linea) => /^\s*FALLO\b/.test(linea)).length;

  return { correctas, total, ok, fallos, malformadas };
}

/**
 * Comprueba que el resumen sea coherente consigo mismo.
 * @param {ReturnType<typeof analizarResumen>} analisis
 * @param {"api"|"negativos"} etiqueta
 * @param {number} totalEsperado
 * @returns {string[]}
 */
export function validarResumen(analisis, etiqueta, totalEsperado) {
  const problemas = [];
  const { correctas, total, ok, fallos, malformadas } = analisis;

  if (correctas === null || total === null) {
    problemas.push(`no aparece la línea final "[${etiqueta}] X/Y ${TEXTO_RESUMEN[etiqueta]}"`);
  } else {
    if (correctas !== total) {
      problemas.push(`el informe declara ${correctas} de ${total} correctas`);
    }
    if (total !== totalEsperado) {
      problemas.push(`el resumen declara ${total} comprobaciones y se esperaban ${totalEsperado}`);
    }
  }
  if (ok < totalEsperado) {
    problemas.push(
      `el informe contiene ${ok} líneas OK y se esperaban al menos ${totalEsperado} evidencias`,
    );
  }
  if (fallos > 0) problemas.push(`el informe contiene ${fallos} líneas FALLO`);
  if (malformadas.length > 0) {
    problemas.push(`líneas de resumen con texto inesperado: ${malformadas.join(" | ")}`);
  }

  return problemas;
}

/**
 * Lee el archivo de códigos de salida originales (`categoria=codigo`).
 * @param {string} texto
 * @returns {{codigos: Record<string, number>, problemas: string[]}}
 */
export function cargarCodigos(texto) {
  const codigos = {};
  const problemas = [];
  for (const linea of String(texto ?? "").split("\n")) {
    if (linea.trim() === "") continue;
    const coincidencia = linea.match(/^([a-z]+)=(-?\d+)\s*$/);
    if (!coincidencia) {
      problemas.push(`línea no válida en el archivo de códigos: "${linea.trim()}"`);
      continue;
    }
    const [, categoria, codigo] = coincidencia;
    if (!CATEGORIAS.includes(categoria)) {
      problemas.push(`categoría desconocida en el archivo de códigos: ${categoria}`);
      continue;
    }
    if (categoria in codigos) {
      problemas.push(`código duplicado para ${categoria}`);
      continue;
    }
    codigos[categoria] = Number(codigo);
  }
  return { codigos, problemas };
}

/**
 * Compara un análisis con lo esperado y devuelve la lista de problemas.
 * @param {string} categoria
 * @param {object} analisis
 * @param {object} esperado
 * @returns {string[]}
 */
export function compararConEsperado(categoria, analisis, esperado) {
  const problemas = [];
  const exigirIgual = (real, previsto, etiqueta) => {
    if (real === null) return;
    if (real !== previsto) {
      problemas.push(`${etiqueta}: se esperaban ${previsto} y el informe declara ${real}`);
    }
  };

  if (categoria === "node") {
    exigirIgual(analisis.tests, esperado.pruebas, "pruebas");
    exigirIgual(analisis.pass, esperado.pruebas, "aprobadas");
  } else if (categoria === "pgtap") {
    exigirIgual(analisis.archivos, esperado.suites, "suites");
    exigirIgual(analisis.comprobaciones, esperado.comprobaciones, "comprobaciones");
  } else if (categoria === "api") {
    exigirIgual(analisis.correctas, esperado.comprobaciones, "comprobaciones de API");
  } else if (categoria === "controles") {
    exigirIgual(analisis.correctas, esperado.controles, "controles negativos");
  }

  return problemas;
}

/**
 * Describe un resultado en una línea legible.
 * @param {string} categoria
 * @param {object} analisis
 * @returns {string}
 */
function describir(categoria, analisis) {
  if (categoria === "node") {
    return (
      `${analisis.tests ?? "?"} pruebas, ${analisis.pass ?? "?"} aprobadas, ` +
      `${analisis.fail ?? "?"} fallidas`
    );
  }
  if (categoria === "pgtap") {
    return (
      `${analisis.archivos ?? "?"} suites, ${analisis.comprobaciones ?? "?"} comprobaciones, ` +
      `${analisis.suitesOk} evidencias`
    );
  }
  return `${analisis.correctas ?? "?"}/${analisis.total ?? "?"} correctas, ${analisis.ok} evidencias`;
}

const AYUDA = `Uso: node scripts/backend-qa/verificar-conteos.mjs [opciones]

  --node ARCHIVO        Salida TAP de node --test
  --pgtap ARCHIVO       Salida de laboratorio.mjs pruebas
  --api ARCHIVO         Salida de laboratorio.mjs api
  --controles ARCHIVO   Salida de controles-negativos.mjs
  --codigos ARCHIVO     Códigos de salida originales (categoria=codigo)
  --config ARCHIVO      Conteos esperados (por defecto conteo-esperado.json)
  --resumen ARCHIVO     Escribe el resultado en JSON
  --json                Imprime el resultado en JSON
  --ayuda               Muestra esta ayuda
`;

/**
 * Ejecuta el verificador.
 * @param {string[]} argv argumentos sin node ni el nombre del script
 * @returns {{codigo: number, lineas: string[], resultado: object|null}}
 */
export function ejecutar(argv) {
  const rutas = {};
  let config = CONFIG_POR_DEFECTO;
  let resumen = null;
  let archivoCodigos = null;
  let json = false;

  for (let i = 0; i < argv.length; i += 1) {
    const opcion = argv[i];
    if (opcion === "--ayuda" || opcion === "-h") {
      return { codigo: 0, lineas: [AYUDA], resultado: null };
    }
    if (opcion === "--json") {
      json = true;
      continue;
    }
    const conValor = [
      "--node",
      "--pgtap",
      "--api",
      "--controles",
      "--config",
      "--resumen",
      "--codigos",
    ];
    if (!conValor.includes(opcion)) {
      return {
        codigo: 2,
        lineas: [`[conteos] ERROR: opción no reconocida: ${opcion}`],
        resultado: null,
      };
    }
    const valor = argv[i + 1];
    if (valor === undefined) {
      return {
        codigo: 2,
        lineas: [`[conteos] ERROR: ${opcion} necesita un valor`],
        resultado: null,
      };
    }
    i += 1;
    if (opcion === "--config") config = valor;
    else if (opcion === "--resumen") resumen = valor;
    else if (opcion === "--codigos") archivoCodigos = valor;
    else rutas[opcion.slice(2)] = valor;
  }

  if (Object.keys(rutas).length === 0) {
    return {
      codigo: 2,
      lineas: [
        "[conteos] ERROR: indique al menos un informe (--node, --pgtap, --api o --controles)",
      ],
      resultado: null,
    };
  }

  let esperado;
  try {
    esperado = cargarConfiguracion(readFileSync(config, "utf8"));
  } catch (error) {
    return {
      codigo: 2,
      lineas: [`[conteos] ERROR: configuración inválida (${config}): ${error.message}`],
      resultado: null,
    };
  }

  const lineas = [];
  const detalle = {};
  let fallos = 0;

  for (const categoria of CATEGORIAS) {
    if (!rutas[categoria]) continue;
    let texto;
    try {
      texto = readFileSync(rutas[categoria], "utf8");
    } catch (error) {
      fallos += 1;
      detalle[categoria] = {
        archivo: rutas[categoria],
        ok: false,
        problemas: [`no se pudo leer el informe: ${error.message}`],
      };
      lineas.push(`FALLO ${categoria}: no se pudo leer ${rutas[categoria]}`);
      continue;
    }

    let analisis;
    let problemas;
    if (categoria === "node") {
      analisis = analizarTap(texto);
      problemas = [
        ...validarTap(analisis),
        ...compararConEsperado(categoria, analisis, esperado.node),
      ];
    } else if (categoria === "pgtap") {
      analisis = analizarPgtap(texto);
      problemas = [
        ...validarPgtap(analisis),
        ...compararConEsperado(categoria, analisis, esperado.pgtap),
      ];
    } else {
      // La suite de controles imprime su resumen con la etiqueta [negativos].
      const etiqueta = categoria === "api" ? "api" : "negativos";
      analisis = analizarResumen(texto, etiqueta);
      const totalEsperado =
        categoria === "api" ? esperado.api.comprobaciones : esperado.controles.controles;
      problemas = [
        ...validarResumen(analisis, etiqueta, totalEsperado),
        ...compararConEsperado(categoria, analisis, esperado[categoria]),
      ];
    }

    detalle[categoria] = { archivo: rutas[categoria], ok: problemas.length === 0, problemas };
    if (problemas.length === 0) {
      lineas.push(`OK   ${categoria}: ${describir(categoria, analisis)}`);
    } else {
      fallos += 1;
      lineas.push(`FALLO ${categoria}: ${describir(categoria, analisis)}`);
      for (const problema of problemas) lineas.push(`       - ${problema}`);
    }
  }

  let codigos = null;
  if (archivoCodigos) {
    const problemasCodigos = [];
    let contenido = null;
    try {
      contenido = readFileSync(archivoCodigos, "utf8");
    } catch (error) {
      problemasCodigos.push(`no se pudo leer el archivo de códigos: ${error.message}`);
    }
    if (contenido !== null) {
      const lectura = cargarCodigos(contenido);
      problemasCodigos.push(...lectura.problemas);
      codigos = lectura.codigos;
      for (const [categoria, codigo] of Object.entries(codigos)) {
        if (codigo !== 0) {
          problemasCodigos.push(`código de salida de ${categoria}: ${codigo} (debe ser 0)`);
        }
      }
      for (const categoria of Object.keys(rutas)) {
        if (!(categoria in codigos)) {
          problemasCodigos.push(`falta el código de salida de ${categoria}`);
        }
      }
    }
    detalle.codigos = {
      archivo: archivoCodigos,
      ok: problemasCodigos.length === 0,
      problemas: problemasCodigos,
    };
    if (problemasCodigos.length === 0) {
      lineas.push(`OK   codigos: ${Object.keys(codigos ?? {}).length} códigos, todos 0`);
    } else {
      fallos += 1;
      lineas.push("FALLO codigos:");
      for (const problema of problemasCodigos) lineas.push(`       - ${problema}`);
    }
  }

  const categorias = Object.keys(detalle);
  lineas.push(`[conteos] ${categorias.length - fallos}/${categorias.length} categorías correctas`);
  const resultado = {
    version: 1,
    ok: fallos === 0,
    config,
    categorias: detalle,
  };

  if (resumen) {
    try {
      writeFileSync(resumen, `${JSON.stringify(resultado, null, 2)}\n`);
    } catch (error) {
      return {
        codigo: 1,
        lineas: [...lineas, `[conteos] ERROR: no se pudo escribir el resumen: ${error.message}`],
        resultado,
      };
    }
  }

  if (json) {
    return {
      codigo: fallos === 0 ? 0 : 1,
      lineas: [JSON.stringify(resultado, null, 2)],
      resultado,
    };
  }
  return { codigo: fallos === 0 ? 0 : 1, lineas, resultado };
}

const esEjecutable = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (esEjecutable) {
  const { codigo, lineas } = ejecutar(process.argv.slice(2));
  for (const linea of lineas) console.log(linea);
  process.exit(codigo);
}
