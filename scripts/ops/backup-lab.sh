#!/usr/bin/env bash
# Laboratorio local de las copias cifradas con Docker real: crea una BD de prueba, hace la copia con el
# script de producción (ds-backup-run.sh), la restaura desde cero en otra base y compara datos fila a fila, y ejerce
# los fallos: clave errónea, copia corrupta, disco casi lleno, purga de 30 días que conserva la última verificada.
# Todo es efímero y se borra al salir (contenedores con --volumes, imagen y red propias, etiqueta
# com.desarrolloseguro.ephemeral). No usa claves ni datos reales. Requiere Docker en el equipo (macOS o Linux).
# Uso: bash scripts/ops/backup-lab.sh [--keep-evidence <directorio>]
# Salida: una línea PASS/FAIL por comprobación; rc 0 solo si todas pasan.
set -u
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
ID="lab$(date +%s)$$"
SRC="ds-ops-$ID-src"; HOST="ds-ops-$ID-host"; IMG="ds-ops-$ID-host:img"; LABEL="com.desarrolloseguro.ephemeral=ds-ops-$ID"
PG_IMAGE=${DS_OPS_LAB_PG_IMAGE:-postgres:17.12-bookworm}  # DS_OPS_LAB_PG_IMAGE=postgres:19-bookworm para PostgreSQL 19
EVID=""
[ "${1:-}" = "--keep-evidence" ] && EVID=${2:?directorio}
TMP=$(mktemp -d); fails=0

cleanup() {
  docker rm --force --volumes "$HOST" "$SRC" >/dev/null 2>&1
  # Restos de verificaciones de este laboratorio (solo los de esta ejecución, por etiqueta).
  for c in $(docker ps -aq --filter "label=com.desarrolloseguro.ephemeral" --filter "name=ds-ops-restore-"); do
    docker rm --force --volumes "$c" >/dev/null 2>&1
  done
  docker image rm "$IMG" >/dev/null 2>&1
  [ -n "$EVID" ] && cp -R "$TMP/." "$EVID/" 2>/dev/null
  rm -rf "$TMP"
}
trap cleanup EXIT

check() { # <nombre> <cond: 0 pasa>
  if [ "$2" -eq 0 ]; then echo "PASS $1"; else echo "FAIL $1"; fails=$((fails + 1)); fi
}
inh() { docker exec "$HOST" bash -c "$1"; }                      # en el «host» (Debian con docker CLI)
SQL() { docker exec "$SRC" psql -X -A -t -h /run/postgresql -U ds_bootstrap -d "${2:-desarrollo_seguro}" -c "$1"; }

# Imagen del «host»: Debian (el de la imagen de PostgreSQL) con el cliente de Docker estático.
mkdir "$TMP/ctx"
printf 'FROM docker:cli AS d\nFROM %s\nCOPY --from=d /usr/local/bin/docker /usr/local/bin/docker\n' "$PG_IMAGE" > "$TMP/ctx/Dockerfile"
docker build -q --label "$LABEL" -t "$IMG" "$TMP/ctx" >/dev/null || { echo "FAIL build_host_image"; exit 1; }

docker run -d --name "$SRC" --label "$LABEL" --label com.docker.compose.project=lab --label com.docker.compose.service=development-security-database \
  -e POSTGRES_USER=ds_bootstrap -e POSTGRES_PASSWORD=lab-only "$PG_IMAGE" >/dev/null || { echo "FAIL start_source"; exit 1; }
for _ in $(seq 60); do docker exec "$SRC" pg_isready -h /run/postgresql -U ds_bootstrap >/dev/null 2>&1 && [ "$(docker logs "$SRC" 2>&1 | grep -c 'init process complete')" -ge 1 ] && break; sleep 1; done
SQL "create database desarrollo_seguro" postgres >/dev/null
SQL "create role lab_dueno nologin" postgres >/dev/null; SQL "alter database desarrollo_seguro owner to lab_dueno; alter schema public owner to lab_dueno" >/dev/null
SQL "create table public.sitios(id serial primary key, host text not null, nota text);
     create table public.informes(id serial primary key, sitio_id int references public.sitios(id), cuerpo jsonb);
     create schema extra; create table extra.eventos(id serial primary key, t timestamptz default now(), dato text);
     insert into public.sitios(host,nota) select 'sitio'||g||'.example.org', 'LABMARKER-'||g from generate_series(1,500) g;
     insert into public.informes(sitio_id,cuerpo) select g, jsonb_build_object('n',g,'texto',repeat('x',200),'marca','LABMARKER') from generate_series(1,500) g;
     insert into extra.eventos(dato) select 'e'||g from generate_series(1,2000) g;" >/dev/null
