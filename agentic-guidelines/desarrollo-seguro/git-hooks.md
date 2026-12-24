# Hooks de Git

## Objetivo

Que Git ejecute realmente las comprobaciones locales sin repetir trabajo: pre-commit acotado a lo afectado y pre-push con el gate completo.

## Reglas

1. `pnpm install` ejecuta el script `prepare` (`git config core.hooksPath .husky || true`); sin Git (por ejemplo en Docker) no falla. Sin dependencias nuevas.
2. **pre-commit** (`scripts/run-pre-commit-quality.mjs`) elige el alcance con `scripts/pre-commit-scope.mjs` a partir de los ficheros en el índice, listados con `git diff --cached --name-only -z --no-renames` (`stagedFiles` en `scripts/gate-stamp-git.mjs`). Sin detección de renombrados, un `git mv` de código de un paquete a `doc/` cuenta como borrado en el paquete y alta en `doc/`, así que el gate del paquete se ejecuta igual que en el pre-push:
   - solo documentación (`doc/`, `agentic-guidelines/`, `*.md`): no ejecuta nada de paquetes;
   - solo ficheros de `apps/desarrollo-seguro/<paquete>/` (más documentación): ejecuta lint, typecheck, test y build de esos paquetes y de los que dependen de ellos (`--filter "...{./apps/desarrollo-seguro/<paquete>}"`);
   - cualquier otro fichero (scripts, Dockerfile, lockfile, workflows, hooks): `pnpm quality:check` completo.
3. **pre-push** ejecuta siempre `pnpm migrations:check`. Ejecuta `pnpm quality:check` completo salvo que cada ref que se empuja tenga un sello de gate válido (ver «Sello de gate»); un push que solo borra referencias omite `quality:check`.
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

## Sello de gate: el pre-push no repite el gate completo

Objetivo: que un push no vuelva a ejecutar `pnpm quality:check` cuando el árbol que se empuja ya pasó ese mismo gate completo en el pre-commit. El control no se reduce: el sello solo vale para el árbol exacto y para la misma huella de gate, y en cualquier otro caso el pre-push ejecuta el gate completo como hasta ahora.

### Reglas del sello

12. **Quién escribe.** Solo `scripts/run-pre-commit-quality.mjs` escribe sellos: sello completo tras `pnpm quality:check` con alcance `full`, o sello parcial tras lint, typecheck, test y build de los paquetes del alcance `packages` (ver regla 15 y «Sello parcial y reintento aislado»). Ningún otro proceso escribe sellos.
13. **Contenido.** Un sello es un JSON con: `schema` (1), `gate` (`quality:check`), `scope` (`full` o `packages`), `tree` (`git rev-parse <commit>^{tree}` del árbol validado), `fingerprint` (huella de los gates, regla 14), `nodeVersion`, `createdAt` (epoch en ms), `isolatedRetries` (lista de repeticiones aisladas aprobadas durante el gate, regla 24; `[]` si no hubo) y, solo en el sello parcial, `packages` (lista ordenada y sin duplicados de los paquetes del alcance, sin dependientes).
14. **Huella de gate.** `fingerprint` es un SHA-256 de: la versión de Node, y el contenido en el árbol de trabajo de `pnpm-lock.yaml`, `pnpm-workspace.yaml`, cada `package.json` versionado, `.husky/pre-commit`, `.husky/pre-push`, `scripts/hook-pnpm-environment.sh`, `scripts/run-pre-commit-quality.mjs`, `scripts/heavy-gate.mjs`, `scripts/pre-commit-scope.mjs` y los módulos `scripts/gate-stamp-*.mjs`, `scripts/pre-push-*.mjs`, `scripts/test-retry-*.mjs` y `scripts/vitest-run-with-retry.mjs`. Estos módulos se listan explícitamente en `GATE_INPUT_FILES` (y los `gate-stamp-*`/`pre-push-*` nuevos también). Un fichero ausente cuenta como «ausente», no como vacío. Cambiar cualquiera de ellos cambia la huella y deja sin valor los sellos anteriores.
15. **Cuándo se escribe.** Un sello solo se escribe si se cumplen **todas** estas condiciones después de que `quality:check` pasa:
    - el alcance decidido por `selectPreCommitScope` es `full` (sello completo) o `packages` (sello parcial). El alcance `none` (solo documentación) no escribe sello;
    - un sello parcial no reemplaza ni sobrescribe un sello completo existente para el mismo `(tree, huella)`: si existe, no se escribe nada y se informa;
    - `git write-tree` después del gate coincide con el árbol calculado antes del gate (el índice no cambió durante el gate);
    - no hay cambios sin preparar en ficheros versionados (`git diff --quiet`), porque el gate prueba el árbol de trabajo.
    Si alguna falla, el commit continúa (el gate ya pasó), pero se imprime el motivo y no hay sello. Un fallo al escribir el sello también se imprime y no detiene el commit.
