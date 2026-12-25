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

# Plazo de conservación de las copias de la BD (volcado y manifiesto). Provisional: pendiente de aprobación jurídica
# (agentic-guidelines/desarrollo-seguro/textos-a-comprobar-por-el-abogado.md). Única definición del plazo.
OPS_BACKUP_RETENTION_DAYS=30