# DS_OPS_LAB_NO_EVIDENCE=1 reproduce producción antes de la migración 105: la tabla de imágenes no existe.
if [ "${DS_OPS_LAB_NO_EVIDENCE:-}" != 1 ]; then
SQL "create table public.ds_public_audit_visual_evidence(id serial primary key, imagen bytea);
     insert into public.ds_public_audit_visual_evidence(imagen) select decode(repeat('ab',100),'hex') from generate_series(1,5);
     create table public.ds_public_audit_visual_evidence_access(id serial primary key, evidencia_id int, quien text);
     insert into public.ds_public_audit_visual_evidence_access(evidencia_id,quien) select g, 'acceso'||g from generate_series(1,5) g;" >/dev/null
fi
# Tablas con los nombres y columnas que tocan las supresiones registradas (suppression-registry.sh), con datos que luego se suprimen.
SQL "create table public.ds_domains(hostname text primary key, opted_out_at timestamptz);
     create table public.ds_scan_runs(id uuid primary key, hostname text);
     create table public.ds_scan_metrics(id serial primary key, run_id uuid);
     create table public.ds_check_results(id serial primary key, run_id uuid);
     create table public.ds_public_audit_reports(id uuid primary key);
     create table public.ds_public_audit_evidence_retention(run_id uuid, evidence_ref uuid, report_id uuid, published_at timestamptz default now(), withdrawn_at timestamptz);
     create table public.ds_public_audit_evidence_retention_events(id serial primary key, run_id uuid, evidence_ref uuid, report_id uuid, event_type text);
     create table public.ds_public_audit_report_summaries(report_id uuid primary key);
     create function public.lab_no_borrar() returns trigger language plpgsql as 'begin raise exception ''lab_delete_refused''; end';
     create trigger lab_no_borrar before delete on public.ds_public_audit_reports for each row when (old.id = '00000000-0000-4000-8000-0000000000b3') execute function public.lab_no_borrar();
     insert into public.ds_domains values ('borrar.example.org', null), ('queda.example.org', null);
     insert into public.ds_scan_runs values ('00000000-0000-4000-8000-0000000000a1','x'), ('00000000-0000-4000-8000-0000000000a2','y');
     insert into public.ds_scan_metrics(run_id) values ('00000000-0000-4000-8000-0000000000a1'), ('00000000-0000-4000-8000-0000000000a2');
     insert into public.ds_check_results(run_id) values ('00000000-0000-4000-8000-0000000000a1'), ('00000000-0000-4000-8000-0000000000a2');
     insert into public.ds_public_audit_report_summaries values ('00000000-0000-4000-8000-0000000000b1'), ('00000000-0000-4000-8000-0000000000b2');
     insert into public.ds_public_audit_reports values ('00000000-0000-4000-8000-0000000000b1'), ('00000000-0000-4000-8000-0000000000b2'), ('00000000-0000-4000-8000-0000000000b3');
     insert into public.ds_public_audit_evidence_retention(run_id,evidence_ref,report_id) values ('00000000-0000-4000-8000-0000000000c1','00000000-0000-4000-8000-0000000000d1','00000000-0000-4000-8000-0000000000b3'), ('00000000-0000-4000-8000-0000000000c1','00000000-0000-4000-8000-0000000000d2','00000000-0000-4000-8000-0000000000b3');
     insert into public.ds_public_audit_evidence_retention_events(run_id,evidence_ref,report_id,event_type) values ('00000000-0000-4000-8000-0000000000c1','00000000-0000-4000-8000-0000000000d1','00000000-0000-4000-8000-0000000000b3','published');" >/dev/null
SQL "select count(*) from public.sitios" >/dev/null || { echo "FAIL seed"; exit 1; }

PV=$(docker run -d --rm --name "$HOST" --label "$LABEL" -v /var/run/docker.sock:/var/run/docker.sock -v "$ROOT/scripts/ops:/ops:ro" \
  --tmpfs /small:rw,size=8m,mode=700 --entrypoint sleep "$IMG" 3600) || { echo "FAIL start_host"; exit 1; }
