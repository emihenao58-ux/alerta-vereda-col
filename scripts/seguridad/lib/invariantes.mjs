/**
 * Invariantes del inventario de dependencias y del snapshot.
 *
 * Las pruebas no deben depender de cuántas dependencias tenga `bun.lock` hoy:
 * cualquier actualización de Dependabot cambia esas cifras. Lo que no puede
 * cambiar es la coherencia interna: que ninguna entrada se pierda, que no se
 * inventen duplicados y que cada versión instalada llegue al snapshot.
 *
 * Cada función devuelve una lista de problemas legibles; una lista vacía
 * significa que el objeto cumple.
 */

import { construirPurl, purlValida } from "./leer-lockfile.mjs";

/**
 * Comprueba la coherencia entre las estadísticas del inventario y su contenido.
 *
 * @param {object} inventario Resultado de interpretarLockfile.
 * @returns {string[]} Problemas encontrados.
 */
export function verificarInventario(inventario) {
  const problemas = [];
  const purls = inventario?.purls;
  const paquetes = inventario?.paquetes;
  if (!(purls instanceof Map) || !(paquetes instanceof Map)) {
    return ["El inventario no expone los mapas de purls y paquetes."];
  }

  let claves = 0;
  let duplicados = 0;
  for (const [purl, registro] of purls) {
    const esperada = construirPurl(registro.nombre, registro.version);
    if (purl !== esperada) {
      problemas.push(`El purl ${purl} no corresponde a ${registro.nombre}@${registro.version}.`);
    }
    if (!purlValida(purl)) {
      problemas.push(`El purl ${purl} no tiene formato válido.`);
    }
    const nClaves = Array.isArray(registro.claves) ? registro.claves.length : 0;
    if (nClaves === 0) {
      problemas.push(`El purl ${purl} no tiene ninguna clave de origen.`);
    }
    if (nClaves > 1) duplicados += 1;
    claves += nClaves;

    const versiones = paquetes.get(registro.nombre);
    if (!versiones || !versiones.has(registro.version)) {
      problemas.push(
        `La versión ${registro.version} de ${registro.nombre} no está en el mapa de paquetes.`,
      );
    }
  }

  const esperadas = inventario.entradas - inventario.rechazadas.length;
  if (claves !== esperadas) {
    problemas.push(
      `Las claves interpretadas (${claves}) no coinciden con las entradas esperadas (${esperadas}).`,
    );
  }

  let versionesRegistradas = 0;
  for (const [nombre, versiones] of paquetes) {
    for (const version of versiones) {
      versionesRegistradas += 1;
      if (!purls.has(construirPurl(nombre, version))) {
        problemas.push(
          `La versión ${version} de ${nombre} no tiene purl: se perdería en el snapshot.`,
        );
      }
    }
  }
  if (versionesRegistradas !== purls.size) {
    problemas.push(
      `El mapa de paquetes registra ${versionesRegistradas} versiones y hay ${purls.size} purls únicos.`,
    );
  }

  if (inventario.estadisticas?.duplicados !== duplicados) {
    problemas.push(
      `El recuento de duplicados (${inventario.estadisticas?.duplicados}) no coincide con el real (${duplicados}).`,
    );
  }
  if (inventario.estadisticas?.purlsUnicos !== purls.size) {
    problemas.push(
      `El recuento de purls únicos (${inventario.estadisticas?.purlsUnicos}) no coincide con el real (${purls.size}).`,
    );
  }
  if (inventario.estadisticas?.entradas !== inventario.entradas) {
    problemas.push(
      `El recuento de entradas (${inventario.estadisticas?.entradas}) no coincide con el real (${inventario.entradas}).`,
    );
  }

  return problemas;
}

/**
 * Comprueba que el snapshot contiene exactamente las dependencias del inventario.
 *
 * @param {object} inventario Resultado de interpretarLockfile.
 * @param {object} snapshot Snapshot generado por construirSnapshot.
 * @returns {string[]} Problemas encontrados.
 */
export function verificarSnapshot(inventario, snapshot) {
  const problemas = [];
  const resueltos = snapshot?.manifests?.["bun.lock"]?.resolved;
  if (!resueltos || typeof resueltos !== "object") {
    return ["El snapshot no contiene el manifiesto bun.lock."];
  }

  const enSnapshot = new Set(Object.keys(resueltos));
  for (const purl of inventario.purls.keys()) {
    if (!enSnapshot.has(purl)) {
      problemas.push(`El snapshot omite ${purl}.`);
    }
  }
  for (const purl of enSnapshot) {
    if (!inventario.purls.has(purl)) {
      problemas.push(`El snapshot incluye ${purl}, que no está en el inventario.`);
    }
    if (!purlValida(purl)) {
      problemas.push(`El snapshot incluye un purl con formato inválido: ${purl}.`);
    }
  }

  return problemas;
}
