# Envío de dependencias a GitHub (Dependency Submission API)

Etapas 4.5d.1 a 4.5d.4. Workflow: `.github/workflows/dependencias.yml`. Generador: `scripts/seguridad/generar-snapshot.mjs`. Verificador: `scripts/seguridad/verificar-snapshot.mjs`.

## Qué hace y qué no

Publica en el grafo de dependencias de GitHub el inventario del `bun.lock`, que GitHub no sabe leer por sí mismo. No sustituye a `bun audit`: la auditoría del job `seguridad` sigue siendo la fuente de verdad para bloquear un PR, y este envío solo alimenta el grafo (Dependabot, dependency review, SBOM).

Desde la Etapa 4.5d.4 hay envío automático cuando un cambio del inventario llega a `main`, además del envío manual y de un respaldo semanal. El primer envío real se hizo en la Etapa 4.5d.3 (HTTP 201, `SUCCESS`, 550 de 550 identidades exactas reconocidas) y las alertas pasaron de 1 a 38, que es precisamente lo que se buscaba: hacer visibles las dependencias que GitHub no veía.

## Dos trabajos con permisos separados

|                         | `generar`                                                                           | `publicar`                              |
| ----------------------- | ----------------------------------------------------------------------------------- | --------------------------------------- |
| Permisos                | `contents: read`                                                                    | `contents: write`                       |
| Checkout                | sí, `persist-credentials: false`                                                    | **no**                                  |
| Ejecuta código del repo | sí: pruebas, generador y verificador                                                | **no**: solo `jq`, `curl` y `sha256sum` |
| Token                   | no se le pasa explícitamente                                                        | `secrets.GITHUB_TOKEN` en dos pasos     |
| Salida                  | artefacto `dependencias-snapshot` (retención 1 día) y la huella como salida del job | una petición POST y el resumen del job  |

El artefacto es el canal de los datos; la huella viaja por otro canal, la salida del job. El job privilegiado no descarga el repositorio, así que no hay código del proyecto en disco.

### Qué concede `contents: write` (y qué no)

El permiso es por ámbito, y el token solo recibe los ámbitos declarados:

- `contents: write` permite escribir el **contenido** del repositorio: commits, ramas y referencias, archivos, etiquetas y releases. Es lo que exige la Dependency Submission API.
- **No** concede `issues: write` ni `pull-requests: write`. Crear o comentar un issue o un PR requiere esos permisos, que aquí no se declaran.
- No existe un alcance «solo snapshots»: el permiso **no** queda restringido técnicamente al endpoint del grafo.

Lo que reduce el riesgo: el token dura lo que dura el job (cinco minutos como máximo), no se persiste en disco, el job no hace checkout y la concurrencia impide dos publicaciones simultáneas. Lo que **no** lo elimina: un cambio malicioso en este workflow se ejecutaría con ese permiso en el siguiente envío manual.

### El token también llega a las acciones

Aunque el workflow no pase la variable `GH_TOKEN` a un paso con `uses:`, una acción puede obtener el token de dos maneras:

- El contexto `github.token` está disponible para cualquier expresión del workflow, y una acción puede declararlo como valor por defecto de un input (por ejemplo `github-token: default: ${{ github.token }}`). No hace falta que el workflow lo pase.
- El runner inyecta además `ACTIONS_RUNTIME_TOKEN` y `ACTIONS_RESULTS_URL` en todos los pasos para las operaciones de artefactos, con independencia de los permisos del `GITHUB_TOKEN`.

Por eso la afirmación correcta no es «la acción no recibe el token», sino «la acción no recibe un token con más ámbitos de los declarados». Con `contents: write`, cualquier acción de este job podría escribir contenido del repositorio.

### Por qué no hace falta `actions: read`

