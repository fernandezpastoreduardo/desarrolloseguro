#!/usr/bin/env bash
# Límites de journald mediante drop-in reversible (plantilla: deploy/ops/journald-limits.conf).
# Modos: dry-run (por defecto, sin efectos) · apply (DS_OPS_CONFIRM=APLICAR-JOURNALD) · rollback (DS_OPS_CONFIRM=REVERTIR-JOURNALD).
# Idempotente: un apply repetido no reinicia nada. Rollback restaura el drop-in previo si existía.
# Variables: DS_OPS_JOURNALD_DIR (p. ej. /etc/systemd/journald.conf.d), DS_OPS_STATE_DIR (copia del previo).
# Códigos: 0 ok · 1 fallo de escritura o verificación · 2 uso, configuración o confirmación ausentes
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib-ops.sh"

MODE="${1:-dry-run}"
case "$MODE" in dry-run|apply|rollback) ;; *) ops_die "uso: journald-limits.sh [dry-run|apply|rollback]" 2 ;; esac
ops_require_env DS_OPS_JOURNALD_DIR DS_OPS_STATE_DIR

TEMPLATE="$HERE/../../deploy/ops/journald-limits.conf"
NAME=90-desarrollo-seguro-ops.conf
TARGET="$DS_OPS_JOURNALD_DIR/$NAME"
PREV="$DS_OPS_STATE_DIR/journald-prev.conf"
MARK="$DS_OPS_STATE_DIR/journald-state"
[ -f "$TEMPLATE" ] || ops_die "ops_journald=refused reason=template_missing" 2

installed() { [ -f "$TARGET" ] && cmp -s "$TARGET" "$TEMPLATE"; }

# Sustituye el drop-in de forma atómica y reinicia journald para que tome los límites.
replace_target() { # $1 = origen
  mkdir -p "$DS_OPS_JOURNALD_DIR" || return 1
  local tmp
  tmp=$(mktemp "$DS_OPS_JOURNALD_DIR/.ops-XXXXXX") || return 1
  if cp "$1" "$tmp" && chmod 644 "$tmp" && mv -f "$tmp" "$TARGET"; then
    return 0
  fi
  rm -f "$tmp"
  return 1
}

restart_and_verify() {
  systemctl restart systemd-journald || return 1
  systemctl is-active --quiet systemd-journald || return 1
}

case "$MODE" in
  dry-run)
    if installed; then state=installed; else state=not_installed; fi
    echo "ops_journald=dry_run target=$TARGET state=$state (aplicar: DS_OPS_CONFIRM=APLICAR-JOURNALD)"
    exit 0 ;;

  apply)
    [ "${DS_OPS_CONFIRM:-}" = APLICAR-JOURNALD ] || ops_die "ops_journald=refused reason=confirmation_missing" 2
    if installed; then echo "ops_journald=unchanged target=$TARGET"; exit 0; fi
    mkdir -p "$DS_OPS_STATE_DIR" && chmod 700 "$DS_OPS_STATE_DIR" || ops_die "ops_journald=failed reason=state_dir" 1
    if [ -f "$TARGET" ]; then
      [ -f "$PREV" ] || cp -p "$TARGET" "$PREV" || ops_die "ops_journald=failed reason=backup_previous" 1
      echo had_prev=1 > "$MARK"
    else
      echo had_prev=0 > "$MARK"
    fi
    replace_target "$TEMPLATE" || ops_die "ops_journald=failed reason=write" 1
    restart_and_verify || ops_die "ops_journald=failed reason=verify_after_restart" 1
    installed || ops_die "ops_journald=failed reason=verify_content" 1
    echo "ops_journald=applied target=$TARGET"
    exit 0 ;;

  rollback)
    [ "${DS_OPS_CONFIRM:-}" = REVERTIR-JOURNALD ] || ops_die "ops_journald=refused reason=confirmation_missing" 2
    if [ ! -f "$MARK" ]; then echo "ops_journald=nothing_to_roll_back"; exit 0; fi
    if [ "$(sed -n 's/^had_prev=//p' "$MARK")" = 1 ]; then
      [ -f "$PREV" ] || ops_die "ops_journald=failed reason=previous_copy_missing" 1
      replace_target "$PREV" || ops_die "ops_journald=failed reason=restore_previous" 1
    else
      rm -f "$TARGET" || ops_die "ops_journald=failed reason=remove" 1
    fi
    restart_and_verify || ops_die "ops_journald=failed reason=verify_after_restart" 1
    rm -f "$MARK" "$PREV"
    echo "ops_journald=rolled_back target=$TARGET"
    exit 0 ;;
esac
