# Dependabot y Bun

## Estado de soporte (verificado el 5 de diciembre de 2026)

| Capacidad | Estado | Fuente |
| --- | --- | --- |
| Actualizaciones de versión con `package-ecosystem: "bun"` | Soportadas | Tabla oficial de ecosistemas; anuncio del 13 de febrero de 2025 |
| Actualizaciones de seguridad con Bun | **No soportadas** | Misma tabla (columna de seguridad en «Not supported»); el anuncio indica que se añadirán «en el futuro» |
| Requisito de versión | Bun ≥ 1.1.39 con `bun.lock` textual | Tabla oficial |
| Lectura de `bun.lock` por el grafo de dependencias | **No** | La tabla de ecosistemas del grafo no incluye Bun; el SBOM del repositorio solo muestra los 74 paquetes de `package.json` |
| `dependency-type` dentro de `groups` | No soportado para bun | Referencia oficial de opciones (solo bundler, composer, mix, maven, npm y pip) |

## Qué configura `.github/dependabot.yml`

- Ecosistema `bun`, directorio raíz, **mensual** (día 1 de cada mes), 06:00 América/Bogota.
- Máximo 3 PR abiertos para dependencias y 2 para acciones.
- Grupos lógicos de **versión** únicamente: `tanstack`, `supabase`, `herramientas-calidad`, `acciones-ci`.
- `ignore` de `version-update:semver-major` para todas las dependencias: ninguna versión mayor se actualiza automáticamente.
- Ecosistema `github-actions` para mantener actualizados los SHA fijados en los workflows.
- Sin `auto-merge`: la fusión siempre es manual y pasa por `calidad`, `e2e` y el entorno `Preview`.

Los grupos de **seguridad** siguen desactivados en la configuración del repositorio: los grupos definidos aquí son de versión (`applies-to: version-updates`) y no los activan.

## Acciones fijadas por SHA

El ecosistema `github-actions` mantiene las acciones fijadas por SHA completo: cuando publica una versión nueva, Dependabot propone el nuevo SHA y actualiza el comentario de versión (`# v7.0.1`). El comportamiento correcto depende de que el SHA actual esté asociado a una etiqueta; entre noviembre de 2025 y marzo de 2026 se documentó un fallo que podía proponer el último commit de la rama en lugar de la versión publicada (`dependabot-core` #13466, cerrado como resuelto con la PR #14349). Como medida de control, cada PR de acciones se revisa manualmente antes de fusionarlo, igual que el resto.

## Limitación principal: actualizaciones de seguridad

El 5 de diciembre de 2026 el intento de actualización de seguridad de Zod falló con `misconfigured_tooling`: Dependabot intentó usar el actualizador `npm_and_yarn` sobre un repositorio con `bun.lock` y sin `package-lock.json`.

Añadir `package-ecosystem: "bun"` **no corrige** ese fallo: la documentación indica que `dependabot.yml` no interviene en las actualizaciones de seguridad, que se generan a partir del grafo de dependencias. Mientras GitHub no soporte Bun en ese canal, es previsible que el error se repita para cualquier alerta. Por eso:

- Las actualizaciones de seguridad se mantienen activadas provisionalmente (decisión aprobada en la Etapa 4.5b), con la expectativa de que fallen y de que funcionen automáticamente cuando GitHub publique soporte.
- La detección real de dependencias vulnerables la aporta `bun audit` en el job `seguridad`.
- La remediación es manual: `bun audit fix` (dentro de rangos) o una actualización dirigida, siempre mediante PR.

## Pruebas que solo pueden hacerse después de integrar el archivo en `main`

1. Que GitHub acepte la configuración sin avisos de validación.
2. Que el primer PR de versión actualice **`bun.lock` y `package.json`** de forma coherente y que `calidad` pase con `bun install --frozen-lockfile` sin cambios.
3. Que los grupos agrupen como se espera y que ninguna versión mayor entre en un PR automático.
4. Que el ecosistema `github-actions` proponga actualizaciones de los SHA fijados.
5. Que el fallo de actualizaciones de seguridad se mantenga (o desaparezca, si GitHub ya lo soporta) y registrar la evidencia.

## Riesgos conocidos

- El `bun.lock` del repositorio es `lockfileVersion` 1. Las notas de `dependabot-core` mencionan soporte de Bun 1.4 y de las versiones 2 y 3 del lockfile; la versión 1 no aparece mencionada de forma explícita. El primer PR real lo confirmará.
- En 2026 varios usuarios reportaron PRs de Dependabot que actualizaban `package.json` pero no `bun.lock`. La comprobación del punto 2 lo detectaría de inmediato.
- Dependabot necesita que `bun.lock` esté sincronizado con `package.json`; el paso «Verificar que el lockfile y package.json no cambiaron» de `ci.yml` ya falla si se desincroniza.
