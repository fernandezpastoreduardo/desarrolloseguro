# Cliente común de comandos Docker locales para LAB V2

## Objetivo y alcance

Extraer el preflight local/API, entorno hijo reducido y límites de proceso usados
por el build de imagen y el adapter de cleanup V2. El cliente compartido no
implementa reglas de build, ownership ni lifecycle: recibe argv ya validado por
su módulo llamador y solo ejecuta `docker` contra un endpoint local confirmado.
Refactorizar `lab-executor-v2-image-builder.mjs` y
`lab-executor-v2-support-cleanup-docker.mjs` para usarlo sin alterar sus
contratos visibles. No crear/start/stop/remove recursos ni iniciar Docker en
este incremento.

## Contrato

- Módulo nuevo `lab-executor-v2-local-docker-client.mjs` con fábrica async
  `createLabExecutorV2LocalDockerClient({ dockerEnvironment, execFile,
  maxBufferBytes })`. Captura un snapshot. Un `DOCKER_CONTEXT` explícito
  prevalece sobre `DOCKER_HOST`; si no hay override usa `context show` y luego
  `context inspect`. Acepta solo endpoints locales del validador V2 (unix/npipe),
  fija `DOCKER_HOST`, elimina `DOCKER_CONTEXT` y valida `ApiVersion` antes de
  devolver el cliente.
- Environment child allowlist: `PATH`, `HOME`, `DOCKER_CONFIG`, `DOCKER_HOST`,
  `DOCKER_CONTEXT` solo durante resolución, `DOCKER_API_VERSION` y `LC_ALL=C`.
  Nunca hereda credenciales de aplicación ni cloud.
- `run(args, { signal, timeoutMs })` exige argv array de strings sin NUL, usa
  `execFile` con `shell:false`, `windowsHide:true`, UTF-8 y el límite de salida
  fijado al construir el cliente (máximo 256 KiB). El image-builder usa **64
  KiB**, igual que ahora; cleanup usa **256 KiB** para sus JSONL/inspect.
  Timeout default y máximo 15s; el llamador puede pedir menos, no más salvo
  `docker build`, cuyo máximo de 5 minutos es específico e inmutable. Resuelve a
  stdout/stderr solo en memoria. Al rechazar, usa un error fijo con exit code y
  salidas raw como propiedades no enumerables, solo para que cleanup reconozca
  ausencia exacta; ningún consumer las devuelve ni registra.
- El cliente no exporta `DOCKER_HOST`, entorno ni objetos `ChildProcess`; no
  contiene métodos Docker de producto. La etapa de attach streaming tendrá una
  especificación y método separado después.
- Los dos puertos de pruebas actuales se conservan: `executeDocker(args,
  options)` del builder se adapta en ese módulo a `execFile(binary,args,options,
  callback)`; el cleanup adapter mantiene su firma callback. El puente debe
  conservar signal, env, stdout/stderr y error code sin alterar contracts.
- El adapter de cleanup conserva sus DTOs, límites, matcher exacto de not-found,
  doble inspect antes de mutar y ningún cambio en cleanup semantics.

## Aceptación y pruebas

- Contrato nuevo inyecta `execFile` y cubre precedencia/endpoint local/contexto,
  API mínima/override, env allowlist (secrets excluidas), shell false,
  signal/timeouts, 64 KiB builder, 256 KiB cleanup y 5 min solo para
  `docker build`; cualquier otro comando con timeout >15s debe rechazarse.
  También cubre errores saneados y argv inválido.
- Los contratos del image-builder y cleanup adapter pasan sin cambiar sus
  resultados/diagnósticos seguros; el cleanup adapter reconoce exactamente
  stdout `[]\n`, código 1 y las formas de stderr aprobadas con cero o un LF.
- Worker LAB, Worker completo, typecheck/lint y `git diff --check` verdes.
  Sin Docker real ni mutaciones del Engine.
- Docs humanos actualizadas en `doc/` y handoff especifica que el cliente común
  habilita una futura integración streaming, aún no implementada.
