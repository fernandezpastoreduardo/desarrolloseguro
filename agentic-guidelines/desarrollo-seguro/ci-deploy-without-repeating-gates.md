# Deploy sin repetir los gates de CI

## Objetivo

Reducir el tiempo del deploy autorizado (~30 min) sin quitar ningún gate: el deploy ya no repite los cinco jobs de CI; exige que el mismo commit los haya superado en el push a `main`.

## Reglas

1. Los jobs `quality-gates`, `e2e`, `postgres-integration`, `dependency-audit` y `build-and-scan-images` se ejecutan solo con `pull_request` y `push`; **no** con `workflow_dispatch`.
2. El job `deploy` sigue exigiendo `workflow_dispatch` en `main` con `authorize_deploy=true`.
3. Su primer paso comprueba, con la API de GitHub (`gh run list --workflow ci.yml --commit $GITHUB_SHA --event push --status success`), que existe una ejecución de CI por `push` con conclusión `success` para ese mismo SHA. Si no existe, falla con `development_security_deploy_ci_not_green` antes de tocar SSH ni secretos.
4. Para no desplegar con bases de vulnerabilidades obsoletas, el dispatch ejecuta además dos comprobaciones baratas con datos del día: `dependency-audit` (también en dispatch) y `fresh-vulnerability-rescan` (`trivy fs` fijado en la misma versión sobre `pnpm-lock.yaml`, HIGH/CRITICAL, `--exit-code 1`). El job `deploy` depende de ambos (`needs`).
5. Permisos: el job `deploy` añade `actions: read` (el resto del workflow mantiene `contents: read`).
6. Sin dependencias nuevas; el deploy, sus comprobaciones post-deploy y el entorno protegido no cambian.

## Criterios de aceptación

1. `node scripts/test-development-security-deploy-workflow-policy.mjs` valida las reglas 1–4.
2. Un dispatch sobre un SHA sin CI verde de push falla en la verificación previa.
3. Un dispatch sobre un SHA con CI verde despliega en minutos y conserva las comprobaciones post-deploy.

## Límite conocido

El reescaneo del día cubre las dependencias bloqueadas (librerías). Los paquetes del sistema de las imágenes base (Alpine/Ubuntu) solo se escanean en el CI del push, porque reescanearlos exige reconstruir las imágenes (~28 min). Si se quiere cubrirlos, la vía es publicar y reutilizar las imágenes escaneadas (acción posterior del plan de aceleración).

## Efecto aceptado

Para volver a ejecutar los gates sobre `main` hay que relanzar la ejecución del push (o hacer un nuevo push); el dispatch ya no sirve para eso.

## Concurrencia de ejecuciones de CI en pull requests

### Objetivo

Cuando llega un push nuevo a una rama de pull request, cancelar la ejecución de CI anterior de ese mismo PR para no gastar runners en un commit ya superado. Ningún otro tipo de ejecución puede cancelarse: pushes a `main` (gates que alimentan el deploy) ni `workflow_dispatch` (deploy autorizado).

### Reglas

1. `.github/workflows/ci.yml` declara un bloque `concurrency` a nivel de workflow (no de job).
2. El grupo es `${{ github.workflow }}-${{ github.event.pull_request.number || github.run_id }}`. En pull requests agrupa por número de PR; en cualquier otro evento (push a `main`, `workflow_dispatch`) el grupo es único por ejecución (`run_id`), así que nunca colisiona con otra ejecución.
3. `cancel-in-progress` es `${{ github.event_name == 'pull_request' }}`: vale `true` solo para `pull_request` y `false` para push y dispatch.
4. El job `deploy` conserva su propio `concurrency` (`desarrollo-seguro-production-deploy`, `cancel-in-progress: false`) sin cambios. El bloque de workflow no lo sustituye ni lo altera.
5. Cancelar una ejecución de PR no afecta al gate del deploy, que solo busca ejecuciones de push con conclusión `success` para el SHA (regla 3 de este documento).
6. No cambian triggers, permisos, jobs, gates, secretos ni condiciones de deploy.

### Criterios de aceptación

