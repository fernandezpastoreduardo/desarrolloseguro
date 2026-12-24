#!/usr/bin/env bash
set -euo pipefail

readonly PROJECT_NAME="desarrollo-seguro"
readonly COMPOSE_FILE="compose.production.yaml"
readonly RELEASE_REVISION_ARGUMENT="${1:-${DEVELOPMENT_SECURITY_RELEASE_REVISION:-}}"
readonly RELEASE_DIRECTORY_NAME="${PWD##*/}"
RELEASE_REVISION="$RELEASE_REVISION_ARGUMENT"

if [[ -z "$RELEASE_REVISION" && "$RELEASE_DIRECTORY_NAME" =~ ^gha-([a-f0-9]{40})\.[A-Za-z0-9]{6}$ ]]; then
  RELEASE_REVISION="${BASH_REMATCH[1]}"
fi

if [[ ! "$RELEASE_REVISION" =~ ^[a-f0-9]{40,64}$ ]]; then
  printf 'development_security_release_revision_required\n' >&2
  exit 2
fi

# Red o CIDR de host permitido para la auditoría (agentic-guidelines/desarrollo-seguro/
# configuracion-por-variables-de-entorno.md). Sin valor por defecto: se exige antes de cualquier efecto.
if [[ -z "${AUDIT_ALLOWED_NETWORKS:-}" ]]; then
  printf 'development_security_config_missing=AUDIT_ALLOWED_NETWORKS\n' >&2
  exit 2
fi

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  printf 'development_security_deploy_requires_root\n' >&2
  exit 2
fi

scripts/create-development-security-egress-network.sh verify
scripts/configure-development-security-egress-firewall.sh verify

# Volcado persistente de logs (persistent-logs-dump.md §3.3 y §8; decisión D5). Orden fijo M6 → M5 → M7.
# Fail-closed: cualquier fallo detiene el despliegue antes de tocar /opt o docker, y no se borra nada si M6 no verifica.
# Sin valores por defecto: cada ruta y la imagen de la API deben venir del entorno del host.
for log_dump_variable in DS_LOG_DUMP_DIR DS_LOG_DUMP_STATE_DIR DS_LOG_DUMP_SPOOL_DIR DS_LOG_DUMP_CERT_FILE \
  DS_LOG_DUMP_COMPOSE_FILE DS_LOG_DUMP_API_IMAGE DS_LOG_DUMP_ENTRY DS_LOG_DUMP_DOCKER_LOG_DIR \
  DS_LOG_NGINX_ERROR_DIR DS_LOG_RECREATE_SERVICES DS_LOG_RECREATE_NGINX_SERVICE \
  DS_LOG_RECREATE_HEALTH_TIMEOUT_S DS_LOG_RECREATE_STABLE_S DS_LOG_RECREATE_WINDOW_UTC_HOURS DS_LOG_HOLD_DIR \
  DS_LOG_DUMP_SPOOL_UID DS_LOG_JSON_FAIL_BYTES DS_LOG_JSON_MAX_BYTES DS_LOG_JSON_ALERT_PCT \
  DS_LOG_JSON_BUDGET_BYTES_PER_HOUR; do
  if [[ -z "${!log_dump_variable:-}" ]]; then
    printf 'development_security_log_dump_config_missing=%s\n' "$log_dump_variable" >&2
    exit 2
  fi
done
for log_dump_stage in verify dump rotate; do
  if ! bash "scripts/log-dump/$log_dump_stage.sh"; then
    printf 'development_security_log_dump_failed=%s\n' "$log_dump_stage" >&2
    exit 3
  fi
done

# Retención de 30 días (dictamen 29, E.3; persistent-logs-dump.md §20). Proyecto y compose de la recreación.
export DS_LOG_DUMP_PROJECT="$PROJECT_NAME"
export DS_LOG_RECREATE_COMPOSE_FILE="$PWD/$COMPOSE_FILE"
export DS_LOG_RECREATE_GATE="$PWD/scripts/log-dump/verify-dump.sh"
# Carpeta del error_log de nginx (volumen del servicio web). Root 0750: contiene registros con IP de cliente.
install -d -o root -g root -m 0750 "$DS_LOG_NGINX_ERROR_DIR"

