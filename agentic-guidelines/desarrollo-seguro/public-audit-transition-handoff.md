# Punto de continuación: transición de auditoría pública

> Este handoff conserva checkpoints cronológicos. Los bloques fechados más
> recientes prevalecen cuando contradicen un checkpoint anterior; comprobar
> siempre el bloque de fecha más alta antes de ejecutar sus próximos pasos.

## Estado vigente (13 de diciembre de 2026)

### Checkpoint actual: broker de recheck Luna V2 aislado

- HEAD continúa en `2ca22c0 Assemble validated public audit ReportV2`; los
  cambios de transición posteriores siguen sin commit. Los untracked
  preexistentes `.pnpm-store/` y `apps/desarrolloseguro.worktrees/` no se han
  modificado. Docker no se usa en este checkpoint por la elección del usuario
  de avanzar con contratos/código puro mientras `docker.sock` esté denegado.
- Core bloquea rechecks HTTP/TLS/cabeceras salvo que una evidencia DNS del
  mismo hostname figure como `resolved`, `all_public`, `authorized`; DS-DNS-01
  conserva la posibilidad acotada de investigar DNS para un host observado.
- Worker añade broker aislado de recheck Luna V2. Acepta control enum, host
  observado, fase y refs validadas; exige la reserva de bytes global, limita
  cada recheck a 24 requests y 2 MiB y no devuelve errores crudos. El adapter
  `probe.observe` sigue siendo inyectado; no está compuesto con la red pinned ni
  con el capturador, por lo que este código todavía no puede hacer rechecks de
  red en producción.
- Hay integración con Responses API simulada → DNS autorizado → probe simulado
  → reserva del ledger → follow-up validado → advisory final. Verificación de
  este checkpoint: Core focal **13/13**; Worker focal **22/22**; build Worker,
  typecheck y lint Core/Worker, y `git diff --check` pasan.
- No se repitieron las suites completas, coverage, Sonar, LAB/Chromium ni
  integración Docker/PostgreSQL. El Sonar local queda sujeto al procedimiento
  obligatorio de snapshot cuando el daemon esté accesible. No hubo Luna real,
  CI, push ni deploy. La composición pública del entrypoint sigue deshabilitada;
  no se tocó auditoría privada, Grumphya, sello, certificación ni scheduler.
- Próximo bloque: servidor/probes fijos dentro del proxy efímero, lifecycle
  Docker one-shot en Worker y packaging LAB. La reserva anticipada de 2 MiB ya
  cubre el ledger; el proxy limita a 24 conexiones y 2 MiB recibidos. Seguir con
  prueba LAB real de egress controlado antes de integrar al Processor V2.

### Delta de continuación: contrato de control del proxy V2

- La revisión de la topología confirmó que recheck desde `TransportV1NetworkObserver`
  en el Worker violaría el límite de egress; no se modificó ese transporte.
- Se especificó que el recheck use un proxy efímero dedicado, invocado por un
  comando fijo `docker exec`, con hostname/control/fase enumerados, destinos
  fijados, sin seguir redirects, y reserva anticipada de 2 MiB en el ledger
  monotónico antes de lanzar el comando. La especificación está en
  `public-audit-luna-followup-v2.md`.
- Se añadió el parser V2 de request/result del control, con identity de análisis,
  run y request; allowlist de medidas por control; límite 24/2 MiB; errores
  enumerados; y rechazo de URL/path/método/headers, IP literal, campos extra,
  salida cruda y correlación incorrecta. Prueba focal **4/4**; build, typecheck,
  lint Worker y `git diff --check` pasan.
- Sigue pendiente el servidor/control dentro de la imagen proxy, el ejecutor
  Docker one-shot, cleanup, packaging LAB y el recorrido Docker real. La salida
  de producción continúa deshabilitada.

### Delta de continuación: reserva anticipada y cliente proxy Docker

- El broker ahora comprueba que identity.runId coincide con `RunV2.runId`, crea
  el request V2 antes de consumir cuota, reserva **2 MiB** del ledger antes de
  ejecutar la sonda y valida la respuesta proxy contra ese request. Ante reserva
  rechazada no invoca el adaptador; ante error o respuesta inválida no filtra
  diagnósticos ni los convierte en evidencia.
- Se añadió el cliente de control Docker V2. Deriva el nombre del contenedor a
  partir del UUID runId, inspecciona estado y labels de role/analysis/run antes
  de `exec`, usa una ruta CLI fija, stdin JSON acotado y stdout limitado a 8 KiB.
  Sus pruebas usan el runner simulado: no se llamó a Docker.
- Contratos/parser, broker, cliente y flujo integrado: **15/15**; build,
  typecheck, lint Worker y `git diff --check` pasan.
- El CLI y servidor de control proxy aún no están implementados ni empaquetados,
  así que el cliente no puede completar aún una sonda real. Lifecycle efímero,
  tests LAB, full suites, Sonar, push y deploy siguen pendientes.

### Checkpoint actual: validador causal y composición Worker V2

- HEAD local `217ce50` sobre `main`. El validador causal nuevo y ajustes de
  documentación están en el worktree sin commit ni push. Los directorios
  untracked preexistentes `.pnpm-store/` y `apps/desarrolloseguro.worktrees/`
  siguen intactos.
- Core incorpora `createPublicAuditCausalValidationV1`. La regla 404 solo se
  acredita si el mismo `evidenceRef` aparece en el hallazgo público y en la
  medición determinista de la solicitud documental inicial (branch `reject`,
  checkpoint `initial`, fase `before_consent`, request/document sequence 1,
  host solicitado y respuesta 404 completa). No atribuye intención ni trata
  de penalizar hallazgos candidatos, privados o legales.
- Validación: Core **934/934**; Persistencia **319 passed, 229 skipped**;
  Worker **2.296 passed, 2 skipped** y LAB **422/422**. Build, typecheck y lint
  de Core/Worker/Persistencia pasaron. PostgreSQL integration tests skip por
  falta de DB configurada.
- La composición Worker usa el catálogo Core por defecto y permanece
  deshabilitada en `worker-entrypoint.ts` hasta implementar el Processor V2.
  Docker socket sigue sin acceso; Chromium y Luna real no se ejecutaron. No hay
  recorrido Worker→PostgreSQL→API→informe de un job ni deploy.
- Próximo bloque: implementar el Processor V2 con las dependencias de captura
  aislada, Luna, agregación y cleanup; después habilitar la composición desde
  entrypoint y probar el flujo completo. El smoke de Docker real y posteriores
  gates de producción siguen pendientes.

### Checkpoint de proxy V2 y verificación del túnel sintético (13 de diciembre de 2026)

- Partida: commits locales `53aff6a` (topología preconnect) y `f5241f0`
  (attach del fixture y conexión del proxy). Esta reanudación añadió commits
  locales `e7dd0ea` (spec), `a8ed130` (sonda TCP), `7e4b145` (attach por rol e
  inspector final) y `6542f81` (orquestación readiness). La referencia remota
  no se ha actualizado. `.pnpm-store/` y `apps/desarrolloseguro.worktrees/`
  permanecen untracked e intactos.
- El proxy emite readiness solo tras bind y CONNECT `200` al fixture sintético
  por su alias fijo. El inspector devuelve `fixture-proxy-ready` únicamente con
  fixture y proxy activos y la configuración completa validada. Esta sonda es
  TCP dentro del proxy: todavía no demuestra ruta desde executor ni validación
  TLS desde Chromium.
- Contratos focales del lifecycle proxy y attach compartido: **26/26**; contratos
  LAB completos: **362/362**; `pnpm --filter @desarrolloseguro/worker test`, lint
  y typecheck pasaron. No se usó Docker ni egress externo en esta reanudación;
  a petición del desarrollador, el smoke real del Engine queda pendiente.
- No se ha iniciado executor/Chromium, no hay captura V2 integrada con Worker,
  ni análisis Luna, C4 desde un job real, informe E2E o despliegue. La API y
  persistencia V2 y el loop V2 existen, pero no está implementado el
  `PublicAuditProcessorV2` ni conectado el loop a `worker-composition.ts`; falta
  también la rama V2 de aceptación/retirada de consentimiento.
- Sin push, CI o deploy. No se alteraron auditoría privada, Grumphya, sello,
  certificación o scheduler.
- Próximo paso: cerrar/revisar y confirmar los cambios LAB sin Docker; después
  ejecutar la validación real del lifecycle cuando el socket esté disponible,
  y avanzar al executor/Chromium para probar TLS y ambas ramas de consentimiento.
  El primer piloto productivo requiere además processor V2, composición del
  Worker, recorrido PostgreSQL/API/informe, benchmark/coste, Lighthouse y gates
  locales antes de CI/deploy.

### Checkpoint de validación parcial y gate de nombres (13 de diciembre de 2026)

- Partida: `f8408c1`. Cambios de validadores por recurso y gate de cleanup
  canónico están en el worktree, aún sin commit. `.pnpm-store/` y
  `apps/desarrolloseguro.worktrees/` siguen untracked e intactos.
- `verifyLabExecutorV2SupportNetworkResourceInspection` y
  `verifyLabExecutorV2SupportContainerResourceInspection` validan un recurso
  cada vez para recuperar creaciones ambiguas. La proyección exige config
  estricta contra el plan y no equivale al recibo completo `support-created`.
- El cleanup ahora requiere que el inventario run-label esté vacío y que las
  cuatro inspecciones exactas por nombre (dos networks, fixture, proxy)
  confirmen ausencia justo antes de retirar sentinel. Si un recurso de nombre
  canónico está presente con label incorrecta/ausente o inspección incierta, se
  preserva sentinel. No elimina por nombre ni por labels.
- Contratos focales actuales: validadores **36/36**; cleanup+adapter **53/53**.
  Suite Worker completa: **2.248 passed, 2 skipped**; LAB **295/295**; lint
  completo, typecheck y `git diff --check` pasaron. Un intento sandboxed de
  LAB dio `EPERM` al abrir loopback y se repitió con acceso local.
- No se ha ejecutado Docker real ni cambiado redes/containers. El siguiente
  cambio implementará el coordinador que crea sentinel primero, redes internas
  y fixture/proxy como `created`, recupera respuestas ambiguas y compone
  `support-created`. No iniciar containers como parte de ese coordinador.
- La inspección por nombre canónico inmediatamente anterior al sentinel reduce
  la carrera de Docker, pero no puede eliminarla atómicamente. No se debe
  presentar esa limitación como ausencia de riesgo de carrera.
- Sin push/CI/deploy ni cambios en producción, auditoría privada, Grumphya,
  sello, certificación o scheduler.

### Checkpoint de attach/readiness standalone del fixture (13 de diciembre de 2026)

- Partida: commit `7c41a1d`, `main`, con el spec de lifecycle fixture ya
  committeado. Implementación, contratos y documentación de este incremento
  están en el worktree sin commit; no incluir `.pnpm-store/` ni
  `apps/desarrolloseguro.worktrees/`.
- `lab-executor-v2-local-docker-client.mjs` ahora expone `spawnAttached(id)`;
  solo genera `docker start --attach --interactive <64-hex-id>`, usando endpoint
  local/env ya pinneados, `shell:false`, stdio pipes y stdin cerrado. Los
  tests cubren argv fijo, env allowlistado y rechazo de selector/ID inválidos.
- `lab-executor-v2-fixture-attach-lifecycle.mjs` inspecciona el recibo
  `support-created` inyectado antes de start; solo arranca el fixture por ID
  completo y resuelve con marker byte-exacto y handle vivo. No compone estado
  runtime ni conecta el proxy. Observa errores/cierres de stdin/stdout/stderr y
  del child sin guardar contenido raw. Un deadline monotónico único de hasta
  15 s cubre inspección/start/readiness; cleanup posterior conserva el límite
  de 15 s por operación del coordinador y no se cancela con el deadline inicial.
- Los fallos de stream/process/timeout/abort llaman cleanup ownership-checked.
  El handle de sesión hace cleanup internamente y no acepta flags del caller
  como prueba de parada. El child Docker local solo recibe SIGTERM/SIGKILL si
  el cleanup confirma `cleanupComplete`, inventario vacío y sentinel retirado;
  incertidumbre mantiene el sentinel y el attach vivo.
- Contratos focales cliente + lifecycle: **33/33**; typecheck y lint completos
  del Worker pasaron; `git diff --check` pasó. La última suite completa Worker
  dio **2.248 passed, 2 skipped** y los contratos LAB **282/282**. El primer
  intento sandboxed falló en sockets Unix/loopback con `EPERM`; la repetición
  con permisos locales pasó. No se usó egress externo ni se instalaron
  dependencias.
