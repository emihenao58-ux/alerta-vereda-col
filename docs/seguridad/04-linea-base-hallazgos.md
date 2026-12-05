# Línea base y registro de hallazgos

`.github/security-baseline.json` es la fuente de verdad de las excepciones. Este documento resume su contenido el 5 de diciembre de 2026 y explica cómo se mantiene.

## Resumen

- Auditoría: `bun audit --json` con Bun 1.4.5 sobre `bun.lock` (`lockfileVersion` 1).
- Avisos del auditor: 37, correspondientes a 30 identificadores GHSA.
- Hallazgos por versión instalada: **40** (un mismo aviso puede afectar a varias versiones de un paquete).
- Distribución: 3 críticos, 23 altos, 13 moderados y 1 bajo.
- Vencimiento de todas las excepciones: **31 de diciembre de 2026** (revisión en la Etapa 4.6).

La diferencia entre 37 y 40 se explica por los paquetes con varias versiones instaladas: `brace-expansion` (1.1.16 y 5.0.8), `seroval` (1.5.6 y 1.6.8) y `zod` (3.25.76, 4.4.3 y 4.6.5).

## Hallazgos por paquete

| Paquete | Versiones | Avisos | Severidades |
| --- | --- | ---: | --- |
| brace-expansion | 1.1.16, 5.0.8 | 9 | high 7, moderate 2 |
| seroval | 1.5.6, 1.6.8 | 8 | critical 1, high 4, moderate 3 |
| vite | 8.2.0 | 6 | high 1, moderate 4, low 1 |
| cross-spawn | 7.0.6 | 3 | critical 1, high 2 |
| launch-editor | 2.14.1 | 3 | high 1, moderate 2 |
| zod | 3.25.76, 4.4.3, 4.6.5 | 3 | high 3 |
| js-yaml | 4.3.0 | 2 | high 2 |
| minimatch | 10.2.6 | 2 | moderate 2 |
| shell-quote | 1.10.0 | 1 | critical 1 |
| nanoid | 3.3.16 | 1 | high 1 |
| source-map-js | 1.2.1 | 1 | high 1 |
| ws | 8.21.1 | 1 | high 1 |

## Excepciones destacadas

| GHSA | Paquete | Versión | Severidad | Justificación | Revisión |
| --- | --- | --- | --- | --- | --- |
| GHSA-ghv9-86vm-4v8m | cross-spawn | 7.0.6 | critical | Dependencia de desarrollo (eslint); la inyección requiere Windows y argumentos controlados localmente | Al actualizar eslint o cross-spawn > 7.1.0 |
| GHSA-p6vx-979v-rg4c | seroval | 1.5.6 | critical | Copia anidada de build en router-generator/router-plugin; el runtime SSR resuelve 1.6.8, fuera del rango | Al resolver seroval ≥ 1.6.2 |
| GHSA-pqg4-j6r4-53mv | shell-quote | 1.10.0 | critical | Cadena de herramientas de desarrollo; no forma parte del artefacto desplegado | Al actualizar @tanstack/devtools-vite o vite |
| GHSA-mrhx-c7xc-m3w5 | zod | 3.25.76, 4.4.3, 4.6.5 | high | Dependencia de runtime; el agotamiento de memoria requiere límites controlados por un atacante y no se ha demostrado una ruta alcanzable | Al actualizar zod ≥ 4.6.6 o al confirmar una ruta |

El resto de entradas comparte una justificación por severidad: los avisos altos y moderados se aplazaron a la revisión de dependencias de la Etapa 4.6, y el aviso bajo se considera sin ruta alcanzable. Todas declaran su condición de revisión y su vencimiento.

## Cómo se mantiene

1. Cada entrada corresponde a un par (GHSA, paquete, versión) **instalada**.
2. Si una dependencia se actualiza y el aviso deja de aplicar, el job falla con `excepcion-obsoleta` y la entrada debe retirarse.
3. Si un aviso cambia de severidad, el job falla con `severidad-aumentada` (o avisa de una reducción).
4. Si aparece un aviso nuevo, el job falla con `aviso-nuevo`: se corrige la dependencia o se añade una excepción justificada.
5. Ninguna excepción puede superar los seis meses; al vencer, el job falla con `excepcion-vencida`.

## Aprobación de cambios en el Pull Request

El job de seguridad compara la línea base del PR con la de su punto de divergencia con `main`. Las excepciones nuevas y las ampliadas (severidad mayor o `vence` más lejano) se listan en el resumen del job y hacen fallar la comprobación salvo que el Pull Request tenga la etiqueta `linea-base-aprobada`, que añade un mantenedor tras revisarlas.

Esta separación evita el escenario más peligroso: un PR que introduce una dependencia vulnerable y, en el mismo cambio, la excepción que la silencia. Retirar excepciones resueltas nunca requiere aprobación, porque reduce el inventario en lugar de ampliarlo.

## Límites conocidos

- `bun audit` consulta una base de avisos externa: un fallo de red produce el código de salida 2, nunca un falso «sin vulnerabilidades».
- La auditoría evalúa todo el lockfile, incluidas dependencias de desarrollo y de compilación; por eso la mayoría de los críticos son herramientas y no código desplegado.
- La línea base **no** sustituye a la remediación: la Etapa 4.6 debe reducir este inventario y retirar las entradas que dejen de aplicar.
