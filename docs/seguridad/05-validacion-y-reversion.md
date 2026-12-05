# Validación y reversión

## Validación local (antes de publicar)

```bash
bun scripts/seguridad/auditar-dependencias.mjs         # esperado: código 0 con la línea base vigente
bun scripts/seguridad/revisar-linea-base.mjs           # esperado: código 0 salvo excepciones nuevas o ampliadas
bun test scripts/seguridad/tests                       # esperado: 57 pruebas en verde
bun scripts/seguridad/generar-snapshot.mjs --salida /tmp/snapshot.json   # esperado: valido true, 550 dependencias
git diff --exit-code -- package.json bun.lock          # esperado: sin cambios
```

Casos negativos que deben fallar (se comprueban con fixtures sintéticos, sin tocar dependencias reales):

| Caso | Comando | Esperado |
| --- | --- | --- |
| Aviso nuevo | `--auditoria .../auditoria-nueva.json` | código 1, `aviso-nuevo` |
| Severidad aumentada | `--auditoria .../auditoria-severidad.json` | código 1, `severidad-aumentada` |
| Excepción vencida | `--hoy 2027-06-01` | código 1, `excepcion-vencida` |
| Excepción obsoleta | línea base con una entrada sin hallazgo | código 1, `excepcion-obsoleta` |
| Respuesta incompleta | `--auditoria .../auditoria-incompleta.json` | código 2 |
| Fallo del auditor | `--auditoria .../auditoria-vacia.json --codigo-auditoria 7` | código 2, sin reintento (no es transitorio) |
| Fallo transitorio recuperado | ejecutor simulado que falla una vez con `fetch failed` | código 0, `Reintentos por fallo transitorio: 1` |
| Fallo transitorio persistente | ejecutor simulado que falla dos veces | código 2, `AUDITORIA_FALLIDA` |
| Lockfile no soportado | lock con `lockfileVersion: 9` | código 3 |
| Entrada no interpretable | `lock-sintetico.lock` | el generador aborta (código 1) |
| `--permitir-rechazadas` en CI | `GITHUB_ACTIONS=true bun ... --permitir-rechazadas` | código 2 |
| Excepción nueva sin etiqueta | `revisar-linea-base.mjs --base-archivo <referencia>` | código 1 |
| Excepción nueva con aprobación | `--aprobada` o `LINEA_BASE_APROBADA=1` | código 0 |
| Excepción eliminada | línea base sin una entrada de la referencia | código 0 |

## Validación tras publicar (Etapa 4.5c)

1. Crear el PR y comprobar que el job `seguridad` aparece y termina en verde.
2. Confirmar que `calidad` y `e2e` siguen intactos y que el job `seguridad` **no** es obligatorio.
3. Verificar el tiempo real del job y el consumo de minutos.
4. Tras fusionar, comprobar que Dependabot acepta `dependabot.yml` sin errores de validación.
5. Esperar al primer PR de versión y comprobar que actualiza `bun.lock` y `package.json` y que `calidad` pasa con `--frozen-lockfile`.
6. Registrar el resultado de las actualizaciones de seguridad (previsiblemente seguirán fallando con `misconfigured_tooling`).

## Reversión

| Cambio | Cómo revertir | Efecto |
| --- | --- | --- |
| `security.yml` | Eliminar el archivo mediante PR | El job deja de ejecutarse; no toca `ci.yml` ni el ruleset |
| `dependabot.yml` | Eliminar el archivo mediante PR | Dependabot deja de abrir PRs de versión; las alertas no cambian |
| Línea base | Revertir el JSON al commit anterior | Vuelve el conjunto anterior de excepciones |
| Scripts de seguridad | Revertir `scripts/seguridad/**` | Solo afectan al job de seguridad |
| Revisión de la línea base | Eliminar el paso de `security.yml` y `revisar-linea-base.mjs` | La auditoría sigue aplicando la política; solo desaparece la exigencia de etiqueta |
| Envío de snapshots (futuro) | Sustituir el snapshot y **verificar** el SBOM antes de borrar el workflow | No está demostrado que un snapshot vacío borre todo el inventario; borrar el workflow **no** elimina lo enviado |

Ningún cambio de esta línea toca `src/`, `playwright.config.ts`, Supabase, Vercel ni el ruleset, por lo que la reversión no puede afectar al producto.

## Criterio de parada

Si el job `seguridad` falla por un problema de infraestructura (código 2) de forma repetida, no debe convertirse en obligatorio ni relajarse la política: se documenta la incidencia y se decide si se desactiva temporalmente el disparador programado hasta que el servicio de avisos se estabilice.
