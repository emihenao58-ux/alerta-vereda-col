/**
 * Lectura de la salida de `bun audit --json` y cálculo de hallazgos.
 *
 * Regla central: un fallo al obtener resultados NUNCA se confunde con "no hay
 * vulnerabilidades". Los tres desenlaces posibles son distintos:
 *   - resultados válidos (con o sin avisos),
 *   - fallo de ejecución del auditor,
 *   - respuesta inválida o incompleta.
 */

export const SEVERIDADES = ["critical", "high", "moderate", "low"];
export const RANGO_SEVERIDAD = { low: 1, moderate: 2, high: 3, critical: 4 };

export class ErrorAuditoria extends Error {
  constructor(mensaje, codigo) {
    super(mensaje);
    this.name = "ErrorAuditoria";
    this.codigo = codigo;
  }
}

/** Códigos de salida que `bun audit` usa para "hay avisos" (1) o "sin avisos" (0). */
const CODIGOS_ESPERADOS = new Set([0, 1]);

/**
 * Interpreta la salida estándar de `bun audit --json`.
 *
 * @param {string} salida Texto capturado de stdout.
 * @param {{codigoSalida?: number, stderr?: string}} [contexto]
 * @returns {{avisos: Array<{ghsa: string, paquete: string, severidad: string, rangoAfectado: string, titulo: string}>, bruto: object}}
 */
export function interpretarSalidaAuditoria(salida, { codigoSalida = 0, stderr = "" } = {}) {
  if (!CODIGOS_ESPERADOS.has(codigoSalida)) {
    throw new ErrorAuditoria(
      `El auditor terminó con código ${codigoSalida}. No se pueden interpretar los resultados. ${stderr ? `stderr: ${stderr.trim().slice(0, 500)}` : ""}`.trim(),
      "AUDITORIA_FALLIDA",
    );
  }

  const texto = typeof salida === "string" ? salida : "";
  const inicio = texto.indexOf("{");
  if (inicio === -1) {
    throw new ErrorAuditoria(
      "La salida del auditor no contiene un objeto JSON. Se trata como fallo, no como ausencia de avisos.",
      "RESPUESTA_INVALIDA",
    );
  }

  let bruto;
  try {
    bruto = JSON.parse(texto.slice(inicio));
  } catch (error) {
    throw new ErrorAuditoria(
      `La salida del auditor no es JSON válido: ${error.message}`,
      "RESPUESTA_INVALIDA",
    );
  }

  if (bruto === null || typeof bruto !== "object" || Array.isArray(bruto)) {
    throw new ErrorAuditoria(
      "La salida del auditor no es un objeto por paquete.",
      "RESPUESTA_INVALIDA",
    );
  }

  const avisos = [];
  const incompletos = [];

  for (const [paquete, lista] of Object.entries(bruto)) {
    if (!Array.isArray(lista)) {
      incompletos.push(`${paquete}: la lista de avisos no es un arreglo`);
      continue;
    }
    for (const aviso of lista) {
      const faltantes = ["severity", "url", "vulnerable_versions"].filter(
        (campo) => typeof aviso?.[campo] !== "string" || aviso[campo] === "",
      );
      if (faltantes.length > 0) {
        incompletos.push(`${paquete}: faltan campos ${faltantes.join(", ")}`);
        continue;
      }
      if (!SEVERIDADES.includes(aviso.severity)) {
        incompletos.push(`${paquete}: severidad desconocida "${aviso.severity}"`);
        continue;
      }
      const ghsa = extraerGhsa(aviso.url);
      if (!ghsa) {
        incompletos.push(`${paquete}: identificador GHSA no reconocible en ${aviso.url}`);
        continue;
      }
      avisos.push({
        ghsa,
        paquete,
        severidad: aviso.severity,
        rangoAfectado: aviso.vulnerable_versions,
        titulo: typeof aviso.title === "string" ? aviso.title : "",
      });
    }
  }

  if (incompletos.length > 0) {
    throw new ErrorAuditoria(
      `La respuesta del auditor está incompleta (${incompletos.length} problema(s)): ${incompletos.slice(0, 5).join("; ")}`,
      "RESPUESTA_INCOMPLETA",
    );
  }

  // El auditor devuelve 1 cuando encuentra avisos y 0 cuando no encuentra ninguno.
  // Una combinación distinta indica que la salida no es fiable.
  if (codigoSalida === 1 && avisos.length === 0) {
    throw new ErrorAuditoria(
      "El auditor terminó con código 1 (hay avisos) pero la respuesta no contiene ninguno.",
      "RESPUESTA_INCONSISTENTE",
    );
  }
  if (codigoSalida === 0 && avisos.length > 0) {
    throw new ErrorAuditoria(
      "El auditor terminó con código 0 (sin avisos) pero la respuesta contiene avisos.",
      "RESPUESTA_INCONSISTENTE",
    );
  }

  return { avisos, bruto };
}