1. `node scripts/test-development-security-deploy-workflow-policy.mjs` comprueba el grupo, la expresión de `cancel-in-progress` y que el job `deploy` conserva su concurrency sin cancelación.
2. `actionlint` no informa de errores si está disponible localmente; si no, no se instala.
3. En GitHub, con un PR abierto, un push nuevo a su rama cancela la ejecución `pull_request` anterior del mismo PR. *Pendiente de comprobar: no existe todavía un PR para esta rama.*
4. En GitHub, un push a `main` y un `workflow_dispatch` nunca aparecen como canceladas por otra ejecución. *Pendiente de comprobar en la primera ejecución real de `main`.*

### Límite conocido

Los pushes a ramas sin pull request (la rama `chore/ci-pr-concurrency` publicada sin PR) no se cancelan entre sí: su grupo es el `run_id`. Esto es intencionado para no tocar ejecuciones de `main` ni de dispatch.

## Paralelización de los builds de imágenes de producción

### Objetivo

El job `build-and-scan-images` (check «Build and scan production images») es el camino crítico de CI: medido entre 5m14s y 9m17s, con el paso «Build production images» en ~5m52s por construir las imágenes en serie y sin caché entre ejecuciones. Reducir ese paso sin cambiar qué se construye, cómo se etiqueta, qué se escanea ni qué gates pasan, y sin acciones ni cachés externas.

**Objetivo de tiempo:** el paso «Build production images» baja de ~5m52s a menos de 4 minutos en las dos primeras ejecuciones de CI de un PR que lo incluya. Es un objetivo de medición, no un gate: si no se alcanza, se documenta el dato real y se reevalúa el límite de paralelismo.

### Análisis que sustenta la decisión

- Ningún `docker build` usa otra imagen del proyecto como `FROM`. Las ocho imágenes de aplicación, la candidata PostgreSQL y el pull de `pgvector:0.8.7-pg17-bookworm` son independientes entre sí. Comparten etapas internas (`node-base`, `pnpm-base`, `development`, `development-security-build`, `node-runtime-base`) que BuildKit resuelve dentro del mismo daemon.
- Los consumidores (smokes, LAB-01, construcción de imágenes de laboratorio, smoke del navegador de privacidad, LAB-04, comprobación de Docker CLI del coordinador, Trivy y upgrade de PostgreSQL) van después de los builds y no cambian.
- El job `deploy` no lee artefactos de este job: exige con `gh run list` una ejecución de push con conclusión `success` para el SHA. Por tanto ningún cambio de este job altera el deploy.
- Matriz por imagen descartada: exigiría transferir imágenes de varios GB entre jobs (`docker save`/`load` por artefactos) o publicar en un registro, lo que añade más tiempo del que ahorra y una publicación nueva.

### Reglas

1. El paso «Build production images» de `.github/workflows/ci.yml` solo ejecuta `bash scripts/build-production-images.sh` con `IMAGE_REVISION=${{ github.sha }}`. El nombre del paso, del job y del check no cambian.
2. El script contiene la lista exacta de builds de hoy: mismos argumentos (`--pull`, `--target`, `--build-arg DS_RELEASE_REVISION` en el worker, `--file docker/postgres/Dockerfile` para la candidata, tags `desarrolloseguro-<componente>:<revisión>` y `desarrolloseguro-postgres:pg19-candidate`) y el pull de `pgvector:0.8.7-pg17-bookworm`.
3. Cada build es un trabajo independiente. Como máximo `MAX_PARALLEL_BUILDS=4` trabajos simultáneos, por los 4 vCPU y 16 GB de `ubuntu-24.04`. Se usa `xargs -P`, no `wait -n`, para que el script sea ejecutable con bash 3.2 en macOS.
4. Cada trabajo escribe su salida en `<LOG_DIR>/<trabajo>.log` y su resultado en `<LOG_DIR>/<trabajo>.status` (`ok` o `failed`, con duración). `LOG_DIR` cuelga de `RUNNER_TEMP`.
5. El script espera a todos los trabajos aunque uno falle, para diagnosticar varias causas en una ejecución (norma 23). Un trabajo sin `.status` cuenta como fallido. Al final imprime el resumen por imagen y, para cada trabajo fallido, las últimas 300 líneas de su log dentro de un grupo de Actions. Termina con código distinto de cero si falla cualquier imagen.
6. Si el job falla, el workflow sube el directorio de logs como artefacto `desarrollo-seguro-image-build-logs-<sha>` (`if: failure()`, 14 días de retención), con la misma acción de subida ya usada en el workflow.
7. Los pasos posteriores al build, el deploy, sus comprobaciones y todos los gates de calidad, seguridad y privacidad no cambian ni se eliminan. No se añade ninguna acción de terceros ni caché externa.
8. El script acepta, solo para pruebas locales, una lista de trabajos (`bash scripts/build-production-images.sh api web`). Sin argumentos construye todos, que es lo que hace CI; un nombre desconocido aborta antes de construir nada.

