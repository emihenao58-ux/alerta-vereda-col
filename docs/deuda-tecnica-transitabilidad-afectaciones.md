# Deuda técnica: transitabilidad, afectaciones y cierre de bloqueos frontend

**Estado:** presentación y controles disponibles en el laboratorio aislado; integración persistente pendiente de la fase backend. Los tres bloqueos frontend autorizados para esta intervención quedaron corregidos y validados.  
**Revisión:** 4 de diciembre de 2026.

## Decisión vigente y alcance

La severidad genérica se descarta como funcionalidad del producto. Sus reemplazos aprobados son la transitabilidad de Vías y las afectaciones confirmadas de Emergencias. Los nuevos estados del laboratorio siguen limitados a fixtures efímeras y su presentación; no cambian Supabase, PostgreSQL, RPC, migraciones, RLS, contratos persistentes, permisos reales ni el Panel JAC. No se asignan condiciones ni afectaciones por defecto ni se infieren desde la categoría, el estado general, el nivel legado o la descripción.

## Estado de los hallazgos y correcciones autorizadas

| ID                                         | Estado                                    | Evidencia y límite                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------ | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AV-01 · PDF                                | **Resuelto con la instalación ya fijada** | Instalación limpia con Bun 1.4.5 y `bun install --frozen-lockfile`; renderer 4.9.0 y font 4.1.2 resuelven una sola instancia física de PDFKit 0.20.1. Descargas de navegador correctas en Público y Local, con inspección de contenido, páginas, fuentes e imágenes. No se cambió `package.json`, `bun.lock`, el generador ni las plantillas. |
| AV-02 · Video                              | **Expectativas históricas reconciliadas** | Se conserva la validación suplementaria del comportamiento de la franja contextual (pausa → último segundo → fin → retroceso); no se modificó el reproductor en esta corrección.                                                                                                                                                              |
| AV-03 · TypeScript                         | **Validado**                              | TypeScript normal y chequeo estricto del laboratorio pasan en la copia limpia de validación. La configuración estricta usada fue temporal y no se restauró en el worktree.                                                                                                                                                                    |
| AV-04 · Formato/ESLint                     | **Sin errores nuevos**                    | ESLint: 0 errores y las mismas 9 advertencias `react-refresh/only-export-components` de la línea base. Prettier y sintaxis Python pasan para los archivos revisados.                                                                                                                                                                          |
| AV-05 · Presentación de estados explícitos | **Implementado solo para el laboratorio** | La suite integral conserva los controles y estados del preview aislado; sus valores no se incorporan a contratos persistentes.                                                                                                                                                                                                                |
| AV-08 · Diálogo de advertencia             | **Resuelto y probado**                    | Foco inicial dentro del diálogo; Tab/Shift+Tab contenidos; Escape, X y Volver cierran y restauran el foco al disparador. En el fixture sin copia pública, “Ver imagen” sigue deshabilitado y la evidencia permanece protegida.                                                                                                                |
| Localizador de cierre de video             | **Corregido**                             | La suite integral usa el nombre accesible real “Cerrar video”; conserva el cierre, tamaño mínimo táctil, Escape y restauración del foco. No se modificó el reproductor.                                                                                                                                                                       |
| tsconfig de auditoría                      | **Procedencia limitada; no restaurado**   | El archivo está en el snapshot externo de candidate, no en HEAD ni en el worktree actual. Su contenido es consistente con una configuración temporal de auditoría. La atribución exacta de autor/fecha no es recuperable desde Git. Ver sección específica.                                                                                   |
| AV-11 · Documentación                      | **Actualizada**                           | Este documento separa correcciones reproducibles, limitaciones de salida PDF, deuda backend y resultados comprobados.                                                                                                                                                                                                                         |

## AV-01 — Resolución PDFKit y verificación de salida

### Resolución de dependencias

