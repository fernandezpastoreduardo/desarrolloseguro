#!/usr/bin/env bash
# Borra los informes públicos V2 anteriores al lote 11. Lo ejecuta una persona en el servidor, después de desplegar el
# lote 11. Sin argumentos SOLO CUENTA. Spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-purge-pre-lote11.md
# Uso: purge-public-reports-pre-lote11.sh [--delete N]      (N = «deletable» del recuento)
# «Anterior al lote 11»: informe V2 con rubricVersion public-audit-rubric-v2 o -v3 (desde el lote 11 se publica v4).
# No se borran los informes con registro de custodia de evidencia.
# Antes de borrar hace una copia verificada (db-backup-verify.sh) y la conserva como pre-purge-<marca>.
# Variables: DS_OPS_DB_NAME, DS_OPS_DB_USER y DS_OPS_DB_CID o DS_OPS_COMPOSE_PROJECT (opcional DS_OPS_DB_SERVICE);
#            para borrar, además las de db-backup-verify.sh.
# Salida: pares clave=valor, sin dominios ni contenido.
# Códigos: 0 correcto · 2 uso o configuración · 3 consulta, copia o borrado fallidos · 4 recuento distinto del esperado
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib-ops.sh"
set -o pipefail

USAGE="uso: purge-public-reports-pre-lote11.sh [--delete N]"
expected=""
case $# in
  0) ;;
  2) [ "$1" = --delete ] && [[ "$2" =~ ^(0|[1-9][0-9]{0,8})$ ]] || ops_die "$USAGE" 2
     expected=$2 ;;
  *) ops_die "$USAGE" 2 ;;
esac

ops_require_env DS_OPS_DB_NAME DS_OPS_DB_USER
if [ -z "${DS_OPS_DB_CID:-}" ]; then
  ops_require_env DS_OPS_COMPOSE_PROJECT
  ids=$(docker ps -q --filter "label=com.docker.compose.project=$DS_OPS_COMPOSE_PROJECT" \
    --filter "label=com.docker.compose.service=${DS_OPS_DB_SERVICE:-development-security-database}") \
    || ops_die "purge_public_reports=failed reason=docker_ps" 3
  [ "$(printf '%s\n' "$ids" | grep -c .)" -eq 1 ] || ops_die "purge_public_reports=failed reason=database_container_not_unique" 3
  export DS_OPS_DB_CID=$ids
fi

db() { # SQL por la entrada estándar; argumentos extra para psql
  docker exec -i "$DS_OPS_DB_CID" psql -X -q -A -t -v ON_ERROR_STOP=1 "$@" \
    -h /run/postgresql -U "$DS_OPS_DB_USER" -d "$DS_OPS_DB_NAME"
}

# Criterio único, usado por el recuento y por el borrado.
PRE_LOTE11="r.report_json->>'policyVersion' = 'public-audit-published-report-v2'
  AND r.report_json->>'rubricVersion' IN ('public-audit-rubric-v2', 'public-audit-rubric-v3')"
# Custodia: filas del registro o de sus eventos que citan el informe, o una conservación anotada para su ejecución.
IN_CUSTODY="(EXISTS (SELECT 1 FROM public.ds_public_audit_evidence_retention c
    WHERE c.report_id = r.id OR c.run_id::text = r.report_json->>'runId')
  OR EXISTS (SELECT 1 FROM public.ds_public_audit_evidence_retention_events e WHERE e.report_id = r.id))"

count_reports() { # deja las cifras en SUMMARY y «deletable» en DELETABLE
  SUMMARY=$(db <<SQL
WITH informes AS (
  SELECT r.report_json->>'policyVersion' = 'public-audit-published-report-v1' AS v1,
    r.report_json->>'policyVersion' = 'public-audit-published-report-v2' AS v2,
    ($PRE_LOTE11) IS TRUE AS pre,
    r.report_json->>'rubricVersion' = 'public-audit-rubric-v4' AS lote11,
    $IN_CUSTODY AS custody
  FROM public.ds_public_audit_reports AS r
)
SELECT format('v1=%s v2=%s pre_lote11=%s custody_retained=%s deletable=%s lote11_or_later=%s unknown_rubric=%s',
  count(*) FILTER (WHERE v1), count(*) FILTER (WHERE v2), count(*) FILTER (WHERE pre),
  count(*) FILTER (WHERE pre AND custody), count(*) FILTER (WHERE pre AND NOT custody),
  count(*) FILTER (WHERE v2 AND lote11), count(*) FILTER (WHERE v2 AND NOT pre AND lote11 IS NOT TRUE))
FROM informes;
SQL
  ) || ops_die "purge_public_reports=failed reason=count_failed" 3
  [[ "$SUMMARY" =~ \ deletable=([0-9]+)\  ]] || ops_die "purge_public_reports=failed reason=count_failed" 3
  DELETABLE=${BASH_REMATCH[1]}
}

