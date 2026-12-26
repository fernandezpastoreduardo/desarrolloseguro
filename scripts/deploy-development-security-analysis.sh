#!/usr/bin/env bash
set -euo pipefail

# Los contenedores escriben en journald (ops-compose-log-limits.md): el despliegue no hereda otro driver del entorno.
export DEVELOPMENT_SECURITY_LOG_DRIVER=journald

readonly PROJECT_NAME="desarrollo-seguro"
readonly COMPOSE_FILE="compose.production.yaml"
# Override de logs de la BD: solo se carga cuando el guardia de abajo lo indica (contenedor ya rotado en la ventana).
readonly DB_LOG_OVERRIDE_FILE="docker/log-rotation/compose.db-logging.yaml"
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

# >>> clave de la evidencia visual
# Antes de podar o construir nada (agentic-guidelines/desarrollo-seguro/public-audit-v2-visual-evidence.md §3). El
# fichero debe existir, aunque esté vacío (evidencia apagada), ser de root y no ser legible por nadie más.
readonly EVIDENCE_KEY_FILE="/opt/desarrollo-seguro/secrets/development_security_evidence_capture_key"
evidence_key_state=""
if [[ -f "$EVIDENCE_KEY_FILE" && ! -L "$EVIDENCE_KEY_FILE" ]]; then
  evidence_key_state="$(stat -c '%u:%g:%a' "$EVIDENCE_KEY_FILE")"
fi
if [[ "$evidence_key_state" != "0:0:400" && "$evidence_key_state" != "0:0:600" ]]; then
  printf 'development_security_evidence_capture_key_invalid\n' >&2
  printf 'Falta el secreto o no es de root con 0400 o 0600. Créalo como root (vacío deja la evidencia visual apagada):\n' >&2
  printf '  umask 077; openssl rand -base64 32 > %s\n' "$EVIDENCE_KEY_FILE" >&2
  exit 2
fi
# <<< clave de la evidencia visual

# Retención al inicio, antes de cualquier build o efecto de Compose (spec:
# agentic-guidelines/desarrollo-seguro/release-and-image-retention.md). Si tras la poda
# queda menos del 10 % libre (código 3) el deploy aborta sin tocar contenedores. Otros
# fallos de poda se avisan y no detienen un despliegue sano.
retention_rc=0
bash scripts/development-security-retention.sh --mode apply --releases-root /opt/desarrollo-seguro/releases --current "$PWD" || retention_rc=$?
if (( retention_rc == 3 )); then
  printf 'development_security_disk_threshold_failed_deploy_aborted\n' >&2
  exit 3
fi
if (( retention_rc != 0 )); then
  printf 'development_security_retention_failed_continuing rc=%s\n' "$retention_rc"
fi

scripts/create-development-security-egress-network.sh verify
scripts/configure-development-security-egress-firewall.sh verify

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

install -d -o root -g root -m 0700 "$DEVELOPMENT_SECURITY_SECRETS_DIR"
readonly BADGE_ISSUER_SECRET="$DEVELOPMENT_SECURITY_SECRETS_DIR/development_security_badge_issuer_token"
if [[ ! -s "$BADGE_ISSUER_SECRET" ]]; then
  readonly BADGE_ISSUER_SECRET_TEMP="$BADGE_ISSUER_SECRET.tmp"
  umask 077
  openssl rand -hex 32 > "$BADGE_ISSUER_SECRET_TEMP"
  chmod 0400 "$BADGE_ISSUER_SECRET_TEMP"
  mv "$BADGE_ISSUER_SECRET_TEMP" "$BADGE_ISSUER_SECRET"
fi

# --- db-gate:begin
# Guardia de la BD antes de cualquier `up` (agentic-guidelines/desarrollo-seguro/ops-log-rotation-window.md).
# Va después de exportar el entorno: el hash de configuración depende de la interpolación. Si el compose cambiaría
# la BD en marcha, aborta sin levantar nada. El override de logs solo se añade si el contenedor ya lo tiene.
DB_LOG_ARGS=()
db_guard_rc=0
db_guard_line=$(DS_OPS_PROJECT="$PROJECT_NAME" DS_OPS_COMPOSE_FILE="$COMPOSE_FILE" \
  DS_OPS_LOG_OVERRIDE_FILE="$DB_LOG_OVERRIDE_FILE" DS_OPS_DB_SERVICE=development-security-database \
  bash scripts/ops/db-recreate-guard.sh) || db_guard_rc=$?
printf '%s\n' "$db_guard_line"
# Las órdenes de este despliegue son todas --no-deps y ninguna nombra la BD: una BD con configuración distinta
# (p. ej. creada con un compose antiguo) no la recrea este despliegue, así que el drift no lo bloquea aquí.
# Si una orden llegara a levantar la BD, poner DEPLOY_TARGETS_DB=1: entonces el drift aborta antes de cualquier up.
readonly DEPLOY_TARGETS_DB=0
if (( db_guard_rc == 1 )) && (( DEPLOY_TARGETS_DB == 0 )); then
  printf 'db_guard_drift_not_targeted deploy_continues\n'
