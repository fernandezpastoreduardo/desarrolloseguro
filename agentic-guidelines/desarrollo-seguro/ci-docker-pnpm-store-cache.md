# Caché del store de pnpm en los builds Docker

## Objetivo

Reducir el tiempo del job de imágenes sin congelar parches del sistema: las cinco instalaciones `pnpm install` del `Dockerfile` comparten un store mediante `RUN --mount=type=cache,target=/pnpm-store,sharing=locked` y `--store-dir /pnpm-store`.

## Reglas

1. La capa `apk upgrade`/`apt-get upgrade` y los `docker build --pull` no se cachean entre ejecuciones: el escaneo Trivy sigue viendo el estado real de los parches del sistema.
2. La caché solo contiene tarballs descargados; `--frozen-lockfile` verifica su integridad. No se persiste entre runners de CI: el ahorro es entre los builds de un mismo job.
3. Todas las instalaciones `pnpm install` del `Dockerfile` usan la caché (lo comprueba `test-development-security-deploy-workflow-policy.mjs`).
4. Sin acciones ni dependencias nuevas.

## Criterios de aceptación

1. Las imágenes api, worker y privacy-browser se construyen en local y la imagen de API supera el smoke de producción.
2. El test de política falla si una instalación pnpm del `Dockerfile` no usa la caché.
