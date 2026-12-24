#!/usr/bin/env bash
# M6: verifica el manifiesto encadenado y los hashes de los ficheros cifrados. Solo lectura, sin clave privada.
# Un fallo termina con código distinto de cero y no se borra ni escribe nada.
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/common.sh"
require_env DS_LOG_DUMP_DIR DS_LOG_DUMP_STATE_DIR

MAN="$DS_LOG_DUMP_STATE_DIR/manifest.tsv"
prev="$GENESIS"
n=0
declare -A created=()
declare -A deleted=()
declare -A declared_gone=()

if [ -f "$MAN" ]; then
  # Ficheros que el propio manifiesto declara borrados (el alta puede no tener fichero).
  while IFS= read -r g; do
    [ -n "$g" ] && declared_gone[$g]=1
  done < <(awk -F'\t' '$9 == "deleted" { print $3 }' "$MAN")
  while IFS= read -r line || [ -n "$line" ]; do
    [ -z "$line" ] && continue
    n=$((n + 1))
    # Todos los campos son no vacíos (se usa «-»), porque IFS de tabulador colapsa campos vacíos.
    IFS=$'\t' read -r utc run file sha bytes records createdAt prevLine action reason <<<"$line"
    [ "$prevLine" = "$prev" ] || die "cadena rota en la línea $n del manifiesto"
    case "$action" in
      created)
        if [ -n "${declared_gone[$file]:-}" ]; then
          # Retención: el fichero se borró y la línea deleted lo declara. Sin fichero no hay nada que comparar.
          :
        else
          [ -f "$DS_LOG_DUMP_DIR/$file" ] || die "falta $file (línea $n)"
          [ "$(sha256_of "$DS_LOG_DUMP_DIR/$file")" = "$sha" ] || die "hash distinto en $file (línea $n)"
          [ "$(stat -c %s "$DS_LOG_DUMP_DIR/$file")" = "$bytes" ] || die "tamaño distinto en $file (línea $n)"
        fi
        created[$file]=1
        ;;
      deleted)
        [ -n "${created[$file]:-}" ] || die "borrado sin alta previa: $file (línea $n)"
        [ ! -e "$DS_LOG_DUMP_DIR/$file" ] || die "$file figura como borrado y existe (línea $n)"
        deleted[$file]=1
        ;;
      *) die "acción desconocida en la línea $n" ;;
    esac
    prev=$(sha256_str "$line")
  done < "$MAN"
fi

for f in "$DS_LOG_DUMP_DIR"/*.cms; do
  [ -e "$f" ] || continue
  b=$(basename "$f")
  if [ -z "${created[$b]:-}" ] || [ -n "${deleted[$b]:-}" ]; then
    die "fichero sin entrada vigente en el manifiesto: $b"
  fi
done

echo "verify=ok lines=$n"
