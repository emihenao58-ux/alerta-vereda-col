# Job de seguridad (`security.yml`)

## Qué hace

`.github/workflows/security.yml` audita las dependencias sin instalar nada:

1. Hace checkout del repositorio con `persist-credentials: false`.
2. Instala la versión fijada de Bun (1.4.5).
3. Ejecuta las pruebas del propio mecanismo con fixtures sintéticos (`bun test scripts/seguridad/tests`). Van antes de la revisión para que se ejecuten siempre, incluso en un PR sin etiqueta de aprobación.
4. En Pull Requests, ejecuta `bun scripts/seguridad/revisar-linea-base.mjs`, que compara la línea base del PR con la de la rama base y exige aprobación explícita para excepciones nuevas o ampliadas.
5. Ejecuta `bun scripts/seguridad/auditar-dependencias.mjs`, que a su vez ejecuta `bun audit --json`, cruza los avisos con `bun.lock` y aplica la política de la línea base.

No compila, no hace lint, no ejecuta typecheck ni Playwright: esas comprobaciones siguen en `ci.yml`.

El checkout usa `fetch-depth: 0` porque la revisión de la línea base necesita la referencia `origin/main` para calcular el punto de divergencia.

## Cuándo se ejecuta

- En cada Pull Request hacia `main` (apertura, nuevas versiones, reapertura y cambios de etiquetas).
- En cada push a `main`.
- Cada lunes a las 11:17 UTC (06:17 en América/Bogota), para detectar avisos publicados después del último push.

La concurrencia está agrupada por PR o por rama y cancela ejecuciones anteriores del mismo contexto.

## Ejecuciones redundantes por etiquetas (pendiente en la Etapa 4.7)

Dependabot añade cuatro etiquetas (`dependencies`, `javascript` o `github_actions`) en los dos segundos siguientes a abrir un PR, y cada una relanza el job. El PR #34 registró cinco ejecuciones: la de `opened` y cuatro más por etiquetas, de las que solo una terminó siendo útil; las demás quedaron canceladas por la concurrencia.

El 5 de diciembre de 2026 se evaluó omitir el job en esos eventos y **se descartó**. GitHub contabiliza un trabajo omitido como éxito frente a comprobaciones obligatorias: cuando `seguridad` pase a ser obligatoria (Etapa 4.7), un PR podría quedar sin auditar y aun así satisfacer la comprobación. El coste de las ejecuciones redundantes (unos 20 segundos cada una, canceladas casi siempre antes de auditar) es menor que ese riesgo.

Por tanto el job se ejecuta **siempre** que llega un evento de PR, incluidas todas las etiquetas, y la aprobación se sigue resolviendo con la expresión de la sección siguiente. Las pruebas comprueban que el job no declara ningún `if` propio ni `continue-on-error`: si alguien reintroduce una omisión, fallan.

Queda para la Etapa 4.7 rediseñar los disparadores y vincular la aprobación al SHA del commit, de modo que una etiqueta puesta sobre un commit no autorice otro distinto y que las etiquetas automáticas no generen ejecuciones. Mientras tanto se acepta la redundancia.

## Reintento ante fallos transitorios

Si `bun audit` termina con un error que corresponde a un problema de red o a una indisponibilidad temporal del servicio (`fetch failed`, `ECONNRESET`, `ETIMEDOUT`, `EAI_AGAIN`, `429`, `502`, `503`, `504`, entre otros), el CLI reintenta **una sola vez** tras una espera breve y deja constancia del motivo en el resumen del job (`Reintentos por fallo transitorio: 1`).

El reintento nunca cubre:

- un incumplimiento de política (códigos 0 y 1 del auditor);
- una respuesta inválida, incompleta o inconsistente;
- un error de autorización o de configuración.

Si el segundo intento también falla, el job termina con código 2: no existe ninguna ruta que convierta un fallo de comunicación en un resultado limpio.

## Cómo llega la aprobación

El paso de revisión declara `LINEA_BASE_APROBADA` con la expresión `contains(github.event.pull_request.labels.*.name, 'linea-base-aprobada') && '1' || ''`. El script solo acepta el valor `1` (o `true`) y rechaza cualquier otro, incluido el vacío. El evento `labeled` está entre los disparadores del workflow, así que añadir la etiqueta relanza el job sin necesidad de un commit nuevo.

