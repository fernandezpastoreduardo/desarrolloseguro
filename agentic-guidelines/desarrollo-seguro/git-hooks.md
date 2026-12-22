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
   - **raíz fija y compartida.** Las plazas son directorios `<raíz>/slot-<n>` creados con `mkdir`. La raíz NO depende de `TMPDIR`: todos los worktrees y agentes de la máquina comparten el mismo semáforo aunque cada proceso tenga su propio `TMPDIR`. Por defecto la raíz es `~/Library/Caches/ds-heavy-gate` en macOS (`darwin`) y `${XDG_CACHE_HOME:-~/.cache}/ds-heavy-gate` en el resto de plataformas; el directorio de usuario sale de `os.homedir()`. `DS_HEAVY_GATE_DIR`, si está definido y no vacío, sustituye a la raíz por defecto (uso explícito, p. ej. pruebas). La raíz antigua `${TMPDIR:-/tmp}/ds-heavy-gate` queda abandonada: no se migra ni se lee, porque sus plazas caducan solas (proceso muerto o más de 6 horas) y no hace falta copiarlas;
   - por defecto 3 plazas, configurables con `DS_HEAVY_GATE_SLOTS` (entero positivo, si no es válido el hook falla);
   - espera con backoff y mensaje `esperando plaza de suite pesada (n/N)`; tiempo máximo `DS_HEAVY_GATE_TIMEOUT_MS` (por defecto 45 min), tras el cual falla sin ejecutar la suite;
   - la plaza se libera en cualquier salida (fin, error o señal); las plazas de procesos muertos o de más de 6 horas se recuperan;
   - una plaza ajena que desaparece mientras se evalúa (otro proceso la libera entre el `mkdir` con `EEXIST` y la comprobación de obsolescencia) no es obsoleta ni provoca error: se considera libre y la adquisición la reintenta en la siguiente vuelta;
   - `DS_HEAVY_GATE_DISABLED=1` es la única forma de saltarlo, y debe ser explícita;
   - un agente no debe lanzar suites pesadas fuera del semáforo (por ejemplo, `vitest` o `pnpm test` directos en paralelo con otros agentes sin `heavy-gate`) cuando otros agentes puedan estar activos.

7. **Los hooks no instalan dependencias.** Ningún hook (pre-commit, pre-push ni los procesos que lanzan) puede provocar una instalación de pnpm (`verifyDepsBeforeRun` en modo `install`, salida «Packages: +N -N», `--verify-deps-before-run-install`). Por defecto pnpm 12 instala si el estado de `node_modules` no coincide con el lockfile, y en worktrees de agentes esa instalación escribe a través de enlaces hacia el checkout principal.
8. **Entorno de los hooks.** `scripts/hook-pnpm-environment.sh` fija `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=error`. Lo cargan `.husky/pre-commit` y `.husky/pre-push` antes de cualquier `pnpm`, y se hereda a los procesos hijos (`scripts/run-pre-commit-quality.mjs`, `scripts/heavy-gate.mjs`). La variable `npm_config_*` no sirve: pnpm 12 la ignora.
9. **Estado desalineado = fallo, no instalación.** Si `node_modules` no coincide con el lockfile o falta, el hook falla con código distinto de cero, pnpm indica `Run "pnpm install"` y el desarrollador lo ejecuta manualmente en su checkout. El hook nunca instala ni reescribe paquetes en `node_modules`.
10. **Alcance del ajuste.** El modo `error` solo rige en los hooks. CI, los scripts manuales y el uso directo de `pnpm` conservan el comportamiento por defecto; no se cambia `pnpm-workspace.yaml` ni el lockfile.
11. **Un hook que intenta instalar se detiene al primer intento.** No se reintenta ni se fuerza con `--no-verify`.

## Criterios de aceptación del semáforo

Estos criterios se comprueban en `scripts/heavy-gate.spec.mjs`, que forma parte de `scripts/ci-preflight.sh`:

- H1. Sin `DS_HEAVY_GATE_DIR`, la raíz es `<home>/Library/Caches/ds-heavy-gate` en macOS y `${XDG_CACHE_HOME:-<home>/.cache}/ds-heavy-gate` en otras plataformas; `TMPDIR` no cambia la raíz.
- H2. `DS_HEAVY_GATE_DIR` sustituye la raíz por defecto; un valor vacío equivale a no definirlo.
- H3. Dos procesos `scripts/heavy-gate.mjs` con `TMPDIR` distintos y la misma raíz compartida (mismo `HOME`/`XDG_CACHE_HOME` o mismo `DS_HEAVY_GATE_DIR`) comparten plazas: con `DS_HEAVY_GATE_SLOTS=1`, el segundo espera y muestra `esperando plaza de suite pesada`, y se ejecuta al liberarse la primera.

## Criterios de aceptación de los hooks

1. `scripts/pre-commit-scope.spec.mjs`, `scripts/heavy-gate.spec.mjs`, `scripts/hook-pnpm-environment.spec.mjs` y `scripts/test-pre-push-hook.mjs` pasan y forman parte de `scripts/ci-preflight.sh`.
2. Un commit real dispara el hook con el alcance esperado.
3. (Ver H1–H3.) Con `DS_HEAVY_GATE_SLOTS=1`, dos ejecuciones simultáneas de `scripts/heavy-gate.mjs` se serializan y la segunda muestra el mensaje de espera; con el tiempo máximo agotado falla sin ejecutar el comando.
4. `scripts/hook-pnpm-environment.spec.mjs` demuestra que: (a) tras cargar el entorno de los hooks, `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN` vale `error`; (b) ambos hooks lo cargan antes de su primer `pnpm`; (c) con un manifiesto que declara dependencias no instaladas, `pnpm run` con ese entorno sale con código distinto de cero, muestra el aviso de `pnpm install` y no crea ni modifica `node_modules`; La ruta sana (node_modules sincronizado) se comprueba con el hook real en el worktree, porque el test offline no puede construir ese estado.
