#!/usr/bin/env bash
# Puerta de publicación del texto con «30 días» (dictamen 35, punto 5: orden HOST PRIMERO). SOLO LECTURA.
# Uso: policy-host-gate.sh <politica.html>
#
# Si la política no contiene el texto con «30 días» → policy_host_gate=not_applicable (rc 0): no hace falta el host.
# Si lo contiene, exige el host corregido y lo comprueba sin escribir nada:
#   · Caddy: sin registro de accesos (log_output_file, log_directive) y con rotación del json-file (json_no_rotation)
#     → scripts/log-dump/check-caddy-logs.sh.
#   · journald del host igual a la plantilla del repo (deploy/journald/development-security-journald.conf), en
#     DS_JOURNALD_HOST_CONF (lectura).
#   · retención del host sin hallazgos → scripts/log-dump/check-retention.sh.
# Residual permitido: IP en logs recientes de Caddy (dictamen 35: Caddy registra IP, se mantiene). Se cuenta, nunca se imprime.
# Salida: policy_host_gate=ok (rc 0) · policy_host_gate=blocked item=... (rc 4, una línea por motivo) · rc 2 configuración.
# Lo que la puerta NO comprueba: que Caddy o journald tengan el plazo efectivo de 30 días en el tiempo (no hay edad
# en el json-file de Caddy): eso lo cubre la recreación periódica, fuera de este repositorio.
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
POLICY=${1:-}
[ -n "$POLICY" ] && [ -r "$POLICY" ] || { echo "policy_host_gate=refused reason=policy_unreadable" >&2; exit 2; }

PHRASE="se eliminan o anonimizan dentro de los 30 días"
if ! grep -q "$PHRASE" "$POLICY"; then
  echo "policy_host_gate=not_applicable"
  exit 0
fi

for v in DS_CADDY_CONTAINER DS_CADDYFILE_PATH DS_CADDY_LOG_SINCE DS_JOURNALD_HOST_CONF \
         DS_LOG_DUMP_DOCKER_LOG_DIR DS_LOG_NGINX_ERROR_DIR DS_LOG_JSON_FAIL_BYTES DS_LOG_DUMP_PROJECT; do
  if [ -z "${!v:-}" ]; then
    echo "policy_host_gate=refused reason=config var=$v" >&2
    exit 2
  fi
done

blocked=()
residual_ip=0

# Caddy. rc 2 = configuración ausente: no se decide sin datos.
caddy_out=$(bash "$HERE/check-caddy-logs.sh" 2>/dev/null) && caddy_rc=0 || caddy_rc=$?
if [ "$caddy_rc" -eq 2 ]; then
  echo "policy_host_gate=refused reason=caddy_config" >&2
  exit 2
fi
while IFS= read -r line; do
  case "$line" in
    "finding item=log_output_file "*) blocked+=("log_output_file") ;;
    "finding item=log_directive "*) blocked+=("log_directive") ;;
    "finding item=json_no_rotation "*) blocked+=("json_no_rotation") ;;
    "finding item=ip_in_logs count="*) residual_ip=${line##*count=} ;;
  esac
done <<< "$caddy_out"

# journald del host: debe ser exactamente la plantilla del repo (lectura).
if [ ! -r "$DS_JOURNALD_HOST_CONF" ] || ! cmp -s "$HERE/../../deploy/journald/development-security-journald.conf" "$DS_JOURNALD_HOST_CONF"; then
  blocked+=("journald_not_applied")
fi

# Retención del host (nginx y json-file de los contenedores controlados). rc distinto de 0 = bloquea.
ret_rc=0
bash "$HERE/check-retention.sh" >/dev/null 2>&1 || ret_rc=$?
[ "$ret_rc" -eq 0 ] || blocked+=("retention_check_failed")

if [ "${#blocked[@]}" -eq 0 ]; then
  if [ "$residual_ip" -gt 0 ]; then
    echo "residual item=ip_in_logs count=$residual_ip"
  fi
  echo "policy_host_gate=ok"
  exit 0
fi

for item in "${blocked[@]}"; do
  echo "policy_host_gate=blocked item=$item"
done
exit 4
