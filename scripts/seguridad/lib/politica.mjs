/**
 * Política de la línea base de vulnerabilidades.
 *
 * La línea base no silencia avisos: los declara con justificación, condición de
 * revisión y fecha de vencimiento. La política falla cuando aparece algo que la
 * línea base no cubre, cuando una excepción caduca o cuando deja de aplicar.
 */

import { RANGO_SEVERIDAD, SEVERIDADES } from "./auditoria.mjs";

export const ESQUEMA_LINEA_BASE = 1;
const GHSA_VALIDO = /^GHSA-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/i;
const FECHA_VALIDA = /^\d{4}-\d{2}-\d{2}$/;

export function fechaIso(fecha = new Date()) {
  return fecha.toISOString().slice(0, 10);
}

/** Valida la estructura de la línea base y devuelve la lista de problemas. */
export function validarLineaBase(datos) {
  const errores = [];
  if (datos === null || typeof datos !== "object") {
    return ["La línea base no es un objeto."];
  }
  if (datos.esquema !== ESQUEMA_LINEA_BASE) {
    errores.push(
      `Esquema de línea base no soportado: ${JSON.stringify(datos.esquema)} (se espera ${ESQUEMA_LINEA_BASE}).`,
    );
  }
  if (!Array.isArray(datos.entradas)) {
    return [...errores, 'La línea base no contiene un arreglo "entradas".'];
  }
  const vistas = new Set();
  datos.entradas.forEach((entrada, indice) => {
    const etiqueta = `entradas[${indice}]`;
    if (entrada === null || typeof entrada !== "object") {
      errores.push(`${etiqueta}: no es un objeto.`);
      return;
    }
    if (!GHSA_VALIDO.test(String(entrada.ghsa ?? ""))) errores.push(`${etiqueta}: GHSA no válido.`);
    if (typeof entrada.paquete !== "string" || entrada.paquete === "")
      errores.push(`${etiqueta}: falta "paquete".`);
    if (typeof entrada.version !== "string" || entrada.version === "")
      errores.push(`${etiqueta}: falta "version".`);
    if (!SEVERIDADES.includes(entrada.severidad)) errores.push(`${etiqueta}: severidad no válida.`);
    if (typeof entrada.justificacion !== "string" || entrada.justificacion.trim().length < 20) {
      errores.push(
        `${etiqueta}: la justificación debe explicar el aplazamiento (mínimo 20 caracteres).`,
      );
    }
    if (typeof entrada.condicionRevision !== "string" || entrada.condicionRevision.trim() === "") {
      errores.push(`${etiqueta}: falta "condicionRevision".`);
    }
    if (!FECHA_VALIDA.test(String(entrada.vence ?? ""))) {
      errores.push(`${etiqueta}: "vence" debe tener formato AAAA-MM-DD.`);
    }
    const clave = claveDe(entrada);
    if (vistas.has(clave)) errores.push(`${etiqueta}: entrada duplicada para ${clave}.`);
    vistas.add(clave);
  });
  return errores;
}

/** Clave normalizada (GHSA en minúsculas) para comparar línea base y hallazgos. */
export function claveDe(entrada) {
  return `${String(entrada.ghsa).toLowerCase()}|${entrada.paquete}|${entrada.version}`;
}

/**
 * Compara los hallazgos actuales con la línea base.
 *
 * @param {{hallazgos: Array, lineaBase: object, hoy?: Date}} opciones
 * @returns {{
 *   errores: {tipo: string, detalle: string}[],
 *   avisos: {tipo: string, detalle: string}[],
 *   resumen: {total: number, preexistentes: number, nuevos: number, porSeveridad: Record<string, {total: number, preexistentes: number, nuevos: number}>},
 *   excepciones: Array<object>
 * }}
 */
