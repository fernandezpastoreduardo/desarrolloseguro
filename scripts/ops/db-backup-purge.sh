#!/usr/bin/env bash
# Purga de copias de la BD (volcado cifrado y manifiesto) más antiguas que el plazo OPS_BACKUP_RETENTION_DAYS (lib-ops.sh).
# La edad sale del nombre db-AAAAMMDDTHHMMSSZ, no de la fecha del fichero.
# Conserva TODAS las copias (verificadas o no, varias del mismo día incluidas) dentro del plazo; borra las que lo superan.
# Excepción (dictamen 48 §2.1): la última verificada, si no hay otra verificada más reciente, puede superar el plazo hasta
# OPS_BACKUP_LATEST_VERIFIED_MAX_DAYS (90) desde su fecha; pasados, se borra también. Mientras la excepción está activa se
# anota en $DS_OPS_BACKUP_DIR/RETENTION_EXCEPTION (copia, inicio, caducidad; solo marcas y fechas, sin datos personales) y
# la salida indica los días que faltan; db-backup-status.sh y ALERT lo muestran. Sin excepción activa el registro se borra.
# Solo toca db-<marca>.dump.enc, db-<marca>.manifest y los restos db-<marca>.dump(.enc).partial (y .dump, por copias
# anteriores al cifrado) dentro de DS_OPS_BACKUP_DIR. No programa nada: la programación está en ops-backup-cifrado.md.
# Las copias previas a una ventana (subdirectorio ventana/, db-log-window.sh) se borran todas al cumplir un día menos que
# el plazo, sin excepción para la más reciente: con una pasada diaria no llegan a superarlo.
# Las pre-purge-<marca> que deja purge-public-reports-pre-v4.sh se borran igual, un día antes del plazo.
# Variables: DS_OPS_BACKUP_DIR. Salida: backup_purge=ok removed=N kept=N ...
# Códigos: 0 ok · 1 fallo al borrar o al leer una fecha · 2 uso o configuración
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib-ops.sh"
ops_require_env DS_OPS_BACKUP_DIR

BK="$DS_OPS_BACKUP_DIR"
if [ ! -d "$BK" ]; then
  echo "backup_purge=ok removed=0 kept=0 retention_days=$OPS_BACKUP_RETENTION_DAYS kept_latest_verified=none exception=none window_removed=0 expired_prepurge=0"
  exit 0
fi

epoch_of() { # $1 = marca AAAAMMDDTHHMMSSZ
  date -u -d "${1:0:4}-${1:4:2}-${1:6:2}T${1:9:2}:${1:11:2}:${1:13:2}Z" +%s
}

remove_copy() { # $1 = marca: borra todos los ficheros de esa copia
  rm -f -- "$BK/db-$1.dump.enc" "$BK/db-$1.dump.enc.partial" "$BK/db-$1.dump" "$BK/db-$1.dump.partial" "$BK/db-$1.manifest" "$BK/db-$1.schema-diff" \
    || ops_die "backup_purge=failed reason=remove" 1
}

