# Etapa 3.4 — Dependencias pendientes para backend

La interfaz de Administradores y Cobertura de veredas implementada en esta etapa es una DEMO frontend. Sus fixtures y cambios se mantienen en memoria en un preview aislado. Las acciones no actualizan perfiles, asignaciones, permisos, auditoría ni Storage reales.

Antes de habilitar cualquier acción fuera de DEMO, el backend debe definir y aprobar explícitamente:

1. Persistencia, lectura autorizada y protección de teléfono y cargo comunitario declarado; esos campos no existen en el contrato de `perfiles` inspeccionado.
2. Fuente canónica de perfiles y diferencias entre `profiles` y `perfiles`, junto con la asociación con identidades de autenticación.
3. Estados finales de cuenta y asignación. El contrato cliente actual admite `perfiles.estado_cuenta` (`activa`, `suspendida`, `desactivada`) y `admin_asignaciones.estado` (`activa`, `revocada`); no resuelve por sí solo el significado definitivo de retirada ni la situación de asignación suspendida.
4. Contratos autorizados para suspensión, retirada, reactivación, asignación y reasignación; reautenticación u otras condiciones de seguridad si corresponden.
5. Regla aprobada para conservar, finalizar o liberar asignaciones al suspender o retirar. La DEMO conserva la asignación al suspender y la finaliza únicamente al retirar o reasignar, como representación de la decisión frontend aprobada, no como política backend definitiva.
6. Garantía transaccional/atómica de máximo un administrador activo por vereda y máximo una asignación territorial vigente por administrador; controles de concurrencia y respuesta ante cambios simultáneos.
7. Historial persistente e inmutable de aprobación, asignación, reasignación, suspensión, reactivación y retirada, incluidas fechas, actor, motivo, vereda anterior/nueva y correlación de la operación.
8. Auditoría administrativa efectiva, registro de actor/rol, integridad referencial y reconciliación de perfiles sin asignación, asignaciones huérfanas o asignaciones múltiples.
9. Fuente confiable y definiciones de las estadísticas de actividad (reportes gestionados, avisos publicados y última actividad); los valores de demostración no deben mostrarse como cifras reales.
10. Verificación de RPC existentes, su autorización, comportamiento transaccional y errores; no se reutilizarán como sustituto de contratos aprobados para las nuevas acciones.
11. Verificación de RLS, perfiles de ejecución y coexistencia potencial de políticas antiguas y nuevas. La validación del frontend no constituye garantía de autorización ni aislamiento de datos.
12. Catálogo territorial canónico, criterio de elegibilidad/inactividad y forma de determinar el total de veredas. La UI obtiene el total del catálogo recibido y no lo fija a 34.

## Requisitos pendientes de registro y solicitudes

Los siguientes puntos completan las omisiones específicas de registro, motivo y verificación telefónica. Son requisitos y decisiones pendientes para una futura fase; no definen tablas, RPC, proveedor SMS ni arquitectura.

13. **Payload de registro.** El proveedor versionado ejecuta `auth.signUp` y envía nombre, vereda solicitada y la marca `solicitud_admin`; el formulario también presenta teléfono y cargo, y recoge un motivo opcional. El contrato real no debe considerarse como si persistiera automáticamente esos campos. Confirmar cuáles se conservarán, su propósito, validación, acceso y retención, y comprobar que no se agreguen al payload hasta aprobar ese contrato.
14. **Motivo opcional de quien solicita.** La DEMO presenta `motivoSolicitante`, pero el proveedor real no lo proyecta. El campo existente `perfiles.solicitud_razon` se lee como motivo de rechazo; no debe reutilizarse para almacenar el texto del solicitante sin decisión expresa. Definir si se conserva el motivo opcional, su visibilidad para JAC/Superadmin, tratamiento de datos sensibles, edición y retención.
15. **Verificación telefónica.** `simulatedAdminPhoneVerification` es temporal, local y solo funciona en desarrollo; no envía SMS ni acredita la propiedad real del número. Definir el servicio real, consentimiento y propósito, normalización del número, expiración, reenvíos, intentos, límites de abuso, invalidación al cambiar el número y tratamiento de errores. La verificación de desarrollo nunca puede habilitar una cuenta o sustituir una decisión administrativa.
16. **Identidad y perfiles.** La fase backend deberá confirmar la fuente canónica entre `profiles` y `perfiles`, la asociación con la identidad Auth y los campos realmente vigentes. Mantener el requisito 2 sobre perfiles y el 3 sobre estados; no inferir sincronización ni actualizar identidades al aprobar una solicitud.
17. **Solicitud y asignación inicial.** `vereda_solicitada_id` expresa la preferencia solicitada y no constituye una asignación vigente. Definir cómo se valida la vereda activa y cómo una aprobación crea el estado de cuenta, la relación territorial y el evento histórico como una operación coherente. Aplican los requisitos 5–8 sobre vigencia, unicidad, concurrencia, integridad y auditoría.
18. **Autorización.** Confirmar en el servidor quién puede leer solicitudes y decidir su resultado, además de denegar las operaciones a usuarios sin sesión, público, JAC fuera de su alcance y cuentas no habilitadas. La guarda frontend introducida en esta etapa protege solo la interfaz nueva fuera de DEMO; no otorga ni garantiza permisos backend. Aplican también los requisitos 10–11 sobre RPC y RLS.

## Límites verificados de esta implementación

- El proveedor versionado de Administradores no importa el cliente Supabase y falla cerrado fuera del preview DEMO externo.
- Las acciones se habilitan únicamente en el módulo sintético de la DEMO aislada; no llaman RPC, Auth, Storage ni operaciones de escritura.
- La asignación suspendida no se considera cobertura activa ni se libera automáticamente.
- Los controles del frontend son preventivos y de presentación; no deben interpretarse como autorización efectiva.