ENVV="export DS_OPS_COMPOSE_PROJECT=lab DS_OPS_DB_NAME=desarrollo_seguro DS_OPS_DB_USER=ds_bootstrap DS_OPS_DB_IMAGE=$PG_IMAGE DS_OPS_BACKUP_DIR=/backups DS_OPS_BACKUP_KEY_FILE=/keys/backup.key DS_OPS_RESTORE_TIMEOUT_S=120 DS_OPS_SUPPRESSION_REGISTRY=/keys/suppressions.tsv"
inh "$ENVV" ; ENVV="$ENVV; export DS_OPS_DB_CID=$SRC"
H() { inh "$ENVV; $1"; }

dangling_before=$(docker volume ls -qf dangling=true | sort)

# 1. Copia (primera vez: genera la clave, 0400, sin imprimirla).
H 'bash /ops/ds-backup-run.sh' >"$TMP/backup1.out" 2>"$TMP/backup1.err"; rc=$?
check "copia diaria verificada (rc=0)" $rc
H 'ls /backups' >"$TMP/ls1.txt"
grep -q '\.dump\.enc$' "$TMP/ls1.txt"; check "queda el volcado cifrado" $?
! grep -q '\.dump$' "$TMP/ls1.txt"; check "no queda ningún volcado en claro" $?
H 'grep -rl LABMARKER /backups | wc -l' | grep -qx 0; check "el contenido no aparece en claro en el directorio de copias" $?
H 'stat -c %a /keys/backup.key' | grep -qx 400; check "clave con modo 0400" $?
KEYTXT=$(H 'cat /keys/backup.key'); ! cat "$TMP"/backup1.* | grep -qF -- "$KEYTXT"; check "la clave no se imprime" $?
H 'grep -c "^status=verified" /backups/*.manifest' | grep -qx 1; check "manifiesto status=verified" $?
dangling_after=$(docker volume ls -qf dangling=true | sort)
[ "$dangling_before" = "$dangling_after" ]; check "la verificación no deja volúmenes huérfanos" $?
[ -z "$(docker ps -aq --filter label=ds-ops=restore-test)" ]; check "no queda contenedor de restauración" $?
H 'bash /ops/db-backup-status.sh' | grep -q '^backup_status=ok'; check "estado: copia reciente ok" $?

H 'bash /ops/suppression-registry.sh init' >/dev/null; check "registro de supresiones creado" $?
# 2. Restaurar desde cero en otra base y comparar datos fila a fila.
F=$(H 'ls /backups/db-*.dump.enc | head -n 1' | tr -d '\r')
H "bash /ops/db-backup-restore.sh $F desarrollo_seguro_restaurada" >"$TMP/restore.out" 2>&1; rc=$?
check "restauración en base nueva (rc=0)" $rc
grep -q 'compared_with_manifest=yes' "$TMP/restore.out"; check "recuentos iguales a los del manifiesto" $?
for t in public.sitios public.informes extra.eventos public.ds_public_audit_visual_evidence_access; do
  [ "${DS_OPS_LAB_NO_EVIDENCE:-}" = 1 ] && [ "$t" = public.ds_public_audit_visual_evidence_access ] && continue
  a=$(SQL "select md5(string_agg(x::text, '|' order by id)) from $t x" desarrollo_seguro)
  b=$(SQL "select md5(string_agg(x::text, '|' order by id)) from $t x" desarrollo_seguro_restaurada)
  [ -n "$a" ] && [ "$a" = "$b" ]; check "datos idénticos fila a fila en $t" $?
done
if [ "${DS_OPS_LAB_NO_EVIDENCE:-}" != 1 ]; then
[ "$(SQL "select count(*) from public.ds_public_audit_visual_evidence" desarrollo_seguro_restaurada)" = 0 ]; check "imágenes de evidencia: cero filas tras restaurar (origen: 5)" $?
[ "$(SQL "select count(*) from information_schema.columns where table_name='ds_public_audit_visual_evidence'" desarrollo_seguro_restaurada)" = 2 ]; check "imágenes de evidencia: la estructura sí se restaura" $?
H 'grep -qx "excluded_data_tables=public.ds_public_audit_visual_evidence" /backups/*.manifest'; check "el manifiesto declara la tabla excluida" $?
fi
H "bash /ops/db-backup-restore.sh $F desarrollo_seguro_restaurada" >"$TMP/r2.out" 2>&1; [ $? -eq 2 ] && grep -q target_exists "$TMP/r2.out"; check "rechaza un destino que ya existe" $?
H "bash /ops/db-backup-restore.sh $F desarrollo_seguro" >"$TMP/r3.out" 2>&1; [ $? -eq 2 ] && grep -q target_is_protected "$TMP/r3.out"; check "rechaza la base en uso como destino" $?

