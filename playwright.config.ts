import { defineConfig, devices } from "@playwright/test";

/**
 * Puerto fijo de la aplicación bajo pruebas. No se reutiliza el 8080 del
 * entorno de Lovable para evitar colisiones con un servidor en marcha.
 */
const PUERTO_APP = 4317;
/** Puerto del sumidero local que simula Supabase en el navegador y delata SSR. */
const PUERTO_SUMIDERO = 4318;

const URL_APP = `http://127.0.0.1:${PUERTO_APP}`;
const URL_SUMIDERO = `http://127.0.0.1:${PUERTO_SUMIDERO}`;

/**
 * Variables ficticias. Se inyectan en el proceso del servidor de desarrollo
 * para que prevalezcan sobre el archivo .env versionado (que apunta al
 * proyecto real). Vite da prioridad al entorno del proceso, y Bun no
 * sobrescribe variables ya definidas.
 */
const ENTORNO_FICTICIO = {
  VITE_SUPABASE_URL: URL_SUMIDERO,
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_pruebas_e2e_0000000000000000",
  VITE_SUPABASE_PROJECT_ID: "proyecto-ficticio-e2e",
  SUPABASE_URL: URL_SUMIDERO,
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_pruebas_e2e_0000000000000000",
  SUPABASE_PROJECT_ID: "proyecto-ficticio-e2e",
  SUPABASE_SERVICE_ROLE_KEY: "clave-de-servicio-ficticia-e2e",
} as const;

export const PUERTOS_E2E = { app: PUERTO_APP, sumidero: PUERTO_SUMIDERO } as const;

/**
 * Resoluciones adicionales que solo ejecutan la prueba de diseño adaptable.
 * Las cinco primeras son las solicitadas; las cuatro últimas corresponden a los
 * puntos de quiebre CSS con más reglas en la aplicación (640, 720, 760 y 800 px).
 */
const RESOLUCIONES_SOLO_DISENO = [
  { name: "diseno-360x640", width: 360, height: 640 },
  { name: "diseno-430x932", width: 430, height: 932 },
  { name: "diseno-768x1024", width: 768, height: 1024 },
  { name: "diseno-1024x768", width: 1024, height: 768 },
  { name: "diseno-1920x1080", width: 1920, height: 1080 },
  { name: "diseno-640x900", width: 640, height: 900 },
  { name: "diseno-720x900", width: 720, height: 900 },
  { name: "diseno-760x900", width: 760, height: 900 },
  { name: "diseno-800x900", width: 800, height: 900 },
] as const;

export default defineConfig({
  testDir: "./e2e/specs",
  outputDir: "./test-results",
  fullyParallel: true,
  // Tres workers en CI. Decisión basada en medición real en el runner
  // (Etapa 3.3d): 3 workers bajaron la suite de 372 s a 145-177 s (mediana
  // 156 s) en cuatro ejecuciones verdes, con carga máxima de 7,9 sobre 4
  // núcleos; 4 workers no ganaron tiempo y saturaron el runner (carga 9,4).
  // Fuera de CI se mantiene el valor por defecto de Playwright.
  ...(process.env["CI"] ? { workers: 3 } : {}),
  retries: process.env["CI"] ? 1 : 0,
  // Un fallo que solo pasa tras reintento no debe aprobar la ejecución.
  failOnFlakyTests: Boolean(process.env["CI"]),
  forbidOnly: Boolean(process.env["CI"]),
  timeout: 45_000,
  expect: { timeout: 7_000 },
  globalTimeout: 15 * 60_000,
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report", open: "never", onlyFailures: true }],
    ["junit", { outputFile: "test-results/junit.xml" }],
  ],
  use: {
    baseURL: URL_APP,
    locale: "es-CO",
    timezoneId: "America/Bogota",
    // Un service worker podría interceptar antes que nuestras rutas.
    serviceWorkers: "block",
    // Conserva la traza del intento que falló, también el original antes de
    // cualquier reintento, tanto en local como en CI.
    trace: "retain-on-failure",
    video: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  // Tres resoluciones ejecutan la suite COMPLETA. Las demás resoluciones solo
  // ejecutan la prueba de diseño adaptable (`diseno-adaptable.spec.ts`), para
  // ampliar la cobertura sin multiplicar todas las pruebas: el archivo es el
  // mismo y no se duplica código.
  projects: [
    {
      name: "escritorio",
      use: {
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 1,
        isMobile: false,
        hasTouch: false,
      },
    },
    {
      name: "celular",
      use: {
        ...devices["Pixel 7"],
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: "celular-compacto",
      use: {
        viewport: { width: 320, height: 568 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      },
    },
    // Resoluciones adicionales de solo diseño: las cinco pedidas y los anchos
    // de los puntos de quiebre CSS reales de la aplicación (640, 720, 760 y
    // 800 px, medidos en src/styles.css, src/routes/avisos.css y servicios.css).
    ...RESOLUCIONES_SOLO_DISENO.map(({ name, width, height }) => ({
      name,
      testMatch: /diseno-adaptable\.spec\.ts/,
      use: {
        viewport: { width, height },
        deviceScaleFactor: 1,
        isMobile: width < 768,
        hasTouch: width < 768,
      },
    })),
  ],
  webServer: [
    {
      // Sumidero local: recibe lo que no pasa por el navegador (SSR).
      command: "node e2e/sumidero/sumidero.mjs",
      url: `${URL_SUMIDERO}/__salud`,
      reuseExistingServer: false,
      timeout: 30_000,
      stdout: "pipe",
      stderr: "pipe",
      gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
      env: {
        ...ENTORNO_FICTICIO,
        SUMIDERO_REGISTRO: "e2e/.salida/sumidero.ndjson",
        SUMIDERO_PUERTO: String(PUERTO_SUMIDERO),
      },
    },
    {
      // Servidor de desarrollo con puerto estricto: si el 4317 está ocupado,
      // Vite falla y Playwright detiene la ejecución en lugar de usar un
      // servidor ajeno que podría tener las variables reales.
      command: `bun run dev --port ${PUERTO_APP} --strictPort --host 127.0.0.1`,
      url: URL_APP,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: "pipe",
      stderr: "pipe",
      gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
      env: { ...ENTORNO_FICTICIO },
    },
  ],
});
