# Hooks de Git

## Objetivo

Que Git ejecute realmente las comprobaciones locales sin repetir trabajo: pre-commit acotado a lo afectado y pre-push con el gate completo.

## Reglas

1. `pnpm install` ejecuta el script `prepare` (`git config core.hooksPath .husky || true`); sin Git (por ejemplo en Docker) no falla. Sin dependencias nuevas.
2. **pre-commit** (`scripts/run-pre-commit-quality.mjs`) elige el alcance con `scripts/pre-commit-scope.mjs` a partir de los ficheros en el índice:
   - solo documentación (`doc/`, `agentic-guidelines/`, `*.md`): no ejecuta nada de paquetes;
   - solo ficheros de `apps/desarrollo-seguro/<paquete>/` (más documentación): ejecuta lint, typecheck, test y build de esos paquetes y de los que dependen de ellos (`--filter "...{./apps/desarrollo-seguro/<paquete>}"`);
   - cualquier otro fichero (scripts, Dockerfile, lockfile, workflows, hooks): `pnpm quality:check` completo.
3. **pre-push** ejecuta `pnpm migrations:check` y `pnpm quality:check` completo una vez por push; un push que solo borra referencias omite `quality:check`.
4. Ninguna prueba se pierde: lo que el pre-commit acota se ejecuta completo en el pre-push y en CI.
5. Limitación conocida: los hooks prueban el árbol de trabajo, no solo lo indexado.

## Criterios de aceptación

1. `scripts/pre-commit-scope.spec.mjs` y `scripts/test-pre-push-hook.mjs` pasan y forman parte de `scripts/ci-preflight.sh`.
2. Un commit real dispara el hook con el alcance esperado.