# 2b. Supresiones registradas: lo suprimido tras la copia no reaparece al restaurarla; el resto queda intacto.
R0='00000000-0000-4000-8000-0000000000'
H 'stat -c %a /keys/suppressions.tsv' | grep -qx 600; check "registro con modo 0600" $?
H "bash /ops/suppression-registry.sh add domain_opted_out 'persona@example.org'" >/dev/null 2>&1; [ $? -eq 2 ]; check "registro: rechaza un id con datos personales (rc=2)" $?
H "bash /ops/suppression-registry.sh add tipo_libre ${R0}a1" >/dev/null 2>&1; [ $? -eq 2 ]; check "registro: rechaza un tipo desconocido (rc=2)" $?
# Suprimir en la base activa (después de la copia F) y registrarlo.
SQL "delete from public.ds_scan_metrics where run_id='${R0}a1'; delete from public.ds_check_results where run_id='${R0}a1'; delete from public.ds_scan_runs where id='${R0}a1';
     delete from public.ds_public_audit_reports where id='${R0}b1'; update public.ds_domains set opted_out_at=now() where hostname='borrar.example.org';
     update public.ds_public_audit_evidence_retention set withdrawn_at=now() where evidence_ref='${R0}d1';
     insert into public.ds_public_audit_evidence_retention_events(run_id,evidence_ref,report_id,event_type) values ('${R0}c1','${R0}d1','${R0}b3','withdrawn');" >/dev/null
for e in "scan_run_deleted ${R0}a1" "public_report_deleted ${R0}b1" "domain_opted_out borrar.example.org" "evidence_withdrawn ${R0}c1:${R0}d1"; do
  H "bash /ops/suppression-registry.sh add $e" >/dev/null; done
H 'grep -c . /keys/suppressions.tsv' | grep -qx 4; check "registro: 4 entradas" $?
H 'grep -ciE "persona|@|LABMARKER" /keys/suppressions.tsv' | grep -qx 0; check "registro: sin datos personales ni contenido" $?
H "bash /ops/db-backup-restore.sh $F bd_con_supresiones" >"$TMP/s1.out" 2>&1; rc=$?
check "restauración con supresiones (rc=0)" $rc
grep -q 'suppressions_applied=4' "$TMP/s1.out"; check "se reaplicaron las 4 supresiones" $?
SQ() { SQL "$1" bd_con_supresiones; }
[ "$(SQ "select count(*) from public.ds_scan_runs where id='${R0}a1'")" = 0 ] && [ "$(SQ "select count(*) from public.ds_scan_metrics where run_id='${R0}a1'")" = 0 ] && [ "$(SQ "select count(*) from public.ds_check_results where run_id='${R0}a1'")" = 0 ]; check "el informe borrado y sus mediciones no reaparecen" $?
[ "$(SQ "select count(*) from public.ds_public_audit_reports where id='${R0}b1'")" = 0 ]; check "el informe publicado suprimido no reaparece" $?
[ "$(SQ "select count(*) from public.ds_public_audit_report_summaries where report_id='${R0}b1'")" = 0 ] && [ "$(SQ "select count(*) from public.ds_public_audit_report_summaries where report_id='${R0}b2'")" = 1 ]; check "su resumen tampoco reaparece y el de otro informe queda" $?
[ "$(SQ "select count(*) from public.ds_domains where hostname='borrar.example.org' and opted_out_at is not null")" = 1 ]; check "la exclusión de dominio se mantiene" $?
[ "$(SQ "select count(*) from public.ds_public_audit_evidence_retention where evidence_ref='${R0}d1' and withdrawn_at is not null")" = 1 ] && [ "$(SQ "select count(*) from public.ds_public_audit_evidence_retention_events where evidence_ref='${R0}d1' and event_type='withdrawn'")" = 1 ]; check "la evidencia retirada sigue retirada (un solo evento)" $?
[ "$(SQ "select count(*) from public.ds_scan_runs where id='${R0}a2'")" = 1 ] && [ "$(SQ "select count(*) from public.ds_scan_metrics where run_id='${R0}a2'")" = 1 ] && [ "$(SQ "select count(*) from public.ds_public_audit_reports where id in ('${R0}b2','${R0}b3')")" = 2 ] \
  && [ "$(SQ "select count(*) from public.ds_domains where hostname='queda.example.org' and opted_out_at is null")" = 1 ] && [ "$(SQ "select count(*) from public.ds_public_audit_evidence_retention where evidence_ref='${R0}d2' and withdrawn_at is null")" = 1 ]; check "lo no suprimido queda intacto" $?