export DEVELOPMENT_SECURITY_RUNTIME_IMAGE="desarrolloseguro-runtime:local"
export DEVELOPMENT_SECURITY_WORKER_IMAGE="desarrolloseguro-worker:local"
export DEVELOPMENT_SECURITY_WEB_IMAGE="desarrolloseguro-web:local"
export DEVELOPMENT_SECURITY_DATABASE_IMAGE="desarrolloseguro-postgres:local"
export DEVELOPMENT_SECURITY_SECRETS_DIR="/opt/desarrollo-seguro/secrets"
# The normal deploy starts only the fixed backend-inventory reader. Keep the
# full private-audit profile off; the processor auditor gets its own enable flag.
export COMPOSE_PROFILES=""
export DEVELOPMENT_SECURITY_AUDIT_ENABLED="false"
export DEVELOPMENT_SECURITY_RELEASE_REVISION="$RELEASE_REVISION"
export DEVELOPMENT_SECURITY_PROCESSOR_TRANSPARENCY_ENABLED="true"
readonly PROCESSOR_AUDIT_SECRETS_DIR="/opt/desarrollo-seguro/audit-secrets"
for audit_key in audit_jwt_private.pem release_attestation_public.pem; do
  if [[ ! -f "$DEVELOPMENT_SECURITY_SECRETS_DIR/$audit_key" || -L "$DEVELOPMENT_SECURITY_SECRETS_DIR/$audit_key" ]]; then
    printf 'development_security_processor_audit_credential_missing\n' >&2
    exit 2
  fi
done
install -d -o root -g root -m 0700 "$PROCESSOR_AUDIT_SECRETS_DIR"
install -o root -g root -m 0400 \
  "$DEVELOPMENT_SECURITY_SECRETS_DIR/audit_jwt_private.pem" \
  "$PROCESSOR_AUDIT_SECRETS_DIR/audit_jwt_private.pem"
install -o root -g root -m 0400 \
  "$DEVELOPMENT_SECURITY_SECRETS_DIR/release_attestation_public.pem" \
  "$PROCESSOR_AUDIT_SECRETS_DIR/release_attestation_public.pem"
export DEVELOPMENT_SECURITY_AUDIT_SECRETS_DIR="$PROCESSOR_AUDIT_SECRETS_DIR"
export AUDIT_ALLOWED_NETWORKS

# Riesgo RO §21 (4): plan de retención ANTES de cualquier efecto. Si la base de datos tiene líneas viejas (corte que
# no puede hacerse sin reiniciarla), el despliegue se detiene aquí con código 4 y no deja nada a medias.
bash scripts/log-dump/recreate-cycle.sh plan || {
  printf 'development_security_log_retention_blocked\n' >&2
  exit 4
}

install -d -o root -g root -m 0700 "$DEVELOPMENT_SECURITY_SECRETS_DIR"
readonly BADGE_ISSUER_SECRET="$DEVELOPMENT_SECURITY_SECRETS_DIR/development_security_badge_issuer_token"
if [[ ! -s "$BADGE_ISSUER_SECRET" ]]; then
  readonly BADGE_ISSUER_SECRET_TEMP="$BADGE_ISSUER_SECRET.tmp"
  umask 077
  openssl rand -hex 32 > "$BADGE_ISSUER_SECRET_TEMP"
  chmod 0400 "$BADGE_ISSUER_SECRET_TEMP"
  mv "$BADGE_ISSUER_SECRET_TEMP" "$BADGE_ISSUER_SECRET"
fi

docker compose --project-name "$PROJECT_NAME" --file "$COMPOSE_FILE" config --quiet
docker build --tag desarrolloseguro-executor:local --target development-security-executor .
docker build --tag desarrolloseguro-egress-broker:local --target development-security-egress-broker .
docker build --tag desarrolloseguro-privacy-browser:local --target development-security-privacy-browser .
docker build --tag desarrolloseguro-privacy-egress:local --target development-security-privacy-egress .
docker compose --project-name "$PROJECT_NAME" --file "$COMPOSE_FILE" \
  build development-security-api development-security-runtime-coordinator development-security-worker development-security-web
