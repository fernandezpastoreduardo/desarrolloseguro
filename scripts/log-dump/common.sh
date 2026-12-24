# Funciones compartidas del volcado de logs. Solo coreutils, openssl y docker (persistent-logs-dump.md H11).
# Sin valores por defecto para rutas: una variable ausente es un error.
set -euo pipefail
umask 077

die() { echo "log-dump: $*" >&2; exit 1; }

require_env() {
  local v
  for v in "$@"; do
    [ -n "${!v:-}" ] || die "falta la variable $v"
  done
}

sha256_of() { sha256sum "$1" | cut -d' ' -f1; }
sha256_str() { printf '%s' "$1" | sha256sum | cut -d' ' -f1; }

check_mode() {
  local got
  got=$(stat -c %a "$1") || die "no existe $1"
  [ "$got" = "$2" ] || die "el modo de $1 es $got y se exige $2"
}

now_epoch() { echo "${DS_LOG_DUMP_NOW:-$(date -u +%s)}"; }
epoch_to_iso() { date -u -d "@$1" +%Y-%m-%dT%H:%M:%SZ; }

# Hash de la última línea del manifiesto (cadena); génesis si no hay líneas.
GENESIS=$(printf '0%.0s' {1..64})
last_manifest_hash() {
  local man="$DS_LOG_DUMP_STATE_DIR/manifest.tsv"
  if [ -s "$man" ]; then
    sha256_str "$(tail -n1 "$man")"
  else
    echo "$GENESIS"
  fi
}

# Servicios de docker compose del volcado (allowlist.mjs ALLOWED_SERVICES; prueba de contrato en el spec).
SERVICES=(
  development-security-worker
  development-security-retention-scheduler
  development-security-certification-scheduler
  development-security-api
)

# Base de datos: nunca se recrea ni se reinicia (decisión del desarrollador, E2). Sus json-file no tienen rotación
# por edad sin reinicio; ver persistent-logs-dump.md §20.5.
DB_SERVICE=development-security-database

# Retención de los registros técnicos controlados (dictamen 29, E.3; persistent-logs-dump.md §19-§20).
LOG_RETENTION_SECONDS=$((30 * 86400))
retention_cut() { epoch_to_iso $(( $(now_epoch) - LOG_RETENTION_SECONDS )) | cut -c1-19; }

# Contenedores controlados (E.3, condición 4): los del proyecto de compose. Los demás no se leen, no se purgan
# y no cuentan como promesa de retención. Fail-closed: si docker no lista los contenedores, aborta.
controlled_container_ids() {
  require_env DS_LOG_DUMP_PROJECT
  local out
  out=$(docker ps -a --no-trunc -q --filter "label=com.docker.compose.project=$DS_LOG_DUMP_PROJECT") \
    || die "docker no lista los contenedores del proyecto"
  printf '%s\n' "$out" | sed '/^$/d'
}

# Recuento de json-file de Docker con corte $1: imprime "old unknown lines". Sin ficheros, ceros.
json_scan() {
  local cut=$1
  shift
  if [ "$#" -eq 0 ]; then echo "0 0 0"; return 0; fi
  awk -v cut="$cut" '
    {
      n++
      i = index($0, "\"time\":\"")
      if (i == 0) { unk++; next }
      t = substr($0, i + 8, 19)
      if (t !~ /^[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]$/) { unk++; next }
      if (t < cut) old++
    }
    END { print old + 0, unk + 0, n + 0 }' "$@" || die "no se puede leer un fichero de logs de Docker"
}

# Recuento de error_log de nginx (prefijo AAAA/MM/DD HH:MM:SS) con corte $1: imprime "old unknown lines".
nginx_scan() {
  local cut=$1
  shift
  if [ "$#" -eq 0 ]; then echo "0 0 0"; return 0; fi
  awk -v cut="$cut" '
    {
      n++
      t = substr($0, 1, 19)
      if (t !~ /^[0-9][0-9][0-9][0-9]\/[0-9][0-9]\/[0-9][0-9] [0-9][0-9]:[0-9][0-9]:[0-9][0-9]$/) { unk++; next }
      gsub(/\//, "-", t)
      sub(/ /, "T", t)
      if (t < cut) old++
    }
    END { print old + 0, unk + 0, n + 0 }' "$@" || die "no se puede leer el error_log de nginx"
}
