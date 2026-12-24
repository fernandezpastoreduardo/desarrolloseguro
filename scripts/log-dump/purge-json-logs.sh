#!/usr/bin/env bash
# Purga por antigüedad de los logs json-file de Docker, junto al volcado (decisión del desarrollador, 2026-12-24).
# Regla: una entrada se elimina solo si es anterior a min(ahora - 30 días, watermark del volcado).
# Así nunca se purga lo que no está volcado con éxito (fail-closed). Un legal hold activo suspende la purga entera.
#
# Alcance deliberado: solo ficheros ROTADOS (<id>-json.log.N, N>=1). Docker deja de escribirlos al rotar, así que
# reescribirlos en su sitio (mismo inodo) no pierde líneas de dockerd. El fichero actual (<id>-json.log) lo tiene
# abierto dockerd mientras el contenedor vive: no se toca aquí (ver persistent-logs-dump.md §18, riesgo J1).
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/common.sh"
require_env DS_LOG_DUMP_DOCKER_LOG_DIR DS_LOG_DUMP_STATE_DIR

S="$DS_LOG_DUMP_STATE_DIR"
HOLDS="$S/holds.tsv"
WM="$S/watermark"
RETENTION_SECONDS=$((30 * 86400))

# Suspensión por legal hold: cualquier hold sin liftedAt (columna 10 = «-») suspende la purga.
if [ -f "$HOLDS" ] && awk -F'\t' '$10 == "-" { found = 1 } END { exit !found }' "$HOLDS"; then
  echo "purge=suspended reason=legal_hold"
  exit 0
fi

# Sin watermark no hay nada volcado con éxito: no se purga.
if [ ! -s "$WM" ] || [ -z "$(head -n1 "$WM")" ]; then
  echo "purge=skipped reason=no_watermark"
  exit 0
fi
wm19=$(head -n1 "$WM" | cut -c1-19)
cut30=$(epoch_to_iso $(( $(now_epoch) - RETENTION_SECONDS )) | cut -c1-19)
cut="$cut30"
[[ "$wm19" < "$cut" ]] && cut="$wm19"

rotated=0
purged=0
current=0
shopt -s nullglob
for f in "$DS_LOG_DUMP_DOCKER_LOG_DIR"/*/*-json.log; do
  current=$((current + 1))
done
for f in "$DS_LOG_DUMP_DOCKER_LOG_DIR"/*/*-json.log.[0-9]*; do
  rotated=$((rotated + 1))
  before=$(wc -l < "$f")
  tmp="$f.purge-tmp"
  # Conserva las líneas sin marca temporal reconocible: solo se elimina lo que demuestra ser anterior al corte.
  awk -v cut="$cut" '
    {
      i = index($0, "\"time\":\"")
      if (i > 0) {
        t = substr($0, i + 8, 19)
        if (t ~ /^[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]$/ && t < cut) next
      }
      print
    }' "$f" > "$tmp" || { rm -f "$tmp"; die "fallo al filtrar $f: no se toca"; }
  after=$(wc -l < "$tmp")
  if [ "$after" -ne "$before" ]; then
    # Reescritura en el mismo inodo: conserva propietario y modo.
    cat "$tmp" > "$f" || die "fallo al reescribir $f"
    purged=$((purged + before - after))
  fi
  rm -f "$tmp"
done

echo "purge=ok cut=$cut rotatedFiles=$rotated purgedLines=$purged currentFilesSkipped=$current"