16. **Ubicación.** `$(git rev-parse --path-format=absolute --git-common-dir)/ds-gate-stamps/<tree>-<huella[0:24]>.json`. Está fuera del árbol de trabajo, no se versiona, es compartido por todos los worktrees del mismo repositorio y nunca se escribe en `node_modules`. Se escribe de forma atómica (fichero temporal y renombrado).
17. **Validez para el pre-push.** Un sello es válido si existe el fichero exacto para `(tree, huella actual)`, se parsea como JSON, sus campos coinciden con el nombre del fichero, `gate` es `quality:check`, `scope` es `full`, `schema` es 1, `createdAt` no tiene más de 7 días y no está más de 5 minutos en el futuro.
18. **Qué comprueba el pre-push.** Para cada ref que se empuja (no borrados) se toma el árbol de su commit `localSha^{tree}` y se busca un sello válido. El gate completo se salta solo si **todos** los refs tienen sello válido. Si falta un sello, es inválido o no se puede calcular el árbol, se ejecuta `pnpm quality:check` completo, igual que hoy. Solo se comprueba la punta de cada ref, como el gate actual comprueba la punta de trabajo; el sello no certifica commits intermedios.
19. **Lo que no se salta nunca.** `pnpm migrations:check` se ejecuta siempre en el pre-push. Un push que solo borra refs no ejecuta `quality:check`, como hoy.
20. **Motivo siempre visible.** El pre-push informa cada decisión: `sello válido para el árbol <tree>, se omite quality:check` o el motivo del gate completo (sin sello, sello corrupto, sello caducado, huella distinta, árbol no disponible, sin git-common-dir).

### Casos de borde

- **Commit con alcance parcial** (`packages`): escribe sello parcial (regla 15). Su push solo omite `quality:check` si la regla 21 lo permite; en otro caso ejecuta el gate completo.
- **Commit solo de documentación** (`none`): no escribe sello. Un push que contenga ese commit como punta ejecuta el gate completo.
- **Amend** que cambia solo el mensaje: el árbol no cambia, el sello del árbol anterior sigue valiendo. Un amend que cambia contenido escribe un sello nuevo (pre-commit lo ejecuta de nuevo) o no lo escribe si el alcance no es `full`.
- **Rebase**: si los commits replicados producen árboles nuevos, no hay sello y se ejecuta el gate. Si el árbol no cambia, el sello vale.
- **Merge commit**: si el pre-commit se ejecuta para el merge y el alcance es `full`, escribe sello para el árbol resultante; si no, no hay sello y el push ejecuta el gate.
- **Push de varios commits**: se comprueba la punta de cada ref (regla 18). Un commit intermedio sin sello no bloquea el salto si la punta lo tiene; el gate actual tampoco comprueba commits intermedios, así que el nivel de control no baja.
- **Sello caducado** (más de 7 días): se ignora, se informa y se ejecuta el gate.
- **Sello corrupto** (JSON inválido, campos que no coinciden): se trata como inválido, se informa y se ejecuta el gate. No se borra automáticamente; el siguiente pre-commit de ese árbol lo reemplaza.
- **Cambio de lockfile o de gate**: cambia la huella y el sello anterior no se encuentra; se ejecuta el gate.
- **Ausencia de git-common-dir** (directorio que no es repositorio, o git no disponible): no se escribe ni se lee sello; el pre-push ejecuta el gate completo.
- **Huella o árbol cambiados entre el commit y el push** (por ejemplo, un `package.json` modificado sin preparar): la huella del árbol de trabajo no coincide con el sello y se ejecuta el gate.
- **`--no-verify`**: no ejecuta pre-commit, no escribe sello, y el push ejecuta el gate completo.