for t in public.sitios public.informes extra.eventos; do
  a=$(SQL "select md5(string_agg(x::text, '|' order by id)) from $t x" desarrollo_seguro); b=$(SQ "select md5(string_agg(x::text, '|' order by id)) from $t x")
  [ -n "$a" ] && [ "$a" = "$b" ]; check "restauración con supresiones: datos idénticos en $t" $?
done
# Registro ausente o ilegible: no se restaura nada.
H "DS_OPS_SUPPRESSION_REGISTRY=/keys/no-existe.tsv bash /ops/db-backup-restore.sh $F bd_sin_registro" >"$TMP/s2.out" 2>&1; rc=$?
[ $rc -eq 2 ] && grep -q suppression_registry_unavailable "$TMP/s2.out"; check "sin registro: la restauración se rechaza (rc=2)" $?
[ -z "$(SQL "select 1 from pg_database where datname='bd_sin_registro'" postgres)" ]; check "sin registro: no se crea ninguna base" $?
H 'cp /keys/suppressions.tsv /keys/s-malo.tsv; printf "2026-01-01T00:00:00Z\tdomain_opted_out\tpersona@example.org\n" >> /keys/s-malo.tsv; chmod 600 /keys/s-malo.tsv'
H "DS_OPS_SUPPRESSION_REGISTRY=/keys/s-malo.tsv bash /ops/db-backup-restore.sh $F bd_entrada_mala" >"$TMP/s3.out" 2>&1; rc=$?
[ $rc -eq 2 ] && grep -q suppression_entry_invalid "$TMP/s3.out"; check "entrada no reconocida: la restauración se rechaza (rc=2)" $?
# Fallo al aplicar (un disparador del laboratorio impide borrar ese informe): la base nueva se borra.
H "cp /keys/suppressions.tsv /keys/s-falla.tsv; printf '2026-01-01T00:00:00Z\tpublic_report_deleted\t${R0}b3\n' >> /keys/s-falla.tsv; chmod 600 /keys/s-falla.tsv"
H "DS_OPS_SUPPRESSION_REGISTRY=/keys/s-falla.tsv bash /ops/db-backup-restore.sh $F bd_aplica_mal" >"$TMP/s4.out" 2>&1; rc=$?
[ $rc -eq 3 ] && grep -q 'reason=suppressions_not_applied' "$TMP/s4.out" && ! grep -q 'backup_restore=ok' "$TMP/s4.out"; check "fallo al aplicar: no se da por buena (rc=3)" $?
[ -z "$(SQL "select 1 from pg_database where datname='bd_aplica_mal'" postgres)" ]; check "fallo al aplicar: la base nueva queda borrada" $?
# Caducidad de entradas: se conservan hasta que caduque la última copia que pueda contener el dato (30 d + límite).
H "printf '2000-01-01T00:00:00Z\tdomain_opted_out\tviejo.example.org\n' >> /keys/suppressions.tsv"
H 'bash /ops/suppression-registry.sh prune' | grep -q 'removed=1'; check "prune: retira solo la entrada caducada" $?
H 'grep -c . /keys/suppressions.tsv' | grep -qx 4; check "prune: las 4 entradas vigentes se conservan" $?