- La revisión encontró y se corrigió la carrera de timer tardío (el handler
  contrasta el reloj antes de aceptar marker) y el cierre local que vencía su
  grace period (permite retry). Un fallo de stream durante cleanup de sesión
  ahora reutiliza la operación de cleanup y la terminación local activa. El
  snapshot `health` es inmutable; `handle.closed` resuelve aparte ante un close
  tardío del child.
- No se ejecutó Docker real: ningún container iniciado, red conectada, tráfico
  generado o servicio externo usado en este incremento. No hay cambio en
  producción, auditoría privada, Grumphya, sello, certificación o scheduler;
  tampoco push, CI o deploy.
- Próximo paso: revisión final del código y de este contrato; después probar en LAB
  con run UUID exclusivo: crear manifest/sentinel, start/readiness fixture,
  conectar proxy a su red browser, validar
  `verifyLabExecutorV2FixtureRuntimeInspection`, cleanup por ID y verificar
  inventario vacío/sentinel ausente. El proxy y Chromium permanecen sin start
  hasta gates propios posteriores.

### Checkpoint de cliente local Docker compartido (13 de diciembre de 2026)

- Partida: `707a1aa`, `main`, 229 commits ahead de `origin/main` antes de este
  incremento. El cliente y sus adaptadores están validados y pendientes de un
  commit local. La referencia remota no se actualizó.
- `lab-executor-v2-local-docker-client.mjs` centraliza endpoint/API local,
  entorno child reducido, `execFile` sin shell, límite combinado de salida y
  timeout. Se integró en el builder de imágenes (64 KiB) y cleanup (256 KiB),
  preservando sus interfaces inyectables. No admite el attach persistente, que
  requiere proceso streaming en una especificación aparte.
- Contratos focales del cliente/builder/cleanup: **45/45**; Worker completo:
  **2.248 passed, 2 skipped**; LAB **260/260**; typecheck, lint y
  `git diff --check` pasaron. Una revisión independiente detectó una regresión
  de cancelación durante preflight; se corrigió y la revisión final no encontró
  bloqueos adicionales.
- Smoke real de solo lectura con Engine **29.8.2/API 1.56**: preflight local
  correcto y `docker ps` devolvió **0 containers activos**. No se inició ni
  alteró container alguno. No se tocaron los stacks parados de SonarQube,
  Grumphya u otros proyectos.
- Próxima unidad: especificar y revisar el adaptador streaming de
  `docker start --attach --interactive` para el fixture sintético, con parser
  byte a byte `DS_LAB_V2_FIXTURE_READY <runId>\n`, deadline/cancelación y
  cleanup confirmado antes de cerrar el child local. Después conectar el proxy
  creado a la red del navegador y verificar el gate topológico completo. No
  iniciar proxy ni Chromium hasta que el fixture y su conectividad pasen esos
  gates.
- No se ha hecho push, CI ni deploy; tampoco hay cambio de producción o de
  auditoría privada, Grumphya, sello, certificación o scheduler.

### Checkpoint de adaptador Docker V2 (13 de diciembre de 2026)

- Partida: commit `3bc9a96`, `main`, 227 commits ahead de `origin/main` según
  el último conteo local. La referencia remota no se actualizó. El adapter y
  estas actualizaciones de documentación están pendientes de commit.
- Docker Engine **29.8.2**, API **1.56**, contexto local `desktop-linux` sobre
  socket Unix. La consulta normal del sandbox no accede al socket; el preflight
  elevado del adapter confirma endpoint local y fija `DOCKER_HOST`. No se inició
  container alguno ni se tocaron los resources detenidos de SonarQube/Grumphya.
- Adapter `lab-executor-v2-support-cleanup-docker.mjs`: environment child con
  allowlist, endpoint/API preflight, `execFile` sin shell, inventario limitado
  `ps --all`/`network ls` por run label, inspect por ID completo, revalidación
  del ownership antes de mutar y ausencia reconocida solo con mensaje exacto
  más el LF final que devuelve `execFile`. Requiere `Containers:{}` para probar
  red vacía. Contrato focal **13/13**.
- Worker completo: **2.248 passed, 2 skipped**; LAB **248/248**; typecheck,
  lint y `git diff --check` pasaron. Las ejecuciones sandboxed de suites con
  loopback/sockets dieron `EPERM`; las repeticiones locales elevadas pasaron.
- Integración real con UUID `0d55f8e3-aee3-4d72-9e5b-65c5a772d6a6`: creó solo
  una red interna vacía `fixture-network` y sentinel; cleanup por adapter
  confirmó la retirada de la red, inventario vacío y sentinel ausente. No
  arrancó containers ni generó tráfico. No cubre aún removal/stop de container
  en Engine; ese test se hará integrado con el siguiente lifecycle.
- Próxima unidad: lifecycle start/attach del fixture, con marker de readiness,
  timeout, cancelación y cleanup verificado. Mantener el egress cerrado y no
  arrancar otros stacks del Engine.
- Sigue sin haber push, CI ni deploy de esta transición; auditoría privada,
  Grumphya, sello, certificación y scheduler no se modificaron.

### Checkpoint previo al adaptador: cleanup de soporte V2 (13 de diciembre de 2026)

- Partida: commit `45965c8`, `main`, 225 commits ahead de `origin/main` según
  el último conteo local. La referencia remota no se actualizó en esta
  reanudación. Los cambios de este incremento todavía no están confirmados.
- Docker Engine **29.8.2** responde mediante consulta elevada de solo lectura;
  el sandbox ordinario no tiene permiso al socket `~/.docker/run/docker.sock`.
  `docker ps` no lista containers activos. `docker ps --all` muestra recursos
  detenidos/developments y un container SonarQube en estado `created`; no se
  inició ni modificó ninguno. No arranques recursos de Grumphya.
- El coordinador puro de cleanup ownership-checked ya está implementado con
  operaciones inyectadas: inventario run-scoped, inspección de identidad antes
  de mutar, stop por ID, retiro de containers y redes vacías por ID, verificación
  final y sentinel al final. Los recursos ya ausentes cuentan para idempotencia
  pero no aparecen como retirados. Un timeout de stop requiere reinspección;
  solo `exited`/`dead` permite continuar. No incluye adaptador Docker ni prueba
  contra Engine.
- Contrato focal final: **31/31**. En la primera suite LAB sandboxed hubo 7
  fallos `listen EPERM` en fixtures loopback; con permiso local, LAB pasó
  **217/217**. En la suite Worker sandboxed hubo 163 fallos por loopback/sockets
  locales; la ejecución autorizada posterior terminó en **2084 passed, 3
  skipped**, sin fallos. Tras los últimos ajustes, Worker final pasó **2.248
  tests, 2 skipped**, LAB **235/235**, typecheck, lint y `git diff --check`.
- La revisión independiente no encontró bloqueos de seguridad. Se ampliaron
  tests de identidad para cada campo de redes/sentinel y la respuesta ya no
  etiqueta recursos preexistentes ausentes como retirados.
- Próxima unidad: adaptar el puerto de cleanup al Docker CLI local y cubrir su
  contrato con Engine; después integrar el arranque/attach de fixture con
  deadline/monitor de marker. Mantener el Docker actual sin cambios hasta poder
  verificar ownership y sentinel de principio a fin.

### Estado de la iteración anterior

- Historial inmediato previo: `main` contenía los incrementos de
  inspection/readiness y estaba 225 commits por delante de `origin/main`, sin
  cambios rastreados pendientes; `.pnpm-store/` y
  `apps/desarrolloseguro.worktrees/` permanecen untracked e intactos.
- La ejecución anterior registró la suite Worker **2.248 tests, 2 skipped**,
  LAB **204/204**, typecheck, lint y `git diff --check`; ese resultado precede a
  este checkpoint.
- El gate `support-created` y el gate
  `fixture-running-proxy-connected` se mantienen descritos debajo como
  incrementos previos. No implican TLS listo ni autorizan por sí mismos iniciar
  proxy/Chromium.
- Sigue sin haber push, CI ni deploy de esta transición. Auditoría privada,
  Grumphya, sello, certificación y scheduler siguen fuera del alcance.

- `main` contiene los incrementos de inspection/readiness y quedará en 225
  commits por delante de `origin/main` tras guardar este checkpoint
  (`f5817641fd18d6c5e34da744e51909795085ac3a`), sin commits remotos nuevos
  pendientes. No hay cambios rastreados de implementación sin commit;
  `.pnpm-store/` y `apps/desarrolloseguro.worktrees/` permanecen untracked e
  intactos.
- Docker Engine 29.8.2 responde. No hay containers activos. Hay containers
  detenidos de LAB, SonarQube y Grumphya, además de otros proyectos; no se
  iniciaron ni modificaron. La imagen V2 identificada en el checkpoint de abajo
  sí existe localmente.
- En esta reanudación, la suite Worker pasó **2.248 tests, 2 skipped** y los
  contratos LAB pasaron **204/204**. También pasaron Worker typecheck, lint y
  `git diff --check`. La primera ejecución sandboxed falló en pruebas que
  necesitan sockets Unix por `listen EPERM`; la repetición local autorizada
  pasó sin usar egress hacia destinos externos.
- Nuevo gate puro `support-created`: valida fixture/proxy antes de start con
  reservas IP, estado, redes internas vacías, comando, entorno, hardening,
  puertos y mounts; devuelve recibo inmutable sin metadata raw. Contratos
  focales **32/32** pasaron. El probe con Docker Engine 29.8.2 creó los dos
  containers V2 solo en estado `created`; el recibo pasó y el cleanup por
  IDs/labels verificó cero recursos run-owned. No hubo start ni tráfico
  saliente.
- El parser puro de readiness ya existe y valida bytes incrementales exactos,
  run/rol, límites y EOF sin conservar stdout. Aún no se conecta a Docker: el
  lifecycle V2, `start --attach --interactive`, readiness de red y cleanup
  siguen pendientes. Con `--log-driver=none`, el stdout adjunto debe drenarse
  hasta el cleanup y cualquier byte posterior al marker debe fallar cerrado.
- Nuevo gate puro `fixture-running-proxy-connected`: contrasta fixture
  `running`, proxy `created` ya conectado a sus dos redes, snapshots raw de
  redes y containers y configuración con el plan. El recibo inmutable no afirma
  readiness TLS ni autoriza arrancar el proxy. Contrato focal **6/6**, LAB
  **204/204**, Worker **2.248 passed, 2 skipped**, lint, typecheck y
  `git diff --check` pasaron. No se hizo probe Docker de este nuevo estado; las
  pruebas no arrancaron containers y la consulta final `docker ps` quedó vacía.
- Sigue sin haber push, CI, deploy ni transición en producción. No se modificó
  auditoría privada, Grumphya, sello, certificación ni scheduler.

## Incremento: readiness de fixture/proxy V2 (13 de diciembre de 2026)

- `78052eb` guarda la puerta `support-created`; `df68d49` guarda los markers
  emitidos por fixture/proxy después del bind; `a01f35a` añade
  `lab-executor-v2-readiness-parser.mjs`, que reconoce el marker esperado
  byte a byte, sin materializar strings ni conservar stdout. El parser rechaza
  bytes posteriores al marker, rol/run incorrectos, CRLF y EOF parcial.
- `df68d49` cambió fixture/proxy para emitir
  `DS_LAB_V2_FIXTURE_READY <runId>` y
  `DS_LAB_V2_PROXY_READY <runId>` después del bind, con LF y sin contenido raw.
- Los contratos de markers fixture/proxy pasaron **17/17**; el parser, **9/9**.
  Worker completo pasó **2.248 passed, 2 skipped** y LAB **198/198**; también
  pasaron typecheck, lint y `git diff --check`. Antes de usar permisos locales,
  una ejecución sandboxed de LAB dio `listen EPERM` en fixtures loopback; la
  ejecución autorizada pasó. Docker no tiene containers activos.
- El lector streaming, timeouts, cancelación, start/attach, probes sintéticos,
  red runtime y cleanup siguen pendientes. Próxima unidad: lifecycle de attach
  del fixture con deadline de marker, monitor del proceso y cleanup verificado;
  requiere diseñar primero una limpieza V2 ownership-checked antes de arrancar
  cualquier servicio real.

## Checkpoint histórico: estado al reanudar (12 de diciembre de 2026)

- Fecha de registro: 2026-12-12.
- Goal: transición completa de auditoría pública V2. El smoke LAB V2 con
  Chromium real ya completó su recorrido sintético y cleanup.