count_reports
echo "purge_public_reports=count $SUMMARY"
[ -n "$expected" ] || exit 0

if [ "$expected" -ne "$DELETABLE" ]; then
  echo "purge_public_reports=refused reason=expected_mismatch expected=$expected deletable=$DELETABLE" >&2
  exit 4
fi
if [ "$DELETABLE" -eq 0 ]; then
  echo "purge_public_reports=nothing_to_delete"
  exit 0
fi

# Copia previa: la misma verificada de cada día, guardada aparte para que la copia siguiente no la retire.
backup=$("$HERE/db-backup-verify.sh" backup) || ops_die "purge_public_reports=failed reason=backup_failed" 3
manifest=$(printf '%s\n' "$backup" | sed -n 's/^backup_verify=verified manifest=\(.*\.manifest\) dump_sha256=.*/\1/p')
[ -n "$manifest" ] && [ -f "$manifest" ] || ops_die "purge_public_reports=failed reason=backup_failed" 3
name=$(basename "$manifest" .manifest); mark=${name#db-}
kept="$(dirname "$manifest")/pre-purge-$mark"
( umask 077
  cp -- "${manifest%.manifest}.dump.enc" "$kept.dump.enc" && cp -- "$manifest" "$kept.manifest" ) \
  || ops_die "purge_public_reports=failed reason=backup_copy_failed" 3
echo "purge_public_reports=backup file=$kept.dump.enc retention_days=$OPS_BACKUP_RETENTION_DAYS"

# Una sola transacción. El trigger de inmutabilidad solo deja borrar al dueño de la tabla: se toma su rol.
result=$(db -v "expected=$expected" <<SQL
BEGIN;
SET LOCAL lock_timeout = '10s';
SELECT format('SET LOCAL ROLE %I', pg_get_userbyid(relowner)) FROM pg_class
  WHERE oid = 'public.ds_public_audit_reports'::regclass \\gexec
LOCK TABLE public.ds_public_audit_reports, public.ds_public_audit_jobs,
  public.ds_public_audit_evidence_retention, public.ds_public_audit_evidence_retention_events
  IN SHARE ROW EXCLUSIVE MODE;
SELECT set_config('ds.purge_expected', :'expected', true) AS ignored \\gset
DO \$purge\$
DECLARE
  targets uuid[];
  jobs integer;
  reports integer;
BEGIN
  SELECT coalesce(array_agg(r.id), '{}') INTO targets FROM public.ds_public_audit_reports AS r
  WHERE $PRE_LOTE11 AND NOT $IN_CUSTODY;
  IF cardinality(targets) <> current_setting('ds.purge_expected')::integer THEN
    RAISE EXCEPTION 'purge_expected_mismatch';
  END IF;
  DELETE FROM public.ds_public_audit_jobs WHERE report_id = ANY (targets);
  GET DIAGNOSTICS jobs = ROW_COUNT;
  DELETE FROM public.ds_public_audit_reports WHERE id = ANY (targets);
  GET DIAGNOSTICS reports = ROW_COUNT;
  IF reports <> cardinality(targets) THEN
    RAISE EXCEPTION 'purge_row_count_mismatch';
  END IF;
  PERFORM set_config('ds.purge_result', format('reports=%s jobs=%s', reports, jobs), true);
END
\$purge\$;
SELECT current_setting('ds.purge_result');
COMMIT;
SQL
) || ops_die "purge_public_reports=failed reason=delete_failed" 3
echo "purge_public_reports=deleted $result backup=$kept.dump.enc"
exit 0
