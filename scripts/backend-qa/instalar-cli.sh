#!/usr/bin/env bash
#
# Instala la Supabase CLI 3.5.0 a partir del binario oficial, verificando su
# SHA-256 antes de usarlo. Sustituye a supabase/setup-cli para no depender de
# una acción de terceros ni de la política de acciones permitidas de GitHub.
#
# Uso:
#   scripts/backend-qa/instalar-cli.sh [opciones]
#
# Opciones:
#   --destino DIR        Directorio de instalación (por defecto ~/.local/bin).
#   --version V          Versión a instalar; debe coincidir con VERSION_ESPERADA.
#   --arquitectura A     amd64 o arm64 (por defecto, la del equipo).
#   --sha256-file F      Archivo de checksums (por defecto, el del repositorio).
#   --base-url URL       Base de descarga; por defecto, el release oficial.
#   --verificar          Descarga y verifica, pero no instala nada.
#   --ayuda              Muestra esta ayuda.
#
# Códigos de salida:
#   0  instalación (o verificación) correcta
#   1  fallo de descarga, de checksum, de extracción o de versión
#   2  uso incorrecto de los argumentos
#
# No usa sudo, no escribe fuera del directorio de destino y no deja archivos
# temporales. No necesita Bun ni ninguna dependencia del proyecto.

set -euo pipefail

VERSION_ESPERADA="3.5.0"
BASE_URL_POR_DEFECTO="https://github.com/supabase/cli/releases/download"

DIR_SCRIPT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
SHA256_POR_DEFECTO="${DIR_SCRIPT}/cli-supabase.sha256"

DESTINO="${HOME}/.local/bin"
VERSION="${VERSION_ESPERADA}"
ARQUITECTURA=""
SHA256_FILE="${SHA256_POR_DEFECTO}"
BASE_URL="${BASE_URL_POR_DEFECTO}"
SOLO_VERIFICAR="no"
TARBALL_FIJO=""

uso() {
  sed -n '2,28p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

error() {
  echo "[cli] ERROR: $*" >&2
  exit 1
}

error_uso() {
  echo "[cli] ERROR: $*" >&2
  echo "[cli] Use --ayuda para ver las opciones." >&2
  exit 2
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --destino)
      [ "$#" -ge 2 ] || error_uso "--destino necesita un valor"
      DESTINO="$2"
      shift 2
      ;;
    --version)
      [ "$#" -ge 2 ] || error_uso "--version necesita un valor"
      VERSION="$2"
      shift 2
      ;;
    --arquitectura)
      [ "$#" -ge 2 ] || error_uso "--arquitectura necesita un valor"
      ARQUITECTURA="$2"
      shift 2
      ;;
    --sha256-file)
      [ "$#" -ge 2 ] || error_uso "--sha256-file necesita un valor"
      SHA256_FILE="$2"
      shift 2
      ;;
    --base-url)
      [ "$#" -ge 2 ] || error_uso "--base-url necesita un valor"
      BASE_URL="$2"
      shift 2
      ;;
    --tarball)
      # Solo para pruebas: usa un paquete ya descargado en lugar de la red.
      [ "$#" -ge 2 ] || error_uso "--tarball necesita un valor"
      TARBALL_FIJO="$2"
      shift 2
      ;;
    --verificar)
      SOLO_VERIFICAR="si"
      shift
      ;;
    --ayuda | -h)
      uso
      exit 0
      ;;
    *)
      error_uso "opción no reconocida: $1"
      ;;
  esac
done

# ------------------------- comprobaciones previas ---------------------------

if [ "${VERSION}" != "${VERSION_ESPERADA}" ]; then
  error "versión solicitada ${VERSION}, pero este instalador solo admite ${VERSION_ESPERADA}"
fi

if [ ! -r "${SHA256_FILE}" ]; then
  error "no se puede leer el archivo de checksums: ${SHA256_FILE}"
fi

if [ -z "${ARQUITECTURA}" ]; then
  case "$(uname -m)" in
    x86_64 | amd64) ARQUITECTURA="amd64" ;;
    aarch64 | arm64) ARQUITECTURA="arm64" ;;
    *) error "arquitectura no admitida: $(uname -m); indique --arquitectura amd64|arm64" ;;
  esac
fi

case "${ARQUITECTURA}" in
  amd64 | arm64) ;;
  *) error_uso "arquitectura no válida: ${ARQUITECTURA} (use amd64 o arm64)" ;;
esac

