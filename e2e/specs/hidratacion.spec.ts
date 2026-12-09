import { expect, test } from "../fixtures/prueba";
import { esperarFinDelArranque, recolectarErroresDeConsola } from "../helpers/navegacion";

/**
 * Errores que delatan un fallo de hidratación: React los emite como error de
 * consola cuando el árbol del cliente no coincide con el HTML del servidor.
 */
const PATRON_HIDRATACION =
  /hidrat|hydrat|did not match|text content does not match|Minified React error #(418|423|425)/i;

test.describe("Hidratación tras el render del servidor", () => {
  test("el servidor entrega el contenido y el cliente lo hidrata sin errores ni pérdida de interactividad", async ({
    page,
    guardia,
  }) => {
    const errores = recolectarErroresDeConsola(page);

    const respuesta = await page.goto("/reportes", { waitUntil: "domcontentloaded" });
    expect(respuesta, "la navegación debe devolver una respuesta del servidor").not.toBeNull();

    // 1. El HTML que sale del servidor ya contiene el contenido de la página:
    //    si el render fuera solo del cliente, este texto no estaría aquí.
    const htmlDelServidor = await respuesta!.text();
    expect(htmlDelServidor, "el servidor debe renderizar el título de la página").toContain(
      "Reportes de la comunidad",
    );

    await esperarFinDelArranque(page);
    await expect(
      page.getByRole("heading", { level: 1, name: "Reportes de la comunidad" }),
    ).toBeVisible();

    // 2. Comportamiento funcional posterior a la hidratación: la navegación del
    //    cliente cambia de ruta sin recargar el documento.
    //    La marca vive en el objeto `window` y el contador de navegaciones en
    //    `performance`: si el documento se recargara, la marca desaparecería y
    //    el contador pasaría a 2.
    await page.evaluate(() => {
      (window as unknown as Record<string, unknown>)["__marcaSinRecarga"] = "viva";
    });
    const navegaciones = () =>
      page.evaluate(() => window.performance.getEntriesByType("navigation").length);
    expect(await navegaciones(), "debe haber una única carga del documento").toBe(1);

    const navegacion = page.getByRole("navigation", { name: "Navegación principal" });
    await navegacion.getByRole("link", { name: "Veredas", exact: true }).click();
    await expect(page).toHaveURL(/\/mi-vereda$/);
    await expect(page.getByRole("heading", { level: 1, name: "Mi Vereda" })).toBeVisible();

    expect(
      await page.evaluate(
        () => (window as unknown as Record<string, unknown>)["__marcaSinRecarga"] ?? null,
      ),
      "la navegación del cliente no debe recargar el documento",
    ).toBe("viva");
    expect(
      await navegaciones(),
      "el documento no debe volver a cargarse durante la navegación del cliente",
    ).toBe(1);

    // 3. Estado local tras la hidratación: el selector de tema actualiza el
    //    documento, lo que exige que el encabezado esté montado e interactivo.
    const html = page.locator("html");
    await expect(html).not.toHaveClass(/\bdark\b/);
    await page.getByRole("button", { name: "Modo noche" }).click();
    await expect(html).toHaveClass(/\bdark\b/);

    // 4. Ningún error de hidratación y ninguna excepción sin capturar.
    const hidratacion = errores.filter((error) => PATRON_HIDRATACION.test(error));
    expect(
      hidratacion,
      `Errores de hidratación detectados:\n${hidratacion.join("\n")}\n\nErrores completos:\n${errores.join("\n")}`,
    ).toEqual([]);
    expect(
      errores.filter((error) => error.startsWith("pageerror:")),
      `Excepciones sin capturar:\n${errores.join("\n")}`,
    ).toEqual([]);

    expect(guardia.violaciones(), "no debe haber peticiones fuera del entorno ficticio").toEqual(
      [],
    );
  });
});
