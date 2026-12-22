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
6. **Semáforo de suites pesadas.** La parte pesada de los hooks (typecheck, test, build y `quality:check`) se ejecuta dentro de una plaza de `scripts/heavy-gate.mjs`, que limita la concurrencia entre worktrees y agentes de la máquina:
   - plazas como directorios `${TMPDIR:-/tmp}/ds-heavy-gate/slot-<n>` creados con `mkdir`; por defecto 3, configurables con `DS_HEAVY_GATE_SLOTS` (entero positivo, si no es válido el hook falla);
   - espera con backoff y mensaje `esperando plaza de suite pesada (n/N)`; tiempo máximo `DS_HEAVY_GATE_TIMEOUT_MS` (por defecto 45 min), tras el cual falla sin ejecutar la suite;
   - la plaza se libera en cualquier salida (fin, error o señal); las plazas de procesos muertos o de más de 6 horas se recuperan;
   - `DS_HEAVY_GATE_DISABLED=1` es la única forma de saltarlo, y debe ser explícita;
   - un agente no debe lanzar suites pesadas fuera del semáforo (por ejemplo, `vitest` o `pnpm test` directos en paralelo con otros agentes sin `heavy-gate`) cuando otros agentes puedan estar activos.

## Criterios de aceptación

1. `scripts/pre-commit-scope.spec.mjs`, `scripts/heavy-gate.spec.mjs` y `scripts/test-pre-push-hook.mjs` pasan y forman parte de `scripts/ci-preflight.sh`.
2. Un commit real dispara el hook con el alcance esperado.
3. Con `DS_HEAVY_GATE_SLOTS=1`, dos ejecuciones simultáneas de `scripts/heavy-gate.mjs` se serializan y la segunda muestra el mensaje de espera; con el tiempo máximo agotado falla sin ejecutar el comando.
