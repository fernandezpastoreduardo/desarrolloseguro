#!/usr/bin/env bash
# Borra los informes públicos calculados con reglas anteriores a la Metodología V4. Lo ejecuta una persona en el servidor,
# después de desplegar INT5C (migraciones 107 y 109, registro de supresiones) y V4. Sin argumentos SOLO CUENTA.
# Spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-purge-pre-v4.md
# Uso: purge-public-reports-pre-v4.sh [--delete N | --register <fichero.ids>]      (N = «deletable» del recuento)
# «Anterior a V4»: informe V1, o informe V2 con rubricVersion public-audit-rubric-v2, -v3 o -v4 (V4 publica v5).
# No se borran los informes con registro de custodia de evidencia ni con rectificación. Los resúmenes no se tocan.
# Antes de borrar hace una copia verificada (db-backup-verify.sh) y la conserva como pre-purge-<marca>, con la lista de
# identificadores. Cada borrado se anota en el registro de supresiones (public_report_deleted).
# --register anota los de una lista que ya no estén en la base (si el borrado se hizo y la anotación falló).
# Variables: DS_OPS_DB_NAME, DS_OPS_DB_USER y DS_OPS_DB_CID o DS_OPS_COMPOSE_PROJECT (opcional DS_OPS_DB_SERVICE);
#            para borrar, además las de db-backup-verify.sh y DS_OPS_SUPPRESSION_REGISTRY (esta también para --register).
# Salida: pares clave=valor, sin dominios ni contenido.
# Códigos: 0 correcto · 2 uso o configuración · 3 consulta, copia, borrado o anotación fallidos · 4 recuento distinto
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib-ops.sh"
. "$HERE/lib-suppressions.sh"
set -o pipefail

USAGE="uso: purge-public-reports-pre-v4.sh [--delete N | --register <fichero.ids>]"
mode=count
case $# in
  0) ;;
  2) case "$1" in
       --delete) [[ "$2" =~ ^(0|[1-9][0-9]{0,8})$ ]] || ops_die "$USAGE" 2
         mode=delete; expected=$2 ;;
       --register) mode=register; ids_file=$2 ;;
       *) ops_die "$USAGE" 2 ;;
     esac ;;
  *) ops_die "$USAGE" 2 ;;
esac

ops_require_env DS_OPS_DB_NAME DS_OPS_DB_USER
# Sin registro de supresiones utilizable no se borra: restaurar una copia devolvería los informes.
if [ "$mode" != count ]; then
  ops_require_env DS_OPS_SUPPRESSION_REGISTRY
  ops_suppressions_check_file "$DS_OPS_SUPPRESSION_REGISTRY" && [ -w "$DS_OPS_SUPPRESSION_REGISTRY" ] \
    || ops_die "purge_public_reports=refused reason=suppression_registry_unavailable" 2
fi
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

# Lista de uuid (una por línea) como literal de array de PostgreSQL. Rechaza cualquier otra cosa.
uuid_array() { # <lista>
  local id joined=""
  while IFS= read -r id; do
    [[ "$id" =~ ^$UUID_RE$ ]] || return 1
    joined+=${joined:+,}$id
  done <<< "$1"
  printf '{%s}' "$joined"
}

register_deleted() { # <lista de uuid>: una entrada por informe en el registro de supresiones
  local id
  registered=0
  while IFS= read -r id; do
    [ -n "$id" ] || continue
    "$HERE/suppression-registry.sh" add public_report_deleted "$id" >/dev/null || return 1
    registered=$((registered + 1))
  done <<< "$1"
}

