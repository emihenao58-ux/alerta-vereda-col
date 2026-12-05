import { expect, test } from "../fixtures/prueba";
import { visitar } from "../helpers/navegacion";

test.describe("Navegación principal", () => {
  test("los enlaces del encabezado llevan a cada sección", async ({ page }) => {
    // La portada especial (primera visita a "/") no incluye el encabezado con la
    // navegación principal; cualquier otra ruta sí lo muestra.
    await visitar(page, "/reportes");

    const navegacion = page.getByRole("navigation", { name: "Navegación principal" });
    await expect(navegacion).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 1, name: "Reportes de la comunidad" }),
    ).toBeVisible();

    await navegacion.getByRole("link", { name: "Veredas", exact: true }).click();
    await expect(page).toHaveURL(/\/mi-vereda$/);
    await expect(page.getByRole("heading", { level: 1, name: "Mi Vereda" })).toBeVisible();

    await navegacion.getByRole("link", { name: "Mapa", exact: true }).click();
    await expect(page).toHaveURL(/\/mapa$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Estamos preparando este lugar" }),
    ).toBeVisible();

    await navegacion.getByRole("link", { name: "Inicio", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { level: 1, name: /Bienvenido a/ })).toBeVisible();
  });
});
