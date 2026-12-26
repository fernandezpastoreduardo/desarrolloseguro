#!/usr/bin/env bash
# Funciones comunes del registro de supresiones (suppression-registry.sh y db-backup-restore.sh).
HOST_RE='[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+'
INSTANT_RE='[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z'

ops_suppression_valid() { # <tipo> <id>
  case "$1" in
    badge_revoked) [[ "$2" =~ ^[0-9a-f]{64}$ ]] ;;
    domain_badges_revoked) [[ "$2" =~ ^$HOST_RE$ ]] && [ "${#2}" -le 253 ] ;;
    *) return 1 ;;
  esac
}

# Fichero regular con modo 0600 o 0400.
ops_suppressions_check_file() {
  local f=$1 mode
  [ -f "$f" ] || { echo "suppression_registry=refused reason=registry_missing" >&2; return 1; }
  mode=$(stat -c %a "$f") || return 1
  case "$mode" in 400|600) return 0 ;; *) echo "suppression_registry=refused reason=mode_$mode" >&2; return 1 ;; esac
}

# SQL idempotente de una entrada (ya validada). Los ids solo contienen hexadecimales o un hostname validado.
ops_suppression_sql() { # <tipo> <id> <instante de la entrada>
  local t=$1 id=$2 at=${3:-} match
  [[ "$at" =~ ^$INSTANT_RE$ ]] || return 1
  # Por dominio solo alcanza los sellos emitidos hasta la revocación: los posteriores siguen siendo válidos.
  case "$t" in
    badge_revoked) match="token_hash = '$id'" ;;
    domain_badges_revoked) match="hostname = '$id' and issued_at <= '$at'" ;;
    *) return 1 ;;
  esac
  cat <<SQL
do \$\$
declare owner_role name;
begin
  if pg_catalog.to_regclass('public.ds_report_badges') is null then return; end if;
  select pg_catalog.pg_get_userbyid(relowner) into owner_role
  from pg_catalog.pg_class where oid = pg_catalog.to_regclass('public.ds_report_badges');
  execute pg_catalog.format('set local role %I', owner_role);
  update public.ds_report_badges set revoked_at = greatest(issued_at, '$at'::timestamptz)
  where $match and revoked_at is null;
  reset role;
end
\$\$;
SQL
}