- Rama: `main`. El último fetch confirma `FETCH_HEAD`=`f581764` como ancestro
  de HEAD; no hay commits nuevos de `main` pendientes de reconciliar. Los
  cambios estáticos de ese main ya están incluidos. Los cambios rastreados de
  esta reanudación quedaron en commits locales pequeños; no se ha hecho push,
  CI ni deploy de esta transición. El worktree no conserva cambios rastreados.
- `.pnpm-store/` y `apps/desarrolloseguro.worktrees/` permanecen sin seguimiento
  e intactos; no incluirlos en commits.
- No se ha modificado la auditoría privada, Grumphya, los contratos V1, sello,
  certificación ni scheduler.
- El último smoke creó recursos efímeros y los eliminó; verificación posterior
  confirmó cero containers, networks e imágenes run-owned y sentinel ausente.
  No se dejó ningún contenedor activo.

## Decisiones de producto vigentes

- Sustituir desde cero el motor de auditoría pública, sin fallback V1
  permanente. Mantener intactos informes históricos y reglas de certificación.
- El piloto aplica `public-audit-v1` solo a solicitudes públicas iniciadas por
  usuarios. Certificación y escaneos programados siguen en su flujo vigente.
- No enviar formularios ni POST/acciones de escritura a sitios auditados,
  incluso con datos sintéticos. Los envíos sintéticos solo se prueban en el LAB
  local.
- Captura bruta solo efímera en memoria aislada, máximo 16 MiB por análisis; no
  persistir tráfico bruto en este piloto. Se aplaza el volumen cifrado
  dedicado. El permiso de Docker Desktop quedó en 6 GB.
- Si un hallazgo legal está acreditado, gravedad mínima grave; conservar la
  gravedad crítica cuando corresponda. Un grupo causal tiene una sola
  penalización base, la de consecuencia acreditada más grave. La distribución
  se mide por organizaciones receptoras distintas, con identidad y recepción
  acreditadas; IPs/hosts/cookies/requests no bastan. Una captura esencial
  incompleta no produce cifra.
- Diseño de red ya autorizado: navegador aislado conectado solo a red interna,
  proxy fijo como único egress, reglas SSRF actuales. Para Chromium LAB se
  autorizó `libnss3-tools` solo en la imagen efímera LAB.
- No se añadieron dependencias npm. `libnss3-tools` solo está en la imagen LAB
  efímera bajo la autorización previa; el build puede contactar repositorios
  Ubuntu configurados.

## Cambios locales completados y commits recientes

- `353303e` especifica schemas exactos de frame executor V2.
- `402525d` añade presupuesto compartido de filas a navegación/network/TLS;
  mantiene límites compatibles con FactsV2 y no cuenta una actualización como
  fila nueva.
- `c85606f` usa deadline monotónico compartido en opener V2 y acota la espera
  del proxy al tiempo restante.
- `0eaa8c5` documenta los límites compartidos y deadlines.
- `9a0147b` resuelve `start` sin payload; URL únicamente en metadata.
- `c90a5dd` reconcilia el spec runtime metadata-only con la expansión de captura
  aprobada, manteniendo aislamiento y seguridad.
- `f56bcc9`, `0168abe` y `8ea02c4` definen e implementan una rúbrica Core V2
  separada. Corrige el caso legal crítico sin cambiar el cálculo V1; usa +2 por
  receptor adicional, máximo 30 por grupo, con un máximo estructural de 2.000
  organizaciones.
- `a594fc3` implementa el codec de frames V2 puro y actualiza documentación.
  Incluye framing incremental, 14 sources allowlisted, autorización antes de
  asignar payload, un frame por llamada, remainder como vista y rechazo de
  truncamiento/UTF-8 inválido/JSON duplicado/metadata inválida.
- `128a017` conecta el parser/assembler publicado ReportV2 con la rúbrica V2,
  incluyendo penalización por distribución acreditada y topes de gravedad.
- `15a0242` especifica el transporte duplex de streams Docker para V2.
- `bbbbed6` añade la state machine del host executor, admisión de cabecera
  antes de materializar payload, contadores compartidos de filas y codec de
  consentimiento/decisiones estructuradas.
- `26b8cae` añade el proceso Docker duplex binario V2.
- `0959277` añade el bridge host V2, las pruebas de contrato y actualiza este
  handoff/documentación.
- `0ab3a91` define la especificación del smoke LAB Chromium V2. La
  implementación del runner, imagen curada, fixture HTTPS, proxy allowlist y
  contratos se completó después en commits LAB. Playwright gestiona el perfil
  temporal; no se añade `--user-data-dir` manualmente.
- `4f0d62e` comparte row-budget, reserva, asignador y reloj monotónico entre
  ramas de la sesión.
- `292972d` añade el puente Playwright/CDP que compone el checkpoint inicial y
  falla cerrado por abort/deadline antes de producir el DTO.
- `dc2bbb7` integra el puente y Producer V2 en el smoke real Chromium LAB con
  módulos y hashes allowlisted y proxy sintético `:443`→fixture `:8443`.
- `0d5e2f1` alinea el fixture de lectura V2 del API con causas por checkpoint y
  la rúbrica V2.
- `7a1a3e8` documenta el alcance, el resultado del smoke y sus límites.

## Qué está implementado y qué no

Existe assembler RunV2, observador CDP metadata, apertura de topología Docker
V2 con `openBrowser` inyectado, codec de transporte, state machine host y
rúbrica ReportV2. Son módulos aislados y no constituyen todavía una auditoría
V2 ejecutable de extremo a extremo.

Existe el proceso Docker duplex, el bridge host y el smoke LAB Chromium V2. El
smoke real pasó: bundle y CA verificados; proxy/fixture listos; redirect HTTPS
302→200; rechazo de CA no confiable; rechazo de SAN incorrecto con CA confiada;
CONNECT no allowlisted denegado; egress directo bloqueado; topología y sentinel
comprobados; cleanup completo. Es una prueba sintética del seam Docker/Chromium,
no una auditoría de sitios públicos ni una captura completa.

No hay todavía captura pública V2 integrada con Worker/cola, persistencia, API
o vista de informe. El smoke no prueba estados de consentimiento, formularios,
payloads, cookies/storage, WebSockets, sendBeacon, iframes, scripts diferidos,
fuentes/Luna ni ejecución en producción. No se ha hecho push, CI ni deploy; no
hay nada de esta transición desplegado en producción. Auditoría privada V1,
contratos V1, certificación y scheduler no se modificaron.

## Comprobaciones conocidas

- Worker: suite completa repetida tras los últimos ajustes **2.096 passed, 2
  skipped**; la suite LAB contractual actual **63/63**.
- Las pruebas y contratos de auditoría privada/V1 permanecen sin cambios; no se
  modificó código privado ni se detectó una regresión en esos contratos durante
  este bloque.
- Después del presupuesto de filas/deadline: suites focalizadas **30/30**,
  Worker typecheck y lint focalizado pasaron.
- Rúbrica V2: módulo focalizado **9/9**; Core completo **921/921**, typecheck y
  lint pasaron.
- Host state machine + codec V2: suite focalizada **34/34**, Worker typecheck y
  lint completos pasaron.
- Proceso Docker duplex V2: suite Worker completa **2.089/2.089 ejecutadas**, 2
  skipped; LAB contractual **37/37**; typecheck, lint y `git diff --check`
  pasaron. La primera ejecución sandboxed falló en 163 pruebas por `EPERM` al
  abrir sockets Unix; la repetición autorizada con acceso local pasó.
- Bridge host V2: codec/host/duplex/bridge focalizados **38/38**, Worker
  completo **2.096 passed, 2 skipped**, LAB contractual **37/37**, typecheck,
  lint y `git diff --check` pasaron. Una revisión independiente no detectó
  bloqueos. El opener externo sigue siendo dueño del cleanup Docker; la
  integración debe confirmar cleanup también tras error/abort, no solo cierre
  exitoso.
- Smoke LAB V2: contratos focales **49/49**, suite LAB completa **63/63**,
  lint completo y `git diff --check` pasaron. Run Docker real pasó redirect,
  TLS/CA/SAN, proxy, egress, topología y cleanup. Verificación posterior:
  cero containers/networks/images run-owned y sentinel ausente. Comando:
  `sh scripts/run-public-audit-capture-chromium-smoke-lab-v2.sh`. Diagnósticos:
  `playwright_bundle_verified`, `ca_valid`, `proxy_ready`, `fixture_ready`,
  `redirect_302_final_200`, `tls_untrusted_ca`, `tls_hostname_mismatch`,
  `proxy_denied`, `egress_blocked`, `topology_valid`, `sentinel_survived`,
  `cleanup_complete`.
- Reanudación del 12 de diciembre de 2026: Worker suite completa **2.129
  passed, 2 skipped**, contratos LAB **74/74** y API **231/231**. Las primeras
  ejecuciones sandboxed de las suites con sockets locales dieron `EPERM`; las
  repeticiones autorizadas pasaron. Puente Playwright + sesión + opener:
  conjunto focal **32/32**, typecheck y lint pasaron. El fixture de lectura V2
  del API se actualizó con `sourceCauses` por checkpoint y la rúbrica V2 que
  exige el parser; la suite completa pasó con esa corrección.
- Tras añadir las dos regresiones de abort/plazo entre snapshot y composición,
  Worker volvió a pasar **2.131 passed, 2 skipped**, LAB **74/74**, conjunto
  enfocado **32/32**, typecheck y lint. El smoke real se repitió sobre este
  estado y devolvió `capture_checkpoint_produced`, redirect 302→200, TLS válido,
  CA/SAN rechazados, proxy y egress bloqueados, `topology_valid`,
  `sentinel_survived` y `cleanup_complete`. `docker ps` quedó vacío.
- Reanudación actual del 12 de diciembre: cliente Luna V2 y coordinador host
  V2 siguen probados solo con API simulada. Coordinador + host/bridge/action y
  cliente: **56/56** pruebas; Worker completo: **2.169 passed, 2 skipped**;
  LAB contractual **74/74**, Worker typecheck y lint pasaron. API completa:
  **231/231** con sockets locales autorizados. No se inició ningún contenedor
  persistente y `docker ps` permanece vacío. Commits de esta reanudación:
  `aac65a6`, `6360c68` y `2eac64d`.
- El smoke real `pnpm --filter @desarrolloseguro/worker lab:chromium-smoke-v2`
  ejecutó el puente y Producer V2 en Chromium: `capture_checkpoint_produced`,
  302→200, TLS válido, rechazos de CA/SAN, proxy denegado, egress directo
  bloqueado, topología y sentinel válidos y `cleanup_complete`. `docker ps`
  confirmó que no quedaron contenedores activos. El proxy acepta solo los
  hosts sintéticos de esta ejecución en `:443` y los conecta al fixture interno
  en `:8443`. Revisión independiente de seguridad sin hallazgos; la revisión de
  contrato encontró y se corrigió el guard de abort/deadline antes de componer.
- Este smoke no prueba el executor duplex del Worker, la secuencia completa de
  consentimiento, las fuentes ampliadas, persistencia, API o informe; no está
  desplegado ni conectado a producción.
- La ejecución sandboxed anterior de `test:lab` dio **56/62** porque seis
  fixtures HTTPS V1 no pueden bindear `127.0.0.1` bajo `EPERM`; la repetición
  con permisos locales tras los ajustes pasó **63/63**. La suite Worker
  completa y `pnpm lint` completo también pasaron con permisos locales.
- Cobertura de este smoke no implica captura completa ni integración con
  Worker/producción. No cubre navegación pública, consentimiento, formularios,
  APIs expandidas, WebSockets, beacon, storage, OOPIF ni scripts diferidos.
- No ejecutar push hasta reproducir localmente Worker/API/persistencia/privado,
  el recorrido integrado de captura (el smoke sintético ya pasó), SonarQube
  local y gates Lighthouse que correspondan. AGENTS.md
  exige SonarQube local desde Docker/dev image, nunca Java del host; Lighthouse
  mínimo 96 en Performance, Accessibility y Best Practices en escritorio y
  móvil. CI/deploy quedan para el gate final.

## Próximas tareas ordenadas

El siguiente bloque en curso es completar la rama reject descrita en
`public-audit-capture-rejection-driver-v2.md`. El cliente de Luna y el
coordinador host ya se conectan por una interfaz probada; aún falta capturar y
saneada la imagen en Chromium, conservar la Page entre checkpoints y conectar
el intercambio a la sesión Worker/duplex y al checkpoint posterior.

