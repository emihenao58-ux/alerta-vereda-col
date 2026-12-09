# Portabilidad y riesgos residuales

## Matriz de portabilidad

Solo la primera fila está comprobada con evidencia. El resto está documentado a
partir de los requisitos oficiales de las herramientas, pero **no se ha
ejecutado** y por tanto queda PENDIENTE de validación.

| Entorno | Arquitectura | Estado | Evidencia o motivo |
| --- | --- | --- | --- |
| Manus (Ubuntu 24.04.5, contenedor) | ARM64 (aarch64) | **Comprobado** | Arranque, pgTAP (11/11), lint, Studio encendido y apagado, reconstrucción, parada verificada y prueba simulada de residuo. |
| Linux nativo (Ubuntu/Debian) | x86-64 | PENDIENTE | Procedimiento documentado; requiere una ejecución real. |
| Linux nativo | ARM64 | PENDIENTE | El sandbox es ARM64, pero su naturaleza de contenedor no equivale a un host Linux ARM64. |
| Windows 11 + WSL 2 + Docker Desktop | x86-64 | PENDIENTE | Procedimiento documentado; requiere comprobación en el portátil del propietario. |
| macOS (Intel/Apple Silicon) | x86-64 / ARM64 | PENDIENTE | La CLI publica binarios `darwin`; no se ha probado. |
| GitHub Actions (ubuntu-latest) | x86-64 | PENDIENTE | Borrador en `workflow-borrador.yml`, no activo. Su ejecución corresponde a la Fase 4. |

Diferencias previsibles: en WSL 2 los contenedores viven en una máquina virtual,
así que el arranque suele ser algo más lento y el consumo de memoria incluye la
propia VM. En macOS ocurre lo mismo con la VM de Docker Desktop. Ninguna de esas
diferencias afecta al diseño: el orquestador solo necesita un motor Docker local,
Node y la CLI en `PATH`.

## Qué debe funcionar en todos los entornos

- La red `alertavereda-lab-qa-net` con `host_binding_ipv4=127.0.0.1`, que en
  Linux y WSL 2 usa el puente de Docker y en Docker Desktop pasa por su proxy
  local. Es el mecanismo que documenta Supabase para publicar solo en localhost.
- El entorno mínimo con `HOME` redirigido a una carpeta ignorada por Git.
- La guardia y las 38 pruebas de `node:test`, que no dependen de Docker.
- El patrón `*.test.mjs`; el directorio como argumento no funciona en Node 22.
- Las pruebas pgTAP y el lint, que hablan con PostgreSQL en `127.0.0.1:54332`.

## Qué es específico del sandbox y no debe replicarse

En este sandbox el usuario no pertenece al grupo `docker` y se usa
`sudo -n setpriv --reuid=1000 --regid=1000 --groups=106` para conservar la
propiedad de los archivos. Es una solución de este entorno concreto, no un
requisito del proyecto: en un equipo propio basta con pertenecer al grupo
`docker` o usar `sudo -g docker`.

También es propio del sandbox el ajuste de la política de reenvío de `iptables`
que impide la salida de los contenedores del laboratorio. En un equipo normal no
hace falta y **no debe aplicarse como paso de instalación**: rompe otros
contenedores y no aporta nada al objetivo de mantener todo en localhost. Si alguna
vez se aplica, debe registrarse el estado previo y contar con un script de
reversión, como se hizo aquí (`registros-etapa25/revertir-firewall.sh`).

Ese bloqueo **no es exclusivo del laboratorio y lo introdujimos nosotros**: el
estado inicial del sandbox era `FORWARD ACCEPT` en las dos tablas y la Etapa 2.5 lo
cambió a `DROP` con una sola excepción, `172.28.0.0/24`. El efecto está medido: un
contenedor en la red por defecto pierde la salida y el contador de la política sube,
mientras que con `--network host` sigue funcionando (registro:
`registros-fase3/firewall-3.1-e.txt`). Es decir, otros contenedores del sandbox
**sí perdieron** el acceso que tenían. Que la regla sea necesaria para el
laboratorio tampoco está comprobado: la versión anterior de este documento daba por
hecho un `DROP` inicial que no existía. **Restituido el 6 de diciembre en una prueba
controlada (Fase 3):** el laboratorio funciona igual sin la regla, así que no era
necesaria, y el sandbox ha vuelto al estado anterior a la Etapa 2.5. Evidencia en
`registros-fase3/firewall-restauracion/restauracion.txt`.

De ahí una dependencia a vigilar: la regla acepta exactamente `172.28.0.0/24`. Si
esa subred estuviera ocupada y el orquestador tuviera que usar otra de las
candidatas, el tráfico entre los contenedores del laboratorio quedaría bloqueado y
pgTAP fallaría con un error de conexión. En ese caso hay que actualizar la regla
en el sandbox; en un equipo normal el problema no existe.

## Riesgos residuales

**La guardia no es una barrera de seguridad.** Revisa la configuración, el
entorno y el estado de vinculación, y aborta ante un host remoto, un dominio de
Supabase, credenciales distintas de las del laboratorio o un puerto vetado. No
impide que alguien ejecute directamente `supabase link`, `supabase db push` o un
`psql` contra un proyecto remoto. Su función es evitar errores por descuido. Las
medidas anti-push del clon (URL de push inválida, `push.default=nothing`, hook
`pre-push`) tienen la misma naturaleza disuasoria.

**Las publicaciones son locales, pero no hay autenticación en los servicios.** La
red propia limita las publicaciones a `127.0.0.1`, comprobado en IPv4 y en IPv6.
Eso reduce la exposición, no la elimina: cualquier proceso del mismo equipo puede
conectarse a los puertos y usar las claves de demostración. Studio y pg-meta no
tienen autenticación; por eso el modo predeterminado los excluye y solo se
encienden a demanda.

**El bloqueo de salida no forma parte del diseño.** En el sandbox los contenedores
del laboratorio no alcanzan Internet porque la política de reenvío heredada lo
impide, no porque el proyecto lo garantice. En un equipo normal tendrán salida,
igual que cualquier contenedor Docker. La red propia tampoco separa el
laboratorio de otros contenedores del mismo motor.

**Las redes Docker pueden reutilizarse mal.** Si ya existe una red con el nombre
del laboratorio y no lleva la etiqueta correcta, el orquestador aborta en lugar de
usarla. Si alguien borra la restricción de publicación de una red ya creada, la
comprobación de publicaciones lo detecta y falla, pero no la repara
automáticamente.

**El entorno de Manus es efímero.** El sandbox puede reiniciarse y perder
paquetes instalados, permisos y credenciales locales. Los archivos versionados
sobreviven; la CLI y Docker se reinstalan con [02-instalacion.md](02-instalacion.md).
Por eso la infraestructura vive en el repositorio y no en el entorno.

**Versiones de imágenes.** Las imágenes de los servicios las fija la CLI 3.5.0.
Actualizar la CLI podría cambiarlas y alterar el comportamiento de las pruebas;
conviene anotar las versiones al actualizar. Las usadas en esta etapa están en el
informe de la Etapa 2.5.

**La CLI descarga imágenes aunque se excluyan servicios.** `--exclude` evita
arrancar Studio y pg-meta, pero no impide descargar sus imágenes: el primer
arranque descarga todo el conjunto (≈6 GB).
