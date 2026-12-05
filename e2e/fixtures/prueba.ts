import { test as base, expect } from "@playwright/test";

import {
  instalarGuardia,
  peticionesInesperadasEnSumidero,
  type RegistroGuardia,
} from "./guardia-red";

type Fixtures = {
  /**
   * Guardia de red automática: se instala en todas las pruebas, sin que cada
   * una tenga que recordarlo, y al terminar falla si hubo peticiones fuera
   * del dominio permitido o si el sumidero recibió algo que no pasó por el
   * navegador.
   */
  guardia: RegistroGuardia;
};

export const test = base.extend<Fixtures>({
  guardia: [
    async ({ context, page }, use) => {
      const guardia = await instalarGuardia(context, page);
      await use(guardia);
      guardia.cerrar();

      const problemas: string[] = [];
      const violaciones = guardia.violaciones();
      if (violaciones.length > 0) {
        problemas.push(
          `Peticiones no autorizadas (${violaciones.length}):\n${violaciones
            .map((v) => `  - [${v.tipo}] ${v.metodo} ${v.url}`)
            .join("\n")}`,
        );
      }

      const inesperadas = peticionesInesperadasEnSumidero();
      if (inesperadas.length > 0) {
        problemas.push(
          `El sumidero recibió ${inesperadas.length} petición(es) que no pasaron por el navegador ` +
            `(posible fuga del servidor de render):\n${inesperadas
              .map((l) => `  - ${l.metodo} ${l.url} (${l.momento})`)
              .join("\n")}`,
        );
      }

      if (problemas.length > 0) {
        throw new Error(`Fallo de aislamiento de Supabase:\n\n${problemas.join("\n\n")}`);
      }
    },
    { auto: true },
  ],
});

export { expect };