La descarga del artefacto de la **misma** ejecución la hace `actions/download-artifact` con el token de runtime del runner (`ACTIONS_RUNTIME_TOKEN`), no con el `GITHUB_TOKEN`. `actions: read` solo es necesario cuando se descarga desde otra ejecución u otro repositorio, cosa que este workflow no hace. El paso no define `github-token`, y `run-id` y `repository` toman sus valores por defecto (`github.run_id` y `github.repository`), así que la acción queda limitada a la ejecución y el repositorio actuales. La validación de digest de la propia acción se fija explícitamente en `digest-mismatch: error`, sin depender del valor por defecto de versiones futuras, y encima de ella se mantiene la comprobación SHA-256 independiente del workflow.

## Disparadores y sus límites

Hay tres disparadores, y los tres pasan por el mismo control inicial (`GITHUB_REF == refs/heads/main` y evento dentro de la lista autorizada):

| Disparador                                  | Cuándo                                                                                     | Papel                                                |
| ------------------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| `workflow_dispatch`                         | A mano desde `main`                                                                        | Recuperación inmediata tras un fallo o un `ACCEPTED` |
| `push` a `main` con filtro de rutas         | Al fusionar un cambio en `bun.lock`, en este workflow, en el generador o en el verificador | Envío normal                                         |
| `schedule` (`17 4 * * 4`, jueves 04:17 UTC) | Una vez por semana                                                                         | Respaldo                                             |

Detalles y límites:

- **Rutas del `push`.** Son exactamente las entradas del inventario. `package.json` queda fuera a propósito: el generador solo lee `bun.lock` y una prueba dinámica demuestra que un `package.json` distinto junto al mismo lock produce el mismo snapshot byte a byte. GitHub interpreta el manifiesto por su cuenta, así que un cambio aislado ahí no altera lo que se envía.
- **Nunca desde PR, etiquetas, otras ramas ni forks.** No hay `pull_request` ni `pull_request_target`; `push` se limita a `branches: [main]` sin `tags`. Un evento distinto de `workflow_dispatch`, `push` o `schedule` se rechaza antes de cualquier otro paso, y un `GITHUB_REF` que no sea `refs/heads/main` también.
- **El respaldo semanal no coincide** con la auditoría de seguridad (lunes 11:17 UTC). Reutiliza el workflow completo, con los mismos permisos y controles: no hay comparador de SBOM, ni credenciales nuevas, ni pasos adicionales.
- **El respaldo es una oportunidad de recuperación, no una garantía de plazo.** Si un envío falla o `main` avanza sin un cambio de dependencias, el grafo puede quedar desactualizado: la ejecución semanal vuelve a intentar el envío, pero no asegura que el grafo quede actualizado dentro de esa semana, porque esa ejecución también puede fallar o ser superada. La recuperación inmediata es `workflow_dispatch`.
- **No se ha demostrado** cómo trata el grafo de GitHub un commit que no modifica dependencias. Con el filtro de rutas ese commit no genera snapshot. No se presupone que el grafo se herede del commit anterior ni que se vacíe: es un comportamiento no verificado y así queda documentado.
- **Caso concreto que conviene tener presente:** un cambio de `bun.lock` seguido de un commit sin cambios relevantes deja un solo envío en juego. Si `main` avanza antes de que ese envío publique, se rechaza por obsolescencia, y el segundo commit no activa otro envío porque ninguna de sus rutas cambió. El resultado es que el estado de dependencias de ese momento no queda publicado hasta una ejecución manual o hasta el respaldo semanal, que también puede fallar.
- **`workflow_dispatch` conserva sus límites:** solo quien tiene permiso de escritura puede lanzarlo y se puede lanzar desde cualquier rama, y **GitHub ejecuta el archivo de workflow de esa rama**, no el de `main`. La condición `if: github.ref == 'refs/heads/main'` del job `publicar` es una condición del workflow, **no una frontera de seguridad**: una rama que traiga su propia copia modificada del archivo puede no tenerla. La protección real es que escribir en el repositorio ya exige confianza.

## Integridad y procedencia

