#!/usr/bin/env bash
# E-1 (revisión dotese-sec): prueba de CERO pérdidas entre volcado y recreación con dockerd real.
# Dos escritores con números continuos (uno por servicio) escriben durante todo el ciclo de recreación.
# Al final, todo número escrito hasta el máximo debe aparecer en algún volcado (puerta) o en el log vivo.
# Uso: DS_LOSS_WORKDIR=<dir propio, fuera del repo> bash zero-loss-recreate-check.sh new|old
#   new = recreate-cycle.sh de este worktree · old = recreate-cycle/common/check-retention de 6e675a29 (rojo de referencia).
# Recursos propios: proyecto compose nodo-e2-loss, etiqueta com.desarrolloseguro.ephemeral=E2, borrado al terminar.
# La puerta de esta prueba vuelca el log crudo de docker compose (lo que leería el volcado antes de redactar); la
# redacción se prueba en log-dump-shell.spec.mjs. Requiere root y docker. Tarda ~1 min. No forma parte de npm test.
export PATH=/usr/local/bin:/usr/bin:/bin
MODE=${1:?uso: new|old}
: "${DS_LOSS_WORKDIR:?falta DS_LOSS_WORKDIR (directorio de trabajo propio)}"
REPO=$(cd "$(dirname "$0")/../.." && pwd)
D=$DS_LOSS_WORKDIR
P=nodo-e2-loss
IMG=node:26.13.1-alpine3.24

cleanup() {
  docker compose -p "$P" -f "$D/compose.yaml" down -v --timeout 3 >/dev/null 2>&1
  docker ps -aq --filter "label=com.docker.compose.project=$P" | xargs -r docker rm -f -v >/dev/null 2>&1
  docker network ls -q --filter "label=com.docker.compose.project=$P" | xargs -r docker network rm >/dev/null 2>&1
}
trap cleanup EXIT

rm -rf "$D"; mkdir -p "$D/dumps" "$D/data-worker" "$D/data-api" "$D/hold" "$D/nginx" "$D/state"
chmod 700 "$D" "$D/hold" "$D/state"
echo 0 > "$D/data-worker/last"; echo 0 > "$D/data-api/last"
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -subj /CN=e2-loss \
  -keyout "$D/key.pem" -out "$D/cert.pem" -days 2 >/dev/null 2>&1

# Escritor: numera líneas continuas; el contador vive en un volumen para seguir la numeración tras recrear.
# Orden echo → contador: un corte deja como mucho una línea repetida, nunca un hueco.
# En el YAML de compose el dólar se escapa con $$.
W=$(cat <<'SH' | sed 's/\$/$$/g'
trap 'exit 0' TERM INT
while true; do
  i=$(cat /data/last); i=$((i + 1))
  echo "L $i"
  echo $i > /data/last
  sleep 0.01
done
SH
)
JSON_W=$(printf '%s' "$W" | python3 -c 'import json,sys;print(json.dumps(sys.stdin.read()))')
cat > "$D/compose.yaml" <<YAML
services:
  development-security-worker:
    image: $IMG
    labels: { com.desarrolloseguro.ephemeral: E2 }
    volumes: ["$D/data-worker:/data"]
    command: ["sh", "-c", $JSON_W]
  development-security-api:
    image: $IMG
    labels: { com.desarrolloseguro.ephemeral: E2 }
    volumes: ["$D/data-api:/data"]
    command: ["sh", "-c", $JSON_W]
YAML

docker compose -p "$P" -f "$D/compose.yaml" up -d >/dev/null 2>&1 || { echo "up fallo"; exit 2; }
sleep 3

# Puerta de la prueba: guarda el log crudo de los dos servicios en cada invocación.
cat > "$D/gate.sh" <<GATE
#!/usr/bin/env bash
n=\$(ls "$D/dumps" | wc -l)
docker compose -p "$P" -f "$D/compose.yaml" logs --no-color --timestamps development-security-worker development-security-api > "$D/dumps/gate-\$(printf %04d "\$n").txt" 2>&1
echo "gate n=\$n" >> "$D/gate.calls"
GATE
chmod +x "$D/gate.sh"

if [ "$MODE" = new ]; then
  CYC="$REPO/scripts/log-dump/recreate-cycle.sh"
else
  SRC="$D/old/scripts/log-dump"; mkdir -p "$SRC"
  for f in recreate-cycle.sh common.sh check-retention.sh; do
    git -C "$REPO" show "6e675a29:scripts/log-dump/$f" > "$SRC/$f"
  done
  CYC="$SRC/recreate-cycle.sh"
fi

export DS_LOG_DUMP_DOCKER_LOG_DIR=/var/lib/docker/containers DS_LOG_DUMP_STATE_DIR="$D/state"
export DS_LOG_DUMP_PROJECT="$P" DS_LOG_DUMP_NOW="$(date -u +%s)" DS_LOG_NGINX_ERROR_DIR="$D/nginx" DS_LOG_JSON_FAIL_BYTES=52428800
export DS_LOG_RECREATE_COMPOSE_FILE="$D/compose.yaml"
export DS_LOG_RECREATE_SERVICES="development-security-worker development-security-api"
export DS_LOG_RECREATE_NGINX_SERVICE=development-security-web DS_LOG_RECREATE_GATE="$D/gate.sh"
export DS_LOG_RECREATE_HEALTH_TIMEOUT_S=120 DS_LOG_RECREATE_STABLE_S=2 DS_LOG_RECREATE_WINDOW_UTC_HOURS=0-24
export DS_LOG_HOLD_DIR="$D/hold" DS_LOG_DUMP_CERT_FILE="$D/cert.pem"
echo "== ciclo ($MODE)"
bash "$CYC" full; echo "cycle_rc=$?"
sleep 3
docker compose -p "$P" -f "$D/compose.yaml" stop >/dev/null 2>&1
docker compose -p "$P" -f "$D/compose.yaml" logs --no-color --timestamps \
  development-security-worker development-security-api > "$D/dumps/live-final.txt" 2>&1

total_holes=0
for svc in development-security-worker development-security-api; do
  cat "$D"/dumps/*.txt | grep -E "^$svc" | grep -oE 'L [0-9]+$' | sort -u > "$D/seen-$svc.txt"
  n=$(wc -l < "$D/seen-$svc.txt")
  echo "servicio=$svc lineas_distintas=$n"
  [ "$n" -gt 0 ] || { echo "SIN_DATOS: $svc no dejó líneas"; exit 2; }
  max=$(awk '{print $2}' "$D/seen-$svc.txt" | sort -n | tail -1)
  awk -v max="$max" '{ n[$2]=1 } END { miss=0; for (i=1;i<=max;i++) if (!(i in n)) { miss++; if (miss<=5) print "  hueco=" i } }' "$D/seen-$svc.txt"
  holes=$(awk -v max="$max" '{ n[$2]=1 } END { miss=0; for (i=1;i<=max;i++) if (!(i in n)) miss++; print miss }' "$D/seen-$svc.txt")
  echo "servicio=$svc maximo=$max huecos=$holes"
  total_holes=$((total_holes + holes))
done
echo "TOTAL_HUECOS=$total_holes"
echo "gate_calls=$(wc -l < "$D/gate.calls" 2>/dev/null || echo 0)"
[ "$total_holes" -eq 0 ]
