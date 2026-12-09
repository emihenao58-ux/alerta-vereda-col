# Arquitectura del laboratorio QA

## Idea general

El laboratorio es una pila local de Supabase —la misma que ejecutaría el backend
futuro— levantada con contenedores Docker y gobernada por la CLI oficial. Vive
dentro del repositorio, en `scripts/backend-qa/lab/supabase/`, y es
autocontenido: tiene su propio `config.toml`, sus propias migraciones y sus
propias pruebas. La carpeta `supabase/` de la raíz (la del proyecto real) no se
lee ni se modifica.

El punto de partida es deliberadamente mínimo. En lugar de reutilizar el esquema
antiguo, el laboratorio define una tabla ficticia y una función PL/pgSQL que
existen solo para ejercitar las herramientas:

| Objeto | Para qué sirve |
| --- | --- |
| `public.lab_notas` | Tabla ficticia con RLS activo, cuatro políticas para `authenticated` y sin acceso para `anon`. |
| `public.lab_normalizar_titulo(text)` | Función ficticia que da material al analizador de PL/pgSQL. |
| `supabase/tests/lab_notas_test.sql` | Once comprobaciones pgTAP sobre restricciones, privilegios y aislamiento entre usuarios. |

Todos los datos son sintéticos y las pruebas se ejecutan dentro de una
transacción que termina en `rollback`.

## Archivos

```
scripts/backend-qa/
├── laboratorio.mjs              orquestador: entorno mínimo, red, Studio y parada verificada
├── verificar-entorno.mjs        guardia: configuración, variables sensibles y vinculación
├── red-laboratorio.mjs          red propia: subred libre, identidad y publicaciones
├── pruebas-api.mjs              integración HTTP contra la API local
├── controles-negativos.mjs      comprueba que las herramientas detectan fallos
├── ciclo-completo.mjs           ciclo de vida completo con tiempos y códigos
├── verificar-entorno.test.mjs   pruebas de guardia y entorno
├── red-laboratorio.test.mjs     pruebas de red y publicaciones
├── controles.test.mjs           regresiones de la Etapa 3.1
├── api.test.mjs                 auxiliares de la prueba de API (firma del JWT)
└── lab/
    └── supabase/
        ├── config.toml          configuración exclusiva del laboratorio
        ├── .gitignore           generado por la CLI, ampliado con .entorno-cli
        ├── migrations/
        │   └── 20261206000000_lab_base.sql
        ├── tests/
        │   ├── lab_notas_test.sql
        │   ├── lab_10_estructura_test.sql
        │   ├── lab_20_crud_test.sql
        │   ├── lab_30_funciones_test.sql
        │   ├── lab_40_rls_test.sql
        │   └── lab_50_transacciones_test.sql
        └── tests-negativos/
            └── prueba_fallida_test.sql
```

La documentación que está leyendo se encuentra en `docs/backend-qa/`.

## Puertos

El laboratorio usa un bloque propio para no chocar con las otras líneas ni con
las convenciones por defecto de Supabase.

| Servicio | Puerto | Publicación |
| --- | --- | --- |
| API (Kong: REST, GraphQL, Auth, Storage) | 54331 | solo `127.0.0.1` |
| PostgreSQL | 54332 | solo `127.0.0.1` |
| Shadow database (migraciones) | 54333 | interna |
| Pooler | 54334 | detenido |
| Studio (opcional) | 54335 | solo `127.0.0.1` |
| Correo de pruebas (Mailpit) | 54336 | solo `127.0.0.1` |
| Analytics | 54337 | desactivado |
| Edge Runtime (inspector) | 54338 | desactivado |

Los puertos 54321–54324 (valores por defecto de Supabase y del mock E2E del
proyecto), 4317 y 4318 (servidor y sumidero de las pruebas E2E), 4178 (preview) y
8080 (Lovable) están vetados en la guardia.

## Red propia y publicación en localhost

El laboratorio no usa la red que crea la CLI por defecto. El orquestador crea una
red propia con la opción que documenta la guía de desarrollo local de Supabase:

```bash
docker network create \
  -o com.docker.network.bridge.host_binding_ipv4=127.0.0.1 \
  --subnet 172.28.0.0/24 \
  --label com.alertavereda.lab=alertavereda-lab-qa \
  alertavereda-lab-qa-net
```

Con esa opción, los puertos publicados quedan solo en `127.0.0.1`. El efecto es
comprobable: `ss -ltn` muestra las cuatro escuchas en `127.0.0.1` y ninguna en
`0.0.0.0` ni en `[::]`.

Tres decisiones sostienen esto:

**La subred no se da por supuesta.** Antes de crear la red, el módulo lee las
subredes de todas las redes Docker y las rutas IPv4 del equipo y elige la primera
candidata libre (172.28, 172.29, 172.30, 172.31, 10.201, 10.202 en /24). Si
ninguna queda libre, aborta con el motivo en lugar de improvisar. Para resolver un
conflicto en un equipo concreto basta con añadir otra candidata a la lista; no
requiere tocar ninguna configuración global.