# 3. Clave errónea.
H 'head -c 48 /dev/urandom | base64 -w0 > /keys/wrong.key; chmod 0400 /keys/wrong.key'
H "DS_OPS_BACKUP_KEY_FILE=/keys/wrong.key bash /ops/db-backup-restore.sh $F bd_clave_mala" >"$TMP/wrongkey.out" 2>&1; rc=$?
[ $rc -eq 3 ] && grep -q 'reason=decrypt_failed' "$TMP/wrongkey.out"; check "clave errónea: falla con decrypt_failed (rc=3)" $?
[ -z "$(SQL "select 1 from pg_database where datname='bd_clave_mala'" postgres)" ]; check "clave errónea: no queda base a medias" $?
H 'chmod 0644 /keys/wrong.key'
H "DS_OPS_BACKUP_KEY_FILE=/keys/wrong.key bash /ops/db-backup-restore.sh $F bd_clave_abierta" >"$TMP/openkey.out" 2>&1
grep -q 'key_mode_644' "$TMP/openkey.out"; check "clave con permisos abiertos: rechazada" $?

# 4. Copia dañada: el hash del manifiesto se comprueba SIEMPRE, antes de descifrar y de crear la base. Cinco daños distintos, con manifiesto
# (también con DS_OPS_RESTORE_ALLOW_UNVERIFIED=1: esa opción no salta el hash).
MF=${F%.dump.enc}.manifest
corrupt_case() { # <nombre> <orden de daño sobre /backups/db-20000101T000000Z.dump.enc, con $sz>
  H "cp $F /backups/db-20000101T000000Z.dump.enc; cp $MF /backups/db-20000101T000000Z.manifest; f=/backups/db-20000101T000000Z.dump.enc; sz=\$(stat -c %s \$f); $2"
  H "bash /ops/db-backup-restore.sh /backups/db-20000101T000000Z.dump.enc bd_danada" >"$TMP/c-$1.out" 2>&1; rc=$?
  [ $rc -eq 2 ] && grep -q 'reason=sha256_mismatch' "$TMP/c-$1.out"; check "copia dañada ($1): rechazada por hash antes de crear la base (rc=2)" $?
  H "DS_OPS_RESTORE_ALLOW_UNVERIFIED=1 bash /ops/db-backup-restore.sh /backups/db-20000101T000000Z.dump.enc bd_danada" >"$TMP/c-$1b.out" 2>&1; rc=$?
  [ $rc -eq 2 ] && grep -q 'reason=sha256_mismatch' "$TMP/c-$1b.out"; check "copia dañada ($1): también con ALLOW_UNVERIFIED" $?
  [ -z "$(SQL "select 1 from pg_database where datname='bd_danada'" postgres)" ]; check "copia dañada ($1): no se creó ninguna base" $?
  H 'rm -f /backups/db-20000101T000000Z.*'
}
corrupt_case inicio 'head -c 64 /dev/zero | dd of=$f bs=1 seek=32 conv=notrunc 2>/dev/null'
corrupt_case mitad 'head -c 64 /dev/zero | dd of=$f bs=1 seek=$((sz / 2)) conv=notrunc 2>/dev/null'
corrupt_case final 'head -c 64 /dev/zero | dd of=$f bs=1 seek=$((sz - 64)) conv=notrunc 2>/dev/null'
corrupt_case un_byte 'perl -e '"'"'open F,"+<",$ARGV[0]; seek F,$ARGV[1],0; read F,$b,1; seek F,$ARGV[1],0; print F chr((ord($b)+1)%256)'"'"' $f $((sz / 2))'
corrupt_case truncada 'head -c $((sz - 100)) $f > $f.t && mv $f.t $f'
# Sin manifiesto, o con manifiesto sin hash: rechazada siempre, también con ALLOW_UNVERIFIED.
H "cp $F /backups/sinman.dump.enc"
for opt in "" "DS_OPS_RESTORE_ALLOW_UNVERIFIED=1"; do
  H "$opt bash /ops/db-backup-restore.sh /backups/sinman.dump.enc bd_sin_manifiesto" >"$TMP/c-m.out" 2>&1; rc=$?
  [ $rc -eq 2 ] && grep -q manifest_missing "$TMP/c-m.out"; check "sin manifiesto: rechazada (rc=2) ${opt:+con ALLOW_UNVERIFIED}" $?
done
H "grep -v '^dump_sha256=' $MF > /backups/sinman.manifest"
H "DS_OPS_RESTORE_ALLOW_UNVERIFIED=1 bash /ops/db-backup-restore.sh /backups/sinman.dump.enc bd_sin_hash" >"$TMP/c-h.out" 2>&1; rc=$?
[ $rc -eq 2 ] && grep -q manifest_sha256_missing "$TMP/c-h.out"; check "manifiesto sin dump_sha256: rechazada (rc=2)" $?
[ -z "$(SQL "select 1 from pg_database where datname in ('bd_sin_manifiesto','bd_sin_hash')" postgres)" ]; check "sin manifiesto ni hash: no se creó ninguna base" $?
H 'rm -f /backups/sinman.*'
H 'echo ok' >/dev/null