### Criterios de aceptación

1. `node scripts/test-development-security-deploy-workflow-policy.mjs` pasa y comprueba: el paso de build invoca el script con `IMAGE_REVISION`; el script contiene los nueve builds y el pull con sus argumentos; el límite de paralelismo es 4 o menos; el script termina con error si falla cualquier trabajo y escribe logs separados por imagen.
2. Los tests de política que leían los `docker build` en `ci.yml` (producción smoke, compose) siguen pasando con el contrato nuevo, sin perder ninguna aserción.
3. Localmente, `IMAGE_REVISION=<revisión de prueba> bash scripts/build-production-images.sh api web` construye las dos imágenes en paralelo, con log por imagen y resultado `ok`; un fallo de una de ellas hace que el script termine con código distinto de cero. Las imágenes y los contenedores de prueba se eliminan por etiqueta exacta al terminar.
4. Localmente se mide la misma pareja de imágenes en serie y en paralelo con un builder aislado y vacío para cada medida, y se registra el resultado. Es evidencia, no gate.
5. En GitHub, el tiempo real solo se mide en la primera ejecución de CI del PR que incluya este cambio. Hasta entonces el objetivo de tiempo queda pendiente.

### Límite conocido

- La caché de BuildKit solo se comparte dentro del mismo job, como hoy; la paralelización no añade caché entre ejecuciones.
- El store de pnpm usa `sharing=locked`, así que los `pnpm install` de distintas imágenes se serializan entre sí al acceder al store. La ganancia viene del solape de descargas de imágenes base, de npm y de las etapas no dependientes, no de instalar en paralelo.
- Con 4 trabajos en un runner de 4 vCPU, la CPU puede saturarse en las etapas de compilación. Por eso el límite es 4 y no 9.

## Quality gates en jobs paralelos

### Objetivo

El job «Quality gates» era el camino crítico del workflow en las ejecuciones de pull request medidas el 2026-12-22: 6m20s–7m55s (paso único de 336–440 s). Se divide en jobs que corren a la vez, sin quitar ninguna comprobación ni debilitar ningún gate. Su duración por job baja a ~2–3 min en el peor caso.

**Objetivo de tiempo (medición, no gate):** el camino crítico de los jobs de calidad baja a ≤3 min en la primera CI de un PR que incluya el cambio. El tiempo total del workflow no baja de ~6 min mientras «Build and scan production images» (5m50s–6m40s) y «Browser tests (Playwright)» (5m05s–5m50s) sigan siendo más largos; bajar de 3–4 min exige partir también esos jobs, fuera de esta tarea.

### Reglas

1. Los jobs de calidad son cinco, cada uno con su nombre de check: `static-and-policies` («Quality: static checks, policies, lint and types»), `tests-platform` («Quality: core, persistence, web and API tests»), `tests-worker` («Quality: Worker tests (browser-backed)»), `build-packages` («Quality: build packages») y `sandbox-checks` («Quality: executor sandbox checks»). Cada uno ejecuta un modo de `scripts/ci-verify.sh`: `static`, `tests-platform`, `tests-worker`, `build` y `sandbox`.
2. El job `quality-gates` (check «Quality gates») sigue existiendo como agregador: `needs` de los cinco jobs, `if: ${{ always() && github.event_name != 'workflow_dispatch' }}`, y falla si cualquiera de ellos no termina con `success` (incluye cancelado y omitido). Mantiene el nombre del check para que la política de deploy y cualquier protección de rama sigan funcionando.
3. `pnpm ci:verify quality` compone los cinco modos en local, en el mismo conjunto de comprobaciones. `pnpm quality:check` no cambia: lo usa el pre-push.
4. Cada job hace checkout, configura pnpm y Node, ejecuta `pnpm install --frozen-lockfile` y compila lo que necesita. No se usan artefactos ni cachés nuevas entre jobs: core y persistencia se compilan en los pre-scripts de los paquetes que los usan, como hoy. Compilar de nuevo cuesta ~5–10 s por paquete en la CI actual (medido en el log del 2026-12-22) y evita transferir y validar artefactos.
5. Chromium (`playwright install chromium`) se instala solo en `tests-worker`, que es el único paquete con pruebas que abren un navegador.
6. Ningún job de calidad tiene `needs`. Solo el agregador depende de los demás. Los jobs Build, E2E, PostgreSQL, auditoría, rescaneo y deploy no cambian ni dependen de la calidad.
7. Cada job conserva su log en Actions. El agregador imprime el resultado de cada job antes de fallar.

