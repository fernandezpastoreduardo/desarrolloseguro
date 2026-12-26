#!/usr/bin/env bash
# Purga de copias de la BD (volcado cifrado y manifiesto) más antiguas que el plazo OPS_BACKUP_RETENTION_DAYS (lib-ops.sh).
# La edad sale del nombre db-AAAAMMDDTHHMMSSZ, no de la fecha del fichero.
# Conserva siempre la copia verificada más reciente, aunque supere el plazo, para no quedarse sin copia verificada.
# Una verificada sustituida por otra más reciente se borra al reemplazarse, aunque esté dentro del plazo.
# Esa excepción está en la salida (kept_latest_verified) y en textos-a-comprobar-por-el-abogado.md.
# Solo toca db-<marca>.dump.enc, db-<marca>.manifest y los restos db-<marca>.dump(.enc).partial (y .dump, por copias
# anteriores al cifrado) dentro de DS_OPS_BACKUP_DIR. No programa nada: la programación está en ops-backup-cifrado.md.
# Las copias previas a una ventana (subdirectorio ventana/, db-log-window.sh) se borran todas al cumplir un día menos que
# el plazo, sin excepción para la más reciente: con una pasada diaria no llegan a superarlo.
# También borra, pasado el mismo plazo, las pre-purge-<marca> que deja purge-public-reports-pre-lote11.sh.
# Variables: DS_OPS_BACKUP_DIR. Salida: backup_purge=ok removed=N kept=N ...
# Códigos: 0 ok · 1 fallo al borrar o al leer una fecha · 2 uso o configuración
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib-ops.sh"
ops_require_env DS_OPS_BACKUP_DIR

BK="$DS_OPS_BACKUP_DIR"
if [ ! -d "$BK" ]; then
  echo "backup_purge=ok removed=0 kept=0 retention_days=$OPS_BACKUP_RETENTION_DAYS kept_latest_verified=none window_removed=0 expired_prepurge=0"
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

cutoff=$(( $(date -u +%s) - OPS_BACKUP_RETENTION_DAYS * 86400 ))
removed=0
kept=0
for mk in $marks; do
  e=$(epoch_of "$mk") || ops_die "backup_purge=failed reason=bad_timestamp" 1
  # La verificada más reciente se conserva. Una verificada sustituida por otra se borra al reemplazarse
  # (aunque esté dentro del plazo): no hay acumulación de copias verificadas.
  if [ "$mk" = "$newest_verified" ]; then
    kept=$((kept + 1))
    continue
  fi
  if [ -f "$BK/db-$mk.manifest" ] && grep -qx 'status=verified' "$BK/db-$mk.manifest"; then
    remove_copy "$mk"
    removed=$((removed + 1))
    continue
  fi
  if (( e >= cutoff )); then
    kept=$((kept + 1))
    continue
  fi
  remove_copy "$mk"
  removed=$((removed + 1))
done

# Copias previas a un borrado de informes (pre-purge-<marca>): mismo plazo, sin excepción por ser la última.
expired_prepurge=0
for f in "$BK"/pre-purge-*.dump.enc; do
  [ -f "$f" ] || continue
  mk=$(basename "$f" .dump.enc); mk=${mk#pre-purge-}
  [[ "$mk" =~ ^[0-9]{8}T[0-9]{6}Z$ ]] || continue
  e=$(epoch_of "$mk") || ops_die "backup_purge=failed reason=bad_timestamp" 1
  (( e < cutoff )) || continue
  rm -f -- "$f" "$BK/pre-purge-$mk.manifest" || ops_die "backup_purge=failed reason=remove" 1
  expired_prepurge=$((expired_prepurge + 1))
done

echo "backup_purge=ok removed=$removed kept=$kept retention_days=$OPS_BACKUP_RETENTION_DAYS kept_latest_verified=${newest_verified:-none} window_removed=$window_removed expired_prepurge=$expired_prepurge"
exit 0
