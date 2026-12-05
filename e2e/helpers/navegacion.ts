import { expect, type Page } from "@playwright/test";

/**
 * Espera a que el splash de arranque desaparezca. La aplicación exige un
 * mínimo de 1,5 s, así que aquí se espera al estado real y no a un tiempo fijo.
 */
export async function esperarFinDelArranque(page: Page): Promise<void> {
  await expect(page.locator(".app-startup-splash")).toHaveCount(0, { timeout: 20_000 });
}

/** Abre una ruta y espera a que termine el arranque visual. */
export async function visitar(page: Page, ruta: string): Promise<void> {
  await page.goto(ruta, { waitUntil: "domcontentloaded" });
  await esperarFinDelArranque(page);
}

/**
 * Recoge errores de consola y excepciones no capturadas de la página.
 * Debe llamarse antes de navegar.
 */
export function recolectarErroresDeConsola(page: Page): string[] {
  const errores: string[] = [];
  page.on("console", (mensaje) => {
    if (mensaje.type() === "error") errores.push(`console: ${mensaje.text()}`);
  });
  page.on("pageerror", (error) => {
    errores.push(`pageerror: ${error.message}`);
  });
  return errores;
}
