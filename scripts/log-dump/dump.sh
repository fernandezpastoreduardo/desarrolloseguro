#!/usr/bin/env bash
# M5: volcado cifrado de los logs de la allowlist. Fail-closed (decisión D5): ante cualquier fallo no se
# actualiza el watermark, no se borra nada y el código de salida es distinto de cero.
# Orden: verificar M6 → compose logs → contenedor one-shot sin red (M4) → cifrado CMS a la clave pública
# → manifiesto → mover ficheros → watermark (último paso). Ver persistent-logs-dump.md §3.3.
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/common.sh"
require_env DS_LOG_DUMP_DIR DS_LOG_DUMP_STATE_DIR DS_LOG_DUMP_SPOOL_DIR DS_LOG_DUMP_CERT_FILE \
  DS_LOG_DUMP_COMPOSE_FILE DS_LOG_DUMP_API_IMAGE DS_LOG_DUMP_ENTRY DS_LOG_DUMP_PROJECT DS_LOG_DUMP_SPOOL_UID

D="$DS_LOG_DUMP_DIR"
S="$DS_LOG_DUMP_STATE_DIR"
P="$DS_LOG_DUMP_SPOOL_DIR"
WM="$S/watermark"
RUN="${DS_LOG_DUMP_RUN_ID:-$(date -u +%Y%m%dT%H%M%SZ)-$$}"

check_mode "$D" 700
check_mode "$S" 700
check_mode "$P" 700
# Sin excepciones por variable de entorno (E-4): el spool en claro debe estar en tmpfs. Las pruebas lo simulan con un
# `stat` de mentira en su PATH, no con un interruptor en el script.
[ "$(stat -f -c %T "$P")" = tmpfs ] || die "el spool no es tmpfs (RAM)"
# El contenedor de volcado corre como el usuario de la imagen (node, uid 1000): el spool debe ser suyo para escribir.
# Sin valor por defecto: el host lo define (DS_LOG_DUMP_SPOOL_UID=1000 en el despliegue).
chown "$DS_LOG_DUMP_SPOOL_UID" "$P" || die "no se puede entregar el spool al usuario del contenedor"
[ -r "$DS_LOG_DUMP_CERT_FILE" ] || die "certificado público no legible"

cleanup() {
  rm -f "$P"/events-*.jsonl "$P"/records.tsv "$P"/watermark "$P"/prev-watermark
  rm -f "$D"/*-"$RUN".jsonl.cms.partial
}
trap cleanup EXIT

bash "$HERE/verify.sh" || die "el manifiesto no verifica: no se vuelca"

# Desde el último watermark, al segundo (la deduplicación exacta la hace M4 con los hashes vistos).
# Nunca más atrás de 30 días: lo anterior ya está fuera de plazo.
floor=$(epoch_to_iso $(( $(now_epoch) - 30 * 86400 )))
since="$floor"
if [ -f "$WM" ]; then
  wts=$(head -n1 "$WM")
  if [ -n "$wts" ]; then
    wsec="${wts%%.*}Z"
    [[ "$wsec" > "$floor" ]] && since="$wsec"
  fi
  cp "$WM" "$P/prev-watermark"
  chown "$DS_LOG_DUMP_SPOOL_UID" "$P/prev-watermark" || die "no se puede entregar el watermark previo al contenedor"
fi

# Pipeline: si compose o el contenedor fallan, pipefail devuelve distinto de cero.
docker compose --project-name "$DS_LOG_DUMP_PROJECT" -f "$DS_LOG_DUMP_COMPOSE_FILE" \
    logs --no-color --timestamps --since "$since" "${SERVICES[@]}" \
  | docker run --rm -i --network none --read-only --cap-drop ALL --security-opt no-new-privileges \
      --tmpfs /tmp --mount "type=bind,src=$P,dst=/spool" \
      --label "com.desarrolloseguro.ephemeral=$RUN" \
      "$DS_LOG_DUMP_API_IMAGE" node "$DS_LOG_DUMP_ENTRY" --out /spool \
  || die "el volcado en contenedor ha fallado"

[ -f "$P/watermark" ] && [ -f "$P/records.tsv" ] || die "el contenedor no ha dejado resultados"

# Fase 1: cifrar cada día a un fichero parcial. Solo RAM como origen en claro.
shopt -s nullglob
plains=("$P"/events-*.jsonl)
for f in "${plains[@]}"; do
  day=$(basename "$f" .jsonl)
  day=${day#events-}
  openssl cms -encrypt -binary -aes256 -recip "$DS_LOG_DUMP_CERT_FILE" -outform DER \
    -in "$f" -out "$D/events-$day-$RUN.jsonl.cms.partial" || die "cifrado fallido ($day)"
  chmod 600 "$D/events-$day-$RUN.jsonl.cms.partial"
done

# Fase 2: manifiesto encadenado, solo después de cifrar todo.
for f in "${plains[@]}"; do
  day=$(basename "$f" .jsonl)
  day=${day#events-}
  part="$D/events-$day-$RUN.jsonl.cms.partial"
  n=$(awk -F'\t' -v d="$day" '$1 == d { print $2 }' "$P/records.tsv")
  [ -n "$n" ] || die "sin recuento para $day"
  h=$(sha256_of "$part")
  bytes=$(stat -c %s "$part")
  prev=$(last_manifest_hash)
  printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' \
    "$day" "$RUN" "events-$day-$RUN.jsonl.cms" "$h" "$bytes" "$n" \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$prev" "created" "-" >> "$S/manifest.tsv"
done
chmod 600 "$S/manifest.tsv"

# Fase 3: publicar los ficheros cifrados.
for f in "${plains[@]}"; do
  day=$(basename "$f" .jsonl)
  day=${day#events-}
  mv "$D/events-$day-$RUN.jsonl.cms.partial" "$D/events-$day-$RUN.jsonl.cms"
done

# Fase 4: watermark, lo último.
cp "$P/watermark" "$S/watermark.tmp"
chmod 600 "$S/watermark.tmp"
mv "$S/watermark.tmp" "$WM"

echo "run=$RUN files=${#plains[@]}"
