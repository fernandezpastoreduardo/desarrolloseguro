#!/usr/bin/env bash
# Comprueba la edad de los registros del host (agentic-guidelines/desarrollo-seguro/ops-compose-log-limits.md). Solo lee
# e imprime fechas y tamaños, nunca líneas de log.
#   journal: la entrada más antigua no supera 30 días, y llega al menos hasta DS_OPS_LOG_SINCE o hasta hace 20 días (lo
#            que sea más reciente). Si no llega, el tope de tamaño está borrando antes que el de edad.
#   syslog:  ninguna copia (DS_OPS_SYSLOG_FILE y sus rotaciones) empieza hace más de 30 días.
# Se ejecuta como root: sin permisos, journalctl solo enseña una parte y el resultado sería falso.
# Variables: DS_OPS_LOG_SINCE (fecha ISO desde la que el journal debe conservarlo todo: la de la ventana o el primer
#   despliegue con journald), DS_OPS_SYSLOG_FILE (/var/log/syslog en el VPS).
# Códigos: 0 dentro de los límites · 1 fuera de límites · 2 uso o configuración · 3 no se ha podido leer
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib-ops.sh"
export LC_ALL=C

readonly MAX_AGE_DAYS=30
readonly MIN_KEPT_DAYS=20   # MaxRetentionSec=21d borra ficheros de un día: nunca debe quedar menos
readonly RETENTION_DAYS=22  # edad máxima con MaxRetentionSec=21d y MaxFileSec=1d
readonly CAP_MIB=1024       # SystemMaxUse=1G

ops_require_env DS_OPS_LOG_SINCE DS_OPS_SYSLOG_FILE
[ "$(id -u)" = 0 ] || ops_die "log_age=refused reason=needs_root" 2
now=$(date +%s)
since=$(date -d "$DS_OPS_LOG_SINCE" +%s 2>/dev/null) && (( since <= now )) || ops_die "log_age=refused reason=since_invalid" 2

# ---------------------------------------------------------------- journal
oldest=$(journalctl --quiet --no-pager --output=short-unix 2>/dev/null | head -n 1)
oldest=${oldest%%.*}
[[ "$oldest" =~ ^[0-9]+$ ]] || ops_die "log_age=failed reason=journal_unreadable" 3
usage=$(journalctl --disk-usage 2>/dev/null)
[[ "$usage" =~ take\ up\ ([0-9]+(\.[0-9]+)?)([BKMGT]) ]] || ops_die "log_age=failed reason=journal_usage_unreadable" 3
mib=$(awk -v v="${BASH_REMATCH[1]}" -v u="${BASH_REMATCH[3]}" \
  'BEGIN { f["B"] = 1 / 1048576; f["K"] = 1 / 1024; f["M"] = 1; f["G"] = 1024; f["T"] = 1048576; printf "%d", v * f[u] }')
days=$(( (now - oldest) / 86400 ))
span=$(( days > 0 ? days : 1 ))
rate=$(( mib / span ))
echo "journal_oldest_days=$days journal_oldest_utc=$(date -u -d "@$oldest" +%Y-%m-%dT%H:%M:%SZ)"
echo "journal_mib=$mib journal_mib_per_day=$rate journal_projected_mib=$(( rate * RETENTION_DAYS )) cap_mib=$CAP_MIB"
if (( rate * RETENTION_DAYS * 10 > CAP_MIB * 9 )); then echo "log_age_warning=journal_margin_low"; fi

bad=0
violation() { echo "log_age=violation reason=$1"; bad=1; }
(( now - oldest <= MAX_AGE_DAYS * 86400 )) || violation journal_over_30_days
kept_from=$(( now - MIN_KEPT_DAYS * 86400 ))
(( since > kept_from )) && kept_from=$since
(( oldest <= kept_from + 86400 )) || violation journal_trimmed_early

# ---------------------------------------------------------------- syslog
first_line() {
  case "$1" in
    *.gz) gzip -dc -- "$1" | head -n 1 ;;
    *.xz|*.zst|*.bz2) return 1 ;;
    *) head -n 1 -- "$1" ;;
  esac
}

epoch_of_line() {
  local t
  if [[ "$1" =~ ^([0-9]{4}-[0-9]{2}-[0-9]{2}T[^ ]+) ]]; then
    date -d "${BASH_REMATCH[1]}" +%s
  elif [[ "$1" =~ ^([A-Z][a-z]{2})\ +([0-9]{1,2})\ ([0-9:]{8}) ]]; then
    # Formato sin año: si caería en el futuro, es del año anterior.
    local md="${BASH_REMATCH[1]} ${BASH_REMATCH[2]}" hm="${BASH_REMATCH[3]}" year
    year=$(date +%Y)
    t=$(date -d "$md $year $hm" +%s) || return 1
    (( t <= now + 86400 )) || t=$(date -d "$md $(( year - 1 )) $hm" +%s) || return 1
    echo "$t"
  else
    return 1
  fi
}

[ -r "$DS_OPS_SYSLOG_FILE" ] || ops_die "log_age=failed reason=syslog_unreadable file=$DS_OPS_SYSLOG_FILE" 3
syslog_oldest=""
for f in "$DS_OPS_SYSLOG_FILE" "$DS_OPS_SYSLOG_FILE".[0-9]* "$DS_OPS_SYSLOG_FILE"-[0-9]*; do
  [ -f "$f" ] && [ -s "$f" ] || continue
  line=$(first_line "$f") || ops_die "log_age=failed reason=syslog_unreadable file=$f" 3
  [ -n "$line" ] || continue
  t=$(epoch_of_line "$line") || ops_die "log_age=failed reason=syslog_unreadable file=$f" 3
  if [ -z "$syslog_oldest" ] || (( t < syslog_oldest )); then syslog_oldest=$t; fi
done
[ -n "$syslog_oldest" ] || ops_die "log_age=failed reason=syslog_unreadable file=$DS_OPS_SYSLOG_FILE" 3
echo "syslog_oldest_days=$(( (now - syslog_oldest) / 86400 )) syslog_oldest_utc=$(date -u -d "@$syslog_oldest" +%Y-%m-%dT%H:%M:%SZ)"
(( now - syslog_oldest <= MAX_AGE_DAYS * 86400 )) || violation syslog_over_30_days

(( bad == 0 )) || exit 1
echo "log_age=ok"