if [ -z "${TARBALL_FIJO}" ] && ! command -v curl > /dev/null 2>&1; then
  error "se necesita curl para descargar el binario"
fi

# El checksum esperado se busca por versión y arquitectura. Se exige exactamente
# una coincidencia: un archivo incompleto o duplicado no puede pasar inadvertido.
lineas_checksum="$(awk -v v="${VERSION}" -v a="${ARQUITECTURA}" '!/^[[:space:]]*#/ && NF >= 3 && $1 == v && $2 == a {print $3}' "${SHA256_FILE}")"
numero_lineas="$(printf '%s' "${lineas_checksum}" | grep -c . || true)"
if [ "${numero_lineas}" -ne 1 ]; then
  error "se esperaba exactamente un checksum para ${VERSION} ${ARQUITECTURA} y hay ${numero_lineas}"
fi
checksum_esperado="$(printf '%s' "${lineas_checksum}" | tr 'A-F' 'a-f')"

if ! printf '%s' "${checksum_esperado}" | grep -Eq '^[0-9a-f]{64}$'; then
  error "el checksum del archivo ${SHA256_FILE} no tiene forma de SHA-256"
fi

# ------------------------------ descarga ------------------------------------

TMP="$(mktemp -d)"
trap 'rm -rf "${TMP}"' EXIT

NOMBRE_TARBALL="supabase_${VERSION}_linux_${ARQUITECTURA}.tar.gz"
TARBALL="${TMP}/${NOMBRE_TARBALL}"

if [ -n "${TARBALL_FIJO}" ]; then
  if [ ! -r "${TARBALL_FIJO}" ]; then
    error "no se puede leer el paquete indicado: ${TARBALL_FIJO}"
  fi
  cp -- "${TARBALL_FIJO}" "${TARBALL}"
  origen="${TARBALL_FIJO}"
else
  URL="${BASE_URL}/v${VERSION}/${NOMBRE_TARBALL}"
  origen="${URL}"
  echo "[cli] Descargando ${URL}"
  if ! curl -fsSL --retry 3 --connect-timeout 20 -o "${TARBALL}" "${URL}"; then
    error "no se pudo descargar ${URL}"
  fi
fi

# ------------------------------ verificación --------------------------------

checksum_real="$(sha256sum "${TARBALL}" | awk '{print $1}' | tr 'A-F' 'a-f')"
if [ "${checksum_real}" != "${checksum_esperado}" ]; then
  error "checksum incorrecto para ${NOMBRE_TARBALL}: esperado ${checksum_esperado}, obtenido ${checksum_real}"
fi
echo "[cli] Checksum SHA-256 verificado: ${checksum_real}"

mkdir -p "${TMP}/extraido"
if ! tar -xzf "${TARBALL}" -C "${TMP}/extraido" supabase; then
  error "el paquete no contiene un binario supabase en la raíz"
fi

binario="${TMP}/extraido/supabase"
if [ ! -f "${binario}" ] || [ ! -x "${binario}" ]; then
  error "el binario extraído no es ejecutable"
fi

# Un binario de otra arquitectura no se puede ejecutar: se informa como error
# explícito en lugar de dejar que el shell termine con un código críptico.
if ! version_real="$("${binario}" --version 2>&1 | head -n 1 | tr -d '[:space:]')"; then
  error "no se pudo ejecutar el binario ${ARQUITECTURA} en este equipo ($(uname -m)); ¿arquitectura equivocada?"
fi
if [ "${version_real}" != "${VERSION}" ]; then
  error "el binario informa la versión '${version_real}' y se esperaba '${VERSION}'"
fi
echo "[cli] Versión del binario verificada: ${version_real}"

if [ "${SOLO_VERIFICAR}" = "si" ]; then
  echo "[cli] Verificación correcta de ${origen} (no se instaló nada)"
  exit 0
fi

# ------------------------------- instalación --------------------------------

install -d -- "${DESTINO}"
temporal="${DESTINO}/.supabase.tmp.$$"
install -m 0755 -- "${binario}" "${temporal}"
mv -f -- "${temporal}" "${DESTINO}/supabase"

echo "[cli] Supabase CLI ${VERSION} (${ARQUITECTURA}) instalada en ${DESTINO}/supabase"
case ":${PATH}:" in
  *":${DESTINO}:"*) ;;
  *) echo "[cli] Aviso: ${DESTINO} no está en PATH; añádalo o use la ruta completa." ;;
esac
