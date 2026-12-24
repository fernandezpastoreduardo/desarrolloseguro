#!/usr/bin/env bash
# Copia un secreto de root a su destino de auditoría (D-2). Uso: copy-development-security-secret.sh <origen> <destino>
# La copia se hace desde un descriptor abierto una sola vez: si la ruta de origen se sustituye por un enlace
# simbólico entre la comprobación y la copia, se sigue copiando el fichero comprobado y no el enlazado.
set -euo pipefail

if [[ "$#" -ne 2 ]]; then
  printf 'usage: %s <source> <destination>\n' "$0" >&2
  exit 2
fi
readonly SOURCE="$1"
readonly DESTINATION="$2"

if ! exec 3<"$SOURCE"; then
  printf 'development_security_secret_unreadable\n' >&2
  exit 2
fi
# La ruta sin seguir enlaces debe identificar el mismo inodo que el descriptor abierto, y ser un fichero regular.
readonly PATH_IDENTITY="$(stat -c '%d:%i:%F' -- "$SOURCE")"
readonly OPENED_IDENTITY="$(stat -L -c '%d:%i:%F' /proc/self/fd/3)"
if [[ "$PATH_IDENTITY" != "$OPENED_IDENTITY" || "$OPENED_IDENTITY" != *':regular file' ]]; then
  printf 'development_security_secret_not_regular_file\n' >&2
  exit 2
fi
# Retirar el destino antes de copiar: un enlace simbólico preexistente no debe recibir la clave.
rm -f -- "$DESTINATION"
install -o root -g root -m 0400 /proc/self/fd/3 "$DESTINATION"
