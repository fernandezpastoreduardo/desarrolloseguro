#!/usr/bin/env bash
# Guardia de espacio libre antes de construir imágenes: falla con mensaje claro si hay menos de 10 GB libres.
# Uso: disk-free-guard.sh <ruta, p. ej. la raíz de datos de Docker>
# Salida: disk_free=ok free_gb=N · development_security_disk_free_below_10gb path=... free_gb=N required_gb=10
# Códigos: 0 ok · 2 uso o medida no disponible · 3 menos de 10 GB libres (el despliegue aborta sin construir)
set -euo pipefail
readonly REQUIRED_GB=10
[ "$#" -eq 1 ] && [ -n "$1" ] || { echo "uso: disk-free-guard.sh <ruta>" >&2; exit 2; }
path="$1"
available_bytes=$(df -P -B1 -- "$path" | awk 'NR==2 { print $4 }') \
  || { echo "disk_free=unknown path=$path" >&2; exit 2; }
[[ "$available_bytes" =~ ^[0-9]+$ ]] || { echo "disk_free=unknown path=$path" >&2; exit 2; }
free_gb=$(( available_bytes / 1024 / 1024 / 1024 ))
if (( available_bytes < REQUIRED_GB * 1024 * 1024 * 1024 )); then
  echo "development_security_disk_free_below_10gb path=$path free_gb=$free_gb required_gb=$REQUIRED_GB" >&2
  exit 3
fi
echo "disk_free=ok free_gb=$free_gb"