### Sello parcial y reintento aislado

Contexto: el gate completo en el pre-push tardaba ~10 minutos en el semáforo de 3 plazas y se repetía por timeouts de carga. Decisión del desarrollador (2026-12-23): **A)** sello para alcance parcial; **B)** repetición aislada de tests por timeout. **No** se acota el pre-push de ramas de agente (C descartada): el gate completo sigue siendo la regla por defecto.

21. **Aceptación del sello parcial en el pre-push.** Para cada ref que se empuja (no borrado) con punta `localSha`, `remoteRef` y `remoteSha`, el sello parcial vale para omitir `quality:check` solo si **todas** estas condiciones se cumplen; cualquier duda = gate completo:
    - existe un sello `scope: packages` válido para `(localSha^{tree}, huella actual)` (campos de la regla 17, `packages` válido);
    - `remoteRef` no es `refs/heads/main` ni empieza por `refs/heads/integracion/`. El sello parcial nunca se acepta para esas ramas;
    - la base es calculable: si `remoteSha` existe en local, base = `git merge-base localSha remoteSha`; si es nuevo (`remoteSha` a ceros), base = `git merge-base localSha origin/main`. Sin base, gate completo;
    - `git diff --name-only --no-renames <base> <localSha>` no es vacío, ningún fichero es entrada de la huella (regla 14, incluidos los `package.json`) y `selectPreCommitScope` sobre ese diff devuelve `packages` (un diff con alcance `full` o `none` = gate completo);
    - los paquetes de ese diff están contenidos en `packages` del sello. El diff es el acumulado de todos los commits del push hasta la punta, no solo el último commit.
    Si el sello parcial no se acepta, el motivo se informa (regla 20) y se ejecuta el gate completo. Un sello completo válido se acepta siempre, como antes.
22. **Escritura del sello parcial.** Tras lint, typecheck, test y build del alcance `packages` pasados, se aplican las condiciones de la regla 15. Campos: los de la regla 13 con `scope: packages` y `packages` del alcance.
23. **Reintento aislado de tests por timeout.** Los `package.json` de `apps/desarrollo-seguro/*` ejecutan Vitest mediante `scripts/vitest-run-with-retry.mjs`, que ejecuta el binario local `node_modules/.bin/vitest` del paquete. Si Vitest falla:
    - se repite un fichero de test aislado (`vitest run <fichero>`) **una sola vez** solo si **todos** sus fallos son timeouts (`Test timed out in <n>ms` o `Hook timed out in <n>ms`) y no aparece ningún marcador de aserción (`AssertionError`, `Expected`, `Received`, `expected`); 
    - si hay cualquier fallo que no sea timeout puro (aserción, error de carga, rechazo `listen EPERM` u otro) en cualquier fichero, **no se repite nada** y el gate falla;
    - la salida muestra `repetido en aislado: <fichero>: pasó` o `repetido en aislado: <fichero>: falló`; si el aislado falla, el gate falla;
    - nunca se repite un fallo de aserción; un fallo sin ficheros identificables no se repite.
24. **Registro.** Cada repetición aprobada se añade a un registro temporal (`DS_GATE_RETRY_LOG`, fichero fuera del repositorio que crea el pre-commit) y el pre-commit lo copia en `isolatedRetries` del sello (`{ file, package, result: "passed" }`). Un sello sin repeticiones lleva `[]`. Las repeticiones no cambian la huella ni el gate: solo se registran.
25. **Alcance del reintento.** El reintento aplica a cualquier ejecución de los scripts de test de paquetes (pre-commit, `quality:check`, CI). En CI también se registra en la salida; el sello no se escribe en CI.

### Criterios de aceptación de sello parcial y reintento