| Comprobación                                 | Dónde                               | Qué detecta                                                   |
| -------------------------------------------- | ----------------------------------- | ------------------------------------------------------------- |
| Inventario recalculado                       | `generar`, `verificar-snapshot.mjs` | dependencias omitidas, inventadas o con versión cambiada      |
| Huella SHA-256 como **salida del job**       | `generar` → `publicar`              | un snapshot sustituido en el artefacto                        |
| Archivo de huella del artefacto              | `publicar`                          | que el artefacto trae la huella que dice el job de generación |
| `job.id` frente a `run_id`-`run_attempt`     | `publicar`, paso propio             | un reintento parcial o un snapshot de otra ejecución          |
| `sha`, `ref`, `job.id`, `job.html_url`       | `publicar`                          | un snapshot de otro commit, otra rama u otra ejecución        |
| Correlator, detector y manifiesto `bun.lock` | `publicar`                          | un snapshot de otra familia o con otro manifiesto             |
| Solo purls `^pkg:npm/`                       | `publicar`                          | entradas de otro ecosistema o valores raros                   |
| `GET git/ref/heads/main`                     | `publicar`                          | publicar el inventario de un commit que ya no es el head      |

La huella se calcula en `generar`, se publica como salida del job y se contrasta en `publicar` con el archivo descargado. Los dos valores tienen que coincidir: si alguien sustituyera el snapshot dentro del artefacto, la huella no cuadraría; si sustituyera también el archivo de huella, no coincidiría con la salida del job.

### Reintentos, artefactos vencidos y ejecuciones obsoletas

GitHub incrementa `run_attempt` en cualquier reintento, pero **conserva la salida y el artefacto de los jobs que no se reejecutan**. Eso hace que un reintento parcial sea distinto de un reintento completo:

- **Reintento completo** (`Re-run all jobs`): `generar` vuelve a correr, produce un snapshot con `job.id = <run_id>-<run_attempt>` nuevo y sube un artefacto que reemplaza al anterior con `overwrite: true`. Todo cuadra y el envío puede proceder.
- **Reintento parcial** (`Re-run failed jobs` o reintento solo de `publicar`): `run_attempt` sube, pero el snapshot y la salida `huella` siguen siendo los del intento anterior. El job **se rechaza explícitamente** con el paso «Rechazar un reintento parcial»: compara `job.id` con `<run_id>-<run_attempt>` y, si no coinciden, falla con un mensaje que pide iniciar una ejecución completa nueva desde `main`. No se publica un snapshot de otro intento.
- El artefacto se conserva un día. Si venciera antes de la publicación, la descarga falla con `if-no-files-found: error` en la subida o con un error de descarga en el job privilegiado; en ningún caso se publica algo vacío.
- Dos ejecuciones manuales simultáneas se serializan por concurrencia; la segunda reemplaza a la primera sin conflicto visible.

### Datos, no código

La respuesta de la API se trata como dato. Un 201 no basta: antes de aceptar `SUCCESS` o `ACCEPTED`, un `jq` comprueba el esquema documentado —`id` entero positivo, `created_at`, `result` y `message` textuales— y cualquier cuerpo que no lo cumpla se rechaza.

La decisión se toma sobre el JSON original, no sobre una variable de bash: `jq` clasifica `result` y compara el SHA de `main`, porque bash descarta los bytes NUL al capturar y limpiar antes de comparar podría convertir una respuesta inválida en válida. La limpieza se aplica solo a lo que se imprime.

Todos los campos que se imprimen pasan por la misma limpieza: se recortan a 400 caracteres, se les quitan los caracteres de control y se neutralizan las secuencias `::` y `|`. Eso incluye `id`, `result` y `message` de la respuesta, el cuerpo completo en los diagnósticos y el SHA de `main` en el control de obsolescencia, que se reduce a hexadecimal. Así ningún valor inesperado puede inyectar comandos del runner ni romper la tabla del resumen. El snapshot se envía con `--data-binary` y se inspecciona con `jq`; nunca se evalúa, se interpreta ni se ejecuta.