if [ "$mode" = register ]; then
  [ -f "$ids_file" ] || ops_die "purge_public_reports=refused reason=ids_file_missing" 2
  listed=$(cat -- "$ids_file") || ops_die "purge_public_reports=failed reason=ids_file_unreadable" 3
  array=$(uuid_array "$listed") || ops_die "purge_public_reports=refused reason=ids_file_invalid" 2
  gone=$(db <<SQL
SELECT listed.id FROM unnest('$array'::uuid[]) AS listed(id)
WHERE NOT EXISTS (SELECT 1 FROM public.ds_public_audit_reports AS r WHERE r.id = listed.id)
ORDER BY listed.id;
SQL
  ) || ops_die "purge_public_reports=failed reason=query_failed" 3
  register_deleted "$gone" || ops_die "purge_public_reports=failed reason=registry_failed ids=$ids_file" 3
  echo "purge_public_reports=registered registered=$registered still_present=$(($(printf '%s\n' "$listed" | grep -c .) - registered))"
  exit 0
fi

# Criterios únicos, usados por el recuento y por el borrado.
PRE_V4="(r.report_json->>'policyVersion' = 'public-audit-published-report-v1'
  OR (r.report_json->>'policyVersion' = 'public-audit-published-report-v2'
    AND r.report_json->>'rubricVersion' IN ('public-audit-rubric-v2', 'public-audit-rubric-v3', 'public-audit-rubric-v4')))"
# Custodia: filas del registro o de sus eventos que citan el informe, o una conservación anotada para su ejecución.
IN_CUSTODY="(EXISTS (SELECT 1 FROM public.ds_public_audit_evidence_retention c
    WHERE c.report_id = r.id OR c.run_id::text = r.report_json->>'runId')
  OR EXISTS (SELECT 1 FROM public.ds_public_audit_evidence_retention_events e WHERE e.report_id = r.id))"
# Rectificación: el informe rectificado y el que la rectificación publica como versión posterior.
RECTIFIED="EXISTS (SELECT 1 FROM public.ds_public_audit_report_rectifications m
  WHERE m.report_id = r.id OR m.new_report_id = r.id)"
TARGET="($PRE_V4) IS TRUE AND NOT $IN_CUSTODY AND NOT $RECTIFIED"

# Sin la 107 y la 109 no se puede saber qué informes están rectificados ni hay resúmenes: no se sigue.
schema=$(db <<SQL
SELECT to_regclass('public.ds_public_audit_report_rectifications') IS NOT NULL
  AND to_regclass('public.ds_public_audit_report_summaries') IS NOT NULL;
SQL
) || ops_die "purge_public_reports=failed reason=count_failed" 3
[ "$schema" = t ] || ops_die "purge_public_reports=refused reason=schema_without_migrations_107_109" 2

SUMMARY=$(db <<SQL
WITH informes AS (
  SELECT r.report_json->>'policyVersion' = 'public-audit-published-report-v1' AS v1,
    r.report_json->>'policyVersion' = 'public-audit-published-report-v2' AS v2,
    ($PRE_V4) IS TRUE AS pre,
    (r.report_json->>'policyVersion' = 'public-audit-published-report-v2'
      AND r.report_json->>'rubricVersion' = 'public-audit-rubric-v5') IS TRUE AS v5,
    $IN_CUSTODY AS custody,
    $RECTIFIED AS rectified
  FROM public.ds_public_audit_reports AS r
)
SELECT format('v1=%s v2=%s pre_v4=%s custody_retained=%s rectified_retained=%s deletable=%s v5_or_later=%s unknown_rubric=%s summaries_not_touched=%s',
  count(*) FILTER (WHERE v1), count(*) FILTER (WHERE v2), count(*) FILTER (WHERE pre),
  count(*) FILTER (WHERE pre AND custody), count(*) FILTER (WHERE pre AND rectified AND NOT custody),
  count(*) FILTER (WHERE pre AND NOT custody AND NOT rectified), count(*) FILTER (WHERE v5),
  count(*) FILTER (WHERE NOT pre AND NOT v5),
  (SELECT count(*) FROM public.ds_public_audit_report_summaries))
FROM informes;
SQL
) || ops_die "purge_public_reports=failed reason=count_failed" 3
[[ "$SUMMARY" =~ \ deletable=([0-9]+)\  ]] || ops_die "purge_public_reports=failed reason=count_failed" 3
DELETABLE=${BASH_REMATCH[1]}
echo "purge_public_reports=count $SUMMARY"
[ "$mode" = delete ] || exit 0