1. `scripts/gate-stamp-partial.spec.mjs` cubre la regla 21 con casos puros: sello parcial válido y aceptado; rama `main`, `integracion/*`; base no calculable; diff vacío; diff con alcance `full` o `none`; fichero de gate, lockfile o `package.json` tocado; paquete del diff fuera de `packages` del sello; sello `full` con `packages` mal formados.
2. `scripts/test-retry-policy.spec.mjs` cubre la regla 23 con salidas de Vitest reales (timeout puro, timeout con aserción en el mismo fichero, timeout en un fichero y aserción en otro, `listen EPERM`, salida sin ficheros, salida con ANSI).
3. `scripts/vitest-run-with-retry.spec.mjs` demuestra con paquetes temporales y un binario `vitest` falso: (a) timeout que pasa en aislado → exit 0, mensaje `repetido en aislado`, registro con el fichero; (b) timeout que falla otra vez → exit distinto de cero; (c) aserción → no repite; (d) un fichero de timeout y otro de aserción → no repite nada.
4. `scripts/gate-stamp.spec.mjs` y `scripts/pre-push-gate.spec.mjs` se actualizan: un commit con alcance `packages` escribe sello parcial con `packages`; el pre-push omite `quality:check` solo con las condiciones de la regla 21; un commit con alcance `none` no escribe nada; un sello parcial no sobrescribe uno completo.
5. Hallazgo operativo (2026-12-23): los `git push` de más de ~10 minutos se cortaban con exit 141 o reset SSH mientras el pre-push esperaba al gate. Para ramas de agente se usa `GIT_SSH_COMMAND="ssh -o ServerAliveInterval=20 -o ServerAliveCountMax=200 -o TCPKeepAlive=yes"`. Es un ajuste de cliente local, no cambia hooks ni CI.
6. `doc/development.md` describe para personas el sello parcial, la repetición aislada y el `GIT_SSH_COMMAND` en el mismo commit.

### Criterios de aceptación

1. `scripts/gate-stamp.spec.mjs` cubre las reglas 13 a 17 con casos unitarios: escritura atómica, validez, caducidad, sello futuro, corrupción, campos que no coinciden, huella distinta y cambio de lockfile que invalida la huella.
2. `scripts/pre-push-gate.spec.mjs` cubre la decisión del pre-push (regla 18) y demuestra con un repositorio temporal real que: (a) con sello válido el pre-push no invoca `pnpm quality:check`, pero sí `pnpm migrations:check`; (b) sin sello, el pre-push sí lo invoca; (c) tras cambiar `pnpm-lock.yaml`, un sello antes válido deja de valer y el pre-push vuelve a invocarlo; (d) un push que solo borra refs no invoca `quality:check`.
3. Un commit con alcance `full` en el repositorio temporal escribe sello; un commit con alcance `packages` o `none` no lo escribe; y un commit cuyo árbol cambia durante el gate no lo escribe.
4. `scripts/ci-preflight.sh` ejecuta los tests nuevos.
5. El pre-push real del worktree (`.husky/pre-push`) sigue ejecutando `pnpm migrations:check` antes de cualquier decisión.
6. `doc/development.md` describe el comportamiento para personas en el mismo commit.
7. No se usa `--no-verify`, no se instalan dependencias y el lockfile no cambia.

## Procesos de Git y worktrees para agentes

Objetivo: que varios agentes trabajen en paralelo sin pisarse el estado de Git, los hooks ni las dependencias.

### Reglas de proceso

P1. **Prohibido `git stash` para agentes.** `refs/stash` es común a todos los worktrees del repositorio: un `git stash pop` en otro worktree aplica un stash ajeno. Para guardar trabajo a medias, usa un commit WIP en una rama propia. Ningún agente ejecuta `git stash` (`push`, `pop`, `apply` ni `drop`), y el stash existente no se toca.

P2. **Guarda de `core.hooksPath`.** `core.hooksPath` debe valer exactamente `.husky`. `scripts/check-hooks-path.mjs` sale con código distinto de cero si no es así e indica el valor actual y la corrección. Ningún agente edita el checkout principal ni `core.hooksPath`: los hooks de un worktree de agente se invocan con `git -c core.hooksPath=<worktree>/.husky`, y un valor incorrecto se comunica al desarrollador, que lo corrige en el checkout principal.

P3. **Ramas de entrega sin PR por agente.** Cada agente empuja su rama (`chore/`, `feat/`, `fix/`…) sin abrir PR. Un PR agrupa un lote de 3 o 4 unidades funcionales coherentes.