elif (( db_guard_rc != 0 )); then
  printf 'development_security_db_guard_failed_deploy_aborted rc=%s\n' "$db_guard_rc" >&2
  exit 4
fi
case "$db_guard_line" in
  *"mode=log-override"*) DB_LOG_ARGS=(--file "$DB_LOG_OVERRIDE_FILE") ;;
  *"mode=base"*) ;;
  *) printf 'development_security_db_guard_output_unexpected\n' >&2; exit 4 ;;
esac
# --- db-gate:end

docker compose --project-name "$PROJECT_NAME" --file "$COMPOSE_FILE" ${DB_LOG_ARGS[@]+"${DB_LOG_ARGS[@]}"} config --quiet
# Espacio libre antes de construir (menos de 10 GB: el despliegue aborta sin construir ni levantar nada).
bash scripts/ops/disk-free-guard.sh "$(docker info --format '{{.DockerRootDir}}')" \
  || { printf 'development_security_disk_guard_failed_deploy_aborted\n' >&2; exit 3; }
docker build --tag desarrolloseguro-executor:local --target development-security-executor .
docker build --tag desarrolloseguro-egress-broker:local --target development-security-egress-broker .
docker build --tag desarrolloseguro-privacy-browser:local --target development-security-privacy-browser .
docker build --tag desarrolloseguro-privacy-egress:local --target development-security-privacy-egress .
# --- journald-gate:begin
# Antes de migrar o recrear nada: que Docker pueda arrancar un contenedor con el driver journald (la lista de plugins no
# basta, lo incluye aunque el host no tenga journald).
docker run --rm --pull never --network none --log-driver journald --user 1000:1000 --cap-drop ALL --read-only \
  --entrypoint /bin/sh desarrolloseguro-egress-broker:local -c : \
  || { printf 'development_security_journald_unavailable_deploy_aborted\n' >&2; exit 3; }
# --- journald-gate:end
docker compose --project-name "$PROJECT_NAME" --file "$COMPOSE_FILE" ${DB_LOG_ARGS[@]+"${DB_LOG_ARGS[@]}"} \
  build development-security-api development-security-runtime-coordinator development-security-worker development-security-web
# Apply the DS schema with its dedicated migrator against the existing DS database.
docker compose --project-name "$PROJECT_NAME" --file "$COMPOSE_FILE" ${DB_LOG_ARGS[@]+"${DB_LOG_ARGS[@]}"} \
  run --rm --no-deps development-security-migrate
docker compose --project-name "$PROJECT_NAME" --file "$COMPOSE_FILE" ${DB_LOG_ARGS[@]+"${DB_LOG_ARGS[@]}"} \
  up --detach --no-deps --wait development-security-runtime-coordinator
# The worker uses --no-deps below, so start and verify its isolated inventory
# auditor explicitly before replacing the worker that consumes its socket.
docker compose --project-name "$PROJECT_NAME" --file "$COMPOSE_FILE" ${DB_LOG_ARGS[@]+"${DB_LOG_ARGS[@]}"} \
  up --detach --no-deps --wait development-security-processor-auditor
docker compose --project-name "$PROJECT_NAME" --file "$COMPOSE_FILE" ${DB_LOG_ARGS[@]+"${DB_LOG_ARGS[@]}"} \
  up --detach --no-deps --wait \
  development-security-api development-security-worker \
  development-security-retention-scheduler \
  development-security-certification-scheduler development-security-web

docker compose --project-name "$PROJECT_NAME" --file "$COMPOSE_FILE" ${DB_LOG_ARGS[@]+"${DB_LOG_ARGS[@]}"} \
  ps development-security-api development-security-runtime-coordinator \
  development-security-worker development-security-retention-scheduler \
  development-security-certification-scheduler development-security-web

# Scheduler logs are bounded JSONL categories only; keep their first-cycle
# evidence visible to the deploy log without exposing database or target data.
docker compose --project-name "$PROJECT_NAME" --file "$COMPOSE_FILE" ${DB_LOG_ARGS[@]+"${DB_LOG_ARGS[@]}"} \
  logs --no-color --tail=20 \
  development-security-retention-scheduler \
  development-security-certification-scheduler

# A controlled restart proves both loops recover without touching the database,
# API, worker, web or any other application on the VPS.
docker compose --project-name "$PROJECT_NAME" --file "$COMPOSE_FILE" ${DB_LOG_ARGS[@]+"${DB_LOG_ARGS[@]}"} \
  restart --no-deps \
  development-security-retention-scheduler \
  development-security-certification-scheduler
docker compose --project-name "$PROJECT_NAME" --file "$COMPOSE_FILE" ${DB_LOG_ARGS[@]+"${DB_LOG_ARGS[@]}"} \
  up --detach --no-deps --wait \
  development-security-retention-scheduler \
  development-security-certification-scheduler
docker compose --project-name "$PROJECT_NAME" --file "$COMPOSE_FILE" ${DB_LOG_ARGS[@]+"${DB_LOG_ARGS[@]}"} \
  logs --no-color --tail=20 \
  development-security-retention-scheduler \
  development-security-certification-scheduler
