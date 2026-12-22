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
