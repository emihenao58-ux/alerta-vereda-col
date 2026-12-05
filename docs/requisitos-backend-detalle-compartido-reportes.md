# Requisitos backend del detalle compartido de reportes

**Estado:** referencia para planificación; la integración backend no está implementada ni autorizada por este documento.\
**Actualizado:** 4 de diciembre de 2026.\
**Código de referencia:** PR [#30 — Rediseño integral del detalle compartido de reportes](https://github.com/emihenao58-ux/alerta-vereda-col/pull/30), integrada en `main` mediante `c7f0ea8697307312517b6ae1cff584402ef68e50`; PR [#29](https://github.com/emihenao58-ux/alerta-vereda-col/pull/29) también está integrada (`97a3ac77e5481102c7c4dad2b4ee4eacbd85f4e5`). La intervención frontend actual se prepara localmente en `feat/report-review-frontend-final`, todavía sin commit ni operación de integración.

> Este documento consolida requisitos y decisiones de producto; **no diseña el esquema de base de datos**, no elige tablas, RPC, enums, buckets ni políticas concretas y no autoriza cambios en Supabase. Antes de implementar backend hay que confirmar los requisitos pendientes con el propietario, inspeccionar el estado real del proyecto, reconciliar las migraciones versionadas con las aplicadas y aprobar un plan específico.

## Cómo interpretar esta referencia

- **Aprobado:** decisión funcional expresa del propietario. La aprobación de una presentación del laboratorio no equivale por sí misma a aprobar su persistencia o escritura real.
- **Hecho verificado:** comportamiento o estructura observados en el frontend, documentación o migraciones versionadas.
- **Pendiente backend:** contrato, persistencia, consulta, autorización o integración que aún falta.
- **Pendiente de decisión:** la evidencia disponible no basta para fijar un comportamiento definitivo. No completar el vacío mediante supuestos.
- **Excluido:** no incorporar durante esta integración sin autorización nueva.

Las referencias a migraciones describen **archivos locales versionados**; no demuestran qué migraciones están aplicadas en el proyecto Supabase desplegado.

## 1. Contexto y alcance

El detalle compartido unifica presentación de información, seguimiento, evidencia multimedia, datos complementarios y acciones contextuales. El componente `ReporteDetalleCompartido` tiene modos `publico`, `admin` y `local`; la reutilización de la presentación no concede por sí sola permisos ni define qué datos puede entregar el servidor.

| Contexto | Estado comprobado | Requisito/límite para backend |
|---|---|---|
| **Público** | Implementado en `/reportes/:id`. La ruta consume la cartelera actual por categoría, normaliza la visibilidad y monta el detalle compartido. Solo presenta registros que pasan las reglas de publicación; Emergencias conserva una excepción visual para reportes en revisión. | Definir consulta pública directa, estados permitidos, código público, datos de seguimiento y proyección de evidencia segura. No exponer IDs internos, estados privados ni campos administrativos como sustitutos del contrato público. |
| **Superadmin** | La tarjeta real de revisión muestra los controles de afectaciones de Emergencias y condiciones de Vías/Servicios. Sus selecciones son solo de presentación; la verificación real de esas tres categorías está bloqueada en botón, manejador y mutación. Avisos conserva la verificación existente y el rechazo conserva motivo obligatorio. El laboratorio sigue aislado mediante stubs. | Mantener el bloqueo hasta que los contratos aceptados guarden y recuperen los datos sin pérdida ni clasificación silenciosa. Preservar los flujos reales de Avisos/rechazo, permisos del servidor y trazabilidad; no convertir funciones del preview en operaciones reales por inferencia. |
| **Administradores de vereda** | El detalle nuevo no se integra aquí en esta intervención. El rol existente es `admin_vereda`; la asignación territorial existente no debe alterarse. | Si se reutiliza el detalle, limitar consultas y escrituras a la vereda autorizada en el servidor. La interfaz compartida no debe ampliar el alcance de las acciones del rol. |
| **Panel JAC** | Fuera del alcance funcional de la PR #30; no se modificó. | Una integración futura puede reutilizar presentación cuando sea compatible, pero las acciones deben limitarse a la vereda autorizada y a los permisos aprobados. No heredar automáticamente el conjunto de acciones de Superadmin. |
| **Mis reportes** | `/mis-reportes` reutiliza el modo `local` con el historial guardado en el dispositivo (`useReportesLocales`); no es una consulta de reportes persistidos en cuenta. | No afirmar que el historial local es respaldo o propiedad autenticada. Cualquier vista server-backed debe definir identidad/propiedad, retención y autorización antes de reemplazar o mezclar el almacenamiento local. |
| **Entidades institucionales** | `InformacionComplementaria` admite una presentación `institucional`; no se encontró un contrato aprobado de cuentas, roles o flujo institucional para esta intervención. | Mostrar atribución institucional solo si su origen y exposición pública se aprueban. No crear un rol institucional ni ampliar permisos a partir de ese tipo visual. |

### Estado del frontend administrativo en la intervención actual

- **Decisión de producto aprobada:** en la revisión de Superadmin se muestran seis afectaciones y dos opciones especiales excluyentes para Emergencias; Habilitada, Precaución, Cerrada y Sin confirmar para Vías; Normal, Intermitente, Interrumpido y Sin confirmar para Servicios. Las opciones empiezan sin selección. Avisos no incorpora controles categóricos y mantiene su flujo existente. El rechazo exige motivo no vacío después de recortar espacios.
- **Implementación verificada en código:** las selecciones de Emergencias/Vías/Servicios no se guardan ni se envían. En la aplicación principal la verificación real de esas categorías queda deshabilitada visualmente y detenida tanto por el manejador como por la función de mutación antes de llamar al adaptador `verificarReporteAdmin`/RPC `aprobar_reporte`. El bloqueo es temporal, no una sustitución del contrato backend.
- **Controles retirados de la tarjeta real:** se retiraron visualmente el selector legado `Nivel`, el selector de estado anterior de Emergencias y la edición/clasificación de tipo de Servicio. El detalle administrativo no entrega actualmente el tipo original de Servicio; por eso no se inventa ni se infiere.
- **Compatibilidad interna temporal:** se conserva el tipo/parámetro legado `nivel` requerido por el adaptador existente. El mapeo de `nivel` a transitabilidad no puede ejecutarse desde la revisión real de Vías mientras rija el bloqueo. Para Avisos el RPC actual no envía `nivel`; el selector oculto no crea por sí solo una clasificación pública nueva. No se modificó `src/lib/admin-report-actions.ts`.
- **Operaciones que permanecen:** Avisos conserva la confirmación y la llamada real preexistente cuando se confirma; el rechazo mantiene su operación actual y motivo obligatorio. La validación del cliente no reemplaza los permisos del servidor. En el preview, `adminBridge=off` selecciona el componente real con stubs fail-closed; no habilita Supabase real.
- **Condición para rehabilitar Emergencias/Vías/Servicios:** aprobar y comprobar un contrato que separe estado general/publicación de condición categórica; defina persistencia y lectura explícita de los estados aprobados, incluida incertidumbre y combinaciones de afectaciones; conserve la clasificación original/catálogo canónico de Servicios; trate registros históricos sin reinterpretarlos; valide rol, vereda, transición y datos en servidor; registre actor, fecha y cambios; y supere pruebas positivas/negativas de ida y vuelta, edición posterior, concurrencia y compatibilidad con datos existentes. Hasta satisfacerlo, el bloqueo debe permanecer.
- **Límites de decisión:** este cambio frontend no aprueba el contrato ni los permisos de «En atención», ni convierte el historial local de Mis reportes en historial de cuenta. Esos puntos siguen sujetos a las decisiones y aprobaciones descritas en RB-05, RB-07 y RB-13.

El resumen técnico amplio del Módulo 2 continúa en [`docs/modulo-2-auditoria-reportar-dependencias.md`](./modulo-2-auditoria-reportar-dependencias.md); el registro breve existente está en [`docs/pendientes-backend.md`](./pendientes-backend.md). La deuda específica de condiciones por categoría se conserva en [`docs/deuda-tecnica-transitabilidad-afectaciones.md`](./deuda-tecnica-transitabilidad-afectaciones.md). Este archivo agrega criterios de aceptación para el detalle, no reemplaza esos documentos.

## 2. Requisitos funcionales pendientes de backend

### RB-01. Separación del ciclo de vida y las condiciones por categoría

- **Finalidad y decisión:** mantener separado el estado general del reporte/publicación, el estado público, la condición vial, la condición del servicio y las afectaciones de una emergencia. La severidad genérica está descartada como funcionalidad del producto.
- **Comportamiento esperado:** el servidor entrega cada concepto con significado explícito. Ningún nivel heredado, severidad, texto de descripción o estado general debe asignar transitabilidad, condición de Servicio o afectaciones. El frontend no asigna valores por defecto silenciosos.
- **Contextos:** todos los que lean el detalle; las proyecciones públicas y administrativas pueden diferir en campos, no en la semántica del dato.
- **Estado frontend:** los controles de revisión real de Superadmin y el laboratorio presentan estados de categoría explícitos sin valor inicial; las selecciones de revisión real no se persisten y su verificación está bloqueada para Emergencias, Vías y Servicios. El laboratorio usa datos ficticios aislados.
- **Dependencias backend:** contrato normalizado que separe ciclo de vida y condiciones; compatibilidad de consultas, validaciones, escrituras y tipos.
- **Restricciones:** no reutilizar `nivel` ni `estado_operativo` para dos significados; no inventar estados públicos adicionales. La taxonomía pública aprobada sigue siendo **En revisión**, **Verificado y activo** y **Verificado y solucionado**, con la excepción provisional de Emergencias.
- **Validación/aceptación:** cambios de una condición no alteran el ciclo de vida ni otras condiciones; los registros sin dato no se clasifican como condición operativa; las consultas públicas no exponen estados internos.
- **Pendiente de decisión:** definir contrato canónico y migración histórica sin prescribir aquí estructura de tablas.

### RB-02. Emergencias: afectaciones múltiples y estados especiales

- **Finalidad y decisión:** permitir cero, una, varias o todas las afectaciones confirmadas, distinguiendo ausencia confirmada de información no confirmada.
- **Comportamiento aprobado:** las seis afectaciones de referencia son Daños materiales, Personas heridas, Personas desaparecidas, Personas fallecidas, Personas en situación de riesgo y Afectaciones ambientales. **Sin afectaciones** y **Afectaciones sin confirmar** son opciones explícitas, mutuamente excluyentes entre sí y con cualquier afectación concreta. Una selección vacía significa que no hay información confirmada; no equivale a confirmar que no hubo afectaciones.
- **Contextos:** captura/revisión administrativa autorizada y detalle público según las reglas de visibilidad. El laboratorio ya permite configurar estos escenarios en Público sin verificar el reporte.
- **Estado frontend:** los controles de afectaciones están disponibles en la tarjeta real de revisión administrativa y en fixtures aisladas; en la aplicación real la selección es solo presentacional y no se persiste ni se envía. La verificación real de Emergencias permanece bloqueada.
- **Dependencias backend:** representación de múltiples afectaciones, distinción entre lista vacía y confirmación expresa de ausencia, validación de combinaciones y capacidad de agregar, retirar o actualizar afectaciones con trazabilidad.
- **Restricciones:** no preseleccionar afectaciones; no inferirlas de texto/categoría; no mostrar conteos o afectaciones inventadas; una emergencia pendiente solo puede exponerse como provisional y con protección de evidencia.
- **Validación/aceptación:** pruebas positivas para ninguna confirmada, una, varias y todas; negativas para combinar estados especiales con afectaciones concretas; edición posterior preserva lo que no cambia y registra cada cambio; una lista vacía no se presenta como «Sin afectaciones».
- **Pendiente de decisión:** validar vocabulario definitivo/catálogos y reglas de modificación posterior. No se encontró aprobación para otros estados categóricos de Emergencias distintos de la lista confirmada y de los dos estados especiales anteriores; no restaurar etiquetas experimentales de mocks como estados persistentes. Estos estados de condición no sustituyen los estados generales del reporte.

### RB-03. Vías: transitabilidad y lectura histórica

- **Finalidad y decisión:** representar la transitabilidad como condición vial independiente del ciclo de vida del reporte.
- **Comportamiento aprobado:** opciones nuevas **Habilitada**, **Precaución**, **Cerrada** y **Sin confirmar**. **Afectada** se conserva para lectura de registros históricos, no como opción nueva del diseño definitivo.
- **Contextos:** información administrativa autorizada y detalle público de publicaciones visibles; en Superadmin, el laboratorio muestra escenarios ficticios.
- **Estado frontend:** la tarjeta real presenta las cuatro condiciones sin seleccionar ninguna; verificar Vías está bloqueado. El selector legado se retiró visualmente, pero el parámetro/contrato interno `nivel` y el mapeo de `aprobar_reporte` se conservan temporalmente por compatibilidad. Las opciones del laboratorio permanecen aisladas de operaciones reales.
- **Dependencias backend:** separar transitabilidad de `estado_operativo`, retirar la derivación desde `nivel` y mantener un adaptador explícito para `Afectada` histórica.
- **Restricciones:** no convertir un dato ausente en Habilitada, Precaución o Cerrada; no seleccionar automáticamente; no eliminar ni reinterpretar silenciosamente datos históricos.
- **Validación/aceptación:** los cuatro valores explícitos se conservan entre escritura/lectura; `Sin confirmar` no se muestra como condición confirmada; una publicación histórica `Afectada` conserva su presentación histórica y no aparece como opción nueva; estado público general sigue independiente.
- **Pendiente de decisión:** especificar cómo diferenciar ausencia de valor histórico de una confirmación expresa de «Sin confirmar» en el contrato persistente.

### RB-04. Servicios: condición y clasificación original

- **Finalidad y decisión:** separar condición operativa y tipo de Servicio, sin pérdida ni reclasificación silenciosa.
- **Comportamiento aprobado para presentación:** **Normal**, **Intermitente**, **Interrumpido** y una indicación explícita de **Sin confirmar**. La opción se muestra en la tarjeta real y el laboratorio como selección no persistida; su representación backend sigue pendiente.
- **Hecho comprobado:** el catálogo público usa `agua`, `energia`, `senal`, `gas`, `recoleccion_basura` y `otro_servicio`; contratos internos/RPC observados incluyen `agua`, `energia`, `senal`, `internet`, `luz` y `otro`. No hay equivalencia garantizada para todos los valores. El detalle administrativo pendiente no expone el tipo original en todos los casos. La tarjeta real solo muestra la condición seleccionable; la verificación está bloqueada y no se infiere ni edita el tipo ausente.
- **Contextos:** detalle público y revisión administrativa de Servicios. La misma condición no debe reinterpretarse como estado general.
- **Dependencias backend:** catálogo canónico aprobado; consulta del tipo original reportado; actualización que conserve historial; validación de los valores permitidos.
- **Restricciones:** no mapear automáticamente `internet` a `senal`, `luz` a `energia` ni `otro` a `otro_servicio` sin una regla aprobada; no asignar Normal como valor silencioso; no permitir reclasificación administrativa si el tipo original no es recuperable.
- **Validación/aceptación:** se presenta el tipo original en administración y la etiqueta pública correspondiente; los cuatro escenarios de condición permanecen independientes del estado general; lectura y actualización conservan los códigos históricos o informan explícitamente que no pueden clasificarse.
- **Pendiente de decisión:** definir catálogo canónico, tratamiento de códigos sin equivalencia y si «Sin confirmar» se almacena como estado explícito o ausencia de información.

### RB-05. Seguimiento con fechas reales

- **Finalidad:** reemplazar fechas sintéticas del laboratorio por eventos reales y verificables.
- **Comportamiento esperado:** entregar fecha de reporte, verificación, inicio de atención y solución/cierre cuando cada evento haya ocurrido; preservar atención histórica cuando el reporte ya fue solucionado. La etapa **En revisión** no debe mostrar fecha ni hora de verificación/atención/solución. Las fechas no se derivan del estado actual ni del instante de consulta.
- **Contextos:** detalle público con hitos divulgables y detalle administrativo con trazabilidad suficiente.
- **Estado frontend:** `SeguimientoReporte` acepta fechas distintas para reporte, verificación, atención actual/histórica y cierre; el laboratorio usa valores sintéticos. El componente presenta hora y fecha en zona `America/Bogota`.
- **Dependencias backend:** timestamps reales con zona/offset inequívoco para las transiciones; distinguir registro/captura de publicación, revisión/verificación, atención, rechazo y cierre; asociar actor y resultado en la auditoría administrativa.
- **Restricciones:** no poner fecha en el hito «En revisión»; no reutilizar `revisado_en` como si siempre acreditara verificación pública; no mostrar fechas inexistentes como cero/ahora.
- **Validación/aceptación:** una secuencia revisión → verificación → atención → solución conserva orden e instantes reales; atención histórica sigue visible tras solucionar; zona horaria y límites de fecha se verifican; estados sin transición no reciben fecha inventada.
- **Pendiente de decisión:** contrato fuente de cada hito, precisión/retención del historial y qué eventos son públicos frente a solo administrativos.

### RB-06. Verificación, rechazo y motivo

- **Finalidad y decisión:** mantener revisión administrativa explícita sin publicar reportes normales antes de verificarlos.
- **Comportamiento esperado:** verificación solo en estados elegibles y con los datos requeridos; rechazo exige motivo no vacío después de recortar espacios. El motivo y el resultado quedan asociados a la acción administrativa y se puede reconstruir su historial. Un reporte rechazado no se publica por defecto.
- **Contextos:** operaciones reales actuales de Superadmin; futura autorización de admin_vereda debe respetar su vereda. El preview intercepta y simula las operaciones en memoria.
- **Estado frontend:** el formulario de rechazo aparece bajo demanda, valida espacios, permite cancelar/limpiar/restaurar foco; el preview con stubs no escribe. Con el puente DEMO apagado, Avisos conserva la verificación preexistente; Emergencias, Vías y Servicios quedan bloqueados antes del adaptador real. El rechazo conserva su ruta de operación real, sujeta a confirmación y motivo.
- **Dependencias backend:** conservar y documentar los contratos reales actuales (`aprobar_reporte`/`rechazar_reporte` y adaptadores); validar estado, actor, vereda y motivo en servidor; guardar motivo y auditoría de resultado.
- **Restricciones:** la validación del formulario no es control de acceso; no exponer el motivo al público; no duplicar aprobación/rechazo por reintentos; no aceptar un rechazo sin motivo útil.
- **Validación/aceptación:** pruebas de rol autorizado/no autorizado, motivo vacío/solo espacios/válido, cancelar sin cambio, transición una sola vez, concurrencia/reintento, motivo visible solo al contexto autorizado y reporte rechazado fuera de consultas públicas.
- **Pendiente de decisión:** política de retención y edición del motivo, tratamiento visible del rechazo en el historial privado y alcance de admin_vereda.

### RB-07. Acciones de publicaciones y «En atención»

- **Finalidad:** preservar las acciones de ciclo de vida sin confundir una condición de categoría con estado de publicación.
- **Estado comprobado:** el sistema existente contiene operaciones administrativas para aprobar, rechazar, cerrar y retirar; el detalle compartido añade una simulación de «Marcar en atención» solo en DEMO. El marcador de atención en la vista pública es una anotación de seguimiento, no una cuarta etiqueta pública aprobada.
- **Comportamiento requerido para planificar backend:** documentar transiciones permitidas de activar, atender, solucionar, cerrar sin solución y retirar; habilitarlas solo a los roles/estados aprobados; conservar historial y actualizar las proyecciones públicas conforme al mapa de estados oficial.
- **Contextos:** Superadmin actual; posible admin_vereda/Panel JAC únicamente después de aprobar alcance territorial y acciones permitidas. Público recibe solo la proyección autorizada.
- **Restricciones:** «En atención» no puede ejecutarse como operación real por la sola existencia del botón DEMO. No mostrar automáticamente `no_solucionado`, `retirado` o `rechazado` como estados públicos; los cierres y retiros actuales no deben duplicarse con una nueva lógica.
- **Validación/aceptación:** transiciones no elegibles son denegadas en servidor; doble envío y concurrencia no duplican evento; una solución conserva atención histórica; cierre sin solución no aparece como solucionado; retirar elimina de las consultas públicas según política aprobada y deja trazabilidad administrativa.
- **Pendiente de decisión:** aprobar expresamente si «Marcar en atención» será una operación productiva, sus estados de origen/destino, los roles autorizados y las reglas públicas/históricas.

### RB-08. Actualización posterior de condiciones y afectaciones

- **Finalidad:** permitir corregir o completar datos objetivos sin volver a verificar/republicar de forma inconsistente.
- **Comportamiento requerido:** cambios posteriores a condiciones de Vías/Servicios y afectaciones de Emergencias deben actualizar las vistas apropiadas y preservar el valor anterior, quién lo cambió y cuándo.
- **Contextos:** administradores autorizados; lectura pública conforme a la proyección actualizada.
- **Estado frontend:** el laboratorio permite cambiar controles directamente desde Público y observar el detalle ficticio al instante; eso no ejecuta una escritura.
- **Dependencias backend:** operación autorizada de actualización, validación del dominio y registro de auditoría; actualización coherente de caches/consultas.
- **Restricciones:** no asignar defaults ni cambiar el estado general como efecto colateral; no admitir una edición desde un rol o vereda ajenos; no sobreescribir sin rastro el hecho originalmente reportado.
- **Validación/aceptación:** probar añadir/quitar una afectación, cambiar una condición, error/reintento, doble solicitud, usuario territorial distinto y lectura posterior desde Público/Superadmin; cambios deben persistir solo en la vereda y reporte autorizados.
- **Pendiente de decisión:** quién puede corregir tras publicación, si se requiere motivo de modificación y qué campos se congelan al solucionar/retirar.

### RB-09. Evidencias multimedia y privacidad

- **Finalidad y requisito aprobado:** cerrar la brecha entre el flujo de Reportar (hasta tres fotos y un video de hasta 15 s/15 MB) y el contrato antiguo que expone un único `foto_url`.
- **Comportamiento esperado:** relacionar cada evidencia con el reporte y su tipo; conservar metadatos disponibles de captura/ingreso, dimensiones y duración; soportar imágenes y video autorizados, derivados optimizados y ciclo de vida coherente.
- **Contextos:** Público recibe solo evidencias autorizadas; administración accede según rol/vereda; reportes locales continúan separados; Emergencias pendientes requieren privacidad reforzada.
- **Estado frontend:** galería reutilizable, carga bajo demanda, visor y marca visual existen; el laboratorio usa archivos sintéticos locales. La cartelera real aún no proporciona la colección persistente. El componente evita descargar la evidencia pública existente de una Emergencia no verificada.
- **Dependencias backend:** contrato para evidencia múltiple, almacenamiento y consulta; controles de acceso de Storage/URLs; derivados públicos optimizados y miniatura físicamente desenfocada para la excepción provisional; borrado/retención y metadatos.
- **Restricciones:** CSS blur no protege el original; ningún original privado debe ser accesible mediante URL pública; una marca visual del navegador no equivale a alterar el archivo original; no subir fixtures o datos sensibles sin una autorización específica.
- **Validación/aceptación:** acceso anónimo a originales denegado; acceso administrativo limitado; miniatura de emergencia pendiente no permite reconocer personas/objetos; tipos/duración/tamaño/orden/cantidad se validan; rutas vencidas/revocadas y estados sin evidencia presentan fallos seguros; pruebas móvil/conexión lenta.
- **Pendiente de decisión:** contrato definitivo de tipos/metadatos, procesamiento de derivados, retención y alcance de copias/descargas administrativas.

### RB-10. Información complementaria, autoría y ubicación

- **Finalidad:** presentar referencia del lugar y atribución solo cuando sus datos sean válidos y su exposición esté permitida.
- **Estado frontend:** el acordeón compartido puede mostrar `referencia` y «Reportado por» como Comunidad, nombre o entidad institucional; el detalle calcula ubicación desde los campos actuales sin inferir coordenadas.
- **Contextos:** Público solo con campos autorizados; Superadmin con necesidad operativa; Mis reportes solo con datos del propio contexto; una atribución institucional está condicionada a una futura aprobación.
- **Dependencias backend:** distinguir el dato de referencia textual de coordenadas; entregar proyecciones mínimas según audiencia; normalizar origen/atribución solo si se aprueba; definir precisión y acceso geográfico.
- **Restricciones:** el nombre de una persona, la ubicación precisa, identidad del reportante y notas administrativas son sensibles. El tipo de presentación `institucional` no autoriza un rol ni demuestra que la entidad esté validada. No añadir mapa, compartir coordenadas o detectar GPS sin decisión específica.
- **Validación/aceptación:** campos opcionales vacíos no generan bloques falsos; una consulta pública no revela datos privados; precisión de coordenadas respeta la política aprobada; roles distintos reciben únicamente los campos permitidos.
- **Pendiente de decisión:** qué nombres/atribuciones pueden divulgarse, cómo verificar entidades institucionales y qué precisión de ubicación es segura para cada categoría.

### RB-11. Detalle directo, código público y Compartir enlace

- **Finalidad y decisión aprobada:** mantener ID interno técnico separado de un código público corto `AV-XX-0001`, donde `XX` son dos letras aleatorias y el sufijo es una secuencia global consecutiva iniciada en `0001`.
- **Comportamiento esperado:** asignación única y concurrente segura, lectura pública autorizada y posibilidad de consultar/copiar el código; conservarlo conforme a reglas aprobadas de retención. Un enlace compartido debe resolver a contenido público permitido y no servir como mecanismo de autorización.
- **Estado frontend:** la ruta actual `/reportes/:id` usa temporalmente el ID de publicación y busca en consultas de cartelera; el código no está implementado. «Compartir enlace» es un mensaje de próximamente, no comparte actualmente.
- **Dependencias backend:** generación segura/unicidad y búsqueda por código; contrato de consulta directa y reglas de visibilidad para activos, solucionados, rechazados y retirados. La URL/ruta canónica aún no está seleccionada.
- **Restricciones:** no usar ID interno como sustituto del código público; no inventar códigos en cliente; un enlace no debe hacer públicos reportes pendientes normales ni evidencias protegidas.
- **Validación/aceptación:** pruebas de concurrencia y unicidad, búsqueda de código válido/inexistente, conservación al cambiar de estado, permisos de datos, enlace copiado que abre el mismo detalle autorizado y no revela contenido retirado/no público.
- **Pendiente de decisión:** forma de la URL, búsqueda por código, comportamiento de Compartir (portapapeles/Web Share y fallback) y tratamiento de enlaces al cambiar visibilidad.

### RB-12. PDF y descarga

- **Hecho auditado:** el PDF se genera y descarga desde el frontend actual en los contextos Público y Local. Las salidas sintéticas se inspeccionaron y son válidas. El bloqueo de PDFKit quedó resuelto de forma reproducible usando Bun 1.4.5 y `bun install --frozen-lockfile`: renderer 4.9.0 y font 4.1.2 resuelven a una misma instancia física de PDFKit 0.20.1. No se cambiaron dependencias, `package.json` ni `bun.lock`.
- **Estado backend:** no se identificó un defecto de generación PDF pendiente que exija backend. La dependencia futura es la integridad de la proyección de datos, fechas, código público y evidencia autorizada.
- **Restricciones:** no convertir este hallazgo en permiso para cambiar plantilla, datos, diseño o descarga. El PDF debe respetar las mismas reglas de privacidad que la vista; no incluir ID interno, campos privados, motivo de rechazo ni original de evidencia no autorizado.
- **Validación/aceptación futura:** comparar los campos impresos con la respuesta pública autorizada, revisar redacción/fechas/identificador, probar sin evidencia y con evidencia derivada, y confirmar que ningún campo administrativo se filtró. Reutilizar las pruebas de PDF existentes; no repetir ahora.
- **Pendiente de decisión:** no se solicita implementar una generación PDF server-side; cualquier cambio de ese modelo requiere aprobación separada.

### RB-13. Mis reportes y propiedad del usuario

- **Finalidad:** preservar la distinción entre el historial local actual y un eventual historial respaldado por servidor.
- **Estado frontend:** `/mis-reportes` usa almacenamiento local del dispositivo y abre `ReporteDetalleCompartido` en modo `local`. No confirma recepción en servidor, respaldo, publicación ni sincronización entre dispositivos.
- **Pendiente backend:** no hay decisión aprobada en esta intervención para reemplazarlo por un historial persistente de cuenta. Si se plantea en otra fase, definir propietario autenticado, lectura/edición/borrado, sincronización, retención y conciliación con datos locales.
- **Restricciones:** no mezclar automáticamente el reporte local y el reporte persistente ni atribuir al usuario autenticado un registro creado localmente; evitar exponer contenido de reportes ajenos.
- **Validación/aceptación:** cuando exista contrato aprobado, pruebas negativas de acceso cruzado entre usuarios, separación de cuentas/dispositivos, manejo de sesión expirada, borrado y estados de sincronización.
- **Pendiente de decisión:** aprobar o no una futura migración del historial a cuenta/servidor y política de respaldo.

## 3. Seguridad y permisos transversales

La autorización siempre debe comprobarse en servidor. Ocultar botones, validar formularios, montar un modo de componente o usar un puente DEMO no equivale a control de acceso. Los siguientes criterios aplican a todas las operaciones y consultas:

1. **Rol:** conservar roles existentes; no crear roles por la presentación `institucional` ni por la reutilización del componente. Confirmar que Superadmin/admin_vereda tienen exactamente el permiso funcional esperado.
2. **Vereda:** toda consulta o escritura territorial de `admin_vereda` debe derivar/validar la vereda autorizada desde la sesión o contexto confiable del servidor y rechazar IDs de otras veredas. No confiar en un `vereda_id` enviado por el cliente.
3. **Lectura pública/privada:** exponer solo el conjunto de estados públicos aprobado; mantener internos `rechazado`, `retirado`, `no_solucionado` u otros hasta que exista regla explícita. Filtrar motivo de rechazo, identidad, referencias privadas y notas administrativas.
4. **Evidencias:** comprobar permisos tanto en consulta como en Storage/URL; garantizar inaccesibilidad al original privado, con especial atención a Emergencias pendientes. Revisar caché, expiración y revocación de URLs.
5. **Validación:** verificar en servidor valores permitidos, categoría/condición compatibles, estado previo, relación con reporte/vereda y reglas de incertidumbre. Rechazar valores desconocidos de forma segura; no normalizarlos a un estado operativo.
6. **Trazabilidad:** conservar actor, acción, fecha, resultado y cambios antes/después de verificación, rechazo, edición de condición/afectaciones, atención, cierre, retiro y purga, conforme a una retención aprobada.
7. **Operaciones duplicadas y concurrencia:** asegurar que reintentos, doble clic, respuestas tardías o dos administradores concurrentes no dupliquen transiciones ni pierdan actualizaciones. La UI deshabilitada mientras carga es solo una defensa de experiencia.
8. **Privacidad:** minimizar nombre, ubicación exacta, datos de emergencia y referencias; definir qué se divulga por audiencia; el modo de detalle compartido no debe ensanchar los datos disponibles.

**Criterio de seguridad:** el backend se considera aceptable solo después de pruebas de autorización positiva y negativa por rol, vereda, titularidad y audiencia, además de pruebas directas a las interfaces de datos y almacenamiento. La auditoría frontend no acredita RLS, políticas de Storage ni permisos en producción.

## 4. Dependencias temporales, migraciones y elementos descartados

### Deuda a retirar o sustituir después de aprobar el contrato nuevo

- La severidad genérica está descartada en el diseño definitivo. Deben retirarse, tras verificar todas las dependencias, los contratos internos `nivel`/severidad, etiquetas, mapeos y parámetros que solo existan para esa presentación. Se conservan temporalmente únicamente donde una operación real dependa de ellos; no son funcionalidad a reactivar.
- El selector visual legado `Nivel` y los controles reales antiguos de estado de Emergencias/tipo de Servicio se retiraron de la tarjeta. Se conservan temporalmente los tipos, estados internos y parámetros requeridos por `verificarReporteAdmin`; la transición de backend debe retirarlos o sustituirlos solo después de confirmar dependencias.
- La implementación existente de `aprobar_reporte` conserva el mapeo legado de `nivel` a transitabilidad (`urgente` → Cerrada, `atencion` → Precaución y otros valores → Habilitada). No corresponde al modelo definitivo ni se usa desde la revisión real de Vías mientras el bloqueo esté activo; tampoco debe trasladarse a los controles de presentación.
- Contratos/migraciones locales de Vías todavía aceptan **Afectada** como valor de escritura; la decisión de producto conserva ese valor solo para lectura histórica y adopta **Sin confirmar** como opción nueva de preview. La migración local observada no admite `Sin confirmar` en esa validación.
- La migración local `20260823150000_admin_security_revision.sql` valida Vías con Habilitada, Precaución, Afectada y Cerrada; para Servicios reconoce Normal, Intermitente e Interrumpido. El estado **Sin confirmar** no está incluido como valor persistente en esas validaciones locales. Su tratamiento debe definirse en la integración; no es autorización para modificar esa migración ahora.
- La condición de Servicio y el estado general comparten actualmente `estado_operativo`; Servicios conserva una divergencia de códigos entre catálogo público y contratos/RPC, y el detalle administrativo no expone siempre el tipo original. No inferir equivalencias.
- La existencia local de funciones auxiliares de admin_vereda o de migraciones no demuestra el estado de despliegue. El inventario de migraciones aplicadas, tipos generados, RLS y Storage en el proyecto real sigue pendiente; no se consultó Supabase para elaborar este documento.

### Funcionalidad aprobada solo para laboratorio o excluida

- En el laboratorio, las opciones de Emergencias/Vías/Servicios y sus cambios inmediatos en la vista pública, la verificación/rechazo DEMO, «En atención» DEMO, comentarios y evidencias sintéticas operan en memoria/local. En la tarjeta real de Superadmin, las nuevas selecciones de categoría también son solo presentacionales y la verificación de esas tres categorías permanece bloqueada. Nada de ello es persistencia de producto.
- Los dos estados especiales de afectaciones (**Sin afectaciones** y **Afectaciones sin confirmar**) sí fueron aprobados para su presentación aislada; no deben confundirse con estados generales nuevos ni persistirse sin contrato aprobado.
- No se encontró un nombre verificable de otro estado categórico de Emergencias aprobado/descartado que deba migrarse. Por tanto, cualquier estado experimental adicional distinto de los impactos y estados especiales listados queda fuera hasta obtener una decisión expresa.
- **Apoyo requerido y coordinación comunitaria** no se incorpora como requisito aprobado ni como campo/acción backend.
- No modificar el Panel JAC en esta fase documental ni abrir flujos institucionales o nuevas capacidades de GPS/mapa por inferencia.

### Paso de preparación obligatorio antes de una futura fase backend

1. Inspeccionar el repositorio y migraciones vigentes en la fecha de autorización.
2. Comparar las migraciones versionadas con el registro de migraciones aplicadas en el proyecto real, sin ejecutar cambios durante el inventario.
3. Confirmar contratos, funciones, tipos generados, RLS, Storage y operaciones efectivamente en uso; distinguir hechos de la copia local de hechos del despliegue.
4. Resolver las decisiones abiertas de este documento con el propietario y aprobar un plan por alcance antes de diseñar/implementar.

## 5. Integración futura del Panel JAC

**Fuera del alcance actual:** no se modificó el Panel JAC ni se incorporó a él el nuevo flujo. La reutilización futura puede considerar la estructura y presentación compartidas del detalle, pero no hereda permisos por reutilizar componentes.

Para una integración autorizada:

- Mantener el rol existente `admin_vereda`; no crear un rol ni un acceso institucional a partir de este documento.
- Restringir en servidor cada lectura/escritura a la vereda asignada al administrador, aunque el cliente altere identificadores, cambie de ruta o llame directamente a RPC/Storage.
- Aprobar explícitamente qué acciones podrá realizar en su propia vereda; no asumir que puede verificar, rechazar, modificar estados, cerrar, retirar, purgar o leer datos sensibles porque Superadmin pueda hacerlo.
- Entregar al detalle una proyección de campos acorde a esa acción y audiencia; motivo de rechazo, identidad y evidencia original requieren permisos específicos.
- Separar la selección territorial del Panel de la autorización real: el contexto seleccionado no puede ampliar los registros permitidos.
- Probar tanto rol/vereda correctos como intentos de otra vereda, rol inactivo, sesión vencida, estado no elegible y escritura directa sin UI.

Los permisos y acciones concretos del Panel JAC deben aprobarse con el propietario si exceden las políticas/operaciones ya establecidas. Este documento no las redefine.

## 6. Criterios globales de aceptación para cerrar backend

La integración del detalle compartido no se considera terminada hasta que se cumpla todo lo siguiente:

- [ ] El contrato separa de forma inequívoca estado general/publicación, condición de Vías, condición de Servicios y afectaciones de Emergencias.
- [ ] Las consultas públicas exponen solo estados aprobados y la excepción provisional de Emergencias conforme a privacidad; no publican estados internos por normalización accidental.
- [ ] Afectaciones múltiples, ausencia confirmada e incertidumbre se conservan como conceptos distintos; Vías/Servicios no reciben valores por defecto.
- [ ] Se conserva `Afectada` solo para lectura histórica según regla aprobada; no existe una clasificación automática desde severidad/nivel.
- [ ] Tipo original de Servicio visible a administradores y catálogo canónico documentado, con valores históricos tratados explícitamente.
- [ ] La cronología usa marcas temporales de eventos reales, respeta la ausencia de fecha/hora del hito En revisión y conserva atención histórica.
- [ ] Verificación, rechazo, cierre, retiro y cualquier atención real permitida validan el estado previo, rol, vereda y datos; rechazo exige motivo válido y la auditoría puede reconstruirse.
- [ ] Actualizaciones posteriores de condición/afectaciones son trazables y no sobrescriben silenciosamente el historial.
- [ ] Evidencias múltiples respetan límites acordados y no exponen original privado; el caso de Emergencia pendiente está probado con rutas anónimas, Storage y derivado seguro.
- [ ] El detalle directo, código público y eventual compartir no eluden privacidad ni usan UUID interno como código público.
- [ ] Los datos complementarios, identidades institucionales/personales y ubicación se divulgan únicamente conforme a decisiones aprobadas y mínimo necesario.
- [ ] PDF, consulta pública y vista web usan proyecciones coherentes; no incluyen datos ocultos ni evidencias sin autorización.
- [ ] Admin_vereda/Panel JAC/Mis reportes se prueban con separación territorial/propietario solo cuando exista un contrato aprobado para esos contextos.
- [ ] Migraciones locales y aplicadas, tipos, RLS, Storage y despliegue se concilian y revisan; cambios se autorizan y despliegan mediante un plan con reversión.
- [ ] Pruebas automatizadas positivas y negativas cubren nuevos contratos; se realizan pruebas manuales de seguridad correspondientes sin usar datos reales no autorizados.

Los criterios anteriores no reemplazan la revisión de accesibilidad ni las pruebas visuales ya aprobadas; tampoco convierten pruebas frontend en garantía de seguridad backend.

## 7. Decisiones pendientes para aprobación del propietario

Antes de implementar, resolver como mínimo:

1. Contrato canónico para separar lifecycle, transitabilidad, estado de Servicios y afectaciones.
2. Valores y validaciones persistentes de «Sin confirmar», incluyendo datos históricos nulos.
3. Catálogo único de Servicios y mapeo de códigos heredados no equivalentes.
4. Semántica/permiso/estados de origen de la operación real «Marcar en atención».
5. Tratamiento público e histórico de `rechazado`, `no_solucionado` y `retirado`.
6. Forma del código/consulta/URL compartible y reglas de visibilidad al cambiar un estado.
7. Campos del historial de eventos, visibilidad de fechas/actores y retención de motivo de rechazo.
8. Política de corrección posterior, bloqueos al cerrar/retirar y registro de cambios.
9. Contrato de evidencias, procesamiento/derivados, original privado, eliminación/retención y atribución.
10. Exposición pública del nombre del reportante, atribución institucional y precisión de ubicación.
11. Si Mis reportes seguirá local o tendrá persistencia de cuenta; propietario y sincronización.
12. Alcance exacto de administración por vereda y permisos del Panel JAC.
13. Estado real de migraciones, RLS, funciones, Storage y tipos desplegados.

Estos puntos son decisiones abiertas, no propuestas aprobadas. No incluir **Apoyo requerido y coordinación comunitaria** en el alcance.

## 8. Referencias técnicas y de auditoría

### Documentación de decisión

- [`docs/modulo-2-auditoria-reportar-dependencias.md`](./modulo-2-auditoria-reportar-dependencias.md): estados públicos §4.5; código público §4.8; propuestas del detalle §5.6 y mapeo §5.7; evidencias §5.8 y §6.4–6.7; estados/auditoría §6.8; código público §6.10; dependencias por área §8; relaciones de gestión/rol §9.
- [`docs/deuda-tecnica-transitabilidad-afectaciones.md`](./deuda-tecnica-transitabilidad-afectaciones.md): decisiones sobre severidad, migraciones, estados por categoría y requisitos backend.
- [`docs/pendientes-backend.md`](./pendientes-backend.md): índice breve de brechas de contratos públicos, evidencias, tipos y seguimiento.
- [PR #29](https://github.com/emihenao58-ux/alerta-vereda-col/pull/29), fusionada en `97a3ac77e5481102c7c4dad2b4ee4eacbd85f4e5`, y [PR #30](https://github.com/emihenao58-ux/alerta-vereda-col/pull/30), fusionada en `c7f0ea8697307312517b6ae1cff584402ef68e50`.

### Componentes, adaptadores y contratos frontend

- `src/components/reportes/reporte-detalle-compartido.tsx`
- `src/components/reportes/seguimiento-reporte.tsx`
- `src/components/reportes/galeria-evidencias.tsx`
- `src/components/reportes/evidencia-publica.tsx`
- `src/components/reportes/informacion-complementaria.tsx`
- `src/components/reportes/descarga-reporte-pdf.tsx`
- `src/components/admin/reporte-detalle-acciones.tsx`
- `src/routes/reportes.$id.tsx`, `src/routes/mis-reportes.tsx`
- `src/lib/reportes-publicos.ts`, `src/lib/vias-publicas.ts`, `src/lib/servicios-publicos.ts`, `src/lib/admin-report-actions.ts`, `src/lib/mi-vereda-cartelera.ts`, `src/lib/reportes-pdf-datos.ts`, `src/lib/alerta.ts`
- Migraciones **locales** de referencia: `supabase/migrations/20260816133818_f22657ae-4cf3-4f05-88d5-2cbea236c402.sql` y `supabase/migrations/20260823150000_admin_security_revision.sql`.

### Fixtures y evidencia existente (no repetida en esta tarea)

- `tests/preview/fixtures.ts`, `tests/preview/isolation-guard.ts`, `tests/preview/validate_preview.py` y `tests/preview/validate_final_adjustments.py`.
- La auditoría final registrada reportó 42 grupos Playwright focalizados, 76 integrales, 11 de video/multimedia, 42 pruebas Node, builds normal/aislado y TypeScript aprobados; ESLint tuvo 0 errores y 9 advertencias heredadas. Los escenarios del laboratorio verificaron aislamiento de red/Supabase. Esos resultados son evidencia del frontend aislado y **no** validan persistencia, RLS, permisos o Storage desplegados.

## Registro de alcance de este documento

Este documento se preservó y actualizó para reflejar los merges de PR #29/#30 y los requisitos de la intervención frontend `feat/report-review-frontend-final`. En esta rama se modifica la tarjeta de acciones del Superadmin y su validador aislado; no se cambia Supabase, backend, migraciones, RLS, RPC, permisos ni Panel JAC. A la fecha de esta actualización no se ha creado commit, push, Pull Request ni merge para la rama actual; esas operaciones siguen excluidas sin autorización posterior.