La revisión del seam duplex descubrió que el consumidor no podía saber si un
`consent_prompt` iría seguido por `consent_image`. El protocolo ahora define
metadata explícita `imageAvailable`, y el host exige la imagen correlacionada
antes de aceptar una decisión cuando el flag es true. Si es false, solo permite
la respuesta sin acción y marca consentimiento incompleto. La proyección local
actual declara `false` porque todavía no captura imagen. El bridge duplex aún
no está conectado a `PublicAuditCaptureSessionV2` ni a Chromium; el coordinador
Luna no es todavía parte de una ejecución productiva.

También existe un cliente Luna V2 stateless para la decisión de consentimiento,
con JSON Schema estricto, `store:false`, límites y `imageAvailable:true`
obligatorio para autorizar. Un coordinador host V2 ya empareja prompt e imagen,
invoca ese cliente una vez, envía una decisión cerrada y borra el buffer
transferido al terminar. Las pruebas usan dobles y `fetch` simulado; ninguna
llama la API real ni confirma tarifas. El coordinador aún no está integrado en
la sesión de captura ni en el driver Chromium.

1. **Completar rama reject V2:** mantener una Page/BrowserContext entre los
   checkpoints 0 y 1, conectar prompt/decisión del host, implementar captura
   saneada y revalidación accesible, y emitir el checkpoint 1 solo si un clic
   único se aplicó y la observación posterior cerró correctamente. Añadir LAB
   HTTPS sintético sin tolerar certificados inválidos ni tráfico externo.
2. Extender luego el driver a aceptación y retirada solo dentro de la
   especificación aprobada; mantener alcance en la URL solicitada, sin rastreo
   de enlaces. Añadir pruebas acotadas para peticiones/respuestas, cookies,
   storage, WebSockets, sendBeacon, iframes y scripts diferidos; declarar
   cobertura incompleta donde no haya prueba inequívoca.
3. Implementar captura de formularios con datos sintéticos y acciones seguras;
   no enviar registros, pagos ni acciones reales.
4. Conectar el opener/executor duplex del Worker con el mismo runtime validado
   en LAB y probar el recorrido completo hasta persistencia, sin producción
   todavía.
5. Integrar custodia efímera y fuentes saneadas, luego Luna con herramientas
   restringidas y sin secretos. En este piloto no persistir tráfico bruto.
6. Completar assembler/score V2, persistencia C4, API dedicada e informe web;
   añadir regresiones de historial V1, auditoría privada, certificación y
   scheduler.
7. Ejecutar recorrido integrado local, pruebas Worker/API/Postgres/privado,
   SonarQube local, Lighthouse y medición de coste con fixtures reales. Solo
   después de gates verdes continuar con push, CI y deploy autorizados y
   verificar por separado resultados post-deploy.

No queda una pregunta de producto bloqueante conocida. Si aparece una
ambigüedad nueva, continuar tareas independientes y formular una sola pregunta
con recomendación; no asumir autorización para dependencias, cambios de Grumphya
ni acciones de escritura a sitios externos.

## Actualización de continuidad: entrypoint V2 (13 de diciembre de 2026)

Esta actualización prevalece sobre las líneas anteriores que decían que no
existía un entrypoint V2. El host-flow y entrypoint ya están en commits locales
`c2ff0a2` y `bb9d841`; no se han publicado:

- Estos commits añaden el host flow de rechazo y el proceso hijo
  `public-audit-capture-session-executor-entrypoint-v2`. Todavía no se conectó
  al opener, al Worker productivo ni a API/persistencia. Los archivos incluidos
  en los commits son:
  - `agentic-guidelines/desarrollo-seguro/public-audit-capture-executor-entrypoint-v2.md`
  - `apps/desarrollo-seguro/worker/src/public-audit-capture-reject-branch-host-flow-v2.ts`
  - `apps/desarrollo-seguro/worker/src/public-audit-capture-reject-branch-host-flow-v2.spec.ts`
  - `apps/desarrollo-seguro/worker/src/public-audit-capture-session-executor-entrypoint-v2.ts`
  - `apps/desarrollo-seguro/worker/src/public-audit-capture-session-executor-entrypoint-v2.spec.ts`
- Existe además la especificación LAB pendiente de revisión/integración:
  `agentic-guidelines/desarrollo-seguro/public-audit-capture-executor-v2-lab.md`.
- Los cambios del entrypoint eliminan una espera de EOF que podía bloquear el
  cierre duplex después de emitir `closed`, validan que el reloj monotónico sea
  finito/no negativo antes de lanzar Chromium y traducen un resultado inválido
  a la causa terminal permitida `capture_protocol_failed`.
- El entrypoint aún no publica filas `headers`: los headers observados no tienen
  todavía un DTO propietario aprobado para el frame `checkpoint_fact`. Por eso
  su conteo es 0 y la cobertura queda incompleta (`headers_metadata_unavailable`);
  no se debe inferir completitud a partir del hecho de que el Producer haya
  observado headers.
- Validación más reciente: bloque focal de host-flow y entrypoint **19/19**;
  suite completa Worker **2.234 passed, 2 skipped** en 219 archivos aprobados y
  2 omitidos; contratos LAB **74/74**; Worker typecheck, ESLint focalizado y
  `git diff --check` pasaron. La suite Worker incluye las pruebas LAB
  contractuales, no un lanzamiento del Docker LAB.
- No se ha ejecutado Chromium LAB real contra este nuevo entrypoint. Docker está
  apagado; no se ha hecho push, CI ni deploy y no hay cambio de esta transición
  en producción. La suite inicial bajo sandbox dio `EPERM` en sockets Unix y
  runtimes de Docker; la repetición autorizada fuera del sandbox pasó. No se
  debe presentar ese resultado como prueba LAB real.
- No iniciar aún la integración API/persistencia ni conectar el opener: la
  especificación de entrypoint exige primero el recorrido Chromium real del
  hijo V2 con consentimiento, TLS y cleanup verificados. El siguiente paso es
  revisar e integrar `public-audit-capture-executor-v2-lab.md` con los contratos
  LAB existentes y resolver sus límites antes de implementar. Después, aplicar
  TDD para el proceso real, incluido el caso de reserva bloqueante y cleanup.
  Las pruebas de reserva y cleanup de este nuevo entrypoint siguen siendo una
  brecha conocida, no una corrección ya completada. Incorporar el hijo
  compilado al bundle y shim NSS LAB sin alterar V1, ejecutar el fixture
  sintético con el runner V2 sin pulls y verificar limpieza exacta. Solo tras
  ese gate, especificar y conectar opener→sesión→bridge; después integrar
  API/persistencia y ejecutar regresiones privadas, históricas, certificación y
  scheduler.
- `.pnpm-store/` y `apps/desarrolloseguro.worktrees/` continúan sin seguimiento
  y fuera de estos cambios; no incluirlos en commits.

## Actualización de continuidad: hardening V2 del Engine local (13 dic 2026)

- Commits locales de esta reanudación: `24ab8e1` fija el builder al endpoint
  Docker local y preflight de Engine API; `a897d79` valida el esquema de
  redes V2, su topología parcial y MAC locales; `3b1217c` añade el inspector
  contractual de containers; `18b64b7` exige el recibo compuesto antes de
  `docker start --attach --interactive`. No se hizo push, CI ni deploy.
- El builder real construyó localmente la imagen efímera
  `desarrolloseguro-public-audit-executor-v2:f2e49d54-ffd3-432b-8c5f-62974885c38e`,
  ID `sha256:a48344d0611255465a03bdc58642b32440bca972b80448832c2ef47fa78af63b`.
  Usó la base Playwright fijada ya presente, `--pull=false` y la única
  dependencia OS aprobada para LAB, `libnss3-tools`. La imagen mantiene labels
  run-scoped y se conserva para el siguiente smoke.
- Se midió salida real del Engine 29.8.2/API 1.56 mediante containers/redes
  sintéticas sin tráfico público. Antes del start, Docker deja vacíos los 15
  campos del endpoint; conectar una red al container `created` no asigna el
  endpoint. Al iniciar un proceso aparece la asignación IP/ID/MAC; `Aliases`
  solo contiene aliases explícitos y `DNSNames` incluye nombre, alias e ID
  corto. Los binds `readonly` reportan `Mode:""`, `RW:false`,
  `Propagation:"rprivate"`; los tmpfs figuran en `HostConfig.Tmpfs`, no en
  `.Mounts`. Todos los recursos de esos snapshots se eliminaron.
- El wrapper NSS V2 arrancó con una CA sintética RO, `network none` y stdin
  abierto sin enviar bytes del protocolo. Permaneció en `running`, sin stdout,
  stderr ni procesos Chromium (`docker top`: dos procesos Node), demostrando que
  el contenedor puede arrancar y esperar en el wrapper antes del frame binario
  `start`. El container y los certificados de prueba se retiraron. No se
  inició todavía una captura V2 contra fixture/proxy ni se verificó un frame
  completo.
- Validación local final de este bloque: `pnpm --filter
  @desarrolloseguro/worker test` terminó con exit 0; sus contratos LAB fueron
  **144/144**. No registrar un total de Vitest: la salida final se truncó.
  `pnpm --filter @desarrolloseguro/worker lint` pasó. La primera suite LAB en
  sandbox falló siete fixtures loopback con `EPERM`; la repetición autorizada
  pasó. No se instalaron dependencias npm.
- Docker no tiene containers activos. Hay redes Docker de proyectos/LAB previos,
  pero no se inspeccionó ni eliminó ninguna en esta reanudación. La imagen
  efímera V2 anterior permanece local. `.pnpm-store/` y
  `apps/desarrolloseguro.worktrees/` siguen untracked e intactos.
- Siguiente paso: conectar el allocator determinista de subnets/IPs estáticas
  con el plan de redes, argumentos Docker e inspecciones exactas; el módulo
  aislado ya existe, pero aún no gobierna la creación ni validación de recursos.
  La identidad exacta `Config.Entrypoint`/`Config.Cmd` ya se valida en las
  barreras pre-start/runtime y el planner exige `commandVerified: true`.
  También falta separar la conexión duplex del envío del frame `start`: el
  wrapper debe quedar bloqueado, inspeccionar sus endpoints runtime y solo
  entonces iniciar Chromium. Después se implementa el lifecycle con recursos
  fixture/proxy propios, readiness y cleanup exacto, y se ejecuta el recorrido
  sintético de consentimiento/checkpoints/cleanup. No conectar opener/Worker ni
  API/persistencia hasta que ese recorrido Chromium real pase.
- La imagen build y el smoke de espera son pruebas locales parciales, no una
  pieza desplegada. En producción sigue sin haber transición pública; no hay
  tráfico ni impacto en auditoría privada, Grumphya, sello, certificación o
  scheduler.

## Limitación pendiente del planner de red V2

El asignador y el planner puro generan subnets/IPs y argumentos de creación,
conexión primaria y conexión secundaria. Todavía no están conectados al runner.
`createLabExecutorV2DockerCreateArguments` aún no asigna la IP estática del
executor mediante `--ip`, el entorno del proxy aún no recibe
`DS_LAB_PROXY_HOST`, y las inspecciones pre-start/runtime aún no comparan
subnet, gateway y todas las IPs de resources con el mismo resultado del
allocator. No se debe arrancar el executor hasta cerrar y probar esas tres
conexiones.

## Reanudación y estado de containers (13 de diciembre de 2026)

- Se refrescó `origin/main`: `f5817641fd18d6c5e34da744e51909795085ac3a`
  (`feat: simplify Actualidad page heading`) sigue siendo ancestro de HEAD; no
  hay cambios remotos nuevos que reconciliar.
- Docker Desktop está disponible, pero no hay containers activos. Hay containers
  parados de un LAB Compose de hace 11 días y de Sonar local; no se arrancaron:
  los tests actuales no requieren servicios persistentes. Se iniciarán solo los
  recursos LAB V2 etiquetados por ejecución cuando el runner esté listo. Sonar
  local se iniciará únicamente para el gate de calidad final.
- El bloque de direcciones/inspección/planner tiene contratos **22/22** y el
  planner de argumentos pasó **4/4**; Worker LAB completo **155/155**; suite
  completa Worker terminó con exit 0; typecheck y lint pasaron. El bridge ya
  separa `attach → verifyRuntimeTopology → start` y bloquea `start` sin una
  autorización de inspección satisfactoria. Estos cambios siguen locales, sin
  push/CI/deploy. El allocator y planner aún no están integrados a Docker; el
  callback del bridge todavía debe conectarse al inspector contractual del
  runner. El smoke real del entrypoint V2 aún no se ha ejecutado.
- `.pnpm-store/` y `apps/desarrolloseguro.worktrees/` continúan untracked e
  intactos. No iniciar los stacks detenidos de Grumphya ni otros proyectos.