/** Extrae el identificador GHSA de una URL de aviso de GitHub. */
export function extraerGhsa(url) {
  const coincidencia = /(GHSA-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4})/i.exec(String(url));
  return coincidencia ? coincidencia[1].toLowerCase() : null;
}

/**
 * Cruza los avisos del auditor con el inventario del lockfile para determinar
 * qué versiones instaladas están realmente afectadas.
 *
 * @param {Array} avisos Salida de interpretarSalidaAuditoria.
 * @param {{paquetes: Map<string, Set<string>>}} inventario Salida de interpretarLockfile.
 * @returns {{hallazgos: Array, sinVersionAfectada: Array, paquetesAusentes: Array}}
 */
export function calcularHallazgos(avisos, inventario) {
  const hallazgos = [];
  const sinVersionAfectada = [];
  const paquetesAusentes = [];

  for (const aviso of avisos) {
    const versiones = inventario.paquetes.get(aviso.paquete);
    if (!versiones || versiones.size === 0) {
      paquetesAusentes.push(aviso);
      continue;
    }
    const afectadas = [...versiones].filter((version) => {
      try {
        return Bun.semver.satisfies(version, aviso.rangoAfectado);
      } catch {
        return false;
      }
    });
    if (afectadas.length === 0) {
      sinVersionAfectada.push(aviso);
      continue;
    }
    for (const version of afectadas) {
      hallazgos.push({
        ghsa: aviso.ghsa,
        paquete: aviso.paquete,
        version,
        severidad: aviso.severidad,
        rangoAfectado: aviso.rangoAfectado,
        titulo: aviso.titulo,
        clave: `${aviso.ghsa}|${aviso.paquete}|${version}`,
      });
    }
  }

  hallazgos.sort(
    (a, b) =>
      RANGO_SEVERIDAD[b.severidad] - RANGO_SEVERIDAD[a.severidad] ||
      a.paquete.localeCompare(b.paquete) ||
      a.version.localeCompare(b.version),
  );

  return { hallazgos, sinVersionAfectada, paquetesAusentes };
}

/**
 * Señales de un fallo transitorio del servicio de avisos (red o indisponibilidad
 * temporal). No incluye incumplimientos de política ni respuestas inválidas:
 * esos nunca se reintentan.
 */
const PATRONES_TRANSITORIOS = [
  /ENOTFOUND|EAI_AGAIN|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH/i,
  /fetch failed|socket hang up|network error|timed out|timeout/i,
  /\b(429|502|503|504)\b/,
  /temporarily unavailable|service unavailable/i,
];

/** ¿El fallo del auditor parece transitorio (red o indisponibilidad)? */
export function esFalloTransitorio({ codigoSalida, stderr = "", salida = "" }) {
  if (codigoSalida === 0 || codigoSalida === 1) return false;
  const texto = `${stderr}\n${salida}`;
  return PATRONES_TRANSITORIOS.some((patron) => patron.test(texto));
}

/**
 * Ejecuta la auditoría con un único reintento, solo ante fallos transitorios.
 *
 * @param {(intento: number) => Promise<object>|object} ejecutar
 * @param {{esperaMs?: number, dormir?: (ms: number) => Promise<void>, registrar?: (mensaje: string) => void}} [opciones]
 * @returns {Promise<{resultado: object, reintentos: number}>}
 */
export async function ejecutarConReintento(
  ejecutar,
  {
    esperaMs = 2000,
    dormir = (ms) => new Promise((resolver) => setTimeout(resolver, ms)),
    registrar = (mensaje) => console.error(mensaje),
  } = {},
) {
  const primero = await ejecutar(0);
  if (!esFalloTransitorio(primero)) return { resultado: primero, reintentos: 0 };

  registrar(
    `Fallo transitorio del auditor (código ${primero.codigoSalida}). Se reintenta una sola vez tras ${esperaMs} ms.`,
  );
  await dormir(esperaMs);
  const segundo = await ejecutar(1);
  if (esFalloTransitorio(segundo)) {
    throw new ErrorAuditoria(
      `El auditor sigue sin responder tras el reintento (código ${segundo.codigoSalida}). ${String(
        segundo.stderr ?? "",
      )
        .trim()
        .slice(0, 300)}`.trim(),
      "AUDITORIA_FALLIDA",
    );
  }
  return { resultado: segundo, reintentos: 1 };
}