window_removed=0
window_cutoff=$(( $(date -u +%s) - (OPS_BACKUP_RETENTION_DAYS - 1) * 86400 ))
for f in "$BK"/ventana/db-*.dump.enc "$BK"/ventana/db-*.manifest; do
  [ -f "$f" ] || continue
  b=$(basename "$f"); mk=${b#db-}; mk=${mk%%.*}
  [[ "$mk" =~ ^[0-9]{8}T[0-9]{6}Z$ ]] || continue
  e=$(epoch_of "$mk") || ops_die "backup_purge=failed reason=bad_timestamp" 1
  (( e < window_cutoff )) || continue
  rm -f -- "$f" || ops_die "backup_purge=failed reason=remove" 1
  [[ "$f" != *.dump.enc ]] || window_removed=$((window_removed + 1))
done

# Marcas de las copias (solo nombres con el formato exacto).
marks=$(for f in "$BK"/db-*.dump.enc "$BK"/db-*.dump.enc.partial "$BK"/db-*.dump "$BK"/db-*.manifest "$BK"/db-*.dump.partial; do
  [ -f "$f" ] || continue
  b=$(basename "$f"); b=${b#db-}; echo "${b%%.*}"
done | grep -E '^[0-9]{8}T[0-9]{6}Z$' | sort -u)

# Copia verificada más reciente (manifiesto con status=verified).
newest_verified=""
for m in "$BK"/db-*.manifest; do
  [ -f "$m" ] || continue
  grep -qx 'status=verified' "$m" || continue
  b=$(basename "$m"); mk=${b#db-}; mk=${mk%.manifest}
  [[ "$mk" =~ ^[0-9]{8}T[0-9]{6}Z$ ]] || continue
  if [ -z "$newest_verified" ] || [[ "$mk" > "$newest_verified" ]]; then newest_verified="$mk"; fi
done

now=$(date -u +%s)
cutoff=$(( now - OPS_BACKUP_RETENTION_DAYS * 86400 ))
hard_cutoff=$(( now - OPS_BACKUP_LATEST_VERIFIED_MAX_DAYS * 86400 ))
removed=0
kept=0
exception="none"
for mk in $marks; do
  e=$(epoch_of "$mk") || ops_die "backup_purge=failed reason=bad_timestamp" 1
  if (( e >= cutoff )); then
    kept=$((kept + 1))
    continue
  fi
  # Fuera del plazo ordinario: solo la última verificada puede quedarse, y solo hasta el límite máximo.
  if [ "$mk" = "$newest_verified" ] && (( e >= hard_cutoff )); then
    kept=$((kept + 1))
    days_left=$(( (e + OPS_BACKUP_LATEST_VERIFIED_MAX_DAYS * 86400 - now) / 86400 ))
    exception="active copy=$mk expires_in_days=$days_left"
    started=$(date -u -d "@$((e + OPS_BACKUP_RETENTION_DAYS * 86400))" +%Y-%m-%d)
    expires=$(date -u -d "@$((e + OPS_BACKUP_LATEST_VERIFIED_MAX_DAYS * 86400))" +%Y-%m-%d)
    # El inicio es el día en que la copia superó el plazo (determinista: se reescribe igual cada día).
    umask 077
    printf 'copy=%s\nstarted=%s\nexpires=%s\n' "$mk" "$started" "$expires" > "$BK/RETENTION_EXCEPTION" || ops_die "backup_purge=failed reason=exception_record" 1
    continue
  fi
  remove_copy "$mk"
  removed=$((removed + 1))
done
case "$exception" in none) rm -f -- "$BK/RETENTION_EXCEPTION" ;; esac

# Copias previas a un borrado de informes (pre-purge-<marca>: volcado, manifiesto y lista de borrados): como las de
# ventana/, se van un día antes del plazo y sin excepción por ser la última.
expired_prepurge=0
marks=$(for f in "$BK"/pre-purge-*.dump.enc "$BK"/pre-purge-*.manifest "$BK"/pre-purge-*.ids; do
  [ -f "$f" ] || continue
  b=$(basename "$f"); b=${b#pre-purge-}; echo "${b%%.*}"
done | grep -E '^[0-9]{8}T[0-9]{6}Z$' | sort -u)
for mk in $marks; do
  e=$(epoch_of "$mk") || ops_die "backup_purge=failed reason=bad_timestamp" 1
  (( e < window_cutoff )) || continue
  rm -f -- "$BK/pre-purge-$mk.dump.enc" "$BK/pre-purge-$mk.manifest" "$BK/pre-purge-$mk.ids" \
    || ops_die "backup_purge=failed reason=remove" 1
  expired_prepurge=$((expired_prepurge + 1))
done

echo "backup_purge=ok removed=$removed kept=$kept retention_days=$OPS_BACKUP_RETENTION_DAYS kept_latest_verified=${newest_verified:-none} exception=$exception window_removed=$window_removed expired_prepurge=$expired_prepurge"
exit 0
