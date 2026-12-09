# Requisitos backend para la purga definitiva de reportes

**Estado:** requisitos funcionales para planificación. La purga productiva y su operación backend no están implementadas ni autorizadas. La vista y el flujo actuales son una representación frontend DEMO; la bridge versionada permanece deshabilitada por defecto.

## Requisitos funcionales aprobados

La eliminación definitiva debe estar disponible solo para Superadmin y únicamente desde Historial, después de una confirmación explícita. La presencia u ocultamiento del control en la interfaz no constituye autorización efectiva. El servidor deberá volver a comprobar el rol y la elegibilidad antes de ejecutar la operación.

| Registro                                          | Elegibilidad funcional                      | Condición                                                                                                           |
| ------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Reporte rechazado                                 | Elegible para purga desde Historial         | Debe conservarse la trazabilidad mínima de que la acción administrativa ocurrió, conforme a una política pendiente. |
| Reporte aprobado con publicación cerrada          | Elegible para purga desde Historial         | La publicación relacionada debe estar cerrada y su relación con el reporte debe poder verificarse.                  |
| Publicación administrativa cerrada                | Elegible solo dentro del flujo de Historial | Debe verificarse el reporte de origen y eliminarse el conjunto relacionado de forma coordinada.                     |
| Reporte pendiente o en revisión                   | No elegible                                 | No debe existir purga definitiva de un registro todavía en gestión.                                                 |
| Reporte aprobado con publicación activa o abierta | No elegible                                 | La publicación no cumple la condición de cierre.                                                                    |
| Relación ausente, múltiple o inconsistente        | No elegible hasta revisión                  | No se debe adivinar qué reporte o publicación eliminar.                                                             |

Al completar la operación se deben retirar coordinadamente el reporte elegible, sus publicaciones relacionadas y las evidencias asociadas. El alcance de medios contempla hasta tres fotografías y un video. El proceso debe evitar registros y archivos huérfanos y conservar integridad referencial en los datos que permanezcan.

Un fallo parcial no debe presentarse como purga completada. El resultado debe permitir identificar qué quedó pendiente de eliminar y continuar de forma segura sin duplicar efectos. Los reintentos deben ser idempotentes y compatibles con solicitudes repetidas o concurrentes.

La trazabilidad administrativa mínima debe permitir confirmar quién autorizó la purga, qué ocurrió, cuándo y cuál fue el resultado. No se define aquí una tabla ni un formato de auditoría. Los motivos, metadatos y retención de ese registro requieren una decisión backend posterior.

La purga de datos del sistema no debe borrar copias PDF que el usuario ya descargó ni copias locales del autor. Una vez completada, se requiere notificar al autor y dejar un aviso persistente en Mis reportes que informe la eliminación y conserve el último estado conocido del reporte. La persona puede eliminar voluntariamente su historial exclusivamente local; esa acción no debe borrar registros ni evidencias del servidor.

Las políticas de retención, el efecto sobre el almacenamiento y el tratamiento de evidencias existentes deben definirse antes de activar la purga productiva. Una purga no debe interpretarse como eliminación de archivos descargados previamente ni de datos locales administrados por el autor.

## Decisiones de arquitectura pendientes

Los requisitos anteriores no seleccionan tecnologías ni mecanismos. La futura fase backend deberá definir y aprobar:

- Cómo validar la identidad Superadmin, el permiso efectivo y el estado del reporte en el servidor para cada solicitud directa, repetida o concurrente.
- Qué servicio o contrato coordinará los registros relacionales, publicaciones, referencias y objetos de Storage, y cómo manejará errores parciales sin declarar éxito antes de tiempo.
- Cómo se implementarán idempotencia, reintentos seguros, exclusión de ejecuciones simultáneas y recuperación después de una interrupción.
- Cómo se detectarán archivos huérfanos, referencias rotas, evidencias faltantes y relaciones inconsistentes antes de la eliminación.
- Qué atributos mínimos de auditoría se conservan, quién puede consultarlos y durante cuánto tiempo.
- Qué política de retención se aplica a cada estado, medio y copia, y cómo se evalúan requisitos legales, almacenamiento y capacidad.
- Cómo se identifica al autor y se entrega la notificación posterior sin exponer datos personales; qué hacer si la entrega falla o no existe un canal verificable.
- Cómo Mis reportes conserva el último estado conocido y el aviso permanente después de retirar la copia del registro remoto.
- Qué significa exactamente borrar una entrada local, y cómo se mantiene separada esa acción voluntaria de la purga remota.
- Qué tratamiento corresponde a archivos exportados, PDFs, copias locales y datos respaldados que ya no dependen del registro fuente.

Antes de implementar se deben revisar los contratos existentes, las políticas de acceso y Storage, las relaciones entre registros y evidencias, la concurrencia y la retención. No se autoriza reutilizar operaciones antiguas de borrado ni invocar RPC reales durante la fase frontend.

## Límites de esta documentación

Este documento no aprueba una RPC, función, migración, política RLS, operación de Storage ni cambio en notificaciones. Tampoco autoriza ejecutar eliminaciones reales. La guardia frontend DEMO solo permite validar presentación y flujo sintético; la seguridad efectiva, atomicidad, idempotencia, auditoría y permisos corresponden a una futura fase backend expresamente aprobada.
