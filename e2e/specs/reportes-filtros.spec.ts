import { expect, test } from "../fixtures/prueba";
import { visitar } from "../helpers/navegacion";

const TITULO_EMERGENCIA = "Deslizamiento en la vía a La Cascada";
const TITULO_VIA = "Hundimiento en el camino real hacia La Cascada";
const TITULO_AVISO = "Jornada de vacunación canina y felina";

test.describe("Búsqueda y filtros del listado", () => {
  test.beforeEach(async ({ page }) => {
    await visitar(page, "/reportes/todos");
    await expect(page.getByRole("heading", { level: 1, name: "Todos los reportes" })).toBeVisible();
    await expect(page.getByText(TITULO_EMERGENCIA, { exact: true }).first()).toBeVisible();
  });

  test("la búsqueda acota los resultados y el estado vacío es explícito", async ({ page }) => {
    const busqueda = page.getByPlaceholder("Buscar por título o descripción…").first();
    const botonBuscar = page.getByRole("button", { name: "Buscar", exact: true }).first();

    // La búsqueda se aplica al enviar el formulario, no al escribir.
    await busqueda.fill("deslizamiento");
    await botonBuscar.click();
    await expect(page.getByText(TITULO_EMERGENCIA, { exact: true }).first()).toBeVisible();
    await expect(page.getByText(TITULO_VIA, { exact: true })).toHaveCount(0);
    await expect(page.getByText(TITULO_AVISO, { exact: true })).toHaveCount(0);

    await busqueda.fill("zzz sin coincidencias");
    await botonBuscar.click();
    await expect(
      page.getByText("No encontramos reportes públicos con estos criterios."),
    ).toBeVisible();
  });

  test("el filtro por fechas respeta el rango y avisa de un rango inválido", async ({ page }) => {
    await page.getByLabel("Fecha desde").fill("2026-01-01");
    await page.getByLabel("Fecha hasta").fill("2026-01-31");

    await expect(page.getByText(TITULO_VIA, { exact: true }).first()).toBeVisible();
    await expect(page.getByText(TITULO_EMERGENCIA, { exact: true })).toHaveCount(0);
    await expect(page.getByText(TITULO_AVISO, { exact: true })).toHaveCount(0);

    await page.getByLabel("Fecha desde").fill("2026-03-10");
    await page.getByLabel("Fecha hasta").fill("2026-03-01");

    await expect(
      page.getByText("La fecha inicial no puede ser posterior a la fecha final."),
    ).toBeVisible();
    await expect(
      page.getByText("Corrige el rango de fechas para consultar los reportes."),
    ).toBeVisible();
  });
});