La aprobación se asocia al Pull Request, no a un commit: antes de publicar cambios en la línea base hay que retirar la etiqueta y volver a añadirla después de revisarlos. La prueba `conexión entre el workflow y el script de revisión` vigila que la expresión, el evento `labeled` y el orden de los pasos sigan siendo los esperados.

## Permisos y aislamiento

- `permissions: contents: read` a nivel de workflow.
- Sin secretos: el único token disponible es el `GITHUB_TOKEN` de solo lectura.
- Sin `bun install`: el job no ejecuta código de dependencias.
- Acciones fijadas por SHA completo: `actions/checkout` v7.0.1 y `oven-sh/setup-bun` v2.2.0.

## Códigos de salida

| Código | Significado | Qué hacer |
| --- | --- | --- |
| 0 | La auditoría se ejecutó y todo hallazgo está cubierto por la línea base vigente | Nada |
| 1 | Incumplimiento de política: aviso nuevo, severidad aumentada, excepción vencida u obsoleta | Revisar el resumen del job |
| 2 | No se pudieron obtener resultados: fallo de ejecución (ya reintentado una vez) o respuesta inválida/incompleta del auditor | Reintentar el job; si persiste, revisar la conectividad con la base de avisos |
| 3 | El lockfile no se puede interpretar o su versión no está soportada | Revisar `bun.lock` |

La diferencia entre 0 y 2 es deliberada: **una respuesta vacía por un fallo nunca se interpreta como "sin vulnerabilidades"**.

## Qué revisa la política

- **Aviso nuevo**: un GHSA que afecta a una versión instalada y no figura en la línea base.
- **Severidad aumentada**: un GHSA conocido cuya severidad subió respecto a la línea base.
- **Excepción vencida**: la fecha `vence` ya pasó.
- **Excepción obsoleta**: la entrada de la línea base ya no corresponde a ningún hallazgo vigente (la dependencia se actualizó o el aviso se retiró).
- **Línea base inválida**: falta un campo obligatorio, hay duplicados o el esquema no coincide.

Las entradas cubiertas se muestran siempre en el resumen: la línea base **no oculta** los avisos, los declara.

## Cómo ejecutarlo en local

```bash
bun scripts/seguridad/auditar-dependencias.mjs            # auditoría real
bun scripts/seguridad/auditar-dependencias.mjs --hoy 2027-06-01   # simular vencimientos
bun test scripts/seguridad/tests                          # pruebas del mecanismo
```

Para simular una auditoría sin red:

```bash
bun scripts/seguridad/auditar-dependencias.mjs \
  --auditoria scripts/seguridad/tests/fixtures/auditoria-nueva.json \
  --linea-base scripts/seguridad/tests/fixtures/linea-base.json \
  --lock scripts/seguridad/tests/fixtures/lock-limpio.lock
```

## Cómo actualizar la línea base

1. Ejecuta la auditoría local y lee el resumen.
2. Si el hallazgo es **nuevo**, decide: corregir la dependencia o aplazarlo.
3. Si se aplaza, añade una entrada a `.github/security-baseline.json` con GHSA, paquete, versión instalada, severidad, justificación (mínimo 20 caracteres), condición de revisión y `vence` (máximo 6 meses).
4. Ejecuta `bun scripts/seguridad/auditar-dependencias.mjs` y confirma el código 0.
5. Ejecuta `bun scripts/seguridad/revisar-linea-base.mjs` y confirma que el PR solo muestra las excepciones que pretendes añadir o ampliar.
6. Registra el cambio en el Pull Request y menciona la fecha de revisión. Un mantenedor añade la etiqueta `linea-base-aprobada`; sin ella, el job falla aunque la auditoría cumpla.

Retirar una excepción resuelta no requiere etiqueta: la revisión solo bloquea excepciones nuevas o ampliadas (severidad mayor o vencimiento más lejano).

Una excepción no es una corrección: la Etapa 4.6 debe reducir el inventario y retirar entradas.

## Estado en el ruleset

El job **no** es obligatorio en `proteger-main`. Su incorporación como comprobación requerida se valorará en la Etapa 4.7, cuando haya historial suficiente de estabilidad.
