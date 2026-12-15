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