El manifiesto ya exige `@react-pdf/renderer@4.9.0`. El lock rastreado `bun.lock` ya fija `@react-pdf/font@4.1.2`; los manifiestos instalados de renderer y font declaran `pdfkit@0.20.1`. Una instalación nueva en `/tmp/alertavereda-final-clean`, ejecutada con Bun 1.4.5 y `bun install --frozen-lockfile`, resolvió ambos a la misma ruta física de PDFKit 0.20.1 (`sameInstance: true`). Se instalaron 480 paquetes y el hash de `bun.lock` quedó idéntico antes y después.

El árbol PNPM previo que reproducía el fallo, pero carecía de lockfile PNPM rastreado, seleccionaba `@react-pdf/font@4.2.0` con PDFKit 0.21.0 mientras renderer usaba 0.20.1. Esa selección dejaba instancias distintas. La solución reproducible consiste en respetar el lock Bun existente, no en elegir una versión más reciente, agregar overrides, cambiar rangos o manipular `node_modules`.

Se actualizó en `README.md` únicamente el procedimiento de instalación: ahora recomienda Bun 1.4.5 y `bun install --frozen-lockfile` en vez de `npm i`, que no utiliza el lock Bun. **Dependencias cambiadas:** ninguna. `package.json` y `bun.lock` permanecen sin cambios. Tampoco se modificaron el generador, la plantilla ni el diseño aprobado del PDF.

### Descargas verificadas

La suite Playwright integral descargó ambos PDFs desde el laboratorio final construido con la instalación congelada:

| Contexto |          Tamaño | Versión | Páginas A4 | Contenido y evidencia                                                                                                                                                                                                         |
| -------- | --------------: | ------- | ---------: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Público  | 4,599,248 bytes | PDF 1.3 |          2 | Título comunitario, categoría Vías, estado verificado, fecha/ubicación y descripción sintética; `pdfimages` identifica la fotografía 640×360 y su ampliación 960×540, además de los gráficos de plantilla.                    |
| Local    | 6,037,365 bytes | PDF 1.3 |          3 | Título comunitario, tipo ficticio, estado En revisión y nota de almacenamiento local; `pdfimages` identifica dos fotografías (640×360 y 360×640) y sus ampliaciones (960×540 y 540×960), además de los gráficos de plantilla. |

`pdfinfo`, `pdftotext`, `pdffonts` y `pdfimages` confirmaron cabecera PDF válida, tamaños no vacíos, metadatos, páginas, texto extraíble, fuentes e imágenes. Las páginas representativas renderizadas se inspeccionaron visualmente; no están en blanco ni presentan evidencia gráfica rota. Las fuentes son Helvetica, Helvetica-Bold y Helvetica-Oblique Type 1 estándar, no incrustadas (`emb=no`). `pdfinfo` informa `Tagged: no`; es una característica/limitación observada del documento actual, no un fallo de generación ni un cambio introducido aquí.

El build normal (`bun run build`) y el build aislado (`bun x vite build --config vite.preview.config.ts`) finalizaron con código 0. Las descargas e inspección de contenido se probaron en el preview aislado construido desde esa misma instalación y resolución. No se probó un servidor backend ni se envió información real.

**Advertencias no bloqueantes de build:** el build normal sigue mostrando `fontkit.open` como importación indefinida en la variante de navegador, además de advertencias de tamaño de bundle y directivas `use client`; no impidieron el build y las descargas PDF observadas fueron válidas. La advertencia no se tomó como causa una vez que los artefactos se generaron e inspeccionaron correctamente. Conviene vigilarla en una futura actualización de dependencias, sin ampliar esta corrección.

## AV-08 — Accesibilidad del diálogo de Emergencias

En `src/components/reportes/evidencia-publica.tsx`, el diálogo ahora lleva el foco a su botón de cierre al abrir, anuncia título y descripción mediante `aria-labelledby`/`aria-describedby`, contiene Tab y Shift+Tab dentro de los controles habilitados, cierra con Escape y restaura el foco al elemento que lo abrió. Los botones X y Volver también restauran el foco. El paso “Ver imagen” no cambia su condición: cuando no hay copia pública segura permanece deshabilitado.

La prueba focalizada usa Emergencias sintética en revisión, abre el diálogo con teclado, verifica el foco inicial y ambos límites de tabulación, y comprueba Escape, X y Volver. Tras cada cierre, el disparador recupera el foco y el placeholder “Evidencia protegida” permanece visible. La suite verifica también los roles y relaciones accesibles del diálogo. No se modificaron el diseño visual ni la condición de protección de la evidencia.

