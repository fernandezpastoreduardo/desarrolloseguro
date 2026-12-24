#!/usr/bin/env bash
# Comprobación de retención de 30 días sobre los logs json-file de Docker (dictamen 29, E.3; §19).
# Falla (código 1) si alguna línea de CUALQUIER fichero <id>-json.log* (activo, rotado o temporal huérfano)
# tiene una marca `time` anterior a ahora - 30 días, o no tiene marca reconocible (edad desconocida: fail-closed).
# Solo lee. No imprime contenido de líneas ni nombres de ficheros: solo contadores.
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/common.sh"
require_env DS_LOG_DUMP_DOCKER_LOG_DIR

LIMIT_SECONDS=$((30 * 86400))
cut=$(epoch_to_iso $(( $(now_epoch) - LIMIT_SECONDS )) | cut -c1-19)

files=0; lines=0; old=0; unknown=0
shopt -s nullglob
for f in "$DS_LOG_DUMP_DOCKER_LOG_DIR"/*/*-json.log*; do
  files=$((files + 1))
  # Sin valores por defecto: si awk falla, la comprobación aborta en vez de contar ceros.
  res=$(awk -v cut="$cut" '
    {
      n++
      i = index($0, "\"time\":\"")
      if (i == 0) { unk++; next }
      t = substr($0, i + 8, 19)
      if (t !~ /^[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]$/) { unk++; next }
      if (t < cut) old++
    }
    END { print old + 0, unk + 0, n + 0 }' "$f") || die "no se puede leer un fichero de logs de Docker"
  read -r f_old f_unknown f_lines <<< "$res"
  [[ "$f_old" =~ ^[0-9]+$ && "$f_unknown" =~ ^[0-9]+$ && "$f_lines" =~ ^[0-9]+$ ]] || die "salida inesperada del recuento"
  old=$((old + f_old)); unknown=$((unknown + f_unknown)); lines=$((lines + f_lines))
done

status=ok
[ $((old + unknown)) -eq 0 ] || status=fail
echo "retention-check status=$status files=$files lines=$lines old=$old unknown=$unknown cut=$cut"
[ "$status" = ok ]
