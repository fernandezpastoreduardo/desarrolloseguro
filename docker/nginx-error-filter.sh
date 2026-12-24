#!/bin/sh
# Entrypoint del filtro de error_log de nginx (servicio development-security-error-filter).
#   · nginx escribe en <DIR>/error.pipe (FIFO). Este proceso lo lee, aplica scripts/log-dump/anonymize-stream.mjs
#     (IP truncadas) y añade a <DIR>/error.log con permisos 0640.
#   · Se abre el FIFO con «0<>» (lectura y escritura): no bloquea y nginx puede arrancar aunque el filtro
#     se esté iniciando. El filtro es PID 1 (exec): si muere, Docker lo reinicia (restart: unless-stopped).
#   · Fallo cerrado: mientras el filtro no lee, nginx no tiene lector y sus líneas se descartan (EPIPE).
#     Nunca se escribe nada sin filtrar. Las líneas descartadas durante una caída no se recuperan.
set -eu
umask 027
DIR=/var/log/nginx-ds
PIPE="$DIR/error.pipe"
[ -p "$PIPE" ] || mkfifo -m 600 "$PIPE"
exec node /opt/ds/log-dump/anonymize-stream.mjs "$DIR/error.log" 0<>"$PIPE"