export function evaluarPolitica({ hallazgos, lineaBase, hoy = new Date() }) {
  const errores = [];
  const avisos = [];
  const hoyIso = fechaIso(hoy);

  const problemasBase = validarLineaBase(lineaBase);
  if (problemasBase.length > 0) {
    return {
      errores: problemasBase.map((detalle) => ({ tipo: "linea-base-invalida", detalle })),
      avisos,
      resumen: {
        total: hallazgos.length,
        preexistentes: 0,
        nuevos: hallazgos.length,
        porSeveridad: {},
      },
      excepciones: [],
    };
  }

  const indice = new Map(lineaBase.entradas.map((entrada) => [claveDe(entrada), entrada]));

  const porSeveridad = {};
  for (const severidad of SEVERIDADES) {
    porSeveridad[severidad] = { total: 0, preexistentes: 0, nuevos: 0 };
  }

  const cubiertas = new Set();

  for (const hallazgo of hallazgos) {
    porSeveridad[hallazgo.severidad].total += 1;
    const entrada = indice.get(hallazgo.clave);
    if (!entrada) {
      porSeveridad[hallazgo.severidad].nuevos += 1;
      errores.push({
        tipo: "aviso-nuevo",
        detalle: `${hallazgo.ghsa.toUpperCase()} afecta a ${hallazgo.paquete}@${hallazgo.version} (${hallazgo.severidad}); no figura en la línea base.`,
      });
      continue;
    }
    porSeveridad[hallazgo.severidad].preexistentes += 1;
    cubiertas.add(hallazgo.clave);

    if (RANGO_SEVERIDAD[hallazgo.severidad] > RANGO_SEVERIDAD[entrada.severidad]) {
      errores.push({
        tipo: "severidad-aumentada",
        detalle: `${hallazgo.ghsa.toUpperCase()} en ${hallazgo.paquete}@${hallazgo.version} pasó de ${entrada.severidad} a ${hallazgo.severidad}.`,
      });
    } else if (RANGO_SEVERIDAD[hallazgo.severidad] < RANGO_SEVERIDAD[entrada.severidad]) {
      avisos.push({
        tipo: "severidad-reducida",
        detalle: `${hallazgo.ghsa.toUpperCase()} en ${hallazgo.paquete}@${hallazgo.version} bajó de ${entrada.severidad} a ${hallazgo.severidad}; conviene actualizar la línea base.`,
      });
    }

    if (entrada.vence < hoyIso) {
      errores.push({
        tipo: "excepcion-vencida",
        detalle: `${hallazgo.ghsa.toUpperCase()} en ${hallazgo.paquete}@${hallazgo.version}: la excepción venció el ${entrada.vence}.`,
      });
    }
  }

  for (const entrada of lineaBase.entradas) {
    const clave = claveDe(entrada);
    if (!cubiertas.has(clave)) {
      errores.push({
        tipo: "excepcion-obsoleta",
        detalle: `${entrada.ghsa.toUpperCase()} en ${entrada.paquete}@${entrada.version} ya no aparece como hallazgo vigente: retirar la excepción.`,
      });
    }
  }

  const total = hallazgos.length;
  const preexistentes = [...cubiertas].length;

  return {
    errores,
    avisos,
    resumen: { total, preexistentes, nuevos: total - preexistentes, porSeveridad },
    excepciones: lineaBase.entradas,
  };
}

/** Genera el resumen en Markdown para stdout y para $GITHUB_STEP_SUMMARY. */
export function formatearResumen({
  hallazgos,
  evaluacion,
  inventario,
  hoy = new Date(),
  origen,
  reintentos = 0,
}) {
  const lineas = [];
  const estado = evaluacion.errores.length === 0 ? "Cumple la política" : "Incumple la política";
  lineas.push(`# Auditoría de dependencias — ${estado}`);
  lineas.push("");
  lineas.push(`- Origen de los datos: ${origen}`);
  lineas.push(`- Fecha de evaluación: ${fechaIso(hoy)}`);
  lineas.push(`- Reintentos por fallo transitorio: ${reintentos}`);
  lineas.push(
    `- Lockfile: ${inventario.archivo} (versión ${inventario.lockfileVersion}), ${inventario.estadisticas.purlsUnicos} paquetes únicos`,
  );
  lineas.push(
    `- Hallazgos vigentes: ${evaluacion.resumen.total} (preexistentes ${evaluacion.resumen.preexistentes}, nuevos ${evaluacion.resumen.nuevos})`,
  );
  lineas.push("");

  lineas.push("## Resumen por severidad");
  lineas.push("");
  lineas.push("| Severidad | Hallazgos | En línea base | Nuevos |");
  lineas.push("| --- | ---: | ---: | ---: |");
  for (const severidad of SEVERIDADES) {
    const fila = evaluacion.resumen.porSeveridad[severidad] ?? {
      total: 0,
      preexistentes: 0,
      nuevos: 0,
    };
    lineas.push(`| ${severidad} | ${fila.total} | ${fila.preexistentes} | ${fila.nuevos} |`);
  }
  lineas.push("");

  lineas.push(`## Hallazgos preexistentes (${hallazgos.length})`);
  lineas.push("");
  if (hallazgos.length === 0) {
    lineas.push("Sin avisos vigentes.");
  } else {
    lineas.push("| GHSA | Paquete | Versión | Severidad | Rango afectado | Vence |");
    lineas.push("| --- | --- | --- | --- | --- | --- |");
    const vencimientos = new Map(
      evaluacion.excepciones.map((entrada) => [claveDe(entrada), entrada.vence]),
    );
    for (const hallazgo of hallazgos) {
      lineas.push(
        `| ${hallazgo.ghsa.toUpperCase()} | ${hallazgo.paquete} | ${hallazgo.version} | ${hallazgo.severidad} | ${hallazgo.rangoAfectado} | ${vencimientos.get(hallazgo.clave) ?? "—"} |`,
      );
    }
  }
  lineas.push("");

  if (evaluacion.avisos.length > 0) {
    lineas.push("## Observaciones");
    lineas.push("");
    for (const aviso of evaluacion.avisos) lineas.push(`- ${aviso.detalle}`);
    lineas.push("");
  }

  if (evaluacion.errores.length > 0) {
    lineas.push("## Incidencias de política");
    lineas.push("");
    for (const error of evaluacion.errores) lineas.push(`- **${error.tipo}**: ${error.detalle}`);
    lineas.push("");
  }

  return `${lineas.join("\n")}\n`;
}
