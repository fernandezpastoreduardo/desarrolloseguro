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
PG_IMAGE=${DS_OPS_LAB_PG_IMAGE:-postgres:17.12-bookworm}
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
SQL "select count(*) from public.sitios" >/dev/null || { echo "FAIL seed"; exit 1; }

PV=$(docker run -d --rm --name "$HOST" --label "$LABEL" -v /var/run/docker.sock:/var/run/docker.sock -v "$ROOT/scripts/ops:/ops:ro" \
  --tmpfs /small:rw,size=8m,mode=700 --entrypoint sleep "$IMG" 3600) || { echo "FAIL start_host"; exit 1; }
ENVV="export DS_OPS_COMPOSE_PROJECT=lab DS_OPS_DB_NAME=desarrollo_seguro DS_OPS_DB_USER=ds_bootstrap DS_OPS_DB_IMAGE=$PG_IMAGE DS_OPS_BACKUP_DIR=/backups DS_OPS_BACKUP_KEY_FILE=/keys/backup.key DS_OPS_RESTORE_TIMEOUT_S=120"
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

# 3. Clave errónea.
H 'head -c 48 /dev/urandom | base64 -w0 > /keys/wrong.key; chmod 0400 /keys/wrong.key'
H "DS_OPS_BACKUP_KEY_FILE=/keys/wrong.key bash /ops/db-backup-restore.sh $F bd_clave_mala" >"$TMP/wrongkey.out" 2>&1; rc=$?
[ $rc -eq 3 ] && grep -q 'reason=decrypt_failed' "$TMP/wrongkey.out"; check "clave errónea: falla con decrypt_failed (rc=3)" $?
[ -z "$(SQL "select 1 from pg_database where datname='bd_clave_mala'" postgres)" ]; check "clave errónea: no queda base a medias" $?
H 'chmod 0644 /keys/wrong.key'
H "DS_OPS_BACKUP_KEY_FILE=/keys/wrong.key bash /ops/db-backup-restore.sh $F bd_clave_abierta" >"$TMP/openkey.out" 2>&1
grep -q 'key_mode_644' "$TMP/openkey.out"; check "clave con permisos abiertos: rechazada" $?

# 4. Copia corrupta (se altera un byte del cifrado).
H "cp $F /backups/corrupt.dump.enc; sz=\$(stat -c %s /backups/corrupt.dump.enc); head -c 64 /dev/zero | dd of=/backups/corrupt.dump.enc bs=1 seek=\$((sz / 2)) conv=notrunc 2>/dev/null"
H "bash /ops/db-backup-restore.sh /backups/corrupt.dump.enc bd_corrupta" >"$TMP/c1.out" 2>&1
rc=$?; [ $rc -eq 2 ] && grep -q manifest_missing "$TMP/c1.out"; check "copia sin manifiesto: rechazada sin la opción explícita (rc=2)" $?
H "DS_OPS_RESTORE_ALLOW_UNVERIFIED=1 bash /ops/db-backup-restore.sh /backups/corrupt.dump.enc bd_corrupta" >"$TMP/c2.out" 2>&1; rc=$?
[ $rc -eq 3 ] && grep -q 'reason=\(decrypt_failed\|restore_failed\)' "$TMP/c2.out"; check "copia corrupta forzada: falla al descifrar/restaurar (rc=3)" $?
[ -z "$(SQL "select 1 from pg_database where datname='bd_corrupta'" postgres)" ]; check "copia corrupta: no queda base a medias" $?
H "cp $F /backups/db-20000101T000000Z.dump.enc; cp ${F%.dump.enc}.manifest /backups/db-20000101T000000Z.manifest; sz=\$(stat -c %s /backups/db-20000101T000000Z.dump.enc); head -c 64 /dev/zero | dd of=/backups/db-20000101T000000Z.dump.enc bs=1 seek=\$((sz / 2)) conv=notrunc 2>/dev/null"
H "bash /ops/db-backup-restore.sh /backups/db-20000101T000000Z.dump.enc bd_corrupta2" >"$TMP/c3.out" 2>&1
[ $? -eq 2 ] && grep -q sha256_mismatch "$TMP/c3.out"; check "copia alterada con manifiesto: sha256_mismatch (rc=2)" $?
H 'rm -f /backups/corrupt.dump.enc /backups/db-20000101T000000Z.*'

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
