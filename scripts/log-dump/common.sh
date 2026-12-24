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
