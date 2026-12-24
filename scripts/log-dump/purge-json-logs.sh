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
# Alcance (E.3, condición 4): solo los contenedores del proyecto controlado. Los ajenos no se leen ni se tocan.
ids=$(controlled_container_ids)
rot_files=()
while IFS= read -r id; do
  [ -n "$id" ] || continue
  actual=("$DS_LOG_DUMP_DOCKER_LOG_DIR/$id"/*-json.log)
  current=$((current + ${#actual[@]}))
  for f in "$DS_LOG_DUMP_DOCKER_LOG_DIR/$id"/*-json.log.[0-9]*; do
    rot_files+=("$f")
  done
done <<< "$ids"
for f in "${rot_files[@]+"${rot_files[@]}"}"; do
  # Solo sufijo exactamente numérico: un temporal huérfano <id>-json.log.N.purge-tmp no es un rotado (P4).
  suffix=${f##*-json.log.}
  case "$suffix" in ''|*[!0-9]*) continue ;; esac
  rotated=$((rotated + 1))
  # Temporal con el PID: nunca coincide con un temporal huérfano de una purga interrumpida (P4). Ese huérfano
  # puede ser la única copia filtrada de un rotado y no se borra ni se sobrescribe.
  tmp="$f.purge-tmp.$$"
  # Un único descriptor por fichero: el filtrado lee y la reescritura escribe en el MISMO inodo. Si dockerd rota
  # mientras se trabaja, el inodo conserva sus datos aunque cambie de nombre. Reescribir por nombre sobrescribía
  # el fichero que tuviera ese nombre después de la rotación (defecto demostrado: informes/P4.md, prueba de rotación).
  # /dev/fd/3 abre una descripción nueva en offset 0, así que el descriptor 3 no se desplaza al contar y filtrar.
  exec 3<>"$f" || die "no se puede abrir $f"
  before=$(wc -l < /dev/fd/3)
  # Conserva las líneas sin marca temporal reconocible: solo se elimina lo que demuestra ser anterior al corte.
  awk -v cut="$cut" '
    {
      i = index($0, "\"time\":\"")
      if (i > 0) {
        t = substr($0, i + 8, 19)
        if (t ~ /^[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]$/ && t < cut) next
      }
      print
    }' /dev/fd/3 > "$tmp" || { exec 3>&-; rm -f "$tmp"; die "fallo al filtrar $f: no se toca"; }
  after=$(wc -l < "$tmp")
  if [ "$after" -ne "$before" ]; then
    # Truncar y escribir por el mismo descriptor: conserva inodo, propietario y modo.
    truncate -s 0 /dev/fd/3 && cat "$tmp" >&3 || { exec 3>&-; rm -f "$tmp"; die "fallo al reescribir $f"; }
    purged=$((purged + before - after))
  fi
  exec 3>&-
  rm -f "$tmp"
done

echo "purge=ok cut=$cut rotatedFiles=$rotated purgedLines=$purged currentFilesSkipped=$current"