## Concurrencia, obsolescencia y carreras

- `concurrency.group: dependencias-${{ github.ref }}` con `cancel-in-progress: false`: dos envíos no se solapan y uno en curso no se cancela a medias.
- Los tres disparadores comparten grupo (`refs/heads/main`), así que una ejecución manual y una automática nunca publican a la vez. GitHub **puede sustituir ejecuciones pendientes** dentro del grupo y no garantiza el orden de la cola: no se presupone ni cola ilimitada ni orden.
- Cada ejecución se defiende sola: si `main` ya no está en su commit, se descarta en rojo con un mensaje explícito en lugar de publicar un snapshot obsoleto. Un run superado puede terminar en rojo y no indica un fallo del mecanismo; el run más reciente intentará publicar el estado correcto, pero no hay garantía de que lo consiga: si también falla, la recuperación es manual o el respaldo semanal.
- Antes de publicar, el job consulta `GET /repos/{owner}/{repo}/git/ref/heads/main` y aborta si el head ya no es el `github.sha` del snapshot.
- `job.id` es `<run_id>-<run_attempt>`: distingue ejecuciones nuevas de reintentos. `job.correlator` y `detector.name` son estables (`alertavereda-bun-lock`), que es lo que GitHub usa para quedarse con el último snapshot de cada combinación.

Carreras que no se pueden eliminar del todo:

1. `main` puede avanzar entre la comprobación y el POST (ventana de milisegundos). El snapshot quedaría asociado a un commit que ya no es head; GitHub lo guarda igualmente y el siguiente envío lo reemplaza.
2. Dos ejecuciones manuales simultáneas: la concurrencia las serializa, pero la segunda reemplaza a la primera.
3. Un envío con el correlator equivocado crearía una segunda «familia» de snapshots que GitHub combinaría con la primera. Por eso el correlator está fijado en el workflow y comprobado con `jq`.
4. Dos cambios consecutivos de `bun.lock` en `main`: el primero puede terminar en rojo por obsolescencia y el segundo intenta publicar el estado correcto; si el segundo también falla, la recuperación es manual o el respaldo semanal.
5. Un cambio de `bun.lock` seguido de un commit que no toca dependencias: solo se envía un snapshot, el del commit con el lock nuevo; ese último commit no genera envío. El comportamiento del grafo en ese commit no está verificado (ver «Disparadores y sus límites»).

## Privacidad del inventario

El snapshot contiene solo `pkg:npm/<nombre>@<versión>`, el SHA, la referencia y metadatos del job. No incluye URLs de resolución, rutas locales, variables de entorno ni credenciales; las pruebas rechazan tokens, JWT y claves de Supabase.

Los nueve paquetes que el lockfile resuelve desde un espejo (`europe-west1-npm.pkg.dev/lovable-core-prod/sandbox-npm-cache`) son paquetes públicos: los nueve responden 200 en `registry.npmjs.org` con la misma versión. El espejo no aparece en el snapshot, y el lockfile ya es público en el repositorio.

Un repositorio público tiene el grafo público: cualquiera puede ver la lista de dependencias y versiones, que ya está en `bun.lock`. El envío no añade nada que no estuviera publicado.

## Respuestas de la API

La documentación oficial describe `result` así: «SUCCESS» indica que el snapshot se creó y las dependencias del repositorio se actualizaron; «ACCEPTED» indica que el snapshot se creó pero las dependencias **no** se actualizaron; «INVALID» indica que el snapshot estaba mal formado. El toolkit oficial de GitHub trata `SUCCESS` y `ACCEPTED` como envío correcto.

