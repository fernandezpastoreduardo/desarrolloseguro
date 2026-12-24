#!/usr/bin/env bash
# Comprobación de SOLO LECTURA del registro del Caddy del VPS (proxy público, fuera de este repositorio; dictamen 34,
# A2/A3; doc/caddy-access-log.md). No escribe, no recarga, no reinicia ni modifica nada.
# Nunca imprime IP, rutas, nombres de fichero ni contenido de los logs: solo recuentos y estados.
#
# Variables obligatorias:
#   DS_CADDY_CONTAINER   nombre del contenedor de Caddy (p. ej. el del VPS)
#   DS_CADDYFILE_PATH    ruta del Caddyfile en el host (lectura)
#   DS_CADDY_LOG_SINCE   ventana de logs a revisar (p. ej. 24h)
#
# Hallazgos (rc 1):
#   log_output_file  el Caddyfile escribe un fichero de accesos (output file)
#   log_directive    hay una directiva log dentro de un sitio (registro de accesos por sitio)
#   json_no_rotation el json-file del contenedor no tiene max-size y max-file
#   ip_in_logs       las líneas recientes del contenedor contienen una dirección IPv4 (solo se cuenta)
# Códigos: 0 ok · 1 hallazgo · 2 configuración ausente o no legible.
set -euo pipefail

if [ -z "${DS_CADDY_CONTAINER:-}" ] || [ -z "${DS_CADDYFILE_PATH:-}" ] || [ -z "${DS_CADDY_LOG_SINCE:-}" ]; then
  echo "caddy_logs=refused reason=config (faltan DS_CADDY_CONTAINER, DS_CADDYFILE_PATH o DS_CADDY_LOG_SINCE)" >&2
  exit 2
fi
if [ ! -r "$DS_CADDYFILE_PATH" ]; then
  echo "caddy_logs=refused reason=caddyfile_unreadable" >&2
  exit 2
fi

findings=0
report() {
  echo "finding item=$1 count=$2"
  findings=$((findings + 1))
}

# 1) Caddyfile. Una directiva log en el bloque global (primer bloque del fichero, con solo level) no cuenta: es el registro
# de errores. Cuenta cualquier «output file» y cualquier directiva log dentro de un sitio.
read -r file_out site_log < <(awk '
  BEGIN { depth = 0; inglob = 0; first = 1; fileout = 0; sitelog = 0 }
  {
    l = $0
    sub(/#.*/, "", l)
    if (first) { first = 0; if (l ~ /^[ \t]*\{[ \t]*$/) inglob = 1 }
    if (l ~ /output[ \t]+file/) fileout++
    if (depth >= 1 && l ~ /^[ \t]*log([ \t{]|$)/ && !(inglob && depth == 1)) sitelog++
    o = gsub(/\{/, "{", l); c = gsub(/\}/, "}", l)
    depth += o - c
    if (inglob && depth == 0) inglob = 0
  }
  END { print fileout + 0, sitelog + 0 }
' "$DS_CADDYFILE_PATH")
[ "$file_out" -gt 0 ] && report log_output_file "$file_out"
[ "$site_log" -gt 0 ] && report log_directive "$site_log"

# 2) json-file del contenedor: debe tener rotación por tamaño y número de ficheros.
cfg=$(docker inspect --format '{{.HostConfig.LogConfig}}' "$DS_CADDY_CONTAINER")
if [[ "$cfg" != *json-file* ]] || [[ "$cfg" != *max-size:* ]] || [[ "$cfg" != *max-file:* ]]; then
  report json_no_rotation 1
fi

# 3) Líneas recientes: solo se cuenta si aparece alguna IPv4; nunca se imprime la línea.
ips=$(docker logs --since "$DS_CADDY_LOG_SINCE" "$DS_CADDY_CONTAINER" 2>&1 | grep -cE '\b([0-9]{1,3}\.){3}[0-9]{1,3}\b' || true)
[ "${ips:-0}" -gt 0 ] && report ip_in_logs "$ips"

if [ "$findings" -eq 0 ]; then
  echo "caddy_logs=ok"
  exit 0
fi
echo "caddy_logs=findings n=$findings"
exit 1