### Tabla de comprobaciones → job

Esta tabla demuestra que no se pierde ninguna comprobación del job único anterior.

| Comprobación (antes: `ci:verify quality`) | Job nuevo |
| --- | --- |
| `pnpm migrations:check` | `static-and-policies` |
| `pnpm audit:preflight` | `static-and-policies` |
| `node scripts/check-internal-audit-config.spec.mjs` | `static-and-policies` |
| `node scripts/test-internal-audit-identity-policy.mjs` | `static-and-policies` |
| `node --test scripts/check-internal-audit-resources.spec.mjs` | `static-and-policies` |
| `node scripts/test-internal-audit-route-policy.mjs` | `static-and-policies` |
| `node --test scripts/check-certification-transition.spec.mjs` | `static-and-policies` |
| `node --test scripts/require-postgres-test-env.spec.mjs` | `static-and-policies` |
| `bash scripts/ci-preflight.sh` (políticas y tests de scripts, hooks y laboratorios) | `static-and-policies` |
| `pnpm lint` | `static-and-policies` |
| `pnpm typecheck` | `static-and-policies` |
| `pnpm --filter @desarrolloseguro/core test` | `tests-platform` |
| `pnpm --filter @desarrolloseguro/persistence test` | `tests-platform` |
| `pnpm --filter @desarrolloseguro/web test` | `tests-platform` |
| `pnpm --filter @desarrolloseguro/api test` | `tests-platform` |
| `pnpm --filter @desarrolloseguro/worker test` (incluye `test:lab`) | `tests-worker` |
| `pnpm build` (`pnpm -r build`) | `build-packages` |
| `pnpm sandbox:check` | `sandbox-checks` |

`pnpm -r test` ejecuta exactamente estos cinco paquetes con script `test` (core, persistence, web, api y worker); `test-fixtures` no tiene `package.json`.

### Criterios de aceptación

1. `node scripts/test-development-security-deploy-workflow-policy.mjs` comprueba: los cinco jobs de calidad existen con su modo; el agregador `quality-gates` depende de los cinco y falla si alguno no es `success`; ningún otro job antes de `deploy` tiene `needs` salvo el agregador; Chromium solo en `tests-worker`; y el conjunto de comandos del modo `quality` de `scripts/ci-verify.sh` es el de la tabla anterior.
2. `ruby -ryaml -e 'YAML.load_file(".github/workflows/ci.yml")'` parsea el workflow.
3. Localmente, cada modo (`static`, `tests-platform`, `tests-worker`, `build`, `sandbox`) pasa por separado con los comandos que usa su job, y juntos cubren la tabla. Se registran los tiempos medidos.
4. El agregador falla con cualquier resultado distinto de `success` (se verifica con el mismo script del paso, con valores simulados).
5. En GitHub, la primera CI de un PR con este cambio muestra los cinco jobs de calidad en paralelo, el agregador «Quality gates» en verde y los tiempos por job. *Pendiente hasta esa ejecución.*
6. Un push a `main` y un `workflow_dispatch` siguen cumpliendo la regla 3 del deploy: el deploy exige una ejecución de push con conclusión `success` para el SHA, que ahora incluye el agregador.

### Límite conocido

- Los cinco jobs suman ~30 s de preparación cada uno (checkout, pnpm, Node, instalación). Consumen más minutos de runner que el job único, a cambio de tiempo de pared.
- Con cinco jobs de calidad más los de Build, Browser, PostgreSQL y auditoría, un PR puede ocupar hasta nueve runners a la vez. La carga de runners se revisa con la primera ejecución real.
