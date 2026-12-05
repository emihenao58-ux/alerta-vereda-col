import { PUBLICACIONES_FICTICIAS } from "../fixtures/datos";
import { expect, test } from "../fixtures/prueba";
import { filtrarCartelera } from "../fixtures/supabase-mock";

/**
 * El simulador debe aplicar de verdad los parámetros: si devolviera siempre
 * la misma lista, un fallo real de búsqueda o filtrado pasaría desapercibido.
 */
test.describe("Simulador de Supabase", () => {
  test("aplica búsqueda, categoría, vereda, exclusión de nivel y paginación", () => {
    expect(filtrarCartelera(PUBLICACIONES_FICTICIAS, { p_busqueda: "deslizamiento" })).toHaveLength(
      1,
    );
    expect(filtrarCartelera(PUBLICACIONES_FICTICIAS, { p_busqueda: "vía" })).toHaveLength(1);
    expect(filtrarCartelera(PUBLICACIONES_FICTICIAS, { p_categoria: "via" })).toHaveLength(1);
    expect(
      filtrarCartelera(PUBLICACIONES_FICTICIAS, { p_vereda_id: "vereda-el-portento" }),
    ).toHaveLength(1);

    const conNivelNormal = filtrarCartelera(PUBLICACIONES_FICTICIAS, {});
    const sinNivelNormal = filtrarCartelera(PUBLICACIONES_FICTICIAS, {
      p_excluir_nivel_normal: true,
    });
    expect(conNivelNormal).toHaveLength(4);
    expect(sinNivelNormal).toHaveLength(2);

    const primeraPagina = filtrarCartelera(PUBLICACIONES_FICTICIAS, { p_limit: 2 });
    const segundaPagina = filtrarCartelera(PUBLICACIONES_FICTICIAS, { p_limit: 2, p_offset: 2 });
    expect(primeraPagina).toHaveLength(2);
    expect(segundaPagina).toHaveLength(2);
    expect(primeraPagina[0]?.publicacion_id).not.toBe(segundaPagina[0]?.publicacion_id);
  });

  test("una ruta desconocida devuelve 404 explícito, nunca una respuesta genérica", async ({
    page,
    guardia,
  }) => {
    await page.goto("/reportes");

    const respuesta = await page.evaluate(async () => {
      const r = await fetch("http://127.0.0.1:4318/rest/v1/ruta-inexistente", {
        headers: { apikey: "sb_publishable_pruebas_e2e" },
      });
      return { estado: r.status, cuerpo: (await r.json()) as { code?: string; message?: string } };
    });

    expect(respuesta.estado).toBe(404);
    expect(respuesta.cuerpo.code).toBe("PGRST202");
    expect(guardia.violaciones(), "la ruta desconocida se atiende en el simulador").toEqual([]);
  });
});