| Respuesta                         | Tratamiento                                                      |
| --------------------------------- | ---------------------------------------------------------------- |
| 201 con `result: "SUCCESS"`       | éxito: snapshot creado y grafo actualizado                       |
| 201 con `result: "ACCEPTED"`      | envío correcto, pero **no** se actualizó el grafo: `::warning::` |
| 201 con `result: "INVALID"`       | fallo: el snapshot estaba mal formado                            |
| 201 con otro valor o sin `result` | fallo: resultado desconocido                                     |
| 401 / 403                         | fallo de credenciales o permisos                                 |
| 422                               | snapshot inválido                                                |
| 429                               | límite de solicitudes: reintentar más tarde, no en bucle         |
| 5xx / 000                         | indisponibilidad o fallo de red                                  |

`ACCEPTED` no bloquea el job porque el snapshot se creó correctamente: la obsolescencia frente a otro envío más reciente o el hecho de que GitHub no lo considere de la rama por defecto no dañan el grafo. Pero tampoco se presenta como éxito: queda un aviso visible y el resumen indica `grafo | no actualizado`. La confirmación real es la medición de la Etapa 4.5d.3.

No hay reintentos automáticos: es una escritura y un reintento a ciegas puede duplicar snapshots. Un fallo transitorio se resuelve relanzando a mano.

**Aceptado no es incorporado.** Un 201 confirma la recepción; que el grafo lo haya procesado se comprueba consultando el SBOM.

## Acciones y compatibilidad

| Acción                      | SHA fijado                                 | Versión | Runtime | Notas                                          |
| --------------------------- | ------------------------------------------ | ------- | ------- | ---------------------------------------------- |
| `actions/checkout`          | `3d3c42e5aac5ba805825da76410c181273ba90b1` | v7.0.1  | Node 24 | compatible con `ubuntu-24.04`                  |
| `oven-sh/setup-bun`         | `0c5077e51419868618aeaa5fe8019c62421857d6` | v2.2.0  | —       | permitida por la política del repositorio      |
| `actions/upload-artifact`   | `cf430e030ddbb5b0abf93d22962f4752f3646cd9` | v7.0.2  | Node 24 | ZIP convencional por defecto (`archive: true`) |
| `actions/download-artifact` | `9000827ccba6bdab643e8b6fd33ac0654aef8333` | v8.0.2  | Node 24 | `digest-mismatch: error` por defecto; ESM      |

Los cuatro SHA se comprobaron contra las etiquetas de sus repositorios. Las dos acciones de artefactos se actualizaron de la línea v4 a v7/v8 porque GitHub retiró Node.js 20 de los runners (aviso del 23 de septiembre de 2026) y las versiones nuevas usan Node.js 24.

Cambios que afectan a este workflow: ninguno. `download-artifact` v5 cambió el comportamiento de descarga **por ID** (aquí se descarga por nombre); v8 dejó de descomprimir archivos que no son ZIP (aquí el artefacto es un ZIP) y hace fallar la descarga si el digest no coincide, que es justo lo que queremos conservar. `upload-artifact` v7 añadió la subida directa con `archive: false`, que no se usa: el artefacto sigue siendo un ZIP normal. Ambas versiones requieren un runner de Actions 2.327.1 o superior; los runners alojados por GitHub lo cumplen.

El aviso GHSA-cxww-7g56-2vh6 (escritura arbitraria al extraer artefactos) afectaba a `download-artifact` < 4.1.3 y queda muy atrás.

Dependabot ya vigila las acciones de este repositorio (`dependabot.yml`, ecosistema `github-actions`). Para la Etapa 4.7 queda anotado: evaluar una frecuencia semanal y proponer las actualizaciones mayores como PR separados, sin fusión automática y conservando los SHA completos.

## Compatibilidad con GitHub