if [ "$expected" -ne "$DELETABLE" ]; then
  echo "purge_public_reports=refused reason=expected_mismatch expected=$expected deletable=$DELETABLE" >&2
  exit 4
fi
if [ "$DELETABLE" -eq 0 ]; then
  echo "purge_public_reports=nothing_to_delete"
  exit 0
fi

# Copia previa: la misma verificada de cada día, guardada aparte con su propio nombre.
backup=$("$HERE/db-backup-verify.sh" backup) || ops_die "purge_public_reports=failed reason=backup_failed" 3
manifest=$(printf '%s\n' "$backup" | sed -n 's/^backup_verify=verified manifest=\(.*\.manifest\) dump_sha256=.*/\1/p')
[ -n "$manifest" ] && [ -f "$manifest" ] || ops_die "purge_public_reports=failed reason=backup_failed" 3
name=$(basename "$manifest" .manifest); mark=${name#db-}
kept="$(dirname "$manifest")/pre-purge-$mark"
( umask 077
  cp -- "${manifest%.manifest}.dump.enc" "$kept.dump.enc" && cp -- "$manifest" "$kept.manifest" ) \
  || ops_die "purge_public_reports=failed reason=backup_copy_failed" 3
echo "purge_public_reports=backup file=$kept.dump.enc retention_days=$OPS_BACKUP_RETENTION_DAYS"

# La lista exacta queda escrita antes de borrar: sirve para anotar si el proceso se corta y para deshacer.
targets=$(db <<SQL
SELECT r.id FROM public.ds_public_audit_reports AS r WHERE $TARGET ORDER BY r.id;
SQL
) || ops_die "purge_public_reports=failed reason=query_failed" 3
array=$(uuid_array "$targets") || ops_die "purge_public_reports=failed reason=query_failed" 3
( umask 077; printf '%s\n' "$targets" > "$kept.ids" ) || ops_die "purge_public_reports=failed reason=ids_write" 3

# Una sola transacción. El trigger de inmutabilidad solo deja borrar al dueño de la tabla: se toma su rol.
result=$(db <<SQL
BEGIN;
SET LOCAL lock_timeout = '10s';
SELECT format('SET LOCAL ROLE %I', pg_get_userbyid(relowner)) FROM pg_class
  WHERE oid = 'public.ds_public_audit_reports'::regclass \\gexec
LOCK TABLE public.ds_public_audit_reports, public.ds_public_audit_jobs,
  public.ds_public_audit_evidence_retention, public.ds_public_audit_evidence_retention_events,
  public.ds_public_audit_report_rectifications
  IN SHARE ROW EXCLUSIVE MODE;
SELECT set_config('ds.purge_expected', '$expected', true) AS ignored, set_config('ds.purge_ids', '$array', true) AS listed \\gset
DO \$purge\$
DECLARE
  targets uuid[];
  jobs integer;
  reports integer;
BEGIN
  SELECT coalesce(array_agg(r.id ORDER BY r.id), '{}') INTO targets FROM public.ds_public_audit_reports AS r
  WHERE $TARGET;
  IF cardinality(targets) <> current_setting('ds.purge_expected')::integer
    OR targets <> current_setting('ds.purge_ids')::uuid[] THEN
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

# Solo se anota lo que ya está borrado (transacción confirmada).
register_deleted "$targets" || ops_die "purge_public_reports=failed reason=registry_failed $result ids=$kept.ids accion=repetir_con_--register" 3
echo "purge_public_reports=deleted $result registered=$registered backup=$kept.dump.enc ids=$kept.ids"
exit 0