## Incremento LAB V2: IPs y soporte sintético (13 de diciembre de 2026)

- `origin/main` sigue en `f5817641fd18d6c5e34da744e51909795085ac3a`, ancestro de
  `main`; no aparecieron cambios remotos nuevos.
- Quedaron implementados y verificados los planners para subnet/IP estática,
  argumentos Docker de red, IP `--ip` del executor, entorno
  `DS_LAB_PROXY_HOST`, create args aislados de fixture/proxy y comparación
  exacta de subnet/gateway/IP/Entrypoint/Cmd/env en inspectores. El inspector
  pre-start exige `IPAMConfig: { IPv4Address: <IP del executor> }` con los demás
  campos del endpoint vacíos. Este shape se midió en Docker Engine 29.8.2/API
  1.56: `--network <red> --ip 10.255.67.3` conserva la reserva antes de start.
- Fixture y proxy V2 dedicados sirven solo el consentimiento GET local y el
  túnel `CONNECT` al fixture `public-audit-v2-fixture:8443`. Rechazan Host/SNI,
  paths, methods y authorities ajenas; los cuatro scripts runtime están
  allowlisteados y hasheados en el contexto de imagen, sin incluir contratos.
- Build de la imagen curada pasó localmente con base Playwright fijada y sin
  pull. Imagen run-owned disponible:
  `desarrolloseguro-public-audit-executor-v2:527e507f-2f04-4cdd-8075-39f5616316ee`,
  ID `sha256:d72c49e604b0f62fc392c1f12887bdc0ca6596b53bcb9e2e7768118092ba4fa7`.
  Se creó para el LAB local; aún no se inició con un container y queda por
  retirar en el cleanup final de ese run.
- Validación tras el bloque reunido: suite Worker completa exit 0, contratos
  LAB **181/181**, typecheck, lint y `git diff --check` pasaron. El probe Docker
  solo creó una red interna y un container en estado `created`, sin iniciar
  proceso ni egress; ambos recursos se retiraron por ID. Verificación posterior
  confirmó filters vacíos para su run ID y `docker ps` vacío. Networks antiguas
  de otros proyectos se dejaron intactas.
- Commits locales de este bloque: `04b2fb0` cablea y verifica direcciones
  estáticas; `2455593` añade fixture/proxy sintéticos; `081bd7f` los incluye en
  el bundle curado; `3bf9b5f` añade los argumentos de creación de fixture/proxy.
  No hay push/CI/deploy ni transición pública en producción. Auditoría privada,
  Grumphya, históricos, sello, certificación y scheduler no se modificaron.
- Próximo bloque: integrar la invocación Docker restringida, creation/start y
  readiness de fixture/proxy, topología secundaria del proxy, inspección
  compuesta, attach del executor, gate runtime real, frame start solo después
  de esa puerta, y cleanup ownership-checked con sentinel. Ejecutar el Chromium
  duplex completo y confirmar cero recursos run-owned antes de conectar opener/
  Worker productivo o avanzar a API/persistencia.
- `.pnpm-store/` y `apps/desarrolloseguro.worktrees/` siguen untracked e
  intactos; no incluirlos en commits.

## Incremento: inspección pre-start de soporte V2 (13 de diciembre de 2026)

- Se especificó y revisó la primera puerta antes de arrancar fixture/proxy.
  Raw Docker puede contener metadata estándar ajena; solo se validan los campos
  consumidos y el envelope/proyección cerrados, sin conservar metadata.
- Implementación local pendiente de commit en
  `lab-executor-v2-container-inspection.mjs` y
  `lab-executor-v2-network-plan.mjs`. Verifica las dos redes planificadas sin
  peers y fixture/proxy `created` en su red primaria, con IPAM estático,
  identidad, imagen compartida, comando, entorno, hardening y mounts exactos.
  No autoriza network connect, start, readiness ni tráfico.
- Contratos focales del inspector y plan de red: **32/32**; Worker completo:
  **2.248 passed, 2 skipped**, LAB **187/187**, typecheck y lint pasaron. El
  probe real Engine 29.8.2 validó fixture/proxy y redes en estado creado, sin
  iniciar procesos ni egress; cleanup completo por IDs/labels.
- Docker heredó las labels OCI source/version de Playwright, añadió opciones
  IPv4/IPv6 predeterminadas en las redes y omitió `HostConfig.Mounts` para el
  proxy sin mounts; la spec y los tests ya reflejan esos shapes observados.
- Próximo paso: lifecycle adapter V2 propio con ownership checks. No reutilizar
  allowlists del smoke V2; implementar después readiness attach por markers
  stdout, topología runtime, wrapper/duplex y cleanup probado. Ningún código de
  esta transición está desplegado en producción.

## Reanudación: rama de aceptación y retirada V2 (13 de diciembre de 2026)

- Commits locales añadidos: `7098765` especifica aceptación/retirada;
  `81ff54a` autoriza las acciones; `10331cd` valida resultados en el host;
  `bd40b72` captura evidencia para la intención solicitada; `60864ec` prueba el
  runtime; `6a7de24` prueba el calendario del entrypoint; `f43607b` implementa
  la rama y la conecta al entrypoint; `8caddaa` añade los módulos al bundle LAB
  y actualiza la documentación. No hubo push, CI ni deploy.
- La rama `accept_withdraw` reutiliza Page/contexto/CDP/proxy, ejecuta como
  máximo un clic accesible confirmado para aceptar y otro para retirar/rechazar
  globalmente, y captura los cinco checkpoints de su calendario. Si una acción
  no se aplica o es incierta, se detienen los checkpoints dependientes y queda
  una causa incompleta. Clic y recarga no acreditan persistencia.
- Verificación local completa del Worker: **2.282 passed, 2 skipped** en 223
  archivos Vitest; contratos LAB **362/362**; `lint`, `typecheck` y
  `git diff --check` pasaron. La primera suite en sandbox chocó con `EPERM` en
  sockets Unix/Chromium; con permisos locales de prueba ampliados pasó la suite.
  El primer pase completo de LAB encontró que faltaban dos módulos en el bundle
  curado; se añadieron y el pase final quedó verde.
- No se inició Docker ni se ejecutó el smoke real Chromium: el desarrollador
  eligió continuar con contratos/código puro mientras el acceso al daemon siga
  bloqueado. Sonar local tampoco se ejecutó en este bloque porque su flujo
  aprobado necesita el contenedor Linux Docker. El recorrido con Chromium/LAB
  sigue pendiente y esta rama aún no participa en análisis productivos.
- Sigue pendiente conectar el lifecycle LAB ownership-checked al executor,
  comprobar el protocolo duplex Chromium real y cleanup, e integrar opener →
  sesión → Worker/API/procesador → persistencia → informe. El Worker productivo
  todavía inicia el loop legacy; no existe recorrido público V2 de extremo a
  extremo. No hay porcentaje de producción atribuible a este incremento.
- La auditoría privada, Grumphya, históricos, sello, certificación y scheduler
  no se tocaron. `.pnpm-store/` y `apps/desarrolloseguro.worktrees/` permanecen
  untracked e intactos.

## Incremento: creación inspeccionada del executor V2 (13 de diciembre de 2026)

- Especificación previa: `public-audit-capture-executor-v2-executor-create-lifecycle.md`.
  `createLabExecutorV2ExecutorCreateLifecycle` exige `fixture-proxy-ready`, hace
  inspección fresca, emite argv fijo de create, y exige una inspección compuesta
  posterior exacta antes de devolver `executor-created`. No ejecuta start ni
  attach. Abort, timeout, output ambiguo, drift y cleanup incierto quedan en
  resultados seguros con retry ownership-checked.
- Contrato focal: **7/7**. LAB completo: **369/369** bajo permisos locales
  ampliados, porque siete fixtures loopback fallan con `EPERM` en sandbox.
  `lint`, `typecheck` y `git diff --check` pasaron. Docker y Chromium real no se
  ejecutaron, según la restricción vigente de continuar con código/contratos.
- Aún no se cablea el create lifecycle con el coordinador que genera recursos,
  no se ha iniciado el executor ni comprobado su protocolo duplex/runtime desde
  Chromium. No hay integración API → Worker V2 → Luna → persistencia → informe,
  ni pieza desplegada. Private audit/Grumphya/scheduler/certificación permanecen
  sin cambios. No incorporar `.pnpm-store/` ni
  `apps/desarrolloseguro.worktrees/`.

## Incremento: attach bloqueado e inspección runtime V2 (13 de diciembre de 2026)

- Especificación previa:
  `public-audit-capture-executor-v2-runtime-attach-lifecycle.md`.
  `createLabExecutorV2ExecutorRuntimeAttachLifecycle` exige create receipt,
  fresh pre-start inspection, abre el container por ID exacto con attach e
  stdin abierto para el futuro protocolo, sin enviar bytes; hace fresh runtime
  inspection y un `docker top` acotado. Acredita los dos procesos Node conocidos
  (wrapper y child), PID host del wrapper y ausencia de Chromium/procesos extra
  antes del frame start.
  El handle transfiere el mismo child una sola vez al futuro adapter duplex;
  el cliente mantiene `spawnAttached` cerrando stdin para fixture/proxy y añade
  `spawnAttachedOpenStdin` solo para executor. Cleanup ownership-checked se
  confirma antes de cerrar stdin/matar el CLI y admite retry.
- Contratos focales **24/24**, LAB **378/378** con permisos locales ampliados (el
  sandbox sin ellos produce 7 `EPERM` en listeners loopback), `lint`,
  `typecheck` y `git diff --check` pasan. Sin Docker real. El formato real de
  `docker top` y el comportamiento del Engine/Chromium quedan pendientes.
- El create y attach todavía no están compuestos en un runner único, el mismo
  child aún no se adapta al bridge duplex, y el protocolo start/captura
  consentimiento no se probaron en Docker/Chromium real. Persisten los huecos
  de Worker V2 Processor/composición, Luna→rúbrica, C4/informe integrado y
  visualización pública. No hay deploy ni impacto privado.

## Incremento: adaptador duplex para child attachado (13 de diciembre de 2026)

- Especificación previa: `public-audit-capture-duplex-attached-child-v2.md`.
  `adoptPublicAuditCaptureDuplexChildV2` reutiliza el child transferido por el
  runtime attach lifecycle, sin crear otro proceso Docker. Comparte las
  validaciones de deadline/abort/decoder del duplex existente y exige streams
  válidos más stdin todavía abierto. El bridge fue probado con ese mismo child:
  `start` solo se envía tras autorizar el gate de topología; gate fallido deja
  cero bytes salientes.
- Tests focales duplex+bridge **30/30**; `pnpm --filter
  @desarrolloseguro/worker test` terminó con exit 0 y LAB **378/378** con
  permisos locales ampliados; lint, typecheck y `git diff --check` pasaron. No
  se invocó Docker real. La salida completa de Vitest no se conserva aquí, por
  lo que se registra solo el estado exit 0.
- El runner aún no compone soporte/create/attach/bridge, no se envió frame en
  Docker y no se probó Chromium. No conecta Worker/API, Processor V2, Luna,
  persistencia ni el informe. Producción sin cambios.

## Incremento: adopción duplex del child ya attachado (13 de diciembre de 2026)

- Especificación previa: `public-audit-capture-duplex-attached-child-v2.md`.
  `adoptPublicAuditCaptureDuplexChildV2` valida y envuelve el child transferido
  por el lifecycle LAB sin ejecutar otro `spawn`/`docker start`. Comparte
  decoder, autorización de headers, límites, deadline y abort; no se apropia de
  cleanup Docker. Los tests del bridge reutilizan ese mismo proceso y mantienen
  el frame `start` cerrado hasta pasar `verifyRuntimeTopology`.
- Vitest focal duplex+bridge **30/30**; `pnpm --filter
  @desarrolloseguro/worker test` terminó exit 0 (incluye LAB **378/378** con
  permiso local para sockets), lint, typecheck y `git diff --check` pasaron. No
  se invocó Docker real.
- La composición real soporte→create→attach→bridge sigue pendiente; no se
  enviaron frames al Engine ni se lanzó Chromium. API/Worker V2 Processor,
  agregador Luna/rúbrica e informe integrado y visual no están listos para
  producción. Ningún cambio privado o de producción.

## Incremento: cleanup ownership-checked del executor V2 (13 de diciembre de 2026)

- Especificación previa: `public-audit-capture-executor-v2-owned-cleanup.md`.
  Los manifests permiten fixture/proxy/executor, incluso subconjuntos para
  reconciliación parcial. Antes de mutar se validan todos los descriptors,
  inventario run-labeled y nombres canónicos; ownership desconocido, nombre
  ocupado, forma malformada o inspección fallida bloquea todas las mutaciones y
  conserva el sentinel. Con ownership demostrado, cleanup es executor→proxy→
  fixture→redes vacías→sentinel, con IDs completos y nueva inspección por acción.