- Esquema: `version: 0`, `sha`, `ref`, `job`, `detector`, `scanned` y `manifests` con `resolved` de purls.
- Versión de la API: el workflow fija `X-GitHub-Api-Version: 2022-11-28`. La documentación actual muestra `2026-03-10` en sus ejemplos; cambiar de versión es una decisión aparte y se deja anotada, no aplicada.
- Deduplicación: GitHub combina lo enviado con lo que detecta por su cuenta y prioriza los envíos de usuario sobre el análisis estático. El `bun.lock` no es un formato que GitHub analice, así que no compite con nada.
- Visibilidad: los paquetes enviados aparecen en el grafo del repositorio y en dependency review; **no** en dependency insights de la organización.
- Dependabot Alerts: las dependencias enviadas reciben alertas si el ecosistema está en la base de avisos (npm lo está).
- Malware Alerts: no verificado; no hay documentación específica para snapshots enviados.
- Security updates de Dependabot: Bun no soporta actualizaciones de seguridad; seguirán siendo manuales o por PR de versión.
- Dependency Review: incluye las dependencias enviadas.

## Plan de medición (Etapa 4.5d.3)

Antes del envío:

```bash
gh api repos/emihenao58-ux/alerta-vereda-col/dependency-graph/sbom > sbom-antes.json
jq '.sbom.packages | length' sbom-antes.json
gh api repos/emihenao58-ux/alerta-vereda-col/dependabot/alerts?state=open > alertas-antes.json
```

Después del envío, repetir ambos comandos y comparar: identidades presentes antes y después y sus versiones, cobertura (cuántos purls del snapshot reconoce el SBOM), transitivas nuevas, avisos nuevos y cerrados, duplicados entre lo detectado y lo enviado, y diferencias frente a `bun audit`.

El número de alertas no mide el éxito: un envío correcto puede aumentar las alertas al hacer visibles dependencias que antes no se veían.

## Reversión

Hechos documentados: no existe endpoint público para borrar un snapshot; el soporte de GitHub puede limpiar envíos. Una ejecución posterior con el mismo correlator y detector reemplaza al anterior.

Lo que **no** se puede afirmar sin probarlo:

- Eliminar el workflow no borra los datos ya enviados.
- Enviar un snapshot vacío no está documentado como restauración y el verificador lo rechaza.

Si un envío resultara erróneo: corregir el generador, volver a ejecutar desde el `main` corregido (el nuevo snapshot reemplaza al anterior) y, si hiciera falta borrar el histórico, abrir un caso con el soporte de GitHub. Ocultar vulnerabilidades no es una opción de reversión.

## Costos

- Runner `ubuntu-24.04` estándar: alrededor de medio minuto por ejecución (el primer envío real tardó 25 s). Con el filtro de rutas, un push normal a `main` no genera gasto: solo lo generan los cambios del inventario, el respaldo semanal (unas 52 ejecuciones al año) y las ejecuciones manuales.
- El respaldo semanal añade como máximo unos 25 s por semana, incluso cuando no hay nada que actualizar; el POST se hace igual porque el workflow reutiliza el mecanismo completo, sin comparador adicional.
- Almacenamiento: un artefacto de unos 66 KB con retención de un día.
- Sin servicios de pago, sin acciones nuevas fuera de las permitidas y sin dependencias nuevas.

## Riesgos residuales

1. `contents: write` es un permiso amplio dentro de su ámbito; la mitigación es que el job no ejecuta código del repositorio.
2. Una rama con el workflow modificado puede saltarse la condición de `main`; la mitigación real es la confianza en quien tiene escritura.
3. La ventana entre la comprobación de `main` y el POST.
4. Un commit que no modifica dependencias no genera snapshot y no está verificado qué muestra el grafo en ese commit; el respaldo semanal ofrece una oportunidad de recuperación, sin garantizar un plazo.
5. Un run superado por otro más reciente termina en rojo (por diseño, para no publicar un snapshot obsoleto) y puede confundirse con un fallo real.
6. Un `ACCEPTED` indica recepción sin actualización del grafo: el job no falla y la confirmación depende de la medición.
7. GitHub puede cambiar el esquema o los límites; el verificador y el `jq` fallarían de forma explícita.
