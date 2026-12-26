#!/usr/bin/env bash
# Laboratorio local del borrado de informes anteriores a V4: PostgreSQL 19 efímero en contenedor propio, sin puertos, con
# las migraciones reales del repositorio y datos inventados. Ejecuta el script de producción y la copia verificada y la
# restauración reales. Todo se borra al salir (contenedor con --volumes). Spec:
# agentic-guidelines/desarrollo-seguro/public-audit-v2-purge-pre-v4.md
# Uso: bash scripts/ops/purge-public-reports-lab.sh
# Salida: una línea PASS/FAIL por comprobación; rc 0 solo si todas pasan.
set -u
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
SCRIPT="$ROOT/scripts/ops/purge-public-reports-pre-v4.sh"
PG_IMAGE=${DS_OPS_LAB_PG_IMAGE:-pgvector/pgvector:0.8.7-pg19-trixie}
ID="ds-purge-lab-$(date +%s)-$$"
TMP=$(mktemp -d) || exit 1
[ -n "$TMP" ] && [ -d "$TMP" ] || exit 1
fails=0

cleanup() {
  docker rm --force --volumes "$ID" >/dev/null 2>&1
  rm -rf -- "$TMP"
}
trap cleanup EXIT

check() { if [ "$2" -eq 0 ]; then echo "PASS $1"; else echo "FAIL $1"; fails=$((fails + 1)); fi; }
SQL() { docker exec -i "$ID" psql -X -q -A -t -v ON_ERROR_STOP=1 -h /run/postgresql -U ds_bootstrap -d "${2:-desarrollo_seguro}" <<<"$1"; }

docker run -d --name "$ID" --network none --label "com.desarrolloseguro.ephemeral=$ID" \
  -e POSTGRES_USER=ds_bootstrap -e POSTGRES_PASSWORD=lab-only "$PG_IMAGE" >/dev/null || { echo "FAIL start_database"; exit 1; }
deadline=$(( $(date +%s) + 90 ))
until [ "$(docker logs "$ID" 2>&1 | grep -c 'init process complete')" -ge 1 ] \
  && docker exec "$ID" pg_isready -h /run/postgresql -U ds_bootstrap >/dev/null 2>&1; do
  (( $(date +%s) < deadline )) || { echo "FAIL database_not_ready"; exit 1; }
  sleep 1
done

