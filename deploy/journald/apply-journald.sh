#!/usr/bin/env bash
# Aplicador de la plantilla de journald (dictamen 29, E.3 condición 3; persistent-logs-dump.md §20).
# NO se ejecuta en este repositorio ni en ningún equipo. Aplicarla en el VPS es una decisión del desarrollador:
# el journal del host es COMPARTIDO con otros servicios del VPS y MaxRetentionSec afecta a todos ellos.
#
#   apply-journald.sh                      muestra la validación de la plantilla y la instrucción; no escribe nada.
#   apply-journald.sh --validate FICHERO   comprueba que MaxRetentionSec + MaxFileSec ≤ 30 días; no escribe nada.
#   apply-journald.sh --apply              instala la plantilla en DS_JOURNALD_TARGET y reinicia systemd-journald.
#                                          Exige DS_JOURNALD_CONFIRM=APLICAR-JOURNALD-VPS (confirmación explícita).
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
TEMPLATE="$HERE/development-security-journald.conf"
CONFIRM_WORD="APLICAR-JOURNALD-VPS"
LIMIT_HOURS=720

to_hours() {
  local v=$1 n
  case "$v" in
    *d) n=${v%d}; [[ "$n" =~ ^[0-9]+$ ]] || return 1; echo $((n * 24)) ;;
    *h) n=${v%h}; [[ "$n" =~ ^[0-9]+$ ]] || return 1; echo "$n" ;;
    *) return 1 ;;
  esac
}

validate() {
  local file=$1 ret fil a b
  [ -f "$file" ] || { echo "journald=invalid reason=no_file" >&2; return 1; }
  ret=$(awk -F= '/^MaxRetentionSec=/ { v = $2 } END { print v }' "$file")
  fil=$(awk -F= '/^MaxFileSec=/ { v = $2 } END { print v }' "$file")
  if [ -z "$ret" ] || [ -z "$fil" ]; then
    echo "journald=invalid reason=missing_key" >&2
    return 1
  fi
  a=$(to_hours "$ret") || { echo "journald=invalid reason=unit_or_value" >&2; return 1; }
  b=$(to_hours "$fil") || { echo "journald=invalid reason=unit_or_value" >&2; return 1; }
  if (( a + b > LIMIT_HOURS )); then
    echo "journald=invalid reason=over_30d sum_hours=$((a + b))" >&2
    return 1
  fi
  echo "journald=valid sum_hours=$((a + b))"
}

case "${1:-}" in
  --validate)
    validate "${2:?falta el fichero a validar}"
    ;;
  --apply)
    : "${DS_JOURNALD_TARGET:?falta DS_JOURNALD_TARGET (p. ej. /etc/systemd/journald.conf.d/development-security.conf)}"
    if [ "${DS_JOURNALD_CONFIRM:-}" != "$CONFIRM_WORD" ]; then
      echo "journald=refused reason=confirmation_missing (exige DS_JOURNALD_CONFIRM=$CONFIRM_WORD)" >&2
      exit 2
    fi
    validate "$TEMPLATE" >/dev/null || exit 2
    install -d -m 0755 "$(dirname "$DS_JOURNALD_TARGET")"
    install -m 0644 "$TEMPLATE" "$DS_JOURNALD_TARGET"
    systemctl restart systemd-journald
    echo "journald=applied target=$DS_JOURNALD_TARGET"
    ;;
  "")
    validate "$TEMPLATE"
    echo "dry-run: no se escribe nada. Aplicar en el VPS solo por decisión del desarrollador:"
    echo "  DS_JOURNALD_TARGET=/etc/systemd/journald.conf.d/development-security.conf DS_JOURNALD_CONFIRM=$CONFIRM_WORD $0 --apply"
    ;;
  *)
    echo "uso: apply-journald.sh [--validate FICHERO | --apply]" >&2
    exit 2
    ;;
esac
