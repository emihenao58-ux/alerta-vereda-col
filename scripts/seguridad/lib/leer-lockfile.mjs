/**
 * Interpretación del lockfile textual de Bun (`bun.lock`, formato JSONC).
 *
 * Objetivo: convertir las entradas del lockfile en un inventario explícito de
 * paquetes con identidad npm (nombre + versión) y package URL (purl), sin
 * descartar nada en silencio. Toda entrada que no se pueda interpretar se
 * devuelve en `rechazadas` con su motivo; quien llama decide si abortar.
 *
 * Requiere ejecutarse con Bun (usa Bun.JSONC.parse).
 */

/** Versiones de lockfile que se aceptan. Bun escribe la 1 desde 1.2 y las 2 y 3 desde 1.4. */
export const VERSIONES_LOCKFILE_SOPORTADAS = new Set([1, 2, 3]);

const NOMBRE_VALIDO = /^(@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/i;
const VERSION_VALIDA = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const PURL_NPM = /^pkg:npm\/(?:%40[^/@\s]+\/)?[^/@\s]+@[^@\s]+$/;

export class ErrorLockfile extends Error {
  constructor(mensaje, codigo = "LOCKFILE_INVALIDO") {
    super(mensaje);
    this.name = "ErrorLockfile";
    this.codigo = codigo;
  }
}

/**
 * Construye una package URL npm válida según el purl-spec: el `@` del scope se
 * codifica como `%40` y la barra del namespace se conserva literal.
 */
export function construirPurl(nombre, version) {
  const espacio = nombre.startsWith("@") ? `%40${nombre.slice(1)}` : nombre;
  return `pkg:npm/${espacio}@${version}`;
}

export function purlValida(purl) {
  return PURL_NPM.test(purl);
}

/**
 * Separa "nombre@version". Se corta por el último `@`, de modo que los paquetes
 * con scope (`@scope/nombre@1.0.0`) se resuelven correctamente.
 */
export function separarNombreVersion(identidad) {
  const corte = identidad.lastIndexOf("@");
  if (corte <= 0) return null;
  const nombre = identidad.slice(0, corte);
  const version = identidad.slice(corte + 1);
  if (!nombre || !version) return null;
  return { nombre, version };
}

/** Clasifica el origen declarado en la segunda posición de la entrada del lockfile. */
export function clasificarOrigen(origen) {
  if (typeof origen !== "string" || origen === "") return "registro";
  if (origen.startsWith("http://") || origen.startsWith("https://")) return "url";
  if (origen.startsWith("workspace:")) return "workspace";
  if (origen.startsWith("file:")) return "file";
  if (origen.startsWith("link:")) return "link";
  if (origen.startsWith("git") || origen.includes("git+")) return "git";
  if (origen.startsWith("npm:")) return "alias";
  return "otro";
}

/**
 * Interpreta el texto de un `bun.lock`.
 *
 * @param {string} texto Contenido completo del lockfile.
 * @param {{archivo?: string}} [opciones]
 * @returns {{
 *   archivo: string,
 *   lockfileVersion: number,
 *   configVersion: number|null,
 *   entradas: number,
 *   purls: Map<string, {purl: string, nombre: string, version: string, claves: string[], origenes: string[]}>,
 *   paquetes: Map<string, Set<string>>,
 *   rechazadas: {clave: string, motivo: string}[],
 *   alias: {clave: string, nombreReal: string, version: string, purl: string}[],
 *   clavesAnidadas: number,
 *   origenes: Record<string, number>,
 *   workspaces: string[],
 *   estadisticas: Record<string, number>
 * }}
 */
export function interpretarLockfile(texto, { archivo = "bun.lock" } = {}) {
  if (typeof texto !== "string" || texto.trim() === "") {
    throw new ErrorLockfile(`El archivo ${archivo} está vacío o no es texto.`, "LOCKFILE_VACIO");
  }

  let datos;
  try {
    datos = Bun.JSONC.parse(texto);
  } catch (error) {
    throw new ErrorLockfile(
      `No se pudo interpretar ${archivo} como JSONC: ${error.message}`,
      "LOCKFILE_ILEGIBLE",
    );
  }

  if (datos === null || typeof datos !== "object" || Array.isArray(datos)) {
    throw new ErrorLockfile(`${archivo} no contiene un objeto de nivel superior.`);
  }

  const lockfileVersion = datos.lockfileVersion;
  if (!Number.isInteger(lockfileVersion) || !VERSIONES_LOCKFILE_SOPORTADAS.has(lockfileVersion)) {
    throw new ErrorLockfile(
      `Versión de lockfile no soportada en ${archivo}: ${JSON.stringify(lockfileVersion)}. Se aceptan ${[...VERSIONES_LOCKFILE_SOPORTADAS].join(", ")}.`,
      "LOCKFILE_VERSION_NO_SOPORTADA",
    );
  }

  if (
    datos.packages === null ||
    typeof datos.packages !== "object" ||
    Array.isArray(datos.packages)
  ) {
    throw new ErrorLockfile(`${archivo} no contiene un objeto "packages".`);
  }

  const purls = new Map();
  const paquetes = new Map();
  const rechazadas = [];
  const alias = [];
  const origenes = {};
  let clavesAnidadas = 0;

  for (const [clave, valor] of Object.entries(datos.packages)) {
    if (!Array.isArray(valor) || typeof valor[0] !== "string") {
      rechazadas.push({
        clave,
        motivo: "La entrada no es un arreglo con identidad textual en la posición 0.",
      });
      continue;
    }
    const identidad = valor[0];
    const partes = separarNombreVersion(identidad);
    if (!partes) {
      rechazadas.push({ clave, motivo: `Identidad sin formato "nombre@version": ${identidad}` });
      continue;
    }
    const { nombre, version } = partes;
    if (!NOMBRE_VALIDO.test(nombre)) {
      rechazadas.push({ clave, motivo: `Nombre de paquete no válido: ${nombre}` });
      continue;
    }
    if (!VERSION_VALIDA.test(version)) {
      rechazadas.push({ clave, motivo: `Versión no semver: ${version} (paquete ${nombre})` });
      continue;
    }

    const purl = construirPurl(nombre, version);
    if (!purlValida(purl)) {
      rechazadas.push({ clave, motivo: `Package URL no válida: ${purl}` });
      continue;
    }

    const origen = clasificarOrigen(valor[1]);
    origenes[origen] = (origenes[origen] ?? 0) + 1;

    let registro = purls.get(purl);
    if (!registro) {
      registro = { purl, nombre, version, claves: [], origenes: [] };
      purls.set(purl, registro);
    }
    registro.claves.push(clave);
    if (!registro.origenes.includes(origen)) registro.origenes.push(origen);

    if (!paquetes.has(nombre)) paquetes.set(nombre, new Set());
    paquetes.get(nombre).add(version);

    if (clave !== nombre) {
      if (clave.includes("/")) {
        clavesAnidadas += 1;
      } else {
        alias.push({ clave, nombreReal: nombre, version, purl });
      }
    }
  }

  const workspaces =
    datos.workspaces && typeof datos.workspaces === "object" ? Object.keys(datos.workspaces) : [];

  const duplicados = [...purls.values()].filter((p) => p.claves.length > 1).length;

  return {
    archivo,
    lockfileVersion,
    configVersion: Number.isInteger(datos.configVersion) ? datos.configVersion : null,
    entradas: Object.keys(datos.packages).length,
    purls,
    paquetes,
    rechazadas,
    alias,
    clavesAnidadas,
    origenes,
    workspaces,
    estadisticas: {
      entradas: Object.keys(datos.packages).length,
      purlsUnicos: purls.size,
      duplicados,
      rechazadas: rechazadas.length,
      alias: alias.length,
      clavesAnidadas,
      paquetesUnicos: paquetes.size,
    },
  };
}
