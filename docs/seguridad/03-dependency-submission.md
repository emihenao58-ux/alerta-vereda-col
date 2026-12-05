# Dependency Submission API: decisión y diseño

## Problema

GitHub no lee `bun.lock`: el grafo de dependencias solo ve los 74 paquetes declarados en `package.json`. La auditoría del 5 de diciembre de 2026 encontró 12 paquetes vulnerables, de los cuales **10 son transitivos** —incluidos los tres avisos críticos (`cross-spawn`, `seroval` 1.5.6 y `shell-quote`)—. Esos 10 paquetes no pueden generar alerta de Dependabot porque GitHub no los conoce.

## Decisión

Se adopta un **snapshot mínimo** generado por un script propio en Bun (`scripts/seguridad/generar-snapshot.mjs`), que envía todas las dependencias resueltas (directas y transitivas) con su package URL, sin relaciones ni ámbitos. El envío real queda fuera de esta etapa.

Motivos:

- El inventario completo es lo que aporta valor: las alertas se generan por paquete y versión, no por relación.
- Reconstruir relaciones fielmente exige reimplementar la resolución de rangos de Bun. En el lockfile actual hay 938 aristas declaradas, de las cuales **40 rangos encajan con más de una versión instalada** y 1 no encaja con ninguna: etiquetarlas como verificadas sería presentar una aproximación como un hecho.
- Un script de ~40 líneas se revisa y se audita mejor que una acción de terceros ejecutándose con `contents: write`.

## Qué genera el script

- Lee `bun.lock` con `Bun.JSONC.parse` (el archivo tiene comentarios y comas finales: no es JSON estricto).
- Acepta `lockfileVersion` 1, 2 y 3; rechaza cualquier otra.
- Construye package URLs npm válidas, codificando el `@` del scope (`pkg:npm/%40tanstack/react-router@1.168.0`).
- Deduplica por identidad exacta (nombre + versión), conservando las distintas versiones de un mismo paquete.
- Detecta alias (`h3-v2` → `h3@2.0.1-rc.20`), claves anidadas, orígenes no estándar (URL, git, file, link, workspace) y entradas no interpretables, que **abortan la generación** salvo autorización expresa.

Inventario del `bun.lock` actual (5 de diciembre de 2026):

| Métrica | Valor |
| --- | --- |
| Entradas en `packages` | 565 |
| Package URLs únicas | 550 |
| Duplicados exactos (misma identidad en varias claves) | 15 |
| Alias | 1 |
| Claves anidadas | 57 |
| Orígenes por URL (espejo privado) | 9 |
| Entradas no interpretables | 0 |

## Uso local

```bash
bun scripts/seguridad/generar-snapshot.mjs --salida /tmp/snapshot.json
```

El resumen indica entradas, purls, duplicados, orígenes no estándar, `sha256` del archivo y el resultado de la validación estructural. **El script no contiene código de envío.**

## Workflow privilegiado de envío (propuesta, NO activado)

Archivo previsto: `.github/workflows/dependencias.yml`. No se crea en esta etapa para que no pueda activarse por accidente al fusionar.

```yaml
name: Dependencias
on:
  push:
    branches: [main]
    paths: ['bun.lock', 'package.json', '.github/workflows/dependencias.yml']
  workflow_dispatch:

permissions: {}

jobs:
  snapshot:
    runs-on: ubuntu-24.04
    timeout-minutes: 5
    permissions:
      contents: write          # único permiso, solo en este job
    steps:
      - uses: actions/checkout@<SHA de v7.0.1>
        with:
          persist-credentials: false
      - uses: oven-sh/setup-bun@<SHA de v2.2.0>
        with:
          bun-version: 1.4.5
      - name: Generar y validar el snapshot (solo lectura)
        run: bun scripts/seguridad/generar-snapshot.mjs --salida "$RUNNER_TEMP/snapshot.json"
      - name: Enviar el snapshot
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        run: |
          test "$(git rev-parse HEAD)" = "$GITHUB_SHA"
          curl --fail-with-body -sS -X POST \
            -H "Authorization: Bearer $GITHUB_TOKEN" \
            -H "Accept: application/vnd.github+json" \
            -H "X-GitHub-Api-Version: 2026-03-10" \
            --data @"$RUNNER_TEMP/snapshot.json" \
            "$GITHUB_API_URL/repos/$GITHUB_REPOSITORY/dependency-graph/snapshots"
```