P4. **Fusión solo con `scripts/ds-safe-merge.sh N`.** El script exige que el PR esté abierto contra `main`, que la última ejecución de «CI/CD Desarrollo Seguro» sobre el SHA de la cabeza del PR haya terminado con éxito y que esa ejecución haya probado contra la base actual de `main`. Si `main` ha avanzado, cierra y reabre el PR para relanzar CI (código 2) y repite la fusión cuando termine; la base se vuelve a comprobar justo antes de fusionar, y la fusión usa `--match-head-commit` con la cabeza probada por CI. Si CI está pendiente o no es verde, no fusiona (código 3). Tras fusionar, comprueba que el primer padre de la fusión es la base probada: si no lo es, sale con código 5 («FUSIÓN SOBRE BASE NO PROBADA»; no revierte nada, hay que revisar `main`). Ese código 5 detecta la carrera, no la evita: `--match-head-commit` fija la cabeza de la PR, no la base, así que la ventana entre la última comprobación y la petición a GitHub sigue abierta. Para cerrarla hace falta la protección de rama «require branches to be up to date before merging» en GitHub (decisión del responsable del repositorio, no del script). Tras fusionar, llama a `scripts/ds-sync-main.sh`.

P5. **Sincronización de `main`.** `scripts/ds-sync-main.sh` hace `git fetch` y `git merge --ff-only origin/main` solo si la rama actual es `main` y no hay cambios sin confirmar en ficheros versionados. Si los hay, imprime `SYNC_SKIP_DIRTY` y no toca nada.

P6. **Limpieza de worktrees.** `git worktree prune` solo retira metadatos de worktrees cuyo directorio ya no existe. Ningún agente borra worktrees, ramas ni stash ajenos; cada agente retira su propio worktree al cerrar la tarea.

### Worktrees de agentes (práctica vigente)

P7. Un worktree nuevo se crea en `.claude/worktrees/<nombre>` desde `origin/main` actualizado, con su rama de entrega.

P8. Dependencias del worktree, siempre sin ejecutar `pnpm install`:
- `node_modules`, `node_modules/.pnpm` y `node_modules/.bin` son directorios reales con un enlace por entrada hacia el checkout que tiene las dependencias instaladas. Ningún directorio se enlaza entero.
- `node_modules/.pnpm-task-run-state-v1` es un directorio real.
- `node_modules/@desarrolloseguro` (y el mismo directorio en cada `apps/desarrollo-seguro/<paquete>/node_modules`) es un directorio real con `core` y `persistence` enlazados a ESTE worktree.
- Si pnpm pide instalar por «workspace structure changed», reescribe solo en el worktree las rutas de `node_modules/.pnpm-workspace-state-v1.json` que apunten al checkout principal. Nunca toca el del checkout principal.

P9. Antes de las suites del worker, compila `core` y `persistence` con su `node_modules/.bin/tsc` y construye `apps/desarrollo-seguro/worker/dist` con `tsc -p tsconfig.build.json`.

P10. Los gates se ejecutan con binarios locales (`node_modules/.bin/...`) o con los hooks, que fijan `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=error` (regla 8). Los hooks se lanzan como `git -c core.hooksPath=<worktree>/.husky commit` o `push`. Si un hook intenta instalar dependencias, se detiene (regla 11).

### Criterios de aceptación

- P-A1. `scripts/check-hooks-path.spec.mjs` demuestra que la guarda acepta exactamente `.husky` y rechaza valor ausente, ruta absoluta, `.husky/` con barra final y otro directorio; y que el CLI sale con código distinto de cero y muestra el valor actual en un repositorio temporal.
- P-A2. `scripts/ds-merge-scripts.spec.mjs` demuestra con un repositorio temporal y un `gh` falso que: (a) `ds-sync-main.sh` avanza `main` con `--ff-only`, no toca nada con cambios sin confirmar y no hace nada fuera de `main`; (b) `ds-safe-merge.sh` fusiona solo con CI verde contra la base actual (código 0), relanza CI cuando la base cambió (código 2), no fusiona con CI pendiente o roja (código 3) ni con PR que no esté abierto contra `main` (código 4); (c) la base se re-verifica antes de fusionar (código 2 si avanzó en esa ventana), la fusión pasa `--match-head-commit` con la cabeza probada, y una fusión sobre otra base sale con código 5.
- P-A3. `scripts/ci-preflight.sh` ejecuta ambos specs y la guarda.
- P-A4. `doc/development.md` describe, para personas, las reglas P1, P2, P4 y P5 en el mismo commit.
