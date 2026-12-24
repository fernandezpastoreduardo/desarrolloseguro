#!/usr/bin/env bash
# M7: borrado por antigüedad. Un fichero del día UTC D se borra cuando ahora >= D + 30 días a las 00:00:00 UTC,
# salvo legal hold activo que cubra D. Cada borrado queda en el manifiesto (línea «deleted»).
# Antes exige M6 íntegro: si el manifiesto no verifica, no se borra nada (decisión D5).
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/common.sh"
require_env DS_LOG_DUMP_DIR DS_LOG_DUMP_STATE_DIR

D="$DS_LOG_DUMP_DIR"
S="$DS_LOG_DUMP_STATE_DIR"
MAN="$S/manifest.tsv"
HOLDS="$S/holds.tsv"
RETENTION_DAYS=30

bash "$HERE/verify.sh" || die "el manifiesto no verifica: no se borra nada"

now=$(now_epoch)

# Ficheros ya borrados según el manifiesto.
declare -A gone=()
if [ -f "$MAN" ]; then
  while IFS=$'\t' read -r utc run file sha bytes records createdAt prevLine action reason; do
    [ "$action" = deleted ] && gone[$file]=1
  done < "$MAN"
fi

# ¿Hay un hold activo (sin liftedAt) que cubra el día?
held() {
  local day=$1
  [ -f "$HOLDS" ] || return 1
  while IFS=$'\t' read -r id caseRef services from to reason placedAt placedBy reviewDate liftedAt liftedBy; do
    [ -z "$id" ] && continue
    if [ "$liftedAt" = "-" ] && [[ ! "$day" < "$from" ]] && [[ ! "$day" > "$to" ]]; then
      return 0
    fi
  done < "$HOLDS"
  return 1
}

if [ -f "$MAN" ]; then
  mapfile -t entries < "$MAN"   # instantánea: el manifiesto crece mientras se borra
  for line in "${entries[@]}"; do
    [ -z "$line" ] && continue
    IFS=$'\t' read -r utc run file sha bytes records createdAt prevLine action reason <<<"$line"
    [ "$action" = created ] || continue
    [ -z "${gone[$file]:-}" ] || continue
    expiry=$(date -u -d "${utc}T00:00:00Z +${RETENTION_DAYS} days" +%s)
    [ "$now" -ge "$expiry" ] || continue
    if held "$utc"; then
      echo "held=$file"
      continue
    fi
    f="$D/$file"
    [ -f "$f" ] || die "falta $file antes de borrar"
    [ "$(sha256_of "$f")" = "$sha" ] || die "hash distinto en $file antes de borrar"
    rm -f -- "$f"
    prev=$(last_manifest_hash)
    printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' \
      "$utc" "$run" "$file" "$sha" "$bytes" "$records" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$prev" "deleted" "retention_${RETENTION_DAYS}d" >> "$MAN"
    echo "deleted=$file"
  done
fi

echo "rotate=ok"
