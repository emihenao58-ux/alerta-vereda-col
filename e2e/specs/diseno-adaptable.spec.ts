import { expect, test } from "../fixtures/prueba";
import { visitar } from "../helpers/navegacion";

const RUTAS = ["/", "/reportes", "/reportes/todos", "/mi-vereda", "/mapa"] as const;

test.describe("Diseño adaptable", () => {
  for (const ruta of RUTAS) {
    test(`sin desbordamiento horizontal en ${ruta}`, async ({ page }) => {
      await visitar(page, ruta);

      const medidas = await page.evaluate(() => ({
        documento: document.documentElement.scrollWidth,
        ventana: window.innerWidth,
      }));

      expect(
        medidas.documento,
        `El documento mide ${medidas.documento}px y la ventana ${medidas.ventana}px en ${ruta}`,
      ).toBeLessThanOrEqual(medidas.ventana + 1);
    });
  }
});
