import { expect, test } from "../fixtures/prueba";
import { esperarFinDelArranque, recolectarErroresDeConsola } from "../helpers/navegacion";
import {
  NOMBRE_SOLICITUD_FICTICIA,
  NOMBRE_VEREDA_FICTICIA,
  sembrarSesion,
  TITULO_REPORTE_FICTICIO,
} from "../fixtures/sesion-ficticia";

const RUTA_SUPERADMIN = "/admin/jac-superadmin";
const RUTA_GESTION = "/admin/gestion";

test.describe("Panel del Superadmin con datos ficticios", () => {
  test("un superadmin con sesión ve la supervisión y sus datos", async ({ page, guardia }) => {
    const errores = recolectarErroresDeConsola(page);
    await sembrarSesion(page, "superadmin");

    await page.goto(RUTA_SUPERADMIN, { waitUntil: "domcontentloaded" });
    await esperarFinDelArranque(page);

    await expect(page.getByRole("heading", { name: "Bienvenido, superadmin" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Supervisión del sistema" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Solicitudes pendientes" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Administradores de vereda" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Auditoría administrativa" })).toBeVisible();

    // Los datos ficticios llegan hasta la pantalla, no solo la estructura.
    await expect(page.getByText(NOMBRE_SOLICITUD_FICTICIA).first()).toBeVisible();
    await expect(page.getByText(NOMBRE_VEREDA_FICTICIA).first()).toBeVisible();

    expect(errores, `Errores de consola:\n${errores.join("\n")}`).toEqual([]);
    expect(guardia.violaciones(), "no debe haber peticiones fuera del entorno ficticio").toEqual(
      [],
    );
  });

  test("sin sesión el panel no se abre y pide iniciar sesión", async ({ page }) => {
    await page.goto(RUTA_SUPERADMIN, { waitUntil: "domcontentloaded" });
    await esperarFinDelArranque(page);

    await expect(
      page.getByRole("heading", { level: 1, name: "Inicia sesión para continuar" }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Supervisión del sistema" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Iniciar sesión" })).toBeVisible();
  });

  test("una cuenta con solicitud pendiente no entra al panel del superadmin", async ({ page }) => {
    await sembrarSesion(page, "pendiente");

    await page.goto(RUTA_SUPERADMIN, { waitUntil: "domcontentloaded" });
    await esperarFinDelArranque(page);

    await expect(page.getByRole("heading", { name: "Solicitud en revisión" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Supervisión del sistema" })).toHaveCount(0);
  });

  test("un administrador de vereda no entra al panel del superadmin", async ({ page }) => {
    await sembrarSesion(page, "admin_vereda");

    await page.goto(RUTA_SUPERADMIN, { waitUntil: "domcontentloaded" });
    await esperarFinDelArranque(page);

    await expect(
      page.getByRole("heading", { name: "Este espacio no corresponde a tu cuenta" }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Supervisión del sistema" })).toHaveCount(0);
  });

  test("un superadmin ve el Centro de Gestión vigente y sus datos", async ({ page, guardia }) => {
    const errores = recolectarErroresDeConsola(page);
    await sembrarSesion(page, "superadmin");

    await page.goto(RUTA_GESTION, { waitUntil: "domcontentloaded" });
    await esperarFinDelArranque(page);

    await expect(page.getByRole("heading", { level: 1, name: "Centro de Gestión" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Resumen del territorio" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Reportes recientes" })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Actividad administrativa reciente" }),
    ).toBeVisible();
    await expect(page.getByText(TITULO_REPORTE_FICTICIO).first()).toBeVisible();

    expect(errores, `Errores de consola:\n${errores.join("\n")}`).toEqual([]);
    expect(guardia.violaciones(), "no debe haber peticiones fuera del entorno ficticio").toEqual(
      [],
    );
  });

  test("una cuenta pendiente no entra al Centro de Gestión", async ({ page }) => {
    await sembrarSesion(page, "pendiente");

    await page.goto(RUTA_GESTION, { waitUntil: "domcontentloaded" });
    await esperarFinDelArranque(page);

    await expect(page.getByRole("heading", { name: "Solicitud en revisión" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Centro de Gestión" })).toHaveCount(0);
  });
});
