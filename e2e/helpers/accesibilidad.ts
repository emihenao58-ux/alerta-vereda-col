/**
 * Comparación de los hallazgos de axe contra la línea base aprobada.
 *
 * Cada entrada registra las rutas afectadas y CUÁNTOS elementos había por
 * ruta. Comparar la cantidad (no solo la pareja regla+selector) evita que un
 * elemento nuevo con la misma regla y la misma clase quede oculto tras una
 * entrada ya conocida.
 */

export type Hallazgo = {
  regla: string;
  gravedad: string;
  selector: string;
  descripcion: string;
  fragmento: string;
};

export type EntradaBaseline = {
  regla: string;
  selector: string;
  gravedad: string;
  /** Rutas donde se midió el hallazgo. */
  rutas: string[];
  /** Número de elementos afectados por ruta. */
  cantidad: number;
  motivo: string;
};

export type ArchivoBaseline = { violaciones: EntradaBaseline[] };

export type ResultadoComparacion = {
  /** Hallazgos sin entrada en la línea base o por encima de la cantidad registrada. */
  nuevas: Hallazgo[];
  /** Entradas de la línea base que ya no aparecen (posible mejora, no fallo). */
  resueltas: EntradaBaseline[];
};

const clave = (regla: string, selector: string): string => `${regla}::${selector}`;

/** Cuántas veces aparece cada pareja regla+selector en una ruta. */
export function contarHallazgos(hallazgos: Hallazgo[]): Map<string, number> {
  const conteo = new Map<string, number>();
  for (const hallazgo of hallazgos) {
    const k = clave(hallazgo.regla, hallazgo.selector);
    conteo.set(k, (conteo.get(k) ?? 0) + 1);
  }
  return conteo;
}

export function compararConBaseline(
  hallazgos: Hallazgo[],
  ruta: string,
  baseline: EntradaBaseline[],
): ResultadoComparacion {
  const conteo = contarHallazgos(hallazgos);
  const esperadas = new Map<string, number>();
  const resueltas: EntradaBaseline[] = [];

  for (const entrada of baseline) {
    if (!entrada.rutas.includes(ruta)) continue;
    const k = clave(entrada.regla, entrada.selector);
    esperadas.set(k, (esperadas.get(k) ?? 0) + entrada.cantidad);
  }

  for (const [k, cantidad] of esperadas) {
    const actual = conteo.get(k) ?? 0;
    if (actual < cantidad) {
      const entrada = baseline.find(
        (e) => e.rutas.includes(ruta) && clave(e.regla, e.selector) === k,
      );
      if (entrada) resueltas.push(entrada);
    }
  }

  const restantes = new Map(esperadas);
  const nuevas: Hallazgo[] = [];
  for (const hallazgo of hallazgos) {
    const k = clave(hallazgo.regla, hallazgo.selector);
    const permitidas = restantes.get(k) ?? 0;
    if (permitidas > 0) restantes.set(k, permitidas - 1);
    else nuevas.push(hallazgo);
  }

  return { nuevas, resueltas };
}
