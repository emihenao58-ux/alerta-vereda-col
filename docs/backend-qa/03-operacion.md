# Operación del laboratorio

Todos los comandos se ejecutan desde la raíz del repositorio. El orquestador
resuelve el directorio del laboratorio a partir de su propia ubicación, prepara la
red, lanza las CLI con un entorno mínimo y comprueba el resultado.

| Acción | Comando | Qué hace |
| --- | --- | --- |
| Verificar | `node scripts/backend-qa/laboratorio.mjs verificar` | Configuración, entorno, vinculación, motor y plan de red. No arranca nada. |
| Preparar red | `… red` | Crea la red del laboratorio si no existe; reutiliza la propia. |
| Arrancar | `… arrancar` | Modo sin interfaz (sin Studio ni pg-meta). |
| Arrancar con Studio | `… arrancar --con-estudio` | Modo visual desde el principio. |
| Encender Studio | `… estudio encender` | Activa Studio y pg-meta sin perder datos. |
| Apagar Studio | `… estudio apagar` | Los detiene; el resto sigue en marcha. |
| Estado | `… estado` | `supabase status` con las claves enmascaradas. |
| Publicación | `… publicacion` | Falla si algo se publica fuera de localhost. |
| Pruebas | `… pruebas` | pgTAP sobre el esquema ficticio. |
| Pruebas | `… pruebas` | pgTAP sobre el esquema ficticio (6 archivos, 97 comprobaciones). |
| Pruebas de API | `… api` | Integración HTTP contra la API local: usuarios ficticios, RLS por petición y limpieza. |
| Lint | `… lint` | `supabase db lint`, consultivo. |
| Reconstruir | `… reiniciar` | `db reset`: recrea la base y aplica migraciones. |
| Detener | `… detener` | Para y verifica que no quede ningún contenedor del laboratorio. |
| Pruebas de los scripts | `node --test scripts/backend-qa/*.test.mjs` | 67 pruebas. |
| Controles negativos | `node scripts/backend-qa/controles-negativos.mjs` | Comprueba que las herramientas **detectan** fallos. Necesita el laboratorio en marcha. |
| Ciclo completo | `node scripts/backend-qa/ciclo-completo.mjs` | Repite el ciclo de vida entero y mide tiempos y códigos de salida. |

> `node --test scripts/backend-qa/` con el directorio no funciona en Node 22: debe
> usarse el patrón `*.test.mjs`.

Toda acción distinta de `verificar` ejecuta primero la guardia. Si la
configuración no es la del laboratorio, si el entorno contiene variables
sensibles, si existe un estado de vinculación o si el contexto de Docker no es el
local, el comando no llega a ejecutarse.

Un destino de conexión se valida añadiéndolo a `verificar`:

```bash
node scripts/backend-qa/laboratorio.mjs verificar \
  --url postgresql://postgres:postgres@127.0.0.1:54332/postgres
```

Solo se aceptan hosts locales, los puertos del laboratorio, los protocolos
`postgres`, `postgresql`, `http` y `https`, y las credenciales de demostración. El
destino se muestra con las credenciales ocultas (`postgresql://***@…`), tanto si se
acepta como si se rechaza.

## Los dos modos de Studio

El modo predeterminado excluye `studio` y `postgres-meta`, que son los dos
servicios que solo sirven para la interfaz gráfica. Es el modo de GitHub Actions y
el recomendado en Manus.

Para inspeccionar el esquema, `estudio encender` arranca ambos contenedores en unos
3 segundos si ya existen; si es la primera vez, hace una parada y un arranque
completos de unos 19 segundos que conservan el volumen y los datos ficticios.
`estudio apagar` los detiene en unos 4 segundos y deja PostgreSQL y el resto en
marcha, de modo que se puede volver al modo sin interfaz sin reiniciar nada más.

pgTAP y DB Lint funcionan en ambos modos porque trabajan contra PostgreSQL en
`127.0.0.1:54332` y no pasan por Studio.

## Pruebas con pgTAP

Las pruebas viven en `scripts/backend-qa/lab/supabase/tests/`. La CLI las ejecuta
Las pruebas viven en `scripts/backend-qa/lab/supabase/tests/`. La CLI las ejecuta
en un contenedor `pg_prove`, envuelve cada archivo en una transacción y devuelve
código distinto de cero si alguna comprobación falla. Son seis archivos y 97
comprobaciones:

| Archivo | Comprobaciones | Qué cubre |
| --- | --- | --- |
| `lab_10_estructura_test.sql` | 22 | Tabla, columnas, tipos, restricciones `CHECK` y `UNIQUE`, índices, RLS activo, políticas, privilegios y la función ficticia. |
| `lab_20_crud_test.sql` | 24 | Altas, consultas, modificaciones y borrados válidos e inválidos; obligatorios, duplicados y valores fuera de rango. |
| `lab_30_funciones_test.sql` | 9 | Funciones SQL y PL/pgSQL: resultados, errores controlados y efectos. |
| `lab_40_rls_test.sql` | 20 | Bajo los roles reales `authenticated` y `anon`: visibilidad de filas propias y ajenas, inserción a nombre propio y ajeno, actualización y borrado, cambio de propiedad y `row_security = off`. |
| `lab_50_transacciones_test.sql` | 11 | Reversión de cambios y atomicidad. |
| `lab_notas_test.sql` | 11 | Prueba original de humo, conservada sin cambios. |

Cada archivo empieza con `delete from public.lab_notas;` **dentro de su
transacción**: así el resultado no depende de lo que haya dejado otra ejecución
(por ejemplo, la fila `marca-etapa25` que verifica que Studio conserva los datos)
y la suite es idempotente. El rollback final devuelve la tabla a su estado previo.

## Pruebas de integración por API

`… api` ejecuta `scripts/backend-qa/pruebas-api.mjs`: 13 comprobaciones contra
PostgREST y GoTrue en `127.0.0.1:54331`, con dos usuarios `@ejemplo.invalid`
creados por `/auth/v1/signup`. Verifica que cada usuario ve y modifica sus filas,
que no puede insertar a nombre de otro, que actualizar o borrar filas ajenas
devuelve cero filas, que ceder la propiedad devuelve 403, que `anon` recibe 401 y
que la limpieza deja la tabla y los usuarios como estaban.

Las claves anónima y `service_role` se firman en el momento con el
`GOTRUE_JWT_SECRET` del contenedor `supabase_auth_<ref>`; nunca se imprimen. Es
necesario porque `supabase status` no reconoce el laboratorio cuando usa red
propia. Las pruebas SQL y las de API se distinguen siempre en el informe: las
primeras prueban la base directamente, las segundas prueban el recorrido HTTP
completo con un JWT real.

## Controles negativos

`scripts/backend-qa/controles-negativos.mjs` comprueba que las herramientas
detectan fallos de verdad, no solo que terminan sin error. Son 14 controles:
pgTAP con una suite fallida (código 1 y solo la comprobación 2 en rojo), una suite
vacía (`NOTESTS`, código 1), DB Lint en modo consultivo (código 0 con hallazgo) y
bloqueante (código 1) sobre una función defectuosa que se crea y se retira, fallos
simulados de arranque, de pruebas y de Docker inexistente en las pruebas
`node:test`, una comprobación forzada a fallar en la API (`pruebas-api.mjs
--control-negativo`, que la añade después de limpiar y devuelve código 1), una
consulta de limpieza que falla a propósito (`--simular-fallo-admin`, que debe
informarse como no verificable y devolver código 1) y la
higiene de la suite (la prueba fallida vive en `lab/supabase/tests-negativos/`,
fuera de la suite normal).

## Ciclo completo

`scripts/backend-qa/ciclo-completo.mjs` recorre: parada inicial → arranque sin
Studio → pgTAP → API → segunda ejecución de ambas → `reiniciar` → pgTAP → API →
`estudio encender` → pgTAP → `estudio apagar` → pgTAP → `detener`. Registra el
código y la duración de cada paso y termina con código 1 si alguno falla o si
queda algún contenedor. En el sandbox tarda unos 84 segundos y no depende del
orden ni de datos residuales.

Para comprobar que la herramienta **detecta** fallos, se puede apuntar a un
archivo que falle a propósito:

```bash
mkdir -p /tmp/prueba-fallo
printf 'begin;\nselect plan(1);\nselect has_table(%s);\nselect * from finish();\nrollback;\n' \
  "'public', 'tabla_que_no_existe', 'debe fallar'" > /tmp/prueba-fallo/fallo.sql
supabase --workdir scripts/backend-qa/lab test db /tmp/prueba-fallo \
  --network-id alertavereda-lab-qa-net
echo $?      # 1
```

