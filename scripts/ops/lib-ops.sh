#!/usr/bin/env bash
# Funciones comunes de los scripts de ops de rotación de logs.
# Salida: solo pares clave=valor, sin contraseñas, secretos ni contenido de datos.
ops_die() { echo "$1" >&2; exit "${2:-2}"; }

# Variables obligatorias: sin valor por defecto que oculte una configuración incompleta.
ops_require_env() {
  local v
  for v in "$@"; do
    [ -n "${!v:-}" ] || ops_die "ops_config=missing var=$v" 2
  done
}

ops_utc_iso() { date -u +%Y-%m-%dT%H:%M:%SZ; }

# Devuelve 0 si la hora UTC actual está en [inicio, fin) de «inicio-fin» (horas). 2 si el formato es inválido.
ops_in_window() {
  local w0 w1 hour
  IFS=- read -r w0 w1 <<< "$1"
  [[ "$w0" =~ ^[0-9]{1,2}$ && "$w1" =~ ^[0-9]{1,2}$ ]] || return 2
  hour=$((10#$(date -u +%H)))
  (( hour >= 10#$w0 && hour < 10#$w1 ))
}

ops_sha256() { sha256sum "$1" | cut -d' ' -f1; }

# Clave de cifrado de las copias (DS_OPS_BACKUP_KEY_FILE): fichero del host, root 0400, fuera del repo y de las
# releases. Si no existe, se genera una sola vez con 48 bytes aleatorios. Nunca se imprime ni se pasa por argv: el
# aviso dice dónde está y que hay que copiarla fuera del host. Devuelve 0 si la clave es válida (no vacía y con modo
# 0400 o 0600); si no, 1 y el motivo en stderr.
ops_backup_key_ensure() {
  local k=$1 d mode
  if [ ! -e "$k" ]; then
    d=$(dirname "$k")
    if [ ! -d "$d" ]; then mkdir -p "$d" && chmod 700 "$d" || return 1; fi
    ( umask 077; head -c 48 /dev/urandom | base64 -w0 > "$k.tmp" ) || return 1
    chmod 0400 "$k.tmp" && mv -f "$k.tmp" "$k" || return 1
    echo "backup_key=generated path=$k accion=copiar_fuera_del_host_antes_de_depender_de_las_copias" >&2
  fi
  [ -s "$k" ] || { echo "backup_key=refused reason=empty" >&2; return 1; }
  mode=$(stat -c %a "$k") || return 1
  case "$mode" in
    400|600) return 0 ;;
    *) echo "backup_key=refused reason=mode_$mode" >&2; return 1 ;;
  esac
}

# Plazo ordinario de conservación de las copias de la BD (volcado y manifiesto): 30 días, validado por el abogado
# (dictamen 48 §2.1). Única definición del plazo.
OPS_BACKUP_RETENTION_DAYS=30
# Excepción de la última verificada (dictamen 48 §2.1): puede superar el plazo ordinario solo si no hay otra verificada más
# reciente y, como máximo, hasta estos días desde su fecha; pasados, se borra también. Única definición del límite.
OPS_BACKUP_LATEST_VERIFIED_MAX_DAYS=90

# Recuento de filas por tabla de usuario (una línea «esquema.tabla|n»). Misma consulta en la verificación y en la restauración.
# Tablas cuyos DATOS no entran en la copia (la estructura sí): las imágenes de evidencia visual se conservan 90 días como
# máximo, así que una copia de 30 días no puede arrastrarlas. Si la tabla aún no existe (migración 105 sin aplicar) no pasa
# nada: pg_dump ignora el patrón. El recuento de estas tablas se sustituye por «excluida» en origen y en la restauración.
OPS_EXCLUDED_DATA_TABLES="public.ds_public_audit_visual_evidence"
OPS_COUNTS_SQL="select table_schema||'.'||table_name||'|'||(case when table_schema||'.'||table_name in ('public.ds_public_audit_visual_evidence') then 'excluida' else (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text end) from information_schema.tables where table_type='BASE TABLE' and table_schema not in ('pg_catalog','information_schema') order by 1"

# Edad máxima de la copia verificada más reciente antes de dar el estado por alarmante (db-backup-status.sh).
OPS_BACKUP_MAX_AGE_HOURS=36

# Texto de la excepción de retención activa («exception=active copy=<marca> expires=<fecha> days_left=N») o vacío. Lee el
# registro RETENTION_EXCEPTION que escribe db-backup-purge.sh; solo contiene marcas y fechas.
ops_retention_exception_note() { # $1 = directorio de copias
  local f="$1/RETENTION_EXCEPTION" copy expires left
  [ -f "$f" ] || return 0
  copy=$(sed -n 's/^copy=//p' "$f" | head -n 1); expires=$(sed -n 's/^expires=//p' "$f" | head -n 1)
  [[ "$copy" =~ ^[0-9]{8}T[0-9]{6}Z$ && "$expires" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || return 0
  left=$(( ( $(date -u -d "$expires" +%s) - $(date -u +%s) ) / 86400 ))
  printf 'exception=active copy=%s expires=%s days_left=%s' "$copy" "$expires" "$left"
}