# Como en producción, las tablas son de ds_migrator: el trigger de inmutabilidad solo deja borrar al dueño.
# El resto de roles los nombran las migraciones; en producción los crea el aprovisionador.
SQL "create role ds_migrator nologin; create role ds_read nologin; create role ds_worker nologin; create role ds_api nologin" postgres || exit 1
SQL "create database desarrollo_seguro" postgres || exit 1
SQL "grant create, usage on schema public to ds_migrator" || exit 1
for f in "$ROOT"/apps/desarrollo-seguro/persistence/migrations/*.sql; do
  { echo "set role ds_migrator;"; cat "$f"; } \
    | docker exec -i "$ID" psql -X -q -v ON_ERROR_STOP=1 -h /run/postgresql -U ds_bootstrap -d desarrollo_seguro >/dev/null 2>"$TMP/mig.err" \
    || { echo "FAIL migration $(basename "$f")"; tail -5 "$TMP/mig.err"; exit 1; }
done

# Informes: <n> <v1|v2> <rúbrica> [host]. Cada uno con su trabajo terminado.
uid() { printf '%s0000000-0000-4000-8000-%012d' "$1" "$2"; }
seed_report() {
  local n=$1 policy="public-audit-published-report-$2" rid run host=${4:-sitio$1.example.org} run_json=null facts=null
  rid=$(uid a "$n"); run=$(uid b "$n")
  if [ "$2" = v2 ]; then
    run_json="jsonb_build_object('policyVersion','public-audit-run-v2','runId','$run','hostname','$host')"
    facts="jsonb_build_object('contractVersion','2','runId','$run','requestedHostname','$host')"
  fi
  SQL "set role ds_migrator;
    insert into ds_domains(hostname, enrollment, profile_version) values ('$host','on_demand','public-audit-v1')
      on conflict do nothing;
    insert into ds_public_audit_reports(id, hostname, status, completed_at, report_json, run_json, capture_facts_json)
    values ('$rid', '$host', 'complete', '2026-12-20T10:00:00Z', jsonb_build_object('policyVersion','$policy','reportId','$rid',
      'runId','$run','hostname','$host','profileVersion','public-audit-v1','status','complete',
      'completedAt','2026-12-20T10:00:00Z','rubricVersion','$3','deterministicRulesVersion','lab-rules','marca','LABMARKER'), $run_json, $facts);
    insert into ds_public_audit_jobs(hostname, target_url, state, finished_at, run_id, report_id)
    values ('$host', 'https://$host/', 'complete', now(), '$run', '$rid');" || exit 1
}
seed_report 1 v2 public-audit-rubric-v2   # se borra
seed_report 2 v2 public-audit-rubric-v4   # Metodología V3, anterior a V4: se borra
seed_report 3 v2 public-audit-rubric-v3   # se borra
seed_report 4 v2 public-audit-rubric-v5   # V4: se conserva
seed_report 5 v1 public-audit-rubric-v1   # V1, anterior a V4: se borra
seed_report 6 v2 public-audit-rubric-v9   # rúbrica desconocida: se conserva
seed_report 7 v2 public-audit-rubric-v4   # con custodia publicada: se conserva
seed_report 8 v2 public-audit-rubric-v4   # con conservación previa por run_id: se conserva
seed_report 9 v2 public-audit-rubric-v4   # rectificado: se conserva
seed_report 10 v2 public-audit-rubric-v4 sitio9.example.org   # versión posterior de la rectificación: se conserva

SQL "set role ds_migrator;
  insert into ds_public_audit_evidence_retention(run_id, evidence_ref, report_id, clase, published_at)
    values ('$(uid b 7)', '$(uid c 7)', '$(uid a 7)', 'candidato_publicado', now());
  insert into ds_public_audit_evidence_retention_events(run_id, evidence_ref, report_id, event_type)
    values ('$(uid b 7)', '$(uid c 7)', '$(uid a 7)', 'published');
  insert into ds_public_audit_evidence_retention(run_id, evidence_ref, hold_status, hold_placed_at)
    values ('$(uid b 8)', '$(uid c 8)', 'active', now());" || exit 1
SQL "set role ds_migrator;
  select ds_annotate_public_audit_report_rectification_v1('$(uid a 9)', '$(uid a 10)', now(), 'wording_error', null, null,
    'lab', 'antes', 'despues', 'nuevo');" >/dev/null || exit 1
# Resumen de un informe antiguo ya sin detalle: no lo toca la purga.
SQL "set role ds_migrator;
  insert into ds_domains(hostname, enrollment, profile_version) values ('resumido.example.org','on_demand','public-audit-v1');
  insert into ds_public_audit_report_summaries(report_id, hostname, profile_version, status, completed_at, summary_code,
    methodology, report_sha256) values ('$(uid f 1)','resumido.example.org','public-audit-v1','complete',
    now() - interval '120 days','audit_complete','previous', repeat('a',64));" || exit 1
# Área privada y sello: filas mínimas, sin los triggers de cobertura del análisis (solo importa que sigan ahí).
SQL "set session_replication_role = replica;
  insert into ds_domains(hostname, enrollment, profile_version) values ('privado.example.org','monitored','domain-v3');
  insert into ds_scan_jobs(id, hostname, profile_version, trigger, state, finished_at)
    values ('$(uid d 1)','privado.example.org','domain-v3','requested','completed',now());
  insert into ds_scan_runs(id, job_id, hostname, profile_version, scanner_version, vantage, trigger, started_at, completed_at,
    expires_at, verdict, scope_json)
    values ('$(uid e 1)','$(uid d 1)','privado.example.org','domain-v3','lab','same_vps','requested',
    '2026-12-20T10:00:00Z','2026-12-20T10:00:00Z','2026-12-20T11:00:00Z','pass', jsonb_build_array('/'));
  insert into ds_report_badges(token_hash, hostname, report_id)
    values (repeat('a',64), 'privado.example.org', '$(uid e 1)');" || exit 1

. "$ROOT/scripts/ops/lib-ops.sh"
counts() { SQL "$OPS_COUNTS_SQL" "${1:-desarrollo_seguro}" | sort; }
reports() { SQL "select string_agg((right(id::text,4)::int)::text, ',' order by id) from ds_public_audit_reports" "${1:-desarrollo_seguro}"; }
ALL=1,2,3,4,5,6,7,8,9,10
LEFT=4,6,7,8,9,10

REG="$TMP/suppressions.tsv"
( umask 077; : > "$REG" )
export DS_OPS_DB_CID="$ID" DS_OPS_DB_NAME=desarrollo_seguro DS_OPS_DB_USER=ds_bootstrap DS_OPS_DB_IMAGE="$PG_IMAGE" \
  DS_OPS_DB_OWNER=ds_migrator DS_OPS_SUPPRESSION_REGISTRY="$REG" \
  DS_OPS_BACKUP_DIR="$TMP/backups" DS_OPS_BACKUP_KEY_FILE="$TMP/keys/backup.key" DS_OPS_RESTORE_TIMEOUT_S=90 \
  DS_OPS_BACKUP_MIN_FREE_BYTES=67108864
run() { bash "$SCRIPT" "$@" >"$TMP/out" 2>"$TMP/err"; }
no_backups() { [ -z "$(ls -A "$TMP/backups" 2>/dev/null)" ]; }
registered_ids() { awk -F'\t' '$2 == "public_report_deleted" {print substr($3, length($3) - 1) + 0}' "$REG" | sort -n | tr '\n' ' '; }

before=$(counts)
[ -n "$before" ] && [ "$(reports)" = "$ALL" ] || { echo "FAIL seed"; exit 1; }

run; rc=$?
[ $rc -eq 0 ] && grep -qx 'purge_public_reports=count v1=1 v2=9 pre_v4=8 custody_retained=2 rectified_retained=2 deletable=4 v5_or_later=1 unknown_rubric=1 summaries_not_touched=1' "$TMP/out"
check "recuento: cifras exactas" $?
[ $rc -eq 0 ] || cat "$TMP/out" "$TMP/err"
[ "$(counts)" = "$before" ] && no_backups && [ ! -s "$REG" ]; check "recuento: no escribe, ni copia, ni anota" $?

run --delete 3; rc=$?
[ $rc -eq 4 ] && [ "$(counts)" = "$before" ] && no_backups && [ ! -s "$REG" ]; check "recuento esperado erróneo: rc=4, sin copia, borrado ni anotación" $?
run --delete; [ $? -eq 2 ]; check "--delete sin número: rc=2" $?
run --delete 4x; [ $? -eq 2 ]; check "número no entero: rc=2" $?

DS_OPS_SUPPRESSION_REGISTRY="$TMP/no-existe.tsv" run --delete 4; rc=$?
[ $rc -eq 2 ] && [ "$(counts)" = "$before" ] && no_backups; check "sin registro de supresiones no borra" $?

DS_OPS_BACKUP_MIN_FREE_BYTES=999999999999999 run --delete 4; rc=$?
[ $rc -eq 3 ] && [ "$(counts)" = "$before" ] && [ ! -s "$REG" ] && grep -q 'reason=backup_failed' "$TMP/out" "$TMP/err"
check "sin copia verificada no borra" $?
rm -rf -- "$TMP/backups"

run --delete 4; rc=$?
[ $rc -eq 0 ] && grep -q '^purge_public_reports=deleted reports=4 jobs=4 registered=4 ' "$TMP/out"; check "borra exactamente 4 informes y sus 4 trabajos" $?
[ $rc -eq 0 ] || cat "$TMP/out" "$TMP/err"
[ "$(reports)" = "$LEFT" ]; check "conserva V4, rúbrica desconocida, custodia y rectificados" $?
[ "$(registered_ids)" = "1 2 3 5 " ]; check "registro de supresiones: una entrada por informe borrado" $?
after=$(counts)
changed=$(diff <(printf '%s\n' "$before") <(printf '%s\n' "$after") | sed -n 's/^> \([^|]*\)|.*/\1/p' | tr '\n' ' ')
[ "$changed" = "public.ds_public_audit_jobs public.ds_public_audit_reports " ]
check "ninguna otra tabla cambia (resúmenes, rectificaciones, custodia, privada, sellos, dominios)" $?