Controles que incorpora:

| Riesgo | Control |
| --- | --- |
| Token con escritura en PRs o forks | Solo se dispara en `push` a `main` y en ejecuciones manuales |
| Credenciales persistentes en git | `persist-credentials: false` |
| Código de dependencias con permisos de escritura | No hay `bun install`; solo se ejecutan dos scripts propios y `curl` |
| Snapshot generado sobre otro commit | `test "$(git rev-parse HEAD)" = "$GITHUB_SHA"` antes del envío |
| Snapshot publicado desde una rama distinta de `main` | El workflow solo se define para `push` a `main`; en `workflow_dispatch` debe comprobar `github.ref` y que el SHA coincide con `origin/main` |
| Ejecuciones obsoletas | `job.correlator` fijo + la regla de GitHub de ignorar snapshots más antiguos que el último del mismo correlator; `concurrency` con `cancel-in-progress: false` |
| Secretos en el snapshot | Validación estructural que rechaza tokens, JWT y claves de Supabase |
| Scope de permisos | `permissions: {}` global y `contents: write` únicamente en el job |
| Snapshot incompleto publicado como si fuera completo | El generador rechaza entradas no interpretables y `--permitir-rechazadas` se rechaza en CI (código 2) |

## Cómo retirar o sustituir un snapshot

- **Sustituir**: ejecutar de nuevo el envío con el mismo `correlator`. Según la documentación de GitHub, conserva solo el último snapshot y los paquetes que ya no aparecen cierran sus alertas como corregidos. El efecto exacto sobre alertas ya descartadas no está verificado en este repositorio.
- **Retirar por completo**: no existe un endpoint de borrado. Enviar un snapshot con `manifests: {}` es la única vía candidata, pero **no está demostrado que borre todo el inventario**: podría limitarse a sustituir el manifiesto `bun.lock` y dejar intactas las entradas que GitHub deduce de `package.json`. La Etapa 4.5d debe medirlo (SBOM antes y después, alertas antes y después) antes de declararlo procedimiento de reversión.
- **Desactivar la integración**: borrar el workflow **no elimina** lo ya enviado; el último snapshot permanece hasta que se sustituya. Un orden prudente es: dejar de enviar, medir el estado, aplicar el procedimiento de sustitución y solo entonces borrar el workflow.

Cualquier reversión debe ser verificable: se compara el SBOM (`GET /repos/{owner}/{repo}/dependency-graph/sbom`), el recuento de paquetes por ecosistema y el estado de las alertas antes y después, y se registra el resultado en el informe de la etapa correspondiente.

## Riesgos residuales

- Pueden aparecer alertas duplicadas de `vite` y `zod`, que ya son visibles por `package.json`. Se medirá el recuento antes y después en la Etapa 4.5d.
- Las alertas nuevas de dependencias transitivas **no** generarán PR de seguridad automático mientras Bun no esté soportado en ese canal.
- Si GitHub incorpora la lectura nativa de `bun.lock`, el envío manual pasa a ser redundante y debe retirarse con el procedimiento anterior.

## Límites del método evaluado

El snapshot mínimo (un PURL por paquete, sin relaciones) es una limitación del método evaluado —interpretar `bun.lock` sin reimplementar el solucionador de Bun—, no un defecto del formato de la Dependency Submission API, que admite relaciones cuando el detector puede reconstruirlas de forma fiel. En el lockfile actual, 40 rangos encajan con más de una versión instalada y 1 no encaja con ninguna, de modo que un árbol de relaciones sería una aproximación presentada como hecho. Otras alternativas (por ejemplo, un detector que resuelva el grafo completo) no se han evaluado.
