import { expect, test } from "../fixtures/prueba";
import { recolectarErroresDeConsola, visitar } from "../helpers/navegacion";

const TITULO_EMERGENCIA = "Deslizamiento en la vía a La Cascada";

test.describe("Carga de la pantalla de inicio", () => {
  test("la primera visita muestra la portada especial sin errores de consola", async ({
    page,
    guardia,
  }) => {
    const errores = recolectarErroresDeConsola(page);

    await visitar(page, "/");

    // El h1 de la portada es solo para lectores de pantalla (sr-only).
    await expect(page.getByRole("heading", { level: 1, name: "AlertaVereda" })).toBeAttached();
    const acciones = page.getByRole("navigation", { name: "Acciones principales" });
    await expect(acciones).toBeVisible();
    await expect(acciones.getByRole("link", { name: /Reportar/ })).toBeVisible();
    await expect(acciones.getByRole("link", { name: /Ver reportes/ })).toBeVisible();

    // La portada es estática: no consulta Supabase (comprobado, 0 peticiones).
    expect(guardia.violaciones(), "la portada no debe pedir dominios no permitidos").toEqual([]);
    expect(errores, `Errores de consola:\n${errores.join("\n")}`).toEqual([]);
  });

  test("tras activar la navegación, el inicio habitual muestra los datos ficticios", async ({
    page,
    guardia,
  }) => {
    const errores = recolectarErroresDeConsola(page);

    await visitar(page, "/");
    await page
      .getByRole("navigation", { name: "Acciones principales" })
      .getByRole("link", { name: /Ver reportes/ })
      .click();
    await expect(page).toHaveURL(/\/reportes$/);

    await page.getByRole("link", { name: "Inicio", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);

    await expect(page.getByRole("heading", { level: 1, name: /Bienvenido a/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Emergencias activas" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Últimos reportes" })).toBeVisible();
    await expect(page.getByText(TITULO_EMERGENCIA, { exact: true }).first()).toBeVisible();

    expect(
      guardia.peticionesSupabase(),
      "el cliente debe consultar la URL ficticia de Supabase",
    ).toBeGreaterThan(0);
    expect(errores, `Errores de consola:\n${errores.join("\n")}`).toEqual([]);
  });
});