**Límite de validación:** se comprobaron teclado, árbol accesible y atributos ARIA con Chromium/Playwright. No se contó con un lector de pantalla instalado ni se realizó una sesión manual con lector de pantalla; por tanto, la compatibilidad estructural está comprobada, pero no se afirma una prueba directa con NVDA/VoiceOver/TalkBack.

## Localizador de cierre del video

En `tests/preview/validate_preview.py` se actualizó únicamente el nombre esperado de `Cerrar visor de video` a `Cerrar video`. Permanecen intactas las comprobaciones de visibilidad, área táctil mínima de 44×44 px, cierre del diálogo, Escape, restauración de foco, ausencia de autoplay, carga bajo demanda y marca de agua. La suite integral y la suplementaria de multimedia pasaron sin modificar el reproductor.

## Procedencia de `tsconfig.preview-audit.json`

Comprobaciones efectuadas:

- `git ls-tree HEAD tsconfig.preview-audit.json` no devuelve una entrada; `git check-ignore -v` tampoco devuelve una regla. El archivo no está en el worktree actual.
- El archivo sí está en el snapshot externo `/home/ubuntu/alertavereda-audit-final-20261203/candidate/tsconfig.preview-audit.json`. Extiende `tsconfig.json`, incluye el laboratorio y declara `vite/client`, `node` y `noEmit`.
- El paquete de auditoría también contiene configuraciones externas separadas: `diagnostics/tsconfig-preview.json` para el preview y `diagnostics/tsconfig-preview-audit.json` para una selección más amplia de `src` y pruebas. Usan rutas absolutas del worktree y no son archivos de configuración rastreados por la aplicación.
- La similitud funcional y la ausencia de historial Git hacen plausible que el archivo del snapshot fuera un auxiliar de auditoría generado temporalmente. **No se puede confirmar su autor ni el momento exacto de creación ni por qué dejó de aparecer en el worktree.**

**Recomendación:** no restaurar `tsconfig.preview-audit.json` en la raíz del producto ni tratar el snapshot como una eliminación de archivo rastreado. Conservar la copia externa como evidencia del proceso de auditoría. Si el equipo desea un chequeo estricto permanente, autorizar en otra intervención una configuración/script estable, con rutas relativas y versión controlada; no era indispensable para corregir estos bloqueos. Para esta validación, el chequeo estricto se ejecutó en una copia temporal limpia con una configuración de prueba local al árbol temporal, sin incorporar ese archivo al worktree.

## Validaciones finales observadas

- **Instalación reproducible:** Bun 1.4.5, `bun install --frozen-lockfile`; 480 paquetes; `package.json` y `bun.lock` iguales al worktree y `bun.lock` sin cambios.
- **PDFKit:** renderer 4.9.0 + font 4.1.2 → una misma instancia física PDFKit 0.20.1.
- **TypeScript:** `bun x tsc --noEmit` normal, aprobado; chequeo estricto del preview con `vite/client` y `node`, aprobado.
- **ESLint:** 0 errores y 9 advertencias heredadas; coinciden con la línea base archivada.
- **Prettier/sintaxis:** comprobación de formato de README y componente PDF/accesibilidad aprobada; ambas suites Python analizadas sintácticamente sin generar `.pyc`.
- **Builds:** normal y preview aislado, ambos con código 0; se conservan en los logs sus advertencias no bloqueantes.
- **Pruebas Node:** 11 de procesamiento de fotos, 16 de filtros de Mi Vereda y 15 del modelo PDF: **42/42**.
- **Playwright focalizado:** **42 grupos aprobados**.
- **Playwright integral:** **76 grupos aprobados**, incluida matriz visual de 32 escenarios/capturas, AV-08, localizador de video y descargas PDF Público/Local.
- **Video/multimedia suplementaria:** **11 grupos aprobados**, con las pruebas de reproducción, ampliación, franja, orientación, cierre y foco.
- **PDF:** ambos documentos descargados por el navegador, no vacíos y verificados con Poppler.
- **Aislamiento:** las suites registraron cero solicitudes HTTP externas y cero errores de página; las comprobaciones del laboratorio verificaron cero llamadas a Supabase, cero intentos externos permitidos y ausencia de violaciones CSP.