## Lint consultivo

`supabase db lint --fail-on none --level warning` analiza los esquemas del
laboratorio con `plpgsql_check` y no rompe la ejecución. Solo admite los niveles
`warning` y `error`.

## Verificación de la parada

`detener` registra los contenedores del laboratorio antes de parar —por
pertenencia a su red y por la etiqueta del proyecto Supabase—, ejecuta
`supabase stop` y vuelve a contarlos. Si queda alguno, imprime sus nombres y
devuelve código 1; solo informa éxito cuando la cuenta es cero. No toca
contenedores de otros proyectos: los filtros son específicos del laboratorio.

## Mediciones

Registradas en el sandbox de Manus (ARM64, Ubuntu 24.04.5). Son **mediciones**, no
estimaciones.

| Operación | Tiempo observado |
| --- | --- |
| Arranque en modo sin interfaz (imágenes presentes) | 13–21 s |
| `estudio encender` por primera vez (reinicio controlado) | 19 s |
| `estudio encender` con contenedores existentes | 3 s |
| `estudio apagar` | 4 s |
| `reiniciar` (`db reset`) | 20 s |
| `pruebas` (pgTAP, 11 comprobaciones) | 2–4 s |
| `lint` | 2–3 s |
| `detener` | 1–4 s |

| Recurso | Consumo observado |
| --- | --- |
| Memoria de los nueve contenedores (con Studio) | ≈1,16 GB (Studio 319 MB, Realtime 252 MB, Storage 182 MB, pg-meta 157 MB, Kong 123 MB, Postgres 82 MB, resto < 25 MB) |
| Memoria del host durante la ejecución | ≈4,1 GB en uso |
| Disco de imágenes | ≈5,96 GB |
| Volúmenes del laboratorio | ≈160 MB (dos juegos: el actual y uno anterior) |
| Herramientas descargadas (CLI + paquete) | ≈199 MB |

La memoria del sandbox es dinámica: `docker stats` muestra el límite que el motor
leyó al crear los contenedores (6,2 GiB en esta ejecución) mientras `free` puede
mostrar 13 GiB si el equipo se ha ampliado después. Las dos cifras son correctas en
momentos distintos.

## Parada y limpieza

`supabase stop` apaga los contenedores y conserva el volumen, de modo que el
siguiente arranque es rápido. Para eliminar también los datos:

```bash
supabase --workdir scripts/backend-qa/lab stop --no-backup
```

Las operaciones de limpieza deben ser **selectivas**: nunca `docker system prune`,
`docker volume prune` ni `docker network prune` a secas, porque afectarían a otros
proyectos de la máquina. Filtre siempre por el laboratorio:

```bash
# Ver qué se va a eliminar, sin borrar nada
docker ps -a --filter network=alertavereda-lab-qa-net
docker volume ls --filter label=com.supabase.cli.project=alertavereda-lab-qa
docker images --filter label=com.supabase.cli.project

# Borrar solo las imágenes de Supabase que no estén en uso
docker image prune -a --filter "label=com.supabase.cli.project"
```

La red `alertavereda-lab-qa-net` se puede borrar con
`docker network rm alertavereda-lab-qa-net` cuando el laboratorio esté detenido; el
orquestador la recreará. No borre redes ni volúmenes que no lleven su etiqueta.

## Recuperación de fallos conocidos

Si `start` termina con «Stopping containers... error running container», mire los
registros del contenedor de base de datos: `docker logs supabase_db_<ref>`. Un
fallo de conexión de Realtime hacia la base suele indicar que el tráfico entre
contenedores no funciona (ver la sección de firewall en
[01-arquitectura.md](01-arquitectura.md)). Si `status` dice que no encuentra
`supabase_db_<hash>`, es la diferencia de nomenclatura descrita en la
arquitectura: el orquestador no depende de `status` para identificar el
laboratorio.
| `pruebas` (pgTAP, 97 comprobaciones) | 3 s |
| `api` (13 comprobaciones) | 2–3 s |
| Ciclo completo (14 pasos) | 81–90 s |
| Memoria de los nueve contenedores (con Studio) | ≈1,16 GB (Studio 319 MB, Realtime 252 MB, Storage 182 MB, pg-meta 157 MB, Kong 123 MB, Postgres 82 MB, resto < 25 MB); medido de nuevo en la Fase 3: 1.353 MiB con Studio y 701 MiB sin él |
