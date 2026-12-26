#!/usr/bin/env bash
# Funciones comunes del registro de supresiones (suppression-registry.sh y db-backup-restore.sh).
UUID_RE='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
HOST_RE='[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+'
INSTANT_RE='[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z'

ops_suppression_valid() { # <tipo> <id>
  case "$1" in
    evidence_withdrawn) [[ "$2" =~ ^$UUID_RE:$UUID_RE$ ]] ;;
    scan_run_deleted|public_report_deleted) [[ "$2" =~ ^$UUID_RE$ ]] ;;
    domain_opted_out|domain_badges_revoked) [[ "$2" =~ ^$HOST_RE$ ]] && [ "${#2}" -le 253 ] ;;
    badge_revoked) [[ "$2" =~ ^[0-9a-f]{64}$ ]] ;;
    *) return 1 ;;
  esac
}

# Fichero regular, no vacío de permisos inseguros: modo 0600 o 0400.
ops_suppressions_check_file() {
  local f=$1 mode
  [ -f "$f" ] || { echo "suppression_registry=refused reason=registry_missing" >&2; return 1; }
  mode=$(stat -c %a "$f") || return 1
  case "$mode" in 400|600) return 0 ;; *) echo "suppression_registry=refused reason=mode_$mode" >&2; return 1 ;; esac
}

# SQL idempotente de una entrada (ya validada). Los ids solo contienen [0-9a-f:-] o un hostname validado.
ops_suppression_sql() { # <tipo> <id> [instante de la entrada; obligatorio en las revocaciones de sellos]
  local t=$1 id=$2 at=${3:-} run ref match
  case "$t" in
    badge_revoked|domain_badges_revoked)
      [[ "$at" =~ ^$INSTANT_RE$ ]] || return 1
      # Por dominio solo alcanza los sellos emitidos hasta la revocación: los posteriores siguen siendo válidos.
      if [ "$t" = badge_revoked ]; then match="token_hash = '$id'"; else match="hostname = '$id' and issued_at <= '$at'"; fi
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
      ;;
    evidence_withdrawn)
      run=${id%%:*}; ref=${id#*:}
      printf "with u as (update public.ds_public_audit_evidence_retention set withdrawn_at = greatest(now(), published_at) where run_id='%s' and evidence_ref='%s' and report_id is not null and withdrawn_at is null returning run_id, evidence_ref, report_id) insert into public.ds_public_audit_evidence_retention_events(run_id, evidence_ref, report_id, event_type) select run_id, evidence_ref, report_id, 'withdrawn' from u;\n" "$run" "$ref" ;;
    scan_run_deleted)
      cat <<SQL
do \$\$
declare owner_role name;
begin
  select pg_catalog.pg_get_userbyid(relowner) into owner_role
  from pg_catalog.pg_class where oid = 'public.ds_scan_runs'::pg_catalog.regclass;
  execute pg_catalog.format('set local role %I', owner_role);
  delete from public.ds_scan_metrics where run_id = '$id';
  delete from public.ds_check_results where run_id = '$id';
  delete from public.ds_scan_runs where id = '$id';
  reset role;
end
\$\$;
SQL
      ;;
    public_report_deleted)
      # Informe y resumen (migración 107, sin clave ajena). Solo su dueño puede borrarlos (disparadores de inmutabilidad) y
      # una copia anterior a la 107 no tiene la tabla de resúmenes.
      cat <<SQL
do \$\$
declare owner_role name;
begin
  select pg_catalog.pg_get_userbyid(relowner) into owner_role
  from pg_catalog.pg_class where oid = 'public.ds_public_audit_reports'::pg_catalog.regclass;
  execute pg_catalog.format('set local role %I', owner_role);
  -- Copia anterior a la 106/107: hace lo que ellas para que las claves de 086 y 095 no impidan el borrado. Los eventos de
  -- custodia son inmutables y se conservan.
  alter table if exists public.ds_public_audit_evidence_retention
    drop constraint if exists ds_public_audit_evidence_retention_report_id_fkey;
  alter table if exists public.ds_public_audit_evidence_retention_events
    drop constraint if exists ds_public_audit_evidence_retention_events_report_id_fkey;
  if pg_catalog.to_regclass('public.ds_public_audit_jobs') is not null then
    update public.ds_public_audit_jobs set report_id = null where report_id = '$id';
  end if;
  delete from public.ds_public_audit_reports where id = '$id';
  if pg_catalog.to_regclass('public.ds_public_audit_report_summaries') is not null then
    delete from public.ds_public_audit_report_summaries where report_id = '$id';
  end if;
  reset role;
end
\$\$;
SQL
      ;;
    domain_opted_out)
      printf "update public.ds_domains set opted_out_at = coalesce(opted_out_at, now()) where hostname='%s';\n" "$id" ;;
    *) return 1 ;;
  esac
}
