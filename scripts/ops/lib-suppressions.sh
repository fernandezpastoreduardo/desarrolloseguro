#!/usr/bin/env bash
# Funciones comunes del registro de supresiones (suppression-registry.sh y db-backup-restore.sh).
UUID_RE='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
HOST_RE='[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+'

ops_suppression_valid() { # <tipo> <id>
  case "$1" in
    evidence_withdrawn) [[ "$2" =~ ^$UUID_RE:$UUID_RE$ ]] ;;
    scan_run_deleted|public_report_deleted) [[ "$2" =~ ^$UUID_RE$ ]] ;;
    domain_opted_out) [[ "$2" =~ ^$HOST_RE$ ]] && [ "${#2}" -le 253 ] ;;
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
ops_suppression_sql() { # <tipo> <id>
  local t=$1 id=$2 run ref
  case "$t" in
    evidence_withdrawn)
      run=${id%%:*}; ref=${id#*:}
      printf "with u as (update public.ds_public_audit_evidence_retention set withdrawn_at = greatest(now(), published_at) where run_id='%s' and evidence_ref='%s' and report_id is not null and withdrawn_at is null returning run_id, evidence_ref, report_id) insert into public.ds_public_audit_evidence_retention_events(run_id, evidence_ref, report_id, event_type) select run_id, evidence_ref, report_id, 'withdrawn' from u;\n" "$run" "$ref" ;;
    scan_run_deleted)
      printf "delete from public.ds_scan_metrics where run_id='%s'; delete from public.ds_check_results where run_id='%s'; delete from public.ds_scan_runs where id='%s';\n" "$id" "$id" "$id" ;;
    public_report_deleted)
      printf "delete from public.ds_public_audit_reports where id='%s';\n" "$id" ;;
    domain_opted_out)
      printf "update public.ds_domains set opted_out_at = coalesce(opted_out_at, now()) where hostname='%s';\n" "$id" ;;
    *) return 1 ;;
  esac
}