Durante la validación inicial se detectó un tipo DOM inválido, que se corrigió a `HTMLElement`. También se encontró que el puerto 4183 servía un preview anterior: la suite definitiva se ejecutó contra un build final separado en 4184. El fixture de Emergencias no tiene una copia pública segura, de modo que “Ver imagen” debe seguir deshabilitado; la prueba final comprueba expresamente que no se revele. Los intentos iniciales y sus causas se conservan en los logs; las suites finales no flexibilizan las condiciones funcionales para obtener un resultado positivo.

## Deuda que permanece fuera de esta intervención

- `src/lib/mi-vereda-cartelera.ts` expone `estado_operativo`, pero no un campo separado para transitabilidad ni una colección de afectaciones.
- En `src/lib/vias-publicas.ts`, `estadoGeneralViaDe` y `condicionViaDe` consumen `estado_operativo`. El estado general del reporte y la condición vial no están representados de forma independiente en el modelo público.
- `src/lib/admin-report-actions.ts` conserva `aprobar_reporte`; para Vías deriva `p_estado_inicial` del nivel legado (`urgente` → `Cerrada`, `atencion` → `Precaución`, otro valor → `Habilitada`). Los controles del laboratorio no se conectan con esa operación.
- La migración local `supabase/migrations/20260823150000_admin_security_revision.sql` valida para Vías **Habilitada**, **Precaución**, **Afectada** y **Cerrada**, no **Sin confirmar**. El normalizador mantiene **Afectada** para lectura histórica; no es una opción nueva. No se comprobó qué migraciones están aplicadas en Supabase desplegado.
- El catálogo público de Servicios usa `agua`, `energia`, `senal`, `gas`, `recoleccion_basura` y `otro_servicio`; los códigos internos/RPC observados usan `agua`, `energia`, `senal`, `internet`, `luz` y `otro`. No existe equivalencia garantizada para todos los valores. Además, el detalle administrativo pendiente no expone el tipo de Servicio original. La operación real conserva temporalmente su selector dependiente del contrato y no puede garantizar una clasificación correcta hasta que la fase backend resuelva ambos defectos.
- La condición operativa real de Servicio comparte hoy `estado_operativo` con el estado general. Su separación también queda para backend.

## Requisitos pendientes de backend

1. Separar los conceptos de estado general del reporte/publicación, condición de transitabilidad y condición de Servicio; no reutilizar nivel, severidad ni `estado_operativo` para representar conceptos distintos.
2. Definir una representación persistente para la incertidumbre explícita. No asignar **Habilitada** por defecto. En Emergencias, distinguir una lista no decidida de una confirmación expresa de **Sin afectaciones**.
3. Determinar cómo relacionar una emergencia con múltiples afectaciones y validar integridad al agregar, quitar o editar. Este documento no diseña el esquema definitivo.
4. Reconciliar los catálogos de Servicios y exponer el tipo original en el detalle administrativo antes de permitir una reclasificación real.
5. Reutilizar en servidor los permisos existentes por rol y vereda para cada escritura; validar listas permitidas, integridad referencial y actualizaciones coherentes. La interfaz no es control de acceso.
6. Mantener lectura histórica de **Afectada** y no derivar condiciones nuevas desde niveles antiguos. Coordinar tipos, adaptadores, RPC, consultas públicas, privacidad, despliegue y reversión cuando se apruebe el contrato backend.
7. Retirar contratos, selector real de Vías y tipos/mapeos internos de severidad obsoletos solo después de que la sustitución backend esté implementada y validada. El Panel JAC permanece fuera de esta intervención.

No se realizaron commits, push, PR, merge ni despliegues. No se modificaron backend, Supabase, migraciones, RLS, RPC, autenticación, permisos reales ni `src/components/app-shell.tsx` o `src/routes/index.tsx`.