**La identidad se comprueba antes de reutilizar.** La red lleva la etiqueta
`com.alertavereda.lab=alertavereda-lab-qa`. Si ya existe una red con el mismo
nombre pero sin esa etiqueta, el orquestador se detiene: no reutiliza una red
ajena por coincidencia de nombre. Tampoco reutiliza una red propia que hubiera
perdido la restricción a localhost; en ese caso pide eliminarla y recrearla.

**La publicación se verifica después de arrancar.** El orquestador inspecciona
las publicaciones de los contenedores del laboratorio y falla si alguna no está en
una dirección local. Los puertos meramente expuestos dentro de la red
(`8000/tcp`, sin mapeo) no cuentan como publicados y no se confunden con ellos.

La CLI elimina la red al detenerse en algunos casos; el orquestador la recrea
antes de cada arranque, de modo que el comportamiento es el mismo.

## Studio bajo demanda

Por decisión del proyecto, Studio se conserva como herramienta de inspección
visual y **no** arranca por defecto. El modo predeterminado excluye `studio` y
`postgres-meta`:

```bash
supabase start --network-id alertavereda-lab-qa-net --exclude studio,postgres-meta
```

Para inspeccionar el esquema se enciende con `estudio encender`, que primero
intenta arrancar los contenedores existentes (unos 3 segundos, sin tocar la base
de datos). Si aún no existen, hace una parada y un arranque completos —unos 19
segundos— que conservan el volumen y, por tanto, los datos ficticios.
`estudio apagar` detiene los dos contenedores en unos 4 segundos y deja el resto
en marcha. `arrancar --con-estudio` levanta todo desde el principio en modo visual.

pgTAP y DB Lint funcionan en ambos modos: no dependen de Studio ni de
`postgres-meta`, porque trabajan contra PostgreSQL en `127.0.0.1:54332`. En GitHub
Actions se usará siempre el modo sin interfaz.

## Entorno de ejecución aislado

Las CLI se lanzan con un entorno mínimo construido por el orquestador: solo
`PATH`, `HOME`, `LANG`, `TERM`, `TMPDIR` y las variables equivalentes de Windows.
No se heredan claves de IA, tokens de GitHub ni destinos de Supabase. Además, el
directorio personal se redirige a `lab/supabase/.entorno-cli`, de modo que la CLI
no encuentra ningún perfil guardado y no puede reutilizar credenciales de un
proyecto remoto.

La guardia rechaza la ejecución si el entorno contiene variables que podrían
desviar el destino —`SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_URL`, `PGHOST`,
`PGPASSWORD`, `DATABASE_URL`, `DOCKER_HOST`, `DOCKER_CONTEXT` y otras—, si existe
un estado de vinculación (`.temp/project-ref`, `.temp/pooler-url` o una sección
`[remotes]` en la configuración) o si el contexto de Docker no es el local. Los
mensajes nombran la variable, nunca su valor.

## Límites reales de aislamiento

**Comprobado:** las publicaciones están solo en `127.0.0.1`; no hay escuchas en
IPv6; el laboratorio no está vinculado a ningún proyecto; los procesos no heredan
credenciales; la base de datos y el resto de servicios siguen funcionando sin
Studio; el motor Docker en uso es el local (contexto `default`).

**Preventivo, no garantía:** la guardia, la comprobación de publicaciones y las
medidas anti-push del clon. Ninguna resiste a quien ejecute la CLI por su cuenta.

**Riesgo residual:** quien pueda ejecutar Docker en esta máquina puede crear
contenedores privilegiados. La salida a Internet de los contenedores **no** está
restringida por el laboratorio: la regla que la bloqueaba se retiró en la Fase 3
tras comprobar que no era necesaria, y el sandbox volvió al estado anterior a la
Etapa 2.5 (ver más abajo).

## Notas del entorno de Manus

Dos circunstancias afectaron a la puesta en marcha y no forman parte del diseño:

- Docker necesitó el backend `iptables` nft; con el backend `legacy` no arrancaba
  contenedores. En la Etapa 2.5 las alternativas volvieron a modo automático, que
  ya resuelve a nft por prioridad.
- La tabla heredada de `iptables` tenía política `FORWARD ACCEPT`; en la Etapa 2.5
  la cambiamos a `DROP`, aceptando únicamente el tráfico dentro de la subred del
  laboratorio (172.28.0.0/24). El cambio era global: retiraba la salida a Internet
  a cualquier contenedor puenteado fuera de esa subred. En la Fase 3 se comprobó
  que el laboratorio funciona sin él y se **restituyó** el 6 de diciembre
  (`registros-fase3/firewall-restauracion/restauracion.txt`).

Ninguna de las dos debería aparecer en un Docker Desktop estándar de Windows con
WSL 2 ni en una instalación corriente de Docker Engine. Las instrucciones de
instalación no las aplican automáticamente.
| `supabase/tests/` | Seis suites pgTAP (97 comprobaciones) que cubren estructura, CRUD, funciones, RLS bajo los roles reales y transacciones; ver [03-operacion.md](03-operacion.md). |
| `supabase/tests-negativos/` | Una suite deliberadamente fallida, usada solo por los controles negativos y nunca por `pruebas`. |