- Tests LAB **384/384**, suite Worker completa, lint, typecheck y
  `git diff --check` pasaron con permisos locales ampliados. El sandbox normal
  bloquea 7 sockets loopback con `EPERM`; no hubo llamadas a Docker real.
- La composición actual aún no comparte el contexto para usar este cleanup al
  ejecutar la cadena completa, pero el cierre por run ya incluye executor y
  evita limpiar peers si detecta ownership ambiguo. Sin deploy ni cambios a
  auditoría privada/Grumphya/scheduler/certificación.

## Incremento: retención local del certificado CA V2 (13 de diciembre de 2026)

- Especificación previa: `public-audit-capture-executor-v2-ca-certificate-retention.md`.
  Tras preparar TLS sintético se conservan exactamente `ca.pem` y `leaf.pem`
  (`0444`) y `leaf.key` (`0400`) dentro del directorio run-scoped `0700`. La
  clave privada de CA, serial, CSR y extensiones se eliminan. El executor monta
  host `<certificateDirectory>/ca.pem` readonly al target NSS fijo
  `/run/public-audit-lab/fixture-ca.pem`; fixture sigue usando hoja/clave.
- Suite Worker: Vitest **2.288 passed, 2 skipped**; contratos LAB **389/389**;
  lint, typecheck y `git diff --check` pasaron con permisos locales de loopback.
  Sin Docker real. La retención del CA corrige la discrepancia de que el executor
  esperaba importar un archivo que antes se borraba tras generar la hoja.

## Incremento: contexto scoped del support-run V2 (13 de diciembre de 2026)

- Especificación previa:
  `public-audit-capture-executor-v2-scoped-run-context.md`.
  `withSupportCreatedContext` se invoca solo después del recibo/handle válido,
  entrega por callback una proyección frozen del cliente local, plan, direcciones,
  identidad, rutas CA, resources y puertos acotados de inspección/cleanup. No se
  serializa ni añade al DTO normal; sin callback se conserva el contrato actual.
  Una excepción se reduce y el coordinator reconcilia el run.
- Está probado el callback exacto/frozen/one-shot, su ausencia ante fallos de
  preflight/recibo/adapters, saneamiento de excepción y que el contexto no sale
  por JSON. La revisión detectó que el `supportRun` anidado solo estaba frozen
  superficialmente; se corrigió con una proyección validada y pruebas de
  inmutabilidad profunda antes de cerrar este incremento. Contrato focal **14/14**,
  LAB **389/389**, lint y typecheck pasan. Un intento de la suite Worker completa
  dentro del sandbox produjo **2.124 passed, 163 failed, 3 skipped**; los fallos
  observados son `EPERM` al crear sockets Unix/loopback y lanzar Chromium. No se
  repitió con permisos ampliados por el límite vigente de trabajo en contratos y
  código puro. No se usó Docker.
- El callback habilita la siguiente composición pero aún no la ejecuta. Sigue
  pendiente encadenar support → fixture/proxy → executor create/attach → child
  duplex → bridge, revalidar runtime justo antes de `start` y hacer Chromium
  real. Todavía no hay worker público V2 en producción, API end-to-end ni informe
  visual. Grumphya, auditoría privada y certificación/scheduler sin cambios.

## Incremento: composición LAB V2 hasta runtime-attached (13 de diciembre de 2026)

- Especificación previa: `public-audit-capture-executor-v2-runtime-composition.md`.
  La composición continúa desde el callback scoped y encadena fixture/proxy,
  proxy-ready, executor create y runtime attach con el mismo cliente, IDs del
  run y puertos de inspección/cleanup existentes. Resultado expone solo recibo
  seguro y handle one-shot para transferir el proceso; no filtra contexto, cliente
  Docker, rutas ni salida raw. Todavía no manda bytes de protocolo ni Chromium.
- Contrato focal **9/9**, suite LAB **398/398**, lint, typecheck y diff-check
  pasaron. Suite LAB se ejecutó con permisos locales de loopback; no ejecutó el
  daemon. El smoke Docker/Chromium y worker completo siguen pendientes (la suite
  Worker completa tuvo los fallos EPERM indicados en el incremento anterior).
- La revisión detectó y corrigió cierre incompleto si el callback faltaba o el
  recibo de soporte era malformado; también se conserva `inventoryEmpty` en los
  fallos. Siguiente paso: adoptar el mismo child con
  `adoptPublicAuditCaptureDuplexChildV2`, hacer attach, reinspeccionar topología
  runtime inmediatamente antes de `bridge.start()`, y probar navegación
  sintética. No production Worker/API/UI, ni deploy.

## Incremento: arranque duplex protocol-ready V2 (13 de diciembre de 2026)

- Especificación previa: `public-audit-capture-executor-v2-duplex-start.md`.
  Se añadió un callback runtime scoped y frozen que relee las dos redes, tres
  containers y `docker top`; valida el mismo executor/run y solo acepta wrapper
  y session Node exactos con Chromium ausente. El bridge adopta el mismo child,
  verifica esa topología y envía `start` solo después del gate. Host, URL y proxy
  están fijos a la fixture sintética; no hay checkpoint ni navegación en este
  incremento.
- Contratos focales runtime **13/13** + duplex **8/8**; suite LAB **410/410**,
  lint y typecheck pasan. Los casos cubren topology drift, ausencia de callback,
  retry de cleanup y mutación concurrente de identity. No se usó Docker real;
  Docker/Chromium, Sonar, CI y deploy siguen pendientes.
- El próximo incremento puede enviar el primer checkpoint solo a la fixture
  sintética y validar la observación de página antes del flujo de consentimiento.
  Sigue sin Worker/API productivos, Luna integrada, informe o deploy. Auditoría
  privada, Grumphya, históricos, sello, certificación y scheduler intactos.

## Incremento: host-flow de rechazo sobre bridge iniciado V2 (13 de diciembre de 2026)

- Especificación previa: `public-audit-capture-reject-branch-ready-flow-v2.md`.
  Se añadió un entrypoint que reutiliza el host-flow de rechazo sin repetir
  attach/verify/start. El handle del LAB acepta `runRejectBranch(client)` una
  vez; recibe el cliente explícitamente y proyecta solo estados y conteos
  saneados. En errores, el abort del bridge limpia los recursos del mismo run.
- Host-flow focal **15/15**, contrato duplex **10/10** (incluye el host-flow
  compilado con eventos sintéticos), build, lint y typecheck pasaron. Suite LAB
  **412/412** pasó al habilitar listeners loopback locales; no se usó Docker
  real ni Luna real.
- Próximo paso: hacer ejecutable este flujo desde la CLI LAB con cliente Luna
  configurado explícitamente y realizar el smoke contra fixture HTTPS
  sintética. Sigue sin tráfico de usuario, Worker/API productivos, persistencia,
  informe ni deploy.

## Incremento: CLI del rechazo sintético LAB V2 (13 de diciembre de 2026)

- Especificación previa: `public-audit-capture-executor-v2-reject-lab-runner.md`.
  Se creó el comando `pnpm --filter @desarrolloseguro/worker lab:reject-v2`:
  construye la imagen fijada, genera identidades únicas, comparte el ledger
  16 MiB con Luna y runtime, ejecuta el host-flow real y limpia runtime e imagen
  con verificación de ownership/ausencia. La API key entra por `OPENAI_API_KEY`
  en el proceso host y no se proyecta al entorno Docker; stdout solo incluye el
  resumen saneado o código de etapa. No fija dominios variables ni egress libre.
- Contratos focales builder/runner **29/29**, suite LAB **420/420**, build,
  lint, typecheck y `git diff --check` pasan. El comando solo devuelve exit
  code cero si la fixture confirma rechazo, acción aplicada y checkpoint
  posterior completo; las pruebas cubren rechazo no confirmado y checkpoint
  incompleto, y confirman que limpia runtime e imagen.
  Sin API key, la CLI termina antes
  de Docker y emite solo `lab_runner_input_invalid`. No se ejecutó el comando con
  Docker, ni se hizo petición real a Luna.
- Próximo paso: ejecutar esta CLI cuando el daemon esté disponible y seguir el
  recorrido desde navegador real de fixture hasta cleanup; después integrar el
  mismo runner con el Worker/API y mantener el gate privado. Sonar, CI y deploy
  siguen pendientes; producción no cambia.

## Incremento: verificación de navegación en el runner V2 (13 de diciembre de 2026)

- La especificación del runner exige comprobar la evidencia saneada de ambos
  checkpoints: solicitud inicial HTTPS y navegación documental posterior a la
  acción, ambas en el hostname sintético fijado y con respuestas 200. La
  fixture envía el formulario GET; no hay redirect HTTP en ese flujo. Como el
  contrato de navegación elimina rutas, el runner no afirma comprobarlas.
- El resumen solo añade `fixtureNavigationVerified`; host, URL y evidencia bruta
  no se proyectan. Sin evidencias, host distinto o evidencia mal formada, el
  runner falla con `capture_observation_incomplete` y completa cleanup.
- Contratos focales **8/8**, lint y `git diff --check` pasan; suite LAB **422/422**
  pasa con listeners loopback locales. Docker y Luna real no se ejecutaron por
  el bloqueo de acceso al daemon. Producción no cambia.

## Incremento: composición opcional del worker público V2 (13 de diciembre de 2026)

- Se añadió `createPublicAuditWorkerCompositionV2`: en estado deshabilitado no
  crea stores ni processor; habilitado construye solo los adapters públicos y
  el loop V2. Exige `causalValidation` confiable y falla cerrado cuando falta.
- `createScanWorker` acepta el tercer argumento interno opcional. Si recibe la
  composición habilitada, añade el loop público junto al privado y scheduler.
  Los tres loops reciben una señal derivada común; una falla aborta esa señal,
  espera el cierre de todos y se propaga. `close` comparte una sola promesa para
  terminar el Pool. El comportamiento por defecto permanece privado + scheduler;
  `worker-entrypoint.ts` no activa aún el loop público.
- El entrypoint sigue deshabilitado hasta implementar el Processor V2 y el
  validador causal Core. La evidencia existente no vincula una evidencia de
  red 404 con la navegación de la URL solicitada (solo conserva host/secuencia
  por separado); no se inventó esa relación.
- Contratos focales de composición/orquestación **6/6**; suite Worker **2.295
  pasadas, 2 omitidas**; LAB **422/422**; build, typecheck, lint y
  `git diff --check` pasan. Sin Docker ni Luna real. No se conectó PostgreSQL
  de producción ni se modificó la auditoría privada.
- Siguiente paso: especificar y añadir correlación de evidencia suficiente para
  validar la regla de URL solicitada/404; después implementar el Processor V2
  y solo entonces habilitar la composición desde el entrypoint. El runtime de
  Chromium y su smoke real siguen pendientes del acceso al daemon.

## Incremento: correlación causal para el 404 de la URL solicitada (13 de diciembre de 2026)

- Especificación previa en `public-audit-causal-validation-v1.md`. Core valida
  `requested_url_unavailable_404_v1` usando el mismo `evidenceRef` en evidencia
  pública y `RunV2.deterministicMeasurements`. Solo acepta el primer documento
  solicitado en estado 404 completo; rechaza navegación posterior, redirect
  destination, otro host/fase/recurso/status/ref, candidates y findings que no
  sean técnicos.
- La composición Worker obtiene por defecto la allowlist y función confiables
  de Core; no requiere que HTTP, sitio o Luna suministren reglas. Este validador
  solo confirma relación de evidencia: no clasifica una conducta como legal ni
  asigna penalización.
- Pruebas focales Core **17/17**, Core completa **938/938**, Persistencia
  **319 passed/229 skipped**, Worker **2.296 passed/2 skipped**, LAB **422/422**;
  build/typecheck/lint de los tres paquetes pasan. PostgreSQL omite pruebas que
  requieren una instancia configurada. Sin Docker, Chromium o Luna real.
- No está comprometido todavía este incremento. Próximo paso: Processor V2 y
  su integración con runtime de captura y assemblers versionados.

## Incremento: seguimiento textual y broker de fuentes Luna V2 (13 de diciembre de 2026)

