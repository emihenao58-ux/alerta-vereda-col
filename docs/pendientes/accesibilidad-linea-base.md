# Accesibilidad: línea base de hallazgos preexistentes (deuda técnica)

**Estado:** registrada como deuda técnica el 2026-12-04. **No está resuelta.**
**Origen:** primera ejecución de la suite de Playwright (Etapa 3.2) con axe-core
(`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`) en `/`, `/reportes` y `/reportes/todos`.
**Registro técnico:** `e2e/fixtures/accesibilidad-baseline.json` (8 entradas, con
rutas afectadas, número de elementos por ruta y motivo).

Este documento existe para que la deuda no se pierda: la línea base permite que
la suite no falle por problemas ya conocidos, pero **no** los da por resueltos.
La corrección corresponde a una tarea de accesibilidad independiente, con
revisión de diseño, y no debe hacerse dentro de la línea de infraestructura.

## Hallazgos

| # | Ruta(s) | Regla | Elemento | Qué falla |
|---|---|---|---|---|
| 1 | `/`, `/reportes`, `/reportes/todos` | `label-content-name-mismatch` | `.app-emergency-link` | El nombre accesible «Llamar a la línea de emergencias 123» no contiene el texto visible «Línea de emergencias» |
| 2 | `/reportes`, `/reportes/todos` | `label-content-name-mismatch` | `.app-report-fab` | El nombre accesible «Crear un reporte» no contiene el texto visible «Reportar» |
| 3 | `/reportes` | `color-contrast` | Texto `small` de la tarjeta «Emergencias» | Contraste inferior a 4,5:1 |
| 4 | `/reportes` | `color-contrast` | Texto `small` de la tarjeta «Vías» | Contraste inferior a 4,5:1 |
| 5 | `/reportes` | `color-contrast` | Texto `small` de la tarjeta «Servicios» | Contraste inferior a 4,5:1 |
| 6 | `/reportes/todos` | `color-contrast` | Chip «Verificado y activo» (aviso) | Contraste inferior a 4,5:1 |
| 7 | `/reportes/todos` | `color-contrast` | Chip «Verificado y activo» (vía) | Contraste inferior a 4,5:1 |
| 8 | `/reportes/todos` | `color-contrast` | Chip «En atención» | Contraste inferior a 4,5:1 |

## Corrección propuesta (pendiente de autorización)

1. **#1 y #2 (nombres accesibles):** alinear `aria-label` con el texto visible
   («Línea de emergencias 123» y «Reportar») o marcar el texto visible como
   decorativo. No cambia la apariencia; sí el texto de interfaz, por lo que
   requiere aprobación.
2. **#3 a #8 (contraste):** oscurecer el texto o aclarar el fondo hasta alcanzar
   4,5:1, validando el resultado contra la línea visual aprobada del rediseño de
   tarjetas. Es una decisión de diseño: no se aplica desde esta línea.

## Reglas de mantenimiento

- **No ampliar la línea base para obtener resultados verdes.** Una entrada solo
  puede añadirse con justificación, medición y aprobación explícita.
- Cuando un hallazgo se corrija, la entrada debe eliminarse: la suite informará
  del hallazgo «resuelto» en el adjunto del informe HTML.
- La comparación es por ruta y por **cantidad de elementos**: un elemento nuevo
  con la misma regla y la misma clase también hace fallar la prueba.
- Ninguna regla de axe está desactivada y no hay selectores excluidos.
