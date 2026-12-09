#!/usr/bin/env node
/**
 * Prueba de integración del laboratorio por la API local.
 *
 * A diferencia de las pruebas pgTAP (que ejecutan SQL directamente), esta
 * comprobación pasa por el camino real: PostgREST con un token de GoTrue. Sirve
 * para demostrar que las políticas RLS se aplican también cuando la petición
 * entra por HTTP, y no solo en la sesión de psql.
 *
 * Usa exclusivamente datos ficticios:
 *   - dos usuarios con correo @ejemplo.invalid, creados y borrados en cada
 *     ejecución;
 *   - filas de prueba en public.lab_notas, borradas al terminar.
 *
 * Nunca imprime claves ni tokens: solo los nombres de los pasos y su resultado.
 *
 * Uso: node scripts/backend-qa/pruebas-api.mjs
 * Requiere el laboratorio en marcha y la CLI de Supabase en PATH.
 *
 * Con `--control-negativo` se añade, al final y después de la limpieza, una
 * comprobación que falla a propósito. Sirve para demostrar que la suite
 * devuelve código 1 cuando algo falla. En uso normal esa rama no se ejecuta,
 * así que no queda ningún defecto en el código ni en la base.
 */

import { spawnSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = resolve(fileURLToPath(import.meta.url), "..");
const LAB = resolve(AQUI, "lab");
const RED = "alertavereda-lab-qa-net";

/** Tiempo máximo de cada petición HTTP, en milisegundos. */
const TIEMPO_MAXIMO = 15_000;

/**
 * Ejecuta la CLI de Supabase con el entorno mínimo y devuelve su salida.
 * @param {string[]} args
 * @returns {{ok: boolean, stdout: string, stderr: string}}
 */
function supabase(args) {
  const r = spawnSync("supabase", ["--workdir", LAB, ...args], {
    encoding: "utf8",
    timeout: 120_000,
  });
  return { ok: r.status === 0, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

/**
 * Firma un JWT local con el secreto del laboratorio.
 *
 * Las claves anónima y de servicio de una instalación local son JWT firmados
 * con ese secreto; se generan aquí en lugar de leerlas de `supabase status`,
 * que en este laboratorio no reconoce los contenedores porque calcula otra
 * referencia. El secreto y el resultado no se imprimen nunca.
 *
 * @param {string} secreto
 * @param {string} emisor
 * @param {string} rol
 * @returns {string}
 */
export function firmarJwt(secreto, emisor, rol) {
  const cabecera = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const ahora = Math.floor(Date.now() / 1000);
  const cuerpo = Buffer.from(
    JSON.stringify({
      iss: emisor,
      ref: "alertavereda-lab-qa",
      role: rol,
      iat: ahora,
      exp: ahora + 3600,
    }),
  ).toString("base64url");
  const firma = createHmac("sha256", secreto).update(`${cabecera}.${cuerpo}`).digest("base64url");
  return `${cabecera}.${cuerpo}.${firma}`;
}

/**
 * Interpreta el resultado de la verificación de limpieza.
 *
 * Distingue tres situaciones y solo la primera es satisfactoria:
 *
 *   - `limpia`: las dos consultas respondieron bien y no queda nada;
 *   - `residuos`: alguna respondió bien y quedan filas o usuarios;
 *   - `no-verificable`: alguna falló o devolvió algo que no se entiende.
 *
 * Una consulta fallida nunca cuenta como cero: antes se hacía así y un error
 * del punto de administración de GoTrue se leía como «no quedan usuarios».
 *
 * @param {{estado: number, cuerpo: unknown}|null} filas
 * @param {{estado: number, cuerpo: unknown}|null} usuarios
 * @returns {{estado: "limpia"|"residuos"|"no-verificable", detalle: string}}
 */
export function evaluarLimpieza(filas, usuarios) {
  const fallida = (r) => !r || typeof r.estado !== "number" || r.estado < 200 || r.estado > 299;
  if (fallida(filas)) {
    return {
      estado: "no-verificable",
      detalle: `consulta de filas fallida (HTTP ${filas?.estado ?? "?"})`,
    };
  }
  if (!Array.isArray(filas.cuerpo)) {
    return { estado: "no-verificable", detalle: "la consulta de filas no devolvió una lista" };
  }
  if (fallida(usuarios)) {
    return {
      estado: "no-verificable",
      detalle: `consulta de usuarios fallida (HTTP ${usuarios?.estado ?? "?"})`,
    };
  }
  if (!Array.isArray(usuarios.cuerpo?.users)) {
    return { estado: "no-verificable", detalle: "la consulta de usuarios no devolvió una lista" };
  }
  const filasRestantes = filas.cuerpo.length;
  const usuariosRestantes = usuarios.cuerpo.users.filter((u) =>
    String(u?.email ?? "").endsWith("@ejemplo.invalid"),
  ).length;
  if (filasRestantes === 0 && usuariosRestantes === 0) {
    return { estado: "limpia", detalle: "0 filas, 0 usuarios" };
  }
  return { estado: "residuos", detalle: `${filasRestantes} filas, ${usuariosRestantes} usuarios` };
}

/**
 * Localiza el contenedor de autenticación del laboratorio.
 * @returns {string|null}
 */
function contenedorAuth() {
  const r = spawnSync("docker", ["ps", "--filter", `network=${RED}`, "--format", "{{.Names}}"], {
    encoding: "utf8",
  });
  const nombre = (r.stdout ?? "").split("\n").find((n) => n.startsWith("supabase_auth_"));
  return nombre ?? null;
}

/**
 * Obtiene el secreto JWT y el emisor del contenedor de autenticación.
 * @param {string} contenedor
 * @returns {{secreto: string, emisor: string}}
 */
function leerSecreto(contenedor) {
  const r = spawnSync(
    "docker",
    ["inspect", contenedor, "--format", "{{range .Config.Env}}{{println .}}{{end}}"],
    {
      encoding: "utf8",
    },
  );
  const variables = Object.fromEntries(
    (r.stdout ?? "")
      .split("\n")
      .filter((l) => l.includes("="))
      .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
  );
  return {
    secreto: variables.GOTRUE_JWT_SECRET ?? "",
    emisor: variables.GOTRUE_JWT_ISSUER ?? "supabase-demo",
  };
}

/**
 * Lee el puerto de la API desde la configuración del laboratorio.
 * @returns {number}
 */
function puertoApi() {
  try {
    const config = readFileSync(resolve(LAB, "supabase", "config.toml"), "utf8");
    const bloque = config.split(/^\[api\]$/m)[1] ?? "";
    const m = bloque.split(/^\[/m)[0].match(/^\s*port\s*=\s*(\d+)/m);
    return m ? Number(m[1]) : 54331;
  } catch {
    return 54331;
  }
}

/** Cabeceras de PostgREST para una identidad concreta. */
export function cabeceras(apiKey, token) {
  const h = {
    apikey: apiKey,
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

/**
 * Resume una respuesta HTTP para las comprobaciones.
 * @param {Response} respuesta
 * @param {unknown} cuerpo
 */
export function resumen(respuesta, cuerpo) {
  return { estado: respuesta.status, cuerpo };
}

async function pedir(url, opciones) {
  const respuesta = await fetch(url, { ...opciones, signal: AbortSignal.timeout(TIEMPO_MAXIMO) });
  const texto = await respuesta.text();
  let cuerpo = texto;
  try {
    cuerpo = texto ? JSON.parse(texto) : null;
  } catch {
    /* se conserva el texto */
  }
  return resumen(respuesta, cuerpo);
}

const pasos = [];
function anotar(nombre, ok, detalle = "") {
  pasos.push({ nombre, ok, detalle });
  console.log(`${ok ? "OK  " : "FALLO"} ${nombre}${detalle ? `: ${detalle}` : ""}`);
}

/** Crea un usuario ficticio y devuelve su token y su identificador. */
async function crearUsuario(base, apiKey, etiqueta) {
  const correo = `qa-${etiqueta}-${Date.now()}@ejemplo.invalid`;
  const clave = `Ficticia-${randomUUID().slice(0, 8)}`;
  const r = await pedir(`${base}/auth/v1/signup`, {
    method: "POST",
    headers: cabeceras(apiKey),
    body: JSON.stringify({ email: correo, password: clave }),
  });
  const token = r.cuerpo?.access_token ?? "";
  const id = r.cuerpo?.user?.id ?? "";
  return { correo, token, id, estado: r.estado };
}

async function principal() {
  const contenedor = contenedorAuth();
  if (!contenedor) {
    console.error("[api] el laboratorio no está en marcha; ejecute antes «arrancar»");
    return 1;
  }
  const { secreto, emisor } = leerSecreto(contenedor);
  if (!secreto) {
    console.error("[api] no se pudo leer el secreto JWT del laboratorio");
    return 1;
  }
  const base = `http://127.0.0.1:${puertoApi()}`;
  const anonKey = firmarJwt(secreto, emisor, "anon");
  const serviceKey = firmarJwt(secreto, emisor, "service_role");
  const tabla = `${base}/rest/v1/lab_notas`;

  const a = await crearUsuario(base, anonKey, "a");
  const b = await crearUsuario(base, anonKey, "b");
  anotar("se crean dos usuarios ficticios", Boolean(a.token && b.token && a.id && b.id));
  if (!a.token || !b.token) return 1;

  try {
    // 1. Cada usuario inserta su propia fila ---------------------------------
    const insA = await pedir(tabla, {
      method: "POST",
      headers: { ...cabeceras(anonKey, a.token), Prefer: "return=representation" },
      body: JSON.stringify({ propietario: a.id, titulo: "Nota de A por API" }),
    });
    anotar("A inserta una fila propia", insA.estado === 201, `HTTP ${insA.estado}`);

    const insB = await pedir(tabla, {
      method: "POST",
      headers: { ...cabeceras(anonKey, b.token), Prefer: "return=representation" },
      body: JSON.stringify({ propietario: b.id, titulo: "Nota de B por API" }),
    });
    anotar("B inserta una fila propia", insB.estado === 201, `HTTP ${insB.estado}`);

    // 2. A no puede insertar a nombre de B -----------------------------------
    const insAjeno = await pedir(tabla, {
      method: "POST",
      headers: { ...cabeceras(anonKey, a.token), Prefer: "return=representation" },
      body: JSON.stringify({ propietario: b.id, titulo: "Intruso por API" }),
    });
    anotar("A no puede insertar a nombre de B", insAjeno.estado >= 400, `HTTP ${insAjeno.estado}`);

    // 3. A solo ve lo suyo ----------------------------------------------------
    const lecA = await pedir(`${tabla}?select=titulo,propietario`, {
      headers: cabeceras(anonKey, a.token),
    });
    const filasA = Array.isArray(lecA.cuerpo) ? lecA.cuerpo : [];
    const soloPropias = filasA.length > 0 && filasA.every((f) => f.propietario === a.id);
    anotar(
      "A solo ve sus propias filas",
      lecA.estado === 200 && soloPropias,
      `${filasA.length} filas`,
    );

    const lecB = await pedir(`${tabla}?select=titulo,propietario`, {
      headers: cabeceras(anonKey, b.token),
    });
    const filasB = Array.isArray(lecB.cuerpo) ? lecB.cuerpo : [];
    anotar(
      "B solo ve sus propias filas",
      lecB.estado === 200 && filasB.length > 0 && filasB.every((f) => f.propietario === b.id),
      `${filasB.length} filas`,
    );

    // 4. A no puede modificar ni borrar la fila de B -------------------------
    const actAjeno = await pedir(`${tabla}?propietario=eq.${b.id}`, {
      method: "PATCH",
      headers: { ...cabeceras(anonKey, a.token), Prefer: "return=representation" },
      body: JSON.stringify({ cuerpo: "intento sobre B por API" }),
    });
    anotar(
      "A no puede actualizar la fila de B",
      actAjeno.estado === 200 && Array.isArray(actAjeno.cuerpo) && actAjeno.cuerpo.length === 0,
      `HTTP ${actAjeno.estado}, ${Array.isArray(actAjeno.cuerpo) ? actAjeno.cuerpo.length : "?"} filas`,
    );

    const delAjeno = await pedir(`${tabla}?propietario=eq.${b.id}`, {
      method: "DELETE",
      headers: { ...cabeceras(anonKey, a.token), Prefer: "return=representation" },
    });
    anotar(
      "A no puede borrar la fila de B",
      delAjeno.estado === 200 && Array.isArray(delAjeno.cuerpo) && delAjeno.cuerpo.length === 0,
      `HTTP ${delAjeno.estado}`,
    );

    // 5. A no puede ceder su fila a B ----------------------------------------
    const cesion = await pedir(`${tabla}?propietario=eq.${a.id}`, {
      method: "PATCH",
      headers: { ...cabeceras(anonKey, a.token), Prefer: "return=representation" },
      body: JSON.stringify({ propietario: b.id }),
    });
    anotar(
      "A no puede cambiar la propiedad de su fila",
      cesion.estado >= 400,
      `HTTP ${cesion.estado}`,
    );

    // 6. El usuario anónimo no accede ----------------------------------------
    const anon = await pedir(`${tabla}?select=titulo`, { headers: cabeceras(anonKey) });
    anotar("anon no puede leer la tabla", anon.estado >= 400, `HTTP ${anon.estado}`);

    const anonIns = await pedir(tabla, {
      method: "POST",
      headers: cabeceras(anonKey),
      body: JSON.stringify({ propietario: a.id, titulo: "Anónimo por API" }),
    });
    anotar("anon no puede insertar", anonIns.estado >= 400, `HTTP ${anonIns.estado}`);

    // 7. A sigue pudiendo operar sobre lo suyo --------------------------------
    const actPropia = await pedir(`${tabla}?propietario=eq.${a.id}`, {
      method: "PATCH",
      headers: { ...cabeceras(anonKey, a.token), Prefer: "return=representation" },
      body: JSON.stringify({ cuerpo: "editado por A por API" }),
    });
    anotar(
      "A actualiza su propia fila",
      actPropia.estado === 200 && Array.isArray(actPropia.cuerpo) && actPropia.cuerpo.length === 1,
      `HTTP ${actPropia.estado}`,
    );
  } finally {
    // Limpieza: filas y usuarios ficticios.
    for (const u of [a, b]) {
      if (!u.token) continue;
      await pedir(`${tabla}?propietario=eq.${u.id}`, {
        method: "DELETE",
        headers: cabeceras(anonKey, u.token),
      });
    }
    // El punto de administración de GoTrue exige el JWT de servicio en la
    // cabecera Authorization, no solo en apikey. Antes se enviaba únicamente
    // apikey y el borrado fallaba en silencio: los usuarios se acumulaban.
    if (serviceKey) {
      for (const u of [a, b]) {
        if (!u.id) continue;
        await pedir(`${base}/auth/v1/admin/users/${u.id}`, {
          method: "DELETE",
          headers: cabeceras(serviceKey, serviceKey),
        });
      }
    }

    // La limpieza se comprueba, no se supone. Con `--simular-fallo-admin` la
    // consulta de verificación usa una clave inválida a propósito: sirve para
    // demostrar que un fallo administrativo no se lee como éxito. El borrado
    // de los usuarios sigue usando la clave buena, así que no deja residuos.
    const claveConsulta = process.argv.includes("--simular-fallo-admin")
      ? firmarJwt("clave-que-no-corresponde", `${base}/auth/v1`, "service_role")
      : serviceKey;
    const restoFilas = claveConsulta
      ? await pedir(
          `${tabla}?select=propietario&propietario=in.(${[a.id, b.id].filter(Boolean).join(",")})`,
          {
            headers: cabeceras(serviceKey, serviceKey),
          },
        )
      : null;
    const restoUsuarios = claveConsulta
      ? await pedir(`${base}/auth/v1/admin/users?per_page=200`, {
          headers: cabeceras(claveConsulta, claveConsulta),
        })
      : null;

    const limpieza = evaluarLimpieza(restoFilas, restoUsuarios);
    anotar(
      "se eliminan las filas y los usuarios ficticios",
      limpieza.estado === "limpia",
      limpieza.detalle,
    );
  }

  if (process.argv.includes("--control-negativo")) {
    anotar(
      "control negativo: comprobación que falla a propósito",
      false,
      "inyectada por --control-negativo",
    );
  }

  const fallidos = pasos.filter((p) => !p.ok);
  console.log(`\n[api] ${pasos.length - fallidos.length}/${pasos.length} comprobaciones correctas`);
  if (fallidos.length) {
    console.error(`[api] fallaron: ${fallidos.map((p) => p.nombre).join("; ")}`);
    return 1;
  }
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  principal()
    .then((codigo) => process.exit(codigo))
    .catch((error) => {
      console.error(`[api] error: ${error.message}`);
      process.exit(2);
    });
}