# 5. Disco casi lleno (tmpfs de 8 MB exigiendo 64 MiB libres).
H 'DS_OPS_BACKUP_DIR=/small DS_OPS_BACKUP_MIN_FREE_BYTES=67108864 bash /ops/db-backup-verify.sh backup' >"$TMP/full.out" 2>"$TMP/full.err"; rc=$?
[ $rc -eq 3 ] && grep -q 'reason=low_disk_space' "$TMP/full.out"; check "disco casi lleno: no copia (rc=3, low_disk_space)" $?
H 'ls /small' | grep -q '\.dump'; [ $? -ne 0 ]; check "disco casi lleno: no escribe ningún volcado" $?
H 'DS_OPS_BACKUP_DIR=/small bash /ops/ds-backup-alert.sh' >/dev/null 2>"$TMP/alert.err"
H 'grep -q "backup_alert=failed" /small/ALERT'; check "el aviso deja el fichero ALERT con el motivo" $?
H 'DS_OPS_BACKUP_DIR=/small bash /ops/db-backup-status.sh' | grep -q '^backup_status=none'; check "estado sin copia verificada: none (rc=1)" $?

# 6. Purga: todas las copias de los últimos 30 días. La última verificada puede superarlos hasta 90 (dictamen 48 §2.1).
# Copias de 2000 (más de 90 días): ni siquiera la última verificada se conserva.
H 'mkdir -p /purge; cd /purge; for d in 20000101T000000Z 20000102T000000Z; do echo x > db-$d.dump.enc; printf "status=verified\n" > db-$d.manifest; done'
H 'DS_OPS_BACKUP_DIR=/purge bash /ops/db-backup-purge.sh' | grep -q 'removed=2 kept=0.*exception=none'; check "purga: pasados 90 días se borra también la última verificada" $?
H 'ls /purge | wc -l' | grep -qx 0; check "purga: el directorio queda vacío" $?
# 6b. Varias verificadas dentro del plazo (dos el mismo día) se conservan todas; una de más de 30 días se borra.
H 'mkdir -p /purge2; cd /purge2; mk() { date -u -d "$1" +%Y%m%dT%H%M%SZ; }
for w in "1 day ago" "2 days ago" "2 days ago + 1 hour" "10 days ago" "29 days ago" "40 days ago"; do d=$(mk "$w"); echo x > db-$d.dump.enc; printf "status=verified\n" > db-$d.manifest; done
d=$(mk "5 days ago"); echo x > db-$d.dump.enc; printf "status=failed\nreason=dump_failed\n" > db-$d.manifest'
H 'DS_OPS_BACKUP_DIR=/purge2 bash /ops/db-backup-purge.sh' | grep -q 'removed=1 kept=6'; check "purga: 5 verificadas y 1 fallida dentro del plazo se conservan, la de 40 días se borra" $?
H 'ls /purge2/*.manifest | wc -l' | grep -qx 6; check "purga: quedan 6 manifiestos (incluidas dos del mismo día)" $?
# 6c. La última verificada fuera de los 30 días: 31 y 89 días se conservan con la excepción anotada; 91 se borra.
H 'mk() { date -u -d "$1" +%Y%m%dT%H%M%SZ; }; for n in 31 89 91; do mkdir -p /ex$n; d=$(mk "$n days ago"); echo x > /ex$n/db-$d.dump.enc; printf "status=verified\n" > /ex$n/db-$d.manifest; done'
H 'DS_OPS_BACKUP_DIR=/ex31 bash /ops/db-backup-purge.sh' | grep -q 'removed=0 kept=1.*exception=active.*expires_in_days=5[89]'; check "purga: última verificada de 31 días se conserva (excepción activa, unos 59 días)" $?
H 'grep -q "^expires=" /ex31/RETENTION_EXCEPTION && ! grep -qiE "clave|key|password" /ex31/RETENTION_EXCEPTION'; check "purga: la excepción queda registrada solo con marcas y fechas" $?
H 'DS_OPS_BACKUP_DIR=/ex31 bash /ops/db-backup-status.sh' | grep -q 'exception=active.*days_left='; check "estado: indica la excepción y los días que faltan" $?
H 'DS_OPS_BACKUP_DIR=/ex89 bash /ops/db-backup-purge.sh' | grep -q 'removed=0 kept=1.*exception=active'; check "purga: última verificada de 89 días se conserva" $?
H 'DS_OPS_BACKUP_DIR=/ex91 bash /ops/db-backup-purge.sh' | grep -q 'removed=1 kept=0.*exception=none'; check "purga: última verificada de 91 días se borra" $?
H '! test -e /ex91/RETENTION_EXCEPTION'; check "purga: sin excepción activa no queda registro" $?
# 6d. La excepción solo vale sin otra verificada más reciente: con una nueva, la de 31 días se borra.
H 'mk() { date -u -d "$1" +%Y%m%dT%H%M%SZ; }; d=$(mk "1 day ago"); echo x > /ex31/db-$d.dump.enc; printf "status=verified\n" > /ex31/db-$d.manifest'
H 'DS_OPS_BACKUP_DIR=/ex31 bash /ops/db-backup-purge.sh' | grep -q 'removed=1 kept=1.*exception=none'; check "purga: con otra verificada más reciente, la de 31 días se borra" $?