copy=$(ls "$TMP"/backups/pre-purge-*.dump.enc 2>/dev/null | head -1)
ids=${copy%.dump.enc}.ids
[ -n "$copy" ] && grep -qx 'status=verified' "${copy%.dump.enc}.manifest" && [ "$(grep -c . "$ids")" = 4 ]
check "quedan la copia previa verificada y la lista de borrados" $?
restore() { bash "$ROOT/scripts/ops/db-backup-restore.sh" "${copy:-/nada}" "$1" >"$TMP/restore" 2>&1; }
restore purga_con_registro && grep -q 'suppressions_applied=4' "$TMP/restore" && [ "$(reports purga_con_registro)" = "$LEFT" ]
check "restaurar con el registro no resucita lo borrado" $?
( umask 077; grep -vFf "$ids" "$REG" > "$TMP/registro-deshacer.tsv" )
DS_OPS_SUPPRESSION_REGISTRY="$TMP/registro-deshacer.tsv" restore purga_deshecha && [ "$(reports purga_deshecha)" = "$ALL" ]
check "deshacer: restaurar con el registro sin esas entradas recupera los informes" $?
[ "$fails" -eq 0 ] || tail -5 "$TMP/restore"

# Anotación fallida tras el borrado: --register anota solo lo que ya no está.
: > "$REG"
{ cat "$ids"; uid a 4; echo; } > "$TMP/lista"
run --register "$TMP/lista"; rc=$?
[ $rc -eq 0 ] && grep -qx 'purge_public_reports=registered registered=4 still_present=1' "$TMP/out" && [ "$(registered_ids)" = "1 2 3 5 " ]
check "--register anota los borrados y no los que siguen en la base" $?
echo 'no-es-un-uuid' > "$TMP/mala"; run --register "$TMP/mala"; [ $? -eq 2 ]; check "--register rechaza una lista no válida" $?

run --delete 0; rc=$?
[ $rc -eq 0 ] && grep -q '^purge_public_reports=nothing_to_delete' "$TMP/out" && [ "$(counts)" = "$after" ]
check "segunda ejecución: nada que hacer" $?
! grep -rq 'example\.org\|LABMARKER' "$TMP/out" "$TMP/err" "$REG" "$ids"; check "ni la salida ni el registro llevan dominios ni contenido" $?

echo "fallos=$fails"
[ "$fails" -eq 0 ]
