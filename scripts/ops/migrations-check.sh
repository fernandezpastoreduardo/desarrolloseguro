#!/usr/bin/env bash
# Comprobación de migraciones del repo: el mismo comando que `pnpm run migrations:check` (package.json).
# Es ESTÁTICA: compara el registro de apps/desarrollo-seguro/persistence/src/run-migrations.ts con los .sql de
# apps/desarrollo-seguro/persistence/migrations. No consulta la BD viva: el servicio development-security-migrate
# aplica las migraciones en cada despliegue (scripts/deploy-development-security-analysis.sh).
# Uso: DS_OPS_MIGRATION_CHECK_CMD=<ruta a este script> (lo exige db-log-window.sh).
# Códigos: los de scripts/check-migration-registry.mjs (0 correcto, 1 registro con fallos).
set -euo pipefail
HERE=$(cd -P "$(dirname "$0")" && pwd -P)
ROOT=$(cd -P "$HERE/../.." && pwd -P)
cd "$ROOT"
exec node scripts/check-migration-registry.mjs