- Se añadió el contrato Core `public-audit-luna-followup-v2`: un follow-up de fuente se liga a sourceRef/version y refs de evidencia exactas, limita texto no confiable a 32 KiB UTF-8 y excluye URL/metadatos libres. El resultado de recheck valida host/control/fase y medidas tipadas, con límites propios de 24 requests y 2 MiB.
- Worker incorpora cliente Responses V2, timeout/cancelación durante lectura, respuesta limitada a 256 KiB y `store:false`; dispatcher que atiende a lo sumo una rama fuente o recheck; y broker de fuente que usa el lector HTTPS del catálogo fijo, devuelve solo hash/texto/ref/version y falla sin segunda inferencia cuando la fuente falta o excede cuota. No usa el flujo Luna V1. La implementación de broker de recheck, contabilidad global y conexión con Processor V2 siguen pendientes; la visión sigue deshabilitada.
- La prueba integrada de cliente HTTP simulado → fuente registrada simulada → follow-up validado → advisory final pasa. Core completa **942/942**; Worker completo **2.221 passed/2 skipped** al repetir con permisos locales para sockets/Chromium. Build, typecheck, lint y `git diff --check` pasan. Sonar local no se ejecutó por falta de Docker; no se ejecutaron containers ni llamadas reales a Luna.
- Continúa sin processor V2, C4/API conectadas, informe ejecutable, CI/deploy ni resultado de producción. La rama sigue en código de transición sin activar. No se modificaron auditoría privada, rutas, autenticación, datos privados, certificación ni scheduler.
- Próxima tarea: broker de recheck V2 con destino autorizado y límites comprobables; después integrar advisory/fuentes/rechecks con evaluación determinista y Processor V2. La estimación para la primera prueba productiva permanece aproximadamente **20–30% del camino completado**, no implica disponibilidad en producción.

## Incremento: probes deterministas y lifecycle del proxy de recheck V2 (13 de diciembre de 2026)

- Especificación previa: `public-audit-luna-followup-v2.md`, ampliada con lifecycle one-shot. Worker añade el protocolo de control loopback V2 y CLI fijo; el broker reserva 2 MiB antes del comando, valida identidad/run y parsea resultado tipado. El proxy implementa probes fijos DNS, TLS/versiones, HTTP HEAD y cabeceras; no sigue redirects ni exporta IPs, cabeceras crudas o cuerpos. El opener define container efímero por run con digest de imagen, egress network configurada, sin puertos/mounts, filesystem read-only, usuario sin privilegios, capacidades descartadas, cuotas y cleanup condicionado por labels de ownership. La bandera de entrada está apagada por defecto.
- Los casos focales cubren protocolo, broker, cliente, servidor/CLI, probes, opener y entrypoint. El builder LAB copia y verifica hashes de entrypoint/CLI/servidor/probe/protocolo recheck; el smoke contractual importa esos módulos. Tests locales que requieren sockets pasaron al habilitar permisos solo para loopback. No se usó Docker, no hubo egress público ni llamadas reales a Luna.
- Se compuso la sesión Worker: valida advisory, host y DNS antes de ejecutar; reserva los 2 MiB antes de abrir el proxy y de cualquier `docker exec`; encadena opener→cliente→broker y no entrega el follow-up si falla cleanup. Entrada del proxy y builder LAB incluyen control/artefactos V2, con hash e import contractual.
- Contratos focales proxy/probe/opener/sesión **36/36**; suite Worker **2.353 passed, 2 skipped** y LAB contractual **422/422**; build, typecheck, lint y `git diff --check` pasan. Tests locales que requieren sockets pasaron al habilitar permisos solo para loopback. No se usó Docker, no hubo egress público ni llamadas reales a Luna.
- Límite: la sesión aún no está compuesta con el Processor; el smoke Docker importa módulos pero no inicia el control ni ejecuta probes contra la fixture. TLS/HTTP cuentan con fixtures simulados, no hay smoke real de Chromium/egress. Persistencia/API, informe, benchmark/coste, corte y limpieza legacy siguen pendientes.
- Próximo paso: extender el LAB para ejecutar el control y probes contra fixture sintética (incluidos SSRF, cuota, ownership y cleanup) y correrlo cuando Docker esté accesible. Después conectar la sesión al Processor V2, no a las rutas legacy.
## Reanudación: Luna V2 y contrato de advisories (13 de diciembre de 2026)

- Confirmado: el checkout `main` está en `bd90bd5` y contiene por ascendencia
  la punta local conocida `origin/main` (`f581764`); los cambios recientes de
  contenido estático ya están integrados. No se refrescó la rama desde red.
- En esta reanudación, Docker devolvió permiso denegado en `docker.sock` y el
  desarrollador eligió continuar con contratos/código puro. No se ha intentado
  reiniciar el daemon ni abrir el socket. El smoke LAB real y Sonar local siguen
  pendientes; no afirmar paridad runtime ni despliegue.
- Se actualizaron `public-audit-processor-v2.md` y se añadió
  `public-audit-luna-candidate-advisories-v2.md`. La especificación del
  processor estaba desfasada: ahora cita Luna Responses V2 text-only, su único
  follow-up permitido y visión deshabilitada. La nueva especificación mantiene
  las candidaturas del advisory como pistas no puntuables, referenciadas y
  separadas de findings/fact groups/rúbrica. Aún no se implementó ese campo ni
  se integra el processor.
- El último avance de código confirmado continúa en `bd90bd5`; en ese checkpoint
  se reportaron Core 943/943, Worker 2353 pasaron y 2 omitidas, LAB contractual
  422/422 y foco de recheck 36/36. No se han repetido aquí desde entonces.
- Estado de entrega estimado para piloto desplegable: **aprox. 30%** (rango
  razonable 25–35%). Ya hay contratos V2 y módulos aislados de captura,
  proyección, Luna y control de rechecks; falta el processor integrado, runtime
  LAB real, persistencia/API, presentación y recorrido completo, Sonar/Lighthouse,
  CI, deploy y comprobaciones post-deploy. **No hay funcionalidad nueva en
  producción.** Es una estimación de hitos, no una métrica de código.
- Hueco detectado antes del processor: el advisory Luna V2 contiene candidatos
  pero no existe traducción definida a findings. No deben convertirse en
  hallazgos puntuables ni permitir un score 100 por omisión. Se acordó
  publicarlos como `modelAdvisories` no puntuables, con copia estática y
  referencias verificadas.

## Delta: contrato Core para pistas no puntuables (13 de diciembre de 2026)

- TDD implementado: `PublicAuditPublishedReportV2` exige ahora
  `modelAdvisories`; el parser público, el parser con Run y el parser de
  persistidos verifican UUIDs, categorías/códigos cerrados, referencias locales
  únicas y límite 100. No incorpora severidad/certeza y la rúbrica no consume
  este array. Worker tiene un proyector que acepta únicamente un terminal
  `candidate_report` validado de Luna V2; no reutiliza una petición de
  herramienta tras unavailable/cancelled ni publica contenido libre.
- El ReportAssembler V2 copia ese array a DTO, donde Core vuelve a validar
  referencias. La UI V2 ya representa las pistas en una sección separada, con
  textos cerrados, citas y una aclaración de que no alteran nota ni acreditan
  infracción. Persistencia y API mantienen la forma validada; se actualizaron
  sus fixtures. La ruta completa aún no recibe advisories porque el Processor
  V2 no está integrado.
- Verificación final de esta reanudación: Core **945/945**; Web **306/306** y
  política de páginas estáticas; Persistencia **319 pasaron, 229 omitidos**; API
  **231/231**, incluidos sus tests HTTP de loopback ejecutados fuera del
  sandbox; Worker focal de proyector + ReportAssembler **9/9**. Build,
  typecheck y lint de Core, Web, Worker, Persistencia y API pasan. `git diff
  --check` pasa. La suite Worker completa no se repitió: el intento previo tuvo
  **2.189 pasaron, 168 fallaron y 3 omitidos** bajo restricciones de socket,
  Chromium/runtime y Docker. No se repitieron Sonar ni LAB runtime.
- La traducción de compatibilidad hacia V1 solo sirve para validar campos
  compartidos: el DTO V2 publicado conserva causas técnicas y diagnósticos
  genéricos separados.
- Los lectores Core aceptan informes históricos V2 sin `modelAdvisories` y los
  normalizan a una lista vacía. Los escritores nuevos incluyen el array; una
  propiedad presente pero inválida sigue rechazándose. Hay regresión para
  lectura pública, publicada y almacenada.
- La estimación continúa en torno a **30%** (rango 25–35%) hasta una prueba en
  producción. La UI y los validadores API/persistencia aceptan la forma nueva,
  pero aún no hay salida del Processor V2 que la alimente. Siguen pendientes
  Processor integrado, LAB real, recorrido completo, Sonar/Lighthouse,
  benchmark/coste, corte, CI, despliegue y comprobaciones post-deploy.

## Reanudación: revisión del contrato causal de 404 (13 de diciembre de 2026)

- Confirmado en este checkout: `main` está en `cb8ee42`; los únicos cambios
  locales ajenos a la transición siguen siendo `.pnpm-store/` y
  `apps/desarrolloseguro.worktrees/`, ambos sin tocar. Docker continúa
  devolviendo `permission denied` en `docker.sock`; se respeta la decisión de
  avanzar con código puro y no se intenta iniciar ni modificar Docker.
- Al preparar el Processor V2 apareció una incompatibilidad que habría hecho
  fallar informes legítimos: el evaluador de URL 404 acepta el documento
  terminal tras redirects/navegación documental y evidencia de ambas ramas,
  pero el validador causal aceptaba solo la primera respuesta directa de
  `reject`. La revisión confirmó que `requested_url_final_http_404_v1` (regla
  de disponibilidad) y `requested_url_unavailable_404_v1` (regla de agrupación
  causal) identifican responsabilidades separadas; no se deben renombrar para
  hacerlos coincidir.
- Se actualizó `public-audit-causal-validation-v1.md` antes de cambiar código:
  la validación deberá recibir el contexto exacto de admisión por un canal
  efímero bajo lease, correlacionar el terminal 404 con navegación y mediciones
  de ambas ramas, agrupar corroboración en un solo hecho, y descartar el
  contexto antes de persistir. Ninguna URL completa se agrega al DTO ni al
  histórico. Todavía no hay implementación ni pruebas de esta alineación.
- El último bloque implementado está en los cinco commits
  `8b0f184`–`cb8ee42`, no en `bd90bd5` como indicaba el checkpoint anterior.
  Core/Web/Persistencia/API y pruebas focales Worker pasan según la validación
  del bloque previo; no se repitieron aquí. No se repitieron suites completas,
  LAB, Sonar ni validaciones dependientes de Docker en esta reanudación.
- El avance hacia una primera prueba productiva continúa aproximadamente en
  **30%** (25–35%). Nada nuevo está desplegado. Siguiente: cerrar esta
  especificación de extremo a extremo y alinear Core→Processor→Worker→C4 con
  prueba de que el contexto no se almacena; después seguir con el Processor y
  el recorrido completo.

## Delta: contexto de admisión efímero hasta C4 (13 de diciembre de 2026)

- Core expone el contexto interno `PublicAuditRequestedUrl404AdmissionContextV1`
  y lo pasa al validador causal solo durante la validación del agregado. El
  validador reutiliza el evaluador de respuesta terminal: exige URL canónica
  introducida y abierta sin divergencias; correlaciona evidencia publicada con
  medición determinista; y acepta una sola referencia causal que puede cubrir
  una o ambas ramas. Se ajustó el caso directo para exigir secuencias iniciales
  1/1; no permite atribuir una respuesta posterior al documento solicitado.
- El resultado interno del Processor V2 ahora exige el contexto de admisión;
  el Worker lo compara con la claim y requestId antes de publicar. C4 lo recibe
  como argumento transitorio, valida hostname/requestId/URLs y lo entrega al
  parser causal. La serialización SQL sigue incluyendo solo Run, Facts y
  Report; prueba de persistencia confirma que `/requested` no se envía a SQL.
  ReportAssembler admite el contexto como argumento y no lo agrega al DTO.
- Verificación focal: Core **42/42**, Persistencia **6/6**, Worker **17/17**;
  typecheck y lint pasan en Core, Persistencia y Worker. Suites completas:
  Core **947/947**; Persistencia **319 pasaron, 229 omitidas** por configuración
  PostgreSQL; Worker **2.190 pasaron, 168 fallaron, 3 omitidas**. Los fallos
  observados incluyen `EPERM` al abrir sockets Unix y Chromium/red local en el
  sandbox; no se atribuyen al cambio sin poder reproducirlos en runtime. LAB
  Docker, Sonar y runtime real no se ejecutaron.