# Apply the DS schema with its dedicated migrator against the existing DS database.
docker compose --project-name "$PROJECT_NAME" --file "$COMPOSE_FILE" \
  run --rm --no-deps development-security-migrate
# E-2 (revisión dotese-sec): el volcado de arriba es único y anterior a la construcción. Justo antes de los `up` que
# pueden sustituir contenedores, los servicios controlados se paran, se vuelcan y se copian sus holds (pre-replace.sh).
# Sin esto, un `up` que recrea un contenedor borra sus logs sin volcar. La base de datos no está en la lista.
bash scripts/log-dump/pre-replace.sh \
  development-security-runtime-coordinator development-security-processor-auditor development-security-worker \
  development-security-api development-security-retention-scheduler development-security-certification-scheduler \
  development-security-web
docker compose --project-name "$PROJECT_NAME" --file "$COMPOSE_FILE" \
  up --detach --no-deps --wait development-security-runtime-coordinator
# The worker uses --no-deps below, so start and verify its isolated inventory
# auditor explicitly before replacing the worker that consumes its socket.
docker compose --project-name "$PROJECT_NAME" --file "$COMPOSE_FILE" \
  up --detach --no-deps --wait development-security-processor-auditor
# Riesgo RO §21 (1): el filtro de error_log crea el FIFO y debe estar sano ANTES de web. Sin FIFO, nginx crearía un
# fichero normal y escribiría IP sin filtrar. --wait espera al healthcheck del filtro (FIFO y proceso node).
docker compose --project-name "$PROJECT_NAME" --file "$COMPOSE_FILE" \
  up --detach --no-deps --wait development-security-error-filter
docker compose --project-name "$PROJECT_NAME" --file "$COMPOSE_FILE" \
  up --detach --no-deps --wait \
  development-security-api development-security-worker \
  development-security-retention-scheduler \
  development-security-certification-scheduler development-security-web

docker compose --project-name "$PROJECT_NAME" --file "$COMPOSE_FILE" \
  ps development-security-api development-security-runtime-coordinator \
  development-security-worker development-security-retention-scheduler \
  development-security-certification-scheduler development-security-web

# Scheduler logs are bounded JSONL categories only; keep their first-cycle
# evidence visible to the deploy log without exposing database or target data.
docker compose --project-name "$PROJECT_NAME" --file "$COMPOSE_FILE" \
  logs --no-color --tail=20 \
  development-security-retention-scheduler \
  development-security-certification-scheduler

# A controlled restart proves both loops recover without touching the database,
# API, worker, web or any other application on the VPS.
docker compose --project-name "$PROJECT_NAME" --file "$COMPOSE_FILE" \
  restart --no-deps \
  development-security-retention-scheduler \
  development-security-certification-scheduler
docker compose --project-name "$PROJECT_NAME" --file "$COMPOSE_FILE" \
  up --detach --no-deps --wait \
  development-security-retention-scheduler \
  development-security-certification-scheduler
docker compose --project-name "$PROJECT_NAME" --file "$COMPOSE_FILE" \
  logs --no-color --tail=20 \
  development-security-retention-scheduler \
  development-security-certification-scheduler

# Retención de 30 días al final del despliegue (dictamen 29, E.3; persistent-logs-dump.md §20).
# Primer despliegue: los contenedores con líneas de más de 30 días (o sin fecha) se vuelcan y se recrean aquí, en orden
# de dependencias. Eso puede interrumpir el servicio afectado (p. ej. la base de datos) durante segundos o minutos.
# No hay bloqueo irresoluble: la puerta de volcado es fail-closed y recrear elimina esas líneas. Si algo falla, el
# despliegue se detiene con código 4 y queda constancia.
bash scripts/log-dump/recreate-cycle.sh over-age || {
  printf 'development_security_log_retention_failed\n' >&2
  exit 4
}
bash scripts/log-dump/check-retention.sh || {
  printf 'development_security_log_retention_check_failed\n' >&2
  exit 4
}
