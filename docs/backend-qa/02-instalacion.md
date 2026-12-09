# Instalación reproducible

El objetivo es que cualquier persona del proyecto pueda reconstruir el
laboratorio desde GitHub, sin depender de Manus ni de este sandbox. Solo se
necesitan dos piezas: un motor Docker y la CLI de Supabase con una versión fija.

Versiones de referencia: **Docker 29.1.3** (paquete `docker.io` de Ubuntu 24.04) y
**Supabase CLI 3.5.0**. Las imágenes de los servicios las fija la propia CLI y se
listan en [03-operacion.md](03-operacion.md).

> Estas instrucciones **no** modifican el firewall, no cambian alternativas del
> sistema y no añaden permisos administrativos. El laboratorio se publica en
> localhost mediante una red Docker propia, que es el mecanismo que documenta
> Supabase y no requiere privilegios especiales.

## Windows 11 con WSL 2

1. Instalar WSL 2 con una distribución Ubuntu (`wsl --install -d Ubuntu`).
2. Instalar Docker Desktop y activar en *Settings → Resources → WSL Integration*
   la integración con esa distribución. Docker Desktop publica los puertos en
   `localhost` por defecto, lo que ya cumple la restricción de acceso local; la
   red propia del laboratorio añade el mismo límite de forma explícita. Docker
   Desktop es gratuito para uso personal, educativo y para empresas pequeñas; su
   licencia debe revisarse antes de usarlo en una organización mayor.
3. Trabajar siempre dentro del sistema de archivos de WSL (`~/…`), no en
   `/mnt/c/…`: los montajes de Windows son mucho más lentos con contenedores.
4. Instalar la CLI de Supabase dentro de WSL siguiendo el apartado de Linux, o
   mediante `scoop install supabase` en Windows. El laboratorio funciona igual en
   ambos casos, porque el orquestador solo necesita que `supabase` esté en `PATH`.

## Linux (Ubuntu/Debian y derivados)

```bash
sudo apt-get update
sudo apt-get install --no-install-recommends docker.io
sudo systemctl enable --now docker
docker run --rm hello-world          # comprobación
```

Para usar Docker sin `sudo`, la opción habitual es pertenecer al grupo `docker`.
Conviene saber lo que implica: ese grupo da acceso al socket del motor, que
equivale a privilegios de administrador. Si el equipo es personal y se acepta ese
nivel, puede añadirse con `sudo usermod -aG docker "$USER"` y volver a iniciar
sesión. Si no, basta con ejecutar los comandos como `sudo -g docker …` para cada
operación, que es lo que hace este proyecto en entornos compartidos.

En distribuciones antiguas con `iptables` en modo `legacy`, Docker puede no
arrancar contenedores. La solución depende del sistema y no debe aplicarse a
ciegas; compruébese antes con `iptables --version`. **No** se recomienda cambiar
alternativas ni políticas de firewall como paso de instalación: en un Docker
Engine actual el backend nft es el valor por defecto y no hace falta tocar nada.

## CLI de Supabase con versión fija e integridad verificada

Nunca se instala a través de `package.json` ni de `bun.lock`: la CLI es
herramienta del entorno, no dependencia de la aplicación. El procedimiento
descarga el paquete oficial de la versión exacta, verifica su suma y lo
descomprime en una carpeta local del usuario, sin tocar el sistema:

```bash
VERSION=3.5.0
ARQ=arm64            # o amd64 según el equipo: uname -m
BASE="https://github.com/supabase/cli/releases/download/v${VERSION}"
DEST="$HOME/.local/opt/supabase-${VERSION}"

curl -fsSLO "${BASE}/supabase_${VERSION}_linux_${ARQ}.deb"
curl -fsSLO "${BASE}/checksums.txt"
sha256sum --ignore-missing -c checksums.txt      # debe imprimir "OK"

mkdir -p "$DEST" "$HOME/.local/bin"
dpkg-deb -x "supabase_${VERSION}_linux_${ARQ}.deb" "$DEST"
ln -sf "$DEST/usr/bin/supabase" "$HOME/.local/bin/supabase"
supabase --version                                # debe imprimir 3.5.0
supabase telemetry disable
```

Suma SHA-256 comprobada para `supabase_3.5.0_linux_arm64.deb`:
`c6799a5d45648f6b13f9e137deb16e94c7c1417ad6398b99fba63485cc800cd1`.

En macOS el binario equivalente es `supabase_darwin_${ARQ}.tar.gz`; en Windows,
`supabase_windows_amd64.zip`.

## Variables de entorno

La CLI busca su perfil en `$HOME/.supabase/profile`. El orquestador **no** usa ese
directorio: redirige `HOME` (y `USERPROFILE` en Windows) a
`scripts/backend-qa/lab/supabase/.entorno-cli`, que está vacío y en el
`.gitignore`. Así no se reutilizan credenciales guardadas de un Supabase remoto.
El laboratorio no necesita ninguna credencial: todo ocurre en local y las claves
que muestra `supabase start` son las de demostración de la CLI.

## Comprobación final

```bash
docker version --format '{{.Server.Version}}'
supabase --version
node --version                                    # Node 18 o superior
node scripts/backend-qa/laboratorio.mjs verificar
```

La última orden debe terminar con todas las comprobaciones en `OK` y código de
salida 0. Si falla, no debe arrancarse nada hasta resolver la causa.
