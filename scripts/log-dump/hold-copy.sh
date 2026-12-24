#!/usr/bin/env bash
# Copia protegida de los registros de un caso bajo legal hold (dictamen 31; persistent-logs-dump.md §20.6).
# Uso: hold-copy.sh <idContenedor> <servicio> <dirLogs> [json|error_nginx]
# Para cada hold activo que cubra el servicio Y la categoría (columna 12; holds antiguos sin columna = todas), selecciona
# las líneas cuya fecha cae en [desde, hasta] o que no tienen fecha reconocible (criterio conservador: no se pierde nada
# que pudiera ser del caso), las cifra con la clave PÚBLICA (CMS, como el volcado), registra sha256 y recuento, verifica
# la estructura y anota el acceso. json: json-file del contenedor. error_nginx: error.log activo y archivados de nginx
# (dictamen 34 A4: se copia ANTES de rotarlo; sin fecha reconocible, todo entra en la copia).
# Solo copia: no borra ni recrea nada. Falla cerrado: cualquier fallo sale distinto de cero y el ciclo no recrea.
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/common.sh"
[ "$#" -eq 3 ] || [ "$#" -eq 4 ] || die "uso: hold-copy.sh <idContenedor> <servicio> <dirLogs> [json|error_nginx]"
CID=$1 SVC=$2 LDIR=$3 KIND=${4:-json}
case "$KIND" in
  json) LOGPAT='*-json.log*' ;;
  error_nginx) LOGPAT='error.log*' ;;
  *) die "tipo de log desconocido: $KIND" ;;
esac
require_env DS_LOG_DUMP_STATE_DIR DS_LOG_HOLD_DIR DS_LOG_DUMP_CERT_FILE
H="$DS_LOG_DUMP_STATE_DIR/holds.tsv"
[ -f "$H" ] || exit 0
check_mode "$DS_LOG_HOLD_DIR" 700
[ -r "$DS_LOG_DUMP_CERT_FILE" ] || die "certificado público no legible"
shopt -s nullglob
logs=("$LDIR"/$LOGPAT)
[ "${#logs[@]}" -gt 0 ] || exit 0
ACCESS="$DS_LOG_HOLD_DIR/access.tsv"
NOW_ISO=$(epoch_to_iso "$(now_epoch)")
STAMP=$(date -u -d "@$(now_epoch)" +%Y%m%dT%H%M%SZ)

copy_one() {
  local hid=$1 from=$2 to=$3 dir n sha part final tmp
  dir="$DS_LOG_HOLD_DIR/$hid"
  tmp=$(mktemp) || die "no se puede crear el temporal"
  # Selección: fecha en [from, to] o sin fecha reconocible. Solo en el temporal (se borra al terminar).
  cat "${logs[@]}" | awk -v from="$from" -v to="$to" '
    {
      i = index($0, "\"time\":\"")
      t = (i > 0) ? substr($0, i + 8, 10) : ""
      if (t !~ /^[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]$/ || (t >= from && t <= to)) print
    }' > "$tmp" || { rm -f "$tmp"; die "no se pueden leer los logs del contenedor"; }
  n=$(wc -l < "$tmp")
  if [ "$n" -eq 0 ]; then rm -f "$tmp"; return 0; fi
  mkdir -p "$dir" && chmod 700 "$dir" || { rm -f "$tmp"; die "no se puede crear la carpeta protegida"; }
  part="$dir/$SVC-${CID:0:12}-$STAMP-$$.cms.partial"
  final="${part%.partial}"
  if ! openssl cms -encrypt -binary -aes256 -recip "$DS_LOG_DUMP_CERT_FILE" -outform DER -in "$tmp" -out "$part"; then
    rm -f "$tmp" "$part"; die "cifrado de la copia protegida fallido ($hid)"
  fi
  rm -f "$tmp"
  # Verificación sin clave privada: estructura CMS válida, no vacía, hash calculable.
  if ! openssl cms -cmsout -inform DER -in "$part" -print >/dev/null 2>&1 || [ ! -s "$part" ]; then
    rm -f "$part"; die "la copia protegida no verifica ($hid)"
  fi
  sha=$(sha256_of "$part")
  chmod 600 "$part"
  mv -- "$part" "$final" || { rm -f "$part"; die "no se puede publicar la copia protegida"; }
  printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$NOW_ISO" "${CID:0:12}" "$SVC" "$sha" "$n" "$(basename "$final")" >> "$dir/copies.tsv"
  chmod 600 "$dir/copies.tsv"
  printf '%s\tcreated\t%s\t%s\t%s\t%s\n' "$NOW_ISO" "$hid" "${CID:0:12}" "$SVC" "$n" >> "$ACCESS"
  chmod 600 "$ACCESS"
  echo "hold_copy=$hid service=$SVC lines=$n"
}

while IFS=$'\t' read -r hid _case services from to _reason _placed _by _review lifted _lb cats; do
  [ "$lifted" = "-" ] || continue
  [ -n "$cats" ] && [ "$cats" != "-" ] || cats="json,error_nginx"
  case ",$services," in *",$SVC,"*) ;; *) continue ;; esac
  case ",$cats," in *",$KIND,"*) ;; *) continue ;; esac
  copy_one "$hid" "$from" "$to"
done < "$H"
exit 0
