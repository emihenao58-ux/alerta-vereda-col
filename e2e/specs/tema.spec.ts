import { expect, test } from "../fixtures/prueba";
import { visitar } from "../helpers/navegacion";

test.describe("Modo día y modo noche", () => {
  test("el selector cambia el tema y la preferencia persiste", async ({ page }) => {
    await visitar(page, "/");

    const html = page.locator("html");
    await expect(html).not.toHaveClass(/\bdark\b/);

    await page.getByRole("button", { name: "Modo noche" }).click();
    await expect(html).toHaveClass(/\bdark\b/);

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator(".app-startup-splash")).toHaveCount(0, { timeout: 20_000 });
    await expect(html).toHaveClass(/\bdark\b/);

    await page.getByRole("button", { name: "Modo día" }).click();
    await expect(html).not.toHaveClass(/\bdark\b/);
  });
});
