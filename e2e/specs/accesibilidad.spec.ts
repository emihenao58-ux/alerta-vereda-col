import { readFileSync } from "node:fs";

import AxeBuilder from "@axe-core/playwright";

import { expect, test } from "../fixtures/prueba";
import {
  compararConBaseline,
  type ArchivoBaseline,
  type EntradaBaseline,
  type Hallazgo,
} from "../helpers/accesibilidad";
import { visitar } from "../helpers/navegacion";

const RUTAS = ["/", "/reportes", "/reportes/todos"] as const;

const BASELINE: EntradaBaseline[] = (
  JSON.parse(readFileSync("e2e/fixtures/accesibilidad-baseline.json", "utf8")) as ArchivoBaseline
).violaciones;

test.describe("Accesibilidad básica", () => {
  for (const ruta of RUTAS) {
    test(`sin violaciones de accesibilidad nuevas en ${ruta}`, async ({ page }, testInfo) => {
      await visitar(page, ruta);

      const analisis = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();

      const hallazgos: Hallazgo[] = analisis.violations.flatMap((violacion) =>
        violacion.nodes.map((nodo) => ({
          regla: violacion.id,
          gravedad: violacion.impact ?? "desconocida",
          selector: nodo.target.join(" "),
          descripcion: violacion.help,
          fragmento: (nodo.html ?? "").slice(0, 240),
        })),
      );

      const { nuevas, resueltas } = compararConBaseline(hallazgos, ruta, BASELINE);

      await testInfo.attach(`accesibilidad${ruta.replaceAll("/", "-")}.json`, {
        body: JSON.stringify({ ruta, hallazgos, nuevas, resueltas }, null, 2),
        contentType: "application/json",
      });

      expect(
        nuevas,
        `Violaciones nuevas (no cubiertas por la línea base):\n${nuevas
          .map((h) => `- ${h.regla} [${h.gravedad}] ${h.selector}: ${h.descripcion}`)
          .join("\n")}`,
      ).toEqual([]);

      // Una mejora no hace fallar la prueba, pero deja constancia en el
      // informe para que la deuda técnica registrada se pueda ir reduciendo.
      if (resueltas.length > 0) {
        await testInfo.attach(`accesibilidad-resueltas${ruta.replaceAll("/", "-")}.txt`, {
          body: `Hallazgos de la línea base que ya no aparecen en ${ruta}:\n${resueltas
            .map((r) => `- ${r.regla} ${r.selector}`)
            .join("\n")}\n`,
          contentType: "text/plain",
        });
      }
    });
  }
});

/**
 * La línea base no debe servir para tapar problemas: estas comprobaciones
 * verifican que un elemento nuevo, otra ruta o un cambio de regla se detectan.
 */
test.describe("Línea base de accesibilidad", () => {
  const entrada: EntradaBaseline = {
    regla: "color-contrast",
    selector: ".chip",
    gravedad: "serious",
    rutas: ["/reportes/todos"],
    cantidad: 1,
    motivo: "de prueba",
  };

  const hallazgo = (selector: string, regla = "color-contrast"): Hallazgo => ({
    regla,
    selector,
    gravedad: "serious",
    descripcion: "de prueba",
    fragmento: "<div/>",
  });

  test("un elemento nuevo con la misma regla y clase se detecta como violación nueva", async ({}, testInfo) => {
    // Comprobación sin navegador: basta con ejecutarla en una resolución.
    test.skip(testInfo.project.name !== "escritorio", "Prueba pura: se ejecuta una sola vez.");

    const { nuevas } = compararConBaseline(
      [hallazgo(".chip"), hallazgo(".chip")],
      "/reportes/todos",
      [entrada],
    );
    expect(nuevas).toHaveLength(1);
    expect(nuevas[0]?.selector).toBe(".chip");
  });

  test("la misma violación en otra ruta no queda cubierta por la línea base", async ({}, testInfo) => {
    test.skip(testInfo.project.name !== "escritorio", "Prueba pura: se ejecuta una sola vez.");

    const { nuevas } = compararConBaseline([hallazgo(".chip")], "/", [entrada]);
    expect(nuevas).toHaveLength(1);
  });

  test("un cambio de regla sobre el mismo selector se detecta", async ({}, testInfo) => {
    test.skip(testInfo.project.name !== "escritorio", "Prueba pura: se ejecuta una sola vez.");

    const { nuevas } = compararConBaseline(
      [hallazgo(".chip", "label-content-name-mismatch")],
      "/reportes/todos",
      [entrada],
    );
    expect(nuevas).toHaveLength(1);
  });

  test("un hallazgo corregido se informa como resuelto, sin fallar", async ({}, testInfo) => {
    test.skip(testInfo.project.name !== "escritorio", "Prueba pura: se ejecuta una sola vez.");

    const { nuevas, resueltas } = compararConBaseline([], "/reportes/todos", [entrada]);
    expect(nuevas).toEqual([]);
    expect(resueltas).toHaveLength(1);
  });
});
