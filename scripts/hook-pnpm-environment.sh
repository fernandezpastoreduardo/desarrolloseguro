# Entorno de pnpm para los hooks de Git. Se carga con `. scripts/hook-pnpm-environment.sh`.
#
# Por defecto pnpm 12 instala dependencias antes de ejecutar un script si el estado de
# node_modules no coincide con el lockfile (verifyDepsBeforeRun=install). En un worktree
# de agente esa instalación escribe a través de enlaces hacia el checkout principal.
# Con `error`, el hook falla y pnpm indica `Run "pnpm install"`; la instalación la hace
# el desarrollador a mano. Solo afecta a los hooks: CI y el uso manual conservan el valor
# por defecto. npm_config_* no sirve aquí: pnpm 12 lo ignora.
PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=error
export PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN
