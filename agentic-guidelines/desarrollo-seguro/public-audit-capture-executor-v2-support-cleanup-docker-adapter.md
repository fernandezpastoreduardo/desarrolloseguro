# Adaptador Docker local para cleanup del soporte V2

## Objetivo y límites

Implementar el adaptador real entre `cleanupLabExecutorV2Support` y el Docker
Engine local. No inicia ni crea containers, redes, imágenes, certificados ni
volúmenes. No cambia el lifecycle. La única mutación permitida son las
operaciones stop/remove de los IDs completos que el manifest validado asigna a
fixture/proxy y sus dos redes, más la retirada final del sentinel exacto.

El adaptador no reutiliza `chromium-smoke-v2/docker-cli.mjs`: sus nombres son
V1, elimina containers con `--force`, usa otra política de timeout y valida un
sentinel más débil. Reutiliza únicamente los validadores exportados del endpoint
local y de API Docker de V2. Cada proceso se ejecuta con `execFile`,
`shell:false`, timeout máximo de 15 segundos, salida acotada y diagnóstico
allowlisted. No devuelve stdout, stderr ni objetos Docker raw.

## Construcción y endpoint

- La fábrica recibe `plan`, `resources`, un `dockerEnvironment` inyectable y un
ejecutor `execFile` inyectable para pruebas. Valida el plan exacto y los IDs
completos/roles/nombres canónicos antes de poder exponer operaciones.
- Resuelve el endpoint efectivo local con precedencia Docker: un
  `DOCKER_CONTEXT` explícito se inspecciona usando el CLI sin `DOCKER_HOST`; si
  no hay contexto y existe `DOCKER_HOST`, se valida directamente; en otro caso
  se resuelve el contexto actual. Solo se aceptan endpoints locales aprobados
  por `lab-executor-v2-docker-endpoint.mjs` (unix/npipe). Se elimina
  `DOCKER_CONTEXT` y se fija `DOCKER_HOST` al endpoint validado para todos los
  comandos posteriores.
- Antes de exponer el puerto, lee `docker version --format={{json .Server}}`,
  valida `ApiVersion` y el override `DOCKER_API_VERSION` con
  `assertLabExecutorV2EngineApiSupported`. API no soportada, endpoint remoto,
  timeout, señal o error cierra la creación sin mutación.
- La fábrica acepta opcionalmente un `dockerClient` local ya creado y validado
  por `createLabExecutorV2LocalDockerClient`. Cuando se proporciona, todos los
  comandos de cleanup reutilizan exactamente ese objeto/endpoint fijado y no
  resuelven de nuevo el contexto. La inyección es válida solo con el método
  `run` del contrato local; cualquier objeto inválido falla antes de exponer
  operaciones. Si no se proporciona, el adapter crea su propio cliente local
  como hasta ahora.
- El entorno de hijos se reduce a `PATH`, `HOME`, `DOCKER_CONFIG` y las
  variables Docker necesarias para resolver endpoint/API (`DOCKER_HOST`,
  `DOCKER_CONTEXT`, `DOCKER_API_VERSION`); fuerza
  `LC_ALL=C`. Nunca pasa variables de aplicación como `OPENAI_API_KEY` o
  credenciales cloud. El snapshot efectivo no se registra ni se devuelve.
  No instala dependencias ni usa shell, SDK, socket Docker desde dentro de un
  container, red externa ni servicios ajenos.

## Operaciones y DTOs

Implementa exactamente el puerto `{listRunInventory, inspectCanonicalNames,
inspectContainer, stopContainer, removeContainer, inspectNetwork,
removeNetwork}` consumido por `cleanupLabExecutorV2Support`.

- `listRunInventory`: enumera containers en todos los estados con `docker ps
  --all --no-trunc --filter label=org.desarrolloseguro.lab.run=<runId>` y redes
  con `docker network ls --no-trunc --filter label=...`; parsea JSONL limitado
  (máximo 4 containers y 4 networks; salida máxima 256 KiB por operación),
  valida IDs completos y luego inspecciona cada ID. Devuelve solo las
  proyecciones `{containers:[{id,name,role}],networks:[{id,name,role}]}`.
- `inspectCanonicalNames({runId})`: inspecciona por nombre exacto, solo lectura,
  `fixture-network`, `browser-network`, `fixture` y `proxy` del plan canónico.
  Devuelve por rol `{absent:true}` solo ante el matcher exacto de ausencia
  existente, o una proyección allowlisted con ID completo, nombre, tipo y
  labels run/role/sentinel observadas. No adopta ni muta recursos; no acepta
  alias, prefijos ni nombres de otro run. El coordinador exige los cuatro
  ausentes inmediatamente antes de permitir que se retire sentinel.
- `inspectContainer({id})`: acepta solo ID Docker completo. Inspecciona por ID
  (nunca nombre/selector) y proyecta `{id,name,runId,role,state}` tras validar
  estado allowlisted, labels y nombre.
- `stopContainer({id,stopSeconds:3})`: confirma de nuevo contra el manifest
  run/role/nombre, solo permite parar estados activos, ejecuta
  `docker container stop --time 3 <id>` y deja la comprobación terminal al
  orquestador mediante el siguiente inspect.
- `removeContainer({id,force:false})`: re-inspecciona contra el manifest y
  exige estado `created|exited|dead`; ejecuta `docker container rm <id>` sin
  `--force`.
- `inspectNetwork({id})`: inspecciona el ID completo y devuelve exclusivamente
  el DTO de network normal o, si coincide con el sentinel esperado, el DTO
  sentinel. Para network normal valida nombre, run/role, driver, scope,
  `internal` y reduce los endpoints a IDs completos ordenados. Para sentinel
  expone `type:"network"`, valor de label sentinel (cadena vacía si falta),
  indicadores de presencia de labels run/role, y endpoints; no devuelve otros
  labels.
- `removeNetwork({id})`: re-inspecciona antes de mutar. Red del run: identidad
  exacta y sin endpoints; elimina con `docker network rm <id>`. Sentinel: ID y
  nombre únicos, label exacta, bridge/local/internal, sin endpoints ni labels
  run/role; elimina por ID al final. No usa filtros para borrar.
- Un `inspect` inexistente se representa `{absent:true}` solo cuando el proceso
  termina con código 1, stdout `[]` y stderr coincide exactamente con una de
  estas cadenas, para el tipo y el ID completos:
  `Error response from daemon: No such container: <id>`;
  `Error response from daemon: network <id> not found`;
  `Error response from daemon: No such network: <id>`; o
  `Error: No such object: <id>`. Se permite un LF final (que `execFile` añade),
  pero no otros prefijos/sufijos ni mensajes arbitrarios.
  Cada método devuelve DTO allowlisted o rechaza con códigos estables sin causa
  raw.

## Aceptación y pruebas

- El contrato simula `execFile` y verifica la secuencia endpoint/context/API,
  pin de `DOCKER_HOST`, `shell:false`, timeouts/buffer, comandos exactos,
  `ps --all`, filtros únicamente para enumeración, inspect por ID, stop `3s`,
  remove sin force, límites JSONL, proyecciones sin raw fields y error de
  ausencia/fallo saneado.
- El contrato de `inspectCanonicalNames` cubre cuatro ausencias exactas,
  nombre presente con labels exactas run-owned, labels ausentes/erróneas,
  tipo incorrecto, salida/lista no concluyente y error del daemon; ninguna
  coincidencia dudosa cuenta como ausente.
- Matrices negativas cubren endpoint remoto, context/API inválidos, IDs
  abreviados, identity drift entre list e inspect, campos alterados de
  Container/Network/sentinel, colisiones de ID entre tipos, variables secretas
  excluidas del entorno hijo, estados desconocidos, exceso de filas/salida,
  JSON inválido, errores que no son `not found`, y todo intento de mutación sin
  nueva inspección válida.
- Ejecutar contrato focal, Worker LAB, Worker completo, typecheck/lint y
  `git diff --check`. Después, usar el Engine local en una prueba de integración
  que cree solo recursos run-scoped sintéticos, llame al coordinador por el
  adaptador y confirme ausencia/sentinel; registrar las identidades y el
  resultado safe. No tocar resources ajenos ni arrancar contenedores de
  Grumphya/SonarQube para esta prueba.
- Esto no inicia el fixture/proxy, no prueba attach/readiness, TLS ni Chromium;
  esos son increments posteriores.
