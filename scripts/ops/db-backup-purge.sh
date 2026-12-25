#!/usr/bin/env bash
# Purga de copias de la BD (volcado cifrado y manifiesto) más antiguas que el plazo OPS_BACKUP_RETENTION_DAYS (lib-ops.sh).
# La edad sale del nombre db-AAAAMMDDTHHMMSSZ, no de la fecha del fichero.
# Conserva TODAS las copias (verificadas o no, varias del mismo día incluidas) dentro del plazo; borra las que lo superan.
# Excepción: la copia verificada más reciente no se borra nunca, aunque supere el plazo, para no quedarse sin copia verificada
# (salida kept_latest_verified). El plazo de 30 días es decisión del usuario (25/12), no un criterio aprobado por el abogado.
# Solo toca db-<marca>.dump.enc, db-<marca>.manifest y los restos db-<marca>.dump(.enc).partial (y .dump, por copias
# anteriores al cifrado) dentro de DS_OPS_BACKUP_DIR. No programa nada: la programación está en ops-backup-cifrado.md.
# Variables: DS_OPS_BACKUP_DIR. Salida: backup_purge=ok removed=N kept=N ...
# Códigos: 0 ok · 1 fallo al borrar o al leer una fecha · 2 uso o configuración
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib-ops.sh"
ops_require_env DS_OPS_BACKUP_DIR

BK="$DS_OPS_BACKUP_DIR"
if [ ! -d "$BK" ]; then
  echo "backup_purge=ok removed=0 kept=0 retention_days=$OPS_BACKUP_RETENTION_DAYS kept_latest_verified=none"
  exit 0
fi

epoch_of() { # $1 = marca AAAAMMDDTHHMMSSZ
  date -u -d "${1:0:4}-${1:4:2}-${1:6:2}T${1:9:2}:${1:11:2}:${1:13:2}Z" +%s
}

remove_copy() { # $1 = marca: borra todos los ficheros de esa copia
  rm -f -- "$BK/db-$1.dump.enc" "$BK/db-$1.dump.enc.partial" "$BK/db-$1.dump" "$BK/db-$1.dump.partial" "$BK/db-$1.manifest" "$BK/db-$1.schema-diff" \
    || ops_die "backup_purge=failed reason=remove" 1
}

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
  # La verificada más reciente se conserva siempre; el resto se conserva mientras esté dentro del plazo.
  if [ "$mk" = "$newest_verified" ]; then
    kept=$((kept + 1))
    continue
  fi
  if (( e >= cutoff )); then
    kept=$((kept + 1))
    continue
  fi
  remove_copy "$mk"
  removed=$((removed + 1))
done

echo "backup_purge=ok removed=$removed kept=$kept retention_days=$OPS_BACKUP_RETENTION_DAYS kept_latest_verified=${newest_verified:-none}"
exit 0
