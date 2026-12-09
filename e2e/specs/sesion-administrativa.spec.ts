import { expect, test } from "../fixtures/prueba";
import { esperarFinDelArranque, recolectarErroresDeConsola } from "../helpers/navegacion";
import {
  CLAVE_SESION,
  CONTRASENA_FICTICIA,
  CORREO_FICTICIO,
  simularSupabaseConSesion,
  TITULO_REPORTE_FICTICIO,
} from "../fixtures/sesion-ficticia";

test.describe("Sesión administrativa simulada", () => {
  test("el inicio de sesión abre el panel y la sesión se conserva al recargar y navegar", async ({
    page,
    guardia,
  }) => {
    const errores = recolectarErroresDeConsola(page);
    const simulador = await simularSupabaseConSesion(page, "superadmin");

    // 1. Acceso sin sesión: el espacio protegido pide iniciar sesión.
    await page.goto("/admin/jac-superadmin", { waitUntil: "domcontentloaded" });
    await esperarFinDelArranque(page);
    await expect(
      page.getByRole("heading", { level: 1, name: "Inicia sesión para continuar" }),
    ).toBeVisible();

    // 2. Inicio de sesión real por el formulario, con credenciales ficticias.
    await page.goto("/auth?mode=entrar", { waitUntil: "domcontentloaded" });
    await esperarFinDelArranque(page);
    await page.locator("#admin-auth-email").fill(CORREO_FICTICIO);
    await page.locator("#admin-auth-password").fill(CONTRASENA_FICTICIA);
    await page.getByRole("button", { name: "Iniciar sesión", exact: true }).click();

    // El superadmin entra al Centro de Gestión.
    await expect(page).toHaveURL(/\/admin\/gestion$/, { timeout: 30_000 });

    // 2b. La sesión no salió de la nada: hubo una petición de inicio de sesión
    //     con las credenciales ficticias declaradas y el simulador la concedió.
    expect(simulador.peticiones, "debe haberse pedido el token de acceso").toContain(
      "POST /auth/v1/token",
    );
    expect(simulador.inicioSesion, "debe registrarse exactamente un intento").toHaveLength(1);
    expect(simulador.inicioSesion[0]).toEqual({ correo: CORREO_FICTICIO, concedida: true });

    // 2c. El Centro de Gestión vigente (/admin/gestion) se abre con su contenido.
    await esperarFinDelArranque(page);
    await expect(page.getByRole("heading", { level: 1, name: "Centro de Gestión" })).toBeVisible();
    await expect(page.getByText(TITULO_REPORTE_FICTICIO).first()).toBeVisible();

    // 3. La sesión quedó persistida en el almacenamiento del navegador, con el
    //    mismo token que devolvió el Supabase ficticio.
    const guardada = await page.evaluate(
      (clave) => window.localStorage.getItem(clave),
      CLAVE_SESION,
    );
    expect(guardada, "la sesión debe quedar persistida").toBeTruthy();
    const sesion = JSON.parse(guardada ?? "{}") as { access_token?: string };
    expect(sesion.access_token, "la sesión persistida debe traer un token").toBeTruthy();

    // 4. Recarga completa: la sesión sobrevive y el espacio protegido sigue abierto.
    await page.goto("/admin/jac-superadmin", { waitUntil: "domcontentloaded" });
    await esperarFinDelArranque(page);
    await expect(
      page.getByRole("heading", { level: 1, name: "Inicia sesión para continuar" }),
    ).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Bienvenido, superadmin" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Supervisión del sistema" })).toBeVisible();

    // 5. La ruta independiente de Administradores conserva la sesión activa.
    await page.getByRole("link", { name: "Administradores", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/administradores$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Administradores de vereda", exact: true }),
    ).toBeVisible();
    const tabAdministradores = page.getByRole("tab", { name: "Administradores", exact: true });
    await expect(tabAdministradores).toBeVisible();
    await expect(tabAdministradores).toHaveAttribute("aria-selected", "true");
    await expect(
      page.getByRole("heading", { level: 1, name: "Inicia sesión para continuar" }),
    ).toHaveCount(0);
    const sesionTrasNavegacion = await page.evaluate(
      (clave) => window.localStorage.getItem(clave),
      CLAVE_SESION,
    );
    const sesionNavegacion = JSON.parse(sesionTrasNavegacion ?? "{}") as {
      access_token?: string;
    };
    expect(sesionNavegacion.access_token).toBe(sesion.access_token);
    expect(simulador.inicioSesion, "navegar no debe solicitar otro inicio de sesión").toHaveLength(
      1,
    );

    expect(errores, `Errores de consola:\n${errores.join("\n")}`).toEqual([]);
    expect(guardia.violaciones(), "no debe haber peticiones fuera del entorno ficticio").toEqual(
      [],
    );
  });

  test("un inicio de sesión con credenciales incorrectas no abre el panel", async ({ page }) => {
    const simulador = await simularSupabaseConSesion(page, "superadmin");

    await page.goto("/auth?mode=entrar", { waitUntil: "domcontentloaded" });
    await esperarFinDelArranque(page);
    await page.locator("#admin-auth-email").fill(CORREO_FICTICIO);
    await page.locator("#admin-auth-password").fill("ClaveIncorrectaDePruebas");
    await page.getByRole("button", { name: "Iniciar sesión", exact: true }).click();

    // El simulador recibe el intento y lo rechaza: no entrega sesión a ciegas.
    await expect
      .poll(() => simulador.inicioSesion.length, {
        message: "el intento de inicio de sesión debe llegar al Supabase ficticio",
      })
      .toBe(1);
    expect(simulador.inicioSesion[0]).toEqual({
      correo: CORREO_FICTICIO,
      concedida: false,
    });

    // Sin sesión: se permanece en el formulario y el panel sigue cerrado.
    await expect(page).toHaveURL(/\/auth/);
    const guardada = await page.evaluate(
      (clave) => window.localStorage.getItem(clave),
      CLAVE_SESION,
    );
    expect(guardada, "no debe quedar una sesión persistida").toBeNull();

    await page.goto("/admin/jac-superadmin", { waitUntil: "domcontentloaded" });
    await esperarFinDelArranque(page);
    await expect(
      page.getByRole("heading", { level: 1, name: "Inicia sesión para continuar" }),
    ).toBeVisible();
  });
});
