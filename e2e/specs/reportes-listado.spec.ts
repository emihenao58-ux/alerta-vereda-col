import { TITULOS_PUBLICOS, TITULO_NO_PUBLICO } from "../fixtures/datos";
import { expect, test } from "../fixtures/prueba";
import { visitar } from "../helpers/navegacion";

test.describe("Consulta de reportes", () => {
  test("la página de categorías ofrece las cuatro categorías", async ({ page }) => {
    await visitar(page, "/reportes");

    await expect(
      page.getByRole("heading", { level: 1, name: "Reportes de la comunidad" }),
    ).toBeVisible();

    const categorias = page.getByRole("navigation", { name: "Categorías de reportes" });
    await expect(categorias.getByRole("link", { name: "Emergencias" })).toBeVisible();
    await expect(categorias.getByRole("link", { name: "Vías" })).toBeVisible();
    await expect(categorias.getByRole("link", { name: "Servicios" })).toBeVisible();
    await expect(categorias.getByRole("link", { name: "Avisos" })).toBeVisible();
  });

  test("el listado muestra solo las publicaciones públicas", async ({ page }) => {
    await visitar(page, "/reportes");

    await page.getByRole("link", { name: /Ver todos los reportes/ }).click();
    await expect(page).toHaveURL(/\/reportes\/todos/);
    await expect(page.getByRole("heading", { level: 1, name: "Todos los reportes" })).toBeVisible();

    for (const titulo of TITULOS_PUBLICOS) {
      await expect(page.getByText(titulo, { exact: true }).first()).toBeVisible();
    }

    // La publicación con estado "rechazado" no debe aparecer en la vista pública.
    await expect(page.getByText(TITULO_NO_PUBLICO, { exact: true })).toHaveCount(0);
  });
});