# 7. Una segunda copia: la primera, verificada y dentro del plazo, se conserva junto a la nueva.
sleep 1
H 'bash /ops/ds-backup-run.sh' >/dev/null 2>&1; check "segunda copia diaria verificada" $?
H 'ls /backups/db-*.dump.enc | wc -l' | grep -qx 2; check "tras la segunda copia se conservan las dos verificadas (plazo de 30 días)" $?

# 8. Instalador idempotente (en el «host» del laboratorio, sin systemd).
H 'bash /ops/install-backup.sh --check --no-systemd' >"$TMP/i1.out" 2>&1; rc=$?
[ $rc -eq 1 ] && grep -q 'cambios_pendientes' "$TMP/i1.out"; check "instalador --check: dice qué haría y no cambia nada (rc=1)" $?
H 'test ! -e /etc/ds-backup/ds-backup.env && test ! -e /opt/desarrollo-seguro/ops'; check "instalador --check: no creó nada" $?
H 'bash /ops/install-backup.sh --apply --no-systemd --project lab --image '"$PG_IMAGE" >"$TMP/i2.out" 2>"$TMP/i2.err"; rc=$?
check "instalador --apply (rc=0)" $rc
H 'stat -c %a /etc/ds-backup/backup.key /etc/ds-backup/ds-backup.env /var/backups/ds-db' | tr '\n' ' ' | grep -qx '400 600 700 '; check "instalador: clave 0400, env 0600, directorio de copias 0700" $?
KEY2=$(H 'cat /etc/ds-backup/backup.key'); ! cat "$TMP"/i2.* | grep -qF -- "$KEY2"; check "instalador: la clave no se imprime" $?
H 'grep -q "^ExecStart=/opt/desarrollo-seguro/ops/scripts/ops/ds-backup-run.sh" /etc/systemd/system/ds-backup.service'; check "instalador: unidad con la ruta estable" $?
H 'bash /ops/install-backup.sh --check --no-systemd' | grep -q 'nada_que_hacer'; check "instalador: segunda comprobación sin cambios pendientes (rc=0)" $?
H 'bash /ops/install-backup.sh --apply --no-systemd' | grep -q 'applied nada_que_hacer'; check "instalador: aplicar otra vez no cambia nada (idempotente)" $?
K1=$(H 'sha256sum /etc/ds-backup/backup.key'); H 'bash /ops/install-backup.sh --apply --no-systemd' >/dev/null; [ "$K1" = "$(H 'sha256sum /etc/ds-backup/backup.key')" ]; check "instalador: no regenera la clave existente" $?
H 'chmod 0644 /etc/ds-backup/backup.key'; H 'bash /ops/install-backup.sh --check --no-systemd' >"$TMP/i3.out" 2>&1; [ $? -eq 3 ] && grep -q 'estado=error' "$TMP/i3.out"; check "instalador: clave con modo abierto es un error (rc=3), no se corrige sola" $?
H 'chmod 0400 /etc/ds-backup/backup.key'

echo "fallos=$fails"
[ "$fails" -eq 0 ]