- Límite: no existe aún el Processor V2 que genere este contexto y componga el
  evaluador con captura, hallazgos y ensamblado. C4 solo valida el contexto
  recibido; su obtención bajo el mismo lease y el recorrido de publicación no
  están integrados. No hay despliegue. El avance se mantiene aproximadamente
  **30%** (25–35%).

## Siguiente contrato: método HTTP en CaptureFactsV2

- Al iniciar la proyección de evidencia pública se comprobó que ReportV2 exige
  un método HTTP allowlisted, pero CaptureFactsV2 lo descartaba en CDP. La
  especificación de Facts/produtor/adaptador ahora conserva un enum normalizado
  (`GET`, `HEAD`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS`, `OTHER`); el
  método crudo no cruza el observer. Método ausente o malformed deja network
  incompleto; no se supone GET ni se publica una cadena libre.
- El método ya recorre CDP → FactsV2 → producer → bridge Playwright, con verbos
  de extensión normalizados a `OTHER`; ausente/malformado vuelve incompleta la
  cobertura de red sin conservar texto libre. Los fixtures y las llaves exactas
  del bundle V2 están sincronizados.
- La frontera V1 no inventa `GET`: omite eventos HTTP cuya captura antigua no
  conservaba método y marca la cobertura de red incompleta. DNS/TLS con hora
  observada se mantienen como evidencia parcial. El parser Core permite esa
  evidencia TLS cuando el checkpoint global está incompleto; una regresión
  cubre que la incertidumbre de red no borre observaciones TLS.
- Se añadió `projectPublicAuditPublishedEvidenceV2`: correlaciona cada
  evidencia determinista con exactamente una fila de captura y publica solo
  campos allowlisted de DNS/TLS/HTTP/cabeceras. Mantiene
  `recipientObservationStatus: unknown` y no crea flujos de datos ni afirma que
  no haya receptores; rutas, query y payload no se proyectan. La correlación
  conserva las referencias deterministas existentes.
- Verificación de este bloque: Core build y pruebas focales **40/40**; Worker
  pruebas afectadas **76/76**; Worker typecheck y lint pasan; `git diff --check`
  pasa. No se repitió la suite Worker completa, LAB/Docker ni Sonar. El socket
  Docker mantiene `permission denied`, según decisión del usuario se continúa
  solo con trabajo que no depende de runtime.
- Este incremento aún no integra la proyección en Processor V2 ni completa las
  observaciones de consentimiento, cookies, almacenamiento, WebSocket, beacon,
  iframes, scripts diferidos o formularios. No hay auditoría pública V2
  desplegada. El progreso para probar en producción sigue cerca de **30%**
  (estimación 25–35%). Siguiente: contratos y ensamblado del Processor V2,
  manteniendo `unknown` en toda cobertura que el capturador aún no mide.

## Delta: composición de evidencia para RunV2 (13 de diciembre de 2026)

- La especificación de Processor V2 define `projectPublicAuditRunEvidenceV2`
  como adapter puro y acotado: valida el bundle, correlaciona navigation events,
  proyecta mediciones y después evidencia pública. Devuelve también
  `recipientObservationStatus: unknown` y `dataFlows: []`; no ensambla Run,
  Findings, score, Luna ni persistencia.
- El adapter está implementado y conectado a `public-audit-run-assembler-v2`
  en pruebas. Pruebas cubren la composición de una captura incompleta sin
  fabricar evidencia o receptores, claves extra y un intervalo UTC invertido.
  Worker: **78/78** pruebas focales, typecheck y lint pasan; `git diff --check`
  pasa. No se repitió la suite completa, Docker/LAB ni Sonar.
- Los commits de este avance son `9bd3ba0` (método HTTP normalizado en hechos
  capturados) y `0d5d131` (evidencia determinista pública saneada). La
  composición pura del RunV2 aún está pendiente de revisión/commit.
  No hay deploy; el estimado para llegar a una primera prueba productiva sigue
  en **30%** (rango 25–35%).

## Delta: composición capture-to-Run V2 (13 de diciembre de 2026)

- `composePublicAuditRunV2` coordina el adapter de evidencia y
  `assemblePublicAuditRunV2`: desde un único `PublicAuditCaptureBundleV2`
  produce mediciones, navegación correlacionada, evidencia pública allowlisted
  y RunV2 validado. No acepta una lista de mediciones alternativa; conserva
  `recipientObservationStatus: unknown`, `dataFlows: []` y los estados de
  cobertura incompleta.
- Pruebas integradas comparan el Run compuesto con el assembler estricto y
  rechazan navegación cruzada y campos extra. Worker `public-audit-run-assembler-v2.spec.ts`:
  **10/10**; typecheck había pasado para el módulo y lint + `git diff --check`
  pasan tras la última edición de tests. No se repitió LAB, Sonar ni suite total.
- El cambio está en `4b76e0b`; sus contratos de agente precedieron a la
  implementación y `doc/public-audit-capture-deterministic-facts-v2.md` y
  `doc/public-audit-run-assembler-v2.md` describen el comportamiento disponible
  y sus límites. Todavía faltan Findings/Luna de C3, el ensamblado ReportV2
  integrado, persistencia/API y presentación. No hay deploy; la estimación
  hacia una prueba de producción permanece en **30%** (25–35%).

## Delta: composición report-to-Run V2 (13 de diciembre de 2026)

- El composer RunV2 devuelve ahora FactsV2 validados como contexto interno para
  validar ReportV2/C4; no los agrega al Run. `composePublicAuditReportV2`
  consume ese único resultado junto a hallazgos, advisories, grupos causales,
  fuentes y diagnósticos; reutiliza la evidencia, estado de receptores y flujos
  de la misma composición. Delega rúbrica y validación causal al ensamblador
  existente y devuelve Run/Report con el mismo `reportId` solo si el parser de
  publicación los acepta.
- Prueba integrada incompleta confirma score `not_evaluable`, evidencia vacía,
  `recipientObservationStatus: unknown` y ausencia de findings/data flows
  inventados. Además se actualizó el fixture ReportV2 completo para el nuevo
  campo `method`. Run+Report **15/15**; Worker typecheck y lint pasan;
  `git diff --check` pasa. Docker/LAB, Sonar y suite Worker total no se
  repitieron.
- Cambios todavía sin commit. La composición pura llega de captura a
  ReportV2, pero no existe processor V2 que la invoque con Luna, captura real,
  control de cuota/lease o C4. No hay despliegue. Estimación para empezar QA en
  producción: **30%** (25–35%).

## Delta: enlace Luna a modelAdvisories V2 (13 de diciembre de 2026)

- `createPublicAuditRunLunaAnalysisV2` valida el manifest text-only, ejecuta el
  flow de investigación inyectado y proyecta solo un advisory terminal
  `candidate_report` a `modelAdvisories`. Follow-up pendiente/cancelación no
  crea candidatos. Los errores de manifest, flow y proyección tienen códigos
  estables sin mensajes externos. No construye findings, score, Run o Report.
- Especificación de C3 actualizada antes de código. Pruebas focales de Luna
  integration **4/4**; Worker typecheck y lint pasan. El adapter todavía no se
  invoca desde Processor V2 y la suite total, LAB/Docker y Sonar no se han
  ejecutado en este bloque.
- El bloque quedó en el commit `5595e70` (`Connect Luna flow to report
  advisories`). No se ha desplegado nada. Estimación hacia la primera prueba
  productiva continúa en **30%** (25–35%).

## Delta: verificación de composición V2 y estado de compilación Core (13 de diciembre de 2026)

- Al recoger una ejecución anterior, Worker mostró 3 fallos en dos suites de
  captura. La causa fue ejecutar Vitest contra `@desarrolloseguro/core/dist`
  obsoleto; después de `pnpm --filter @desarrolloseguro/core build`, las suites
  de captura pasaron **17/17**.
- Con Core recién construido, se ejecutó el bloque integrado de captura,
  `RunV2`, Luna, Worker loop y composition: seis archivos, **48/48** pruebas.
  Esta comprobación no incluye suite Worker completa, API, persistencia,
  Docker/LAB, Sonar, Lighthouse, CI o deploy.
- El workspace no tiene cambios rastreados pendientes tras este incremento;
  solo continúan los directorios locales preexistentes `.pnpm-store/` y
  `apps/desarrolloseguro.worktrees/` sin seguimiento. Mantener el build Core
  antes de pruebas Worker que consumen sus artefactos `dist`.
- Sigue sin haber processor V2 conectado al worker, ejecución de captura real,
  publicación completa ni informe comprobado en navegador. No hay despliegue;
  la estimación para una primera prueba productiva permanece en **30%**
  (25–35%). Docker sigue denegando acceso al socket y, por decisión del usuario,
  la continuación es solo mediante contratos y código que no dependa de Docker.

## Verificación local posterior (13 de diciembre de 2026)

- Tras permitir sockets Unix/loopback locales para los tests, el Core completo
  pasó **949/949**; Worker completo sin ejecutar `test:lab` pasó **2.370**, con
  **2 omitidas**; API completo pasó **231/231** y su typecheck pasó. Worker
  typecheck y lint también pasaron. Sin ese permiso local, los fallos observados
  en Worker/API fueron `EPERM` al crear sockets y listeners locales.
- En Worker se ejecutó Vitest sobre `src scripts`; no se ejecutó el script
  separado `test:lab`, ningún contenedor ni tráfico de auditoría real. Los
  mensajes `docker_runtime_unavailable` observados durante los tests provienen
  de casos de fallo simulados y no demuestran disponibilidad del runtime.
- No se ejecutó SonarQube ni Lighthouse. El socket Docker continúa denegado,
  por lo que faltan LAB Chromium/CDP, validación de aislamiento real, Quality
  Gate local y umbrales Lighthouse; no se ha hecho push, CI o deploy. La
  estimación de primera prueba productiva sigue en **30%** (25–35%).

## Delta: orquestador puro de Processor V2 (13 de diciembre de 2026)

- Se especificó antes de implementar el coordinador puro
  `createPublicAuditProcessorV2`. Valida claim y correlación de admission,
  exige bundle V2, ejecuta Run previo → Luna → assessment obligatorio → Run
  final → Report y cleanup; errores de adapters se reducen a códigos seguros.
  Luna es la única fuente de `modelAdvisories`; el assessment no puede
  sustituirlos ni omitirse. Cancelación se atribuye a la etapa activa y cleanup
  fallido impide devolver un agregado publicable.
- Tests del Processor: **8/8**; bloque focal Processor/Luna/investigación:
  **16/16**. Worker typecheck y lint pasaron. Suite completa Worker:
  **2.382 passed, 2 skipped** y contratos LAB: **422/422**. El primer intento
  sin permiso local falló en sockets Unix/loopback (`EPERM`); la repetición con
  permisos locales pasó. No se usó Docker.
- Se añadieron `doc/public-audit-processor-v2.md` y el enlace del índice. Esta
  pieza sigue sin conectarse al Worker loop/C4: faltan admisión real, productor
  de assessment, runtime de captura y cleanup, además de integración
  PostgreSQL/API y presentación. No hubo Sonar, Lighthouse, CI, push o deploy.
  Primera prueba productiva estimada: **30%** (25–35%); este incremento mejora
  la coordinación de puertos, pero no cambia por sí solo esa estimación.

## Delta: assessment determinista acreditado para URL 404 (13 de diciembre de 2026)

- El adapter Worker `createPublicAuditDeterministicAssessmentV2` compone solo
  `evaluateRequestedUrlFinalHttp404V1` y el validador causal oficial de Core.
  Conecta la decisión acordada de que una URL solicitada que termina en 404 es
  un perjuicio de disponibilidad/calidad: una finding/grupo para ambas ramas,
  con refs correlacionadas. Un error del auditor, un 302 aislado, un 200, una
  URL/request cruzados o evidencia no terminal no generan finding. DNS/TLS/HDR,
  hallazgos legales y fuentes no se infieren.
- El Processor ahora valida `analysisId === jobId`, crea IDs V4 únicos también
  para el finding, y exige `limitations` como lista compatible con ReportV2.
  La prueba integrada Processor → assessment demuestra que la captura
  incompleta no recibe una cifra. Assessment focal/Processor/Report: **22/22**;
  Worker completo pasó y los contratos LAB pasaron **422/422**. Typecheck,
  lint y `git diff --check` pasaron.
- Se añadió la guía humana `doc/public-audit-deterministic-assessment-v2.md`.
  Aún no hay capture runtime real ni Processor conectado al loop/C4; la
  evaluación 404 no ha sido observada/publicada en un job real. El socket
  Docker sigue fuera de uso por elección del usuario; Sonar, Lighthouse, CI,
  push y deploy siguen pendientes. La primera prueba productiva permanece en
  **30%** (25–35%).
