import { expect, test } from "../fixtures/prueba";
import {
  CODIGO_CIERRE_BLOQUEADO,
  consumirPrimeraEsperada,
  leerSumidero,
} from "../fixtures/guardia-red";
import { visitar } from "../helpers/navegacion";

test.describe("Aislamiento de Supabase", () => {
  test("las variables ficticias prevalecen: ningún tráfico sale hacia *.supabase.co", async ({
    page,
    guardia,
  }) => {
    await visitar(page, "/reportes");
    await visitar(page, "/reportes/todos");
    await visitar(page, "/mi-vereda");

    const haciaSupabaseReal = guardia
      .violaciones()
      .concat(guardia.violacionesEsperadas())
      .filter((v) => /supabase\.(co|in|net)/.test(v.url));
    expect(
      haciaSupabaseReal,
      "si el .env real prevaleciera, el cliente pediría el proyecto real y la guardia lo registraría",
    ).toEqual([]);
    expect(guardia.peticionesSupabase(), "todo el tráfico va al Supabase ficticio").toBeGreaterThan(
      0,
    );
  });

  test("una expectativa declarada no puede enmascarar otras violaciones", async ({}, testInfo) => {
    // Comprobación sin navegador: basta con ejecutarla en una resolución.
    test.skip(testInfo.project.name !== "escritorio", "Prueba pura: se ejecuta una sola vez.");

    const esperadas: (RegExp | string)[] = ["dominio-a.invalid"];

    expect(consumirPrimeraEsperada(esperadas, "https://dominio-a.invalid/uno.json")).toBe(true);
    // La misma expectativa no cubre una segunda petición a la misma URL.
    expect(consumirPrimeraEsperada(esperadas, "https://dominio-a.invalid/otra.json")).toBe(false);
    // Ni una petición a otro dominio.
    expect(consumirPrimeraEsperada(esperadas, "https://dominio-b.invalid/x.json")).toBe(false);
    expect(esperadas).toEqual([]);

    const conExpresion = [/\/realtime\/v1\//];
    expect(
      consumirPrimeraEsperada(conExpresion, "wss://127.0.0.1:4318/realtime/v1/websocket"),
    ).toBe(true);
    expect(conExpresion).toHaveLength(0);
  });

  test("las vistas públicas solo hablan con el Supabase ficticio", async ({ page, guardia }) => {
    await visitar(page, "/");
    await expect(page.getByRole("navigation", { name: "Acciones principales" })).toBeVisible();

    await visitar(page, "/reportes/todos");
    await expect(page.getByRole("heading", { level: 1, name: "Todos los reportes" })).toBeVisible();

    expect(guardia.violaciones(), "no debe haber peticiones fuera del dominio permitido").toEqual(
      [],
    );
    expect(
      guardia.peticionesSupabase(),
      "todas las consultas deben ir a la URL ficticia de Supabase",
    ).toBeGreaterThan(0);
  });

  test("una petición HTTP externa inesperada se aborta y se registra", async ({
    page,
    guardia,
  }) => {
    await visitar(page, "/");

    guardia.esperarViolacion("dominio-ficticio.invalid");
    const resultado = await page.evaluate(async () => {
      try {
        await fetch("https://dominio-ficticio.invalid/datos.json");
        return "resuelto";
      } catch {
        return "bloqueado";
      }
    });

    expect(resultado).toBe("bloqueado");
    expect(
      guardia
        .violacionesEsperadas()
        .filter((v) => v.tipo === "http" && v.url.includes("dominio-ficticio.invalid")),
    ).toHaveLength(1);
  });

  test("un WebSocket inesperado se bloquea y se registra", async ({ page, guardia }) => {
    await visitar(page, "/");

    guardia.esperarViolacion("ws://127.0.0.1:4399");
    const cierre = await page.evaluate(async () => {
      const socket = new WebSocket("ws://127.0.0.1:4399/ficticio");
      return await new Promise<number | null>((resolver) => {
        socket.onclose = (evento) => resolver(evento.code);
        socket.onerror = () => resolver(null);
        setTimeout(() => resolver(null), 5_000);
      });
    });

    expect(cierre, "el WebSocket debe cerrarse sin llegar al servidor").toBe(
      CODIGO_CIERRE_BLOQUEADO,
    );
    await expect
      .poll(
        () =>
          guardia
            .violacionesEsperadas()
            .filter((v) => v.tipo === "websocket" && v.url.includes("ws://127.0.0.1:4399")).length,
        { message: "el WebSocket bloqueado debe quedar registrado" },
      )
      .toBe(1);
  });

  test("el sumidero detecta una petición que no pasó por el navegador", async ({ request }) => {
    const respuesta = await request.post("http://127.0.0.1:4318/rest/v1/tabla-inexistente", {
      headers: { "x-prueba-controlada": "1" },
    });

    expect(respuesta.status()).toBe(599);

    const registradas = leerSumidero().filter(
      (linea) => linea.controlada && linea.url.includes("tabla-inexistente"),
    );
    expect(registradas.length).toBeGreaterThanOrEqual(1);
  });
});
