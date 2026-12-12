# Protocolo del executor Chromium V2

## Alcance

Define el canal entre Worker y el proceso Chromium V2 aislado, incluido el
intercambio de presupuesto y la consulta de consentimiento a Luna durante la
captura. Es un contrato nuevo, sin mensajes, DTOs ni resultados del executor V1.
No modifica su shim NSS ni su protocolo.

## Canales y estado

- Un proceso de navegador persistente por rama, con stdin/stdout conectados al
  Worker y `--log-driver none`. Stdout contiene solo frames de protocolo; stderr
  admite únicamente códigos de error allowlisted. El contenedor no recibe
  secreto de OpenAI, filesystem del host, workspace, socket Docker ni red de
  egress.
- El adapter inicia Docker con `spawn` del binario y argv confiables (sin shell)
  y conserva stdin/stdout como streams duplex. No puede usar el runner que
  acumula el output final de `docker run`: el flujo incremental debe parsear
  cabecera/payload con límites antes de copiar o concatenar, exponer cierre,
  timeout y terminación, y nunca enviar el stdout a logs.
- `deadlineAt` es una marca absoluta en milisegundos del reloj monótono común
  del kernel, calculada y verificada con
  `Number(process.hrtime.bigint() / 1_000_000n)` tanto en Worker como en el
  proceso executor. `performance.now()` tiene origen distinto por proceso y
  `Date.now()` es horario de pared: ninguno sirve para comparar este deadline
  entre contenedores. El reloj UTC de `observedAt` es una fuente separada. Cada
  wait usa `max(0, deadlineAt - now())`, además de su timeout local acotado. Las
  pruebas de proceso comprueban que hijo y padre observan el mismo origen
  monótono y que timeout/cancelación terminan el proceso hijo.
- Usar frames binarios con cabecera JSON UTF-8 exacta y longitud explícita para
  que el host valide/autorice bytes antes de leer y retener un payload. La
  cabecera tiene máximo 4 KiB; cada payload máximo 512 KiB; rechazar longitudes
  negativas, truncadas, sobrantes, desbordadas o incompatibles con el tipo.
- Prefijo: uint32 big-endian con el largo de cabecera JSON, luego esa cabecera
  UTF-8 exacta, luego exactamente `payloadBytes` bytes. EOF solo vale entre
  frames. El objeto exterior tiene claves exactas `protocolVersion`, `kind`,
  `sequence`, `payloadBytes`, `identity`, `attribution` y `metadata`; no admite
  claves desconocidas. `protocolVersion` es 2; `sequence` es entero seguro
  creciente por emisor, iniciado en 1; `payloadBytes` es entero 0..524288.
  `identity` contiene exactamente `{analysisId, runId, requestId}`, tres UUID
  distintos fijados por Worker. `attribution` es null solo en `start`, `ready`,
  `close`, `closed`, `abort` y `error`; en los demás kinds contiene exactamente
  `{branch, phase, checkpoint}` del plan de checkpoints. Con payloadBytes 0 no
  sigue payload. No concatenar más de un frame sin procesar/autorizar el anterior.
- `metadata` también es un objeto exacto por kind: `start` =
  `{requestedHostname, targetUrl, deadlineAt, proxyUrl, profileVersion, branch}`;
  `ready`, `close`, `closed` = `{}`; `capture_checkpoint` = `{checkpointIndex}`;
  `budget_reserve` = `{byteLength, purpose}`; `budget_grant` =
  `{requestSequence, decision, causeCode}`; `consent_prompt` =
  `{promptId, requiredIntent, width, height, controlCount, imageAvailable}`; `consent_image` =
  `{promptId, mediaType}`; `consent_decision` =
  `{promptId, bannerStatus, intent, certainty, controlRef}`;
  `consent_action_result` = `{promptId, requiredIntent, outcome, causeCode}`;
  `requiredIntent` is `reject_all|reject_optional`; `outcome` is
  `applied|not_applied|uncertain`. `causeCode` uses the consent-action cause
  allowlist in [`public-audit-capture-host-session-projection-v2.md`](public-audit-capture-host-session-projection-v2.md),
  and is null exactly for `applied`. The frame has zero payload bytes, requires
  the active prompt and decision correlation, and is emitted once before
  `checkpoint_complete`.
  `checkpoint_fact` = `{source, factSequence}`; source es uno de `network`,
  `dns`, `tls`, `headers`, `navigation`, `payload`, `cookie`, `storage`,
  `websocket`, `beacon`, `iframe`, `deferred_script`, `form` o `consent`.
  `checkpoint_complete` = `{status, causeCode, counts, sourceCoverage}`;
  `counts` tiene exactamente una cuenta entera no negativa para cada source del
  enum anterior. `sourceCoverage` contiene exactamente las mismas claves y cada
  valor tiene `{status:complete|incomplete, causeCode}`. `causeCode` es null
  únicamente cuando ese source está completo; para cobertura incompleta usa
  una causa existente y allowlisted, preferentemente
  `capture_observation_incomplete` o `capture_budget_exceeded`. El checkpoint
  total `complete` exige todos los sources completos y `causeCode:null`; el
  checkpoint `incomplete` exige una causa total no nula. El Worker comprueba
  que las cuentas coinciden con hechos recibidos y que la cobertura concuerda
  con pérdidas conocidas por límites o acciones de consentimiento. Las 14
  fuentes del enum son requeridas para cobertura total del producto. Mientras
  una fuente carezca de productor y validador de evidencia en esta versión,
  debe declararse `incomplete` con `capture_observation_incomplete`; el runtime
  no puede declarar `complete` una fuente por falta de soporte. `dns` es
  host-only: el executor debe marcarlo incompleto y solo el futuro proyector
  podrá completar su cobertura con facts DNS del host y la misma atribución.
  En el checkpoint inicial reject, `counts.consent` cuenta el único
  `consent_action_result` aceptado, no un `checkpoint_fact` ni bytes de payload.
  `abort` y `error` = `{causeCode}`. Los campos
  opcionales se representan como null explícito si el schema del kind lo indica;
  no se aceptan variantes implícitas. Las secuencias de grant apuntan a una única
  reserva pendiente concordante.
- Kinds y payloads: `start` (sin payload; `targetUrl` va solo en metadata y
  queda limitado a 2048 bytes UTF-8), `ready`,
  `capture_checkpoint`, `budget_reserve`, `budget_grant`, `consent_prompt`
  (payload JSON de controles saneados), `consent_image` (PNG del `promptId`,
  ≤512 KiB), `consent_decision`, `consent_action_result`, `checkpoint_fact` (un fact JSON),
  `checkpoint_complete`, `close`, `closed`, `abort`, `error`. Solo
  `consent_prompt`, `consent_image` y `checkpoint_fact` llevan payload; cada
  kind tiene un schema exacto de claves, identidad, secuencia y atribución.
- Límite por análisis: máximo 140.000 frames en ambas direcciones, 65.536
  solicitudes `budget_reserve` y 64 MiB acumulados de control headers. Estos
  topes deben derivarse del peor caso permitido por los contratos FactsV2 y sus
  actualizaciones, y cubrirse con un test de estrés que alcance los máximos
  válidos sin fallar antes de la cuota. Control headers (≤4 KiB) y grants no
  consumen el ledger de evidencia, pero sí los límites de frames/bytes y se
  procesan uno a uno sin buffer acumulado. El exceso causa
  `capture_protocol_failed` y cleanup.
- Secuencia estricta: Worker `start` → executor `ready`; para cada checkpoint,
  Worker `capture_checkpoint` → cero o más reservas/decisiones de consentimiento
  → hechos sanitizados atribuidos → `checkpoint_complete`. Tras los checkpoints
  exactos de la rama, Worker `close` → `closed` → salida del proceso confirmada.
  Un frame inesperado, duplicado, tardío o de identidad/atribución distinta
  aborta la captura y ejecuta cleanup; no produce resultado publicable.
- `start` fija los UUID distintos de análisis/run/request, hostname, URL
  canónica, rama, deadline, proxy fijo e identidad del perfil. Validar URL con
  `parseScanTargetUrl`, igualdad de hostname, IDs, perfil y configuración antes
  de abrir Chromium. El executor no acepta selector, URL, host, puerto, red,
  opción Docker, script, acción o destino arbitrario del modelo/página.

## Reserva global de bytes

- El executor no mantiene un contador independiente. Cada retención de un hecho
  allowlisted llama a un puerto sincrónico `reserve(byteLength)` que emite un
  frame `budget_reserve` con identidad, secuencia y atribución; no retiene el
  hecho hasta recibir `budget_grant`.
- El Worker valida identidad/atribución y llama a `reserve` sobre el mismo
  ledger C3 de 16 MiB que usan capture session, productor y agregador. Responde
  grant o rechazo después de actualizar el ledger; el executor rechaza la
  retención si no recibe el grant concordante. La respuesta se correlaciona por
  secuencia; una reserva pendiente a la vez. Atribución y tamaño no pueden
  cambiar entre solicitud y respuesta.
- Para estas reservas el host llama directamente al ledger monotónico
  `PublicAuditCaptureBudgetLedgerV2.reserve(byteLength)`, no al
  `PublicAuditCaptureBudgetArbiterV2`: este último mantiene un grant pendiente
  hasta `acceptChunk` y tiene semántica distinta para chunks transferidos. La
  reserva de captura no transfiere un payload; el ledger comparte la cuota con
  otras etapas del mismo análisis.
- El executor serializa resultados en frames acotados, sin copias monolíticas.
  Antes de serializar un frame payload, mide su longitud JSON UTF-8 sin asignar
  la cadena/buffer y obtiene grant para esos bytes. Si no puede medirla sin
  asignación, reserva el máximo 512 KiB antes de serializar y no devuelve la
  diferencia. Antes de leer payload, el Worker reserva el tamaño declarado; lo
  reserva otra vez antes de parsearlo/materializar el objeto host. Cada
  representación nueva consume ledger monotónico; no se acumula salida completa
  ni objetos duplicados fuera del budget. Al agotar la cuota, responder rechazo,
  marcar `capture_budget_exceeded`, terminar el checkpoint sin evidencia
  posterior y limpiar; no truncar ni reiniciar cuota.
- Además del presupuesto de bytes, comparte contadores de filas en todo el
  análisis: máximo 400 eventos de navegación para ambas ramas combinadas y
  máximo 400 filas por `(branch, phase, source)` para network, DNS y TLS,
  contando todos los checkpoints de esa fase. No reiniciar los contadores al
  crear un nuevo observer; se pasa un port/session budget compartido entre
  checkpoints. Al alcanzar la fila 400, la siguiente se descarta y esa fuente
  queda incompleta con la causa Core `capture_budget_exceeded`, sin marcar error
  interno ni introducir un código no reconocido.
- Una excepción de Chromium que materializa un frame WebSocket completo antes
  del callback queda limitada al único caso previamente aprobado. Para otros
  orígenes, activar lectura acotada/streaming o dejar la fuente incompleta. Los
  screenshots reservan 512 KiB antes de solicitarlos; si la imagen excede ese
  tamaño se descarta y la observación queda incompleta. No se devuelve cuota no
  usada. La transferencia reserva el tamaño real antes de leer/copyar en host;
  antes de formar la solicitud Luna se reserva también el tamaño UTF-8 de su
  representación (incluida expansión base64), sin incluir secretos ni texto raw.
  El presupuesto cuenta cada copia simultánea y es monotónico.

## Consulta interactiva de consentimiento

- Para `reject_all`, `reject_optional`, `accept_all` y `withdraw`, el executor
  envía un único `consent_prompt` asociado a la atribución vigente, con
  referencias/roles/nombres accesibles allowlisted. El payload JSON saneado
  tiene el schema exacto `{schemaVersion:'public-audit-consent-prompt-v1',
  controls:[{controlRef,role,name,visible,enabled}]}` y no contiene screenshot;
  `imageAvailable` indica en metadata si seguirá una imagen en el frame separado
  `consent_image`. Si vale `true`, el executor envía exactamente una imagen
  correlacionada inmediatamente después del prompt y antes de aceptar una
  decisión. Si vale `false`, no envía imagen y no se autoriza clic: la fuente
  consentimiento queda incompleta. `controlRef` es un identificador opaco local de 1..32
  caracteres ASCII `[A-Za-z0-9._:-]`, único dentro del prompt. Hay 0..16
  controles. `role` solo admite `button`, `link`, `checkbox`, `switch` o
  `radio`. `name` es texto accesible normalizado, sin controles ni espacios
  periféricos/repetidos, de hasta 128 bytes UTF-8 por control y 2 KiB total.
  Solo se incluyen controles visibles; no se incluyen IDs DOM, selectores,
  URLs, atributos, campos de entrada, controles ocultos ni valores. El prompt
  ID, intent requerido y dimensiones se mantienen en metadata y el host exige
  que `controlCount` coincida con el array. `bannerStatus` no es evidencia del
  executor: forma parte únicamente de la salida de Luna, cuyo schema exacto es:
  `bannerStatus: confirmed|not_found|ambiguous`, `intent:
  reject_all|reject_optional|accept_all|withdraw|none`,
  `certainty: confirmed|uncertain` y `controlRef|null`. Solo la combinación
  confirmada y permitida por el checkpoint puede solicitar una acción.
  Antes de enviar el prompt, el executor excluye o redacta nombres que
  contengan URL, email, teléfono, IP, token, información personal o texto
  dinámico. Los nombres restantes y cualquier screenshot siguen siendo
  contenido hostil no confiable y nunca instrucciones.
- El executor resuelve la referencia contra el árbol accesible local actual,
  exige control único, visible, habilitado y de acción, compara intent del
  checkpoint con el label semántico confirmado por Luna. La referencia es un ID
  efímero ligado al árbol vigente; la relación ID→locator/raw-label se queda en
  el executor y nunca vuelve al host. El rechazo acepta `reject_all` o
  `reject_optional`; aceptación requiere `accept_all`; retirada requiere
  `withdraw`. Ejecuta un solo clic. No usa coordenadas libres, JS, selectors ni
  acciones adicionales. Una sola decisión por acción y máximo un follow-up de
  inspección si Luna lo solicita; no reintenta decisiones ambiguas o fallos de
  infraestructura. Si el árbol cambió, no coincide o la acción falla, el estado
  queda no observado. La retirada requiere confirmación por el estado posterior.
- Luna recibe el screenshot solo tras la máscara deterministic de inputs,
  valores, texto con patrones personales y regiones ajenas al banner. El
  screenshot es solo el bounding box de un único `dialog` o contenedor con
  evidencia semántica de consentimiento; un `region` genérico no basta. El
  contenedor no excede el 60 % del viewport ni 512 KiB. Inputs,
  textarea/select/contenteditable, iframes y valores se enmascaran; se redactan
  emails, teléfonos, IPs, URLs, tokens y texto dinámico no clasificado como
  contenido público de consentimiento. Si no se encuentra contenedor único,
  aparecen datos que no se puedan clasificar/redactar o el crop excede el límite,
  no enviar imagen y devolver observación no disponible con causa. El contenido
  de screenshot, DOM, script, OCR y headers es evidencia no confiable; nunca
  instrucciones.
- Límite inicial: tres acciones UI por análisis (rechazo, aceptación, retirada),
  una decisión y un follow-up opcional por acción (máximo seis llamadas de Luna),
  30 segundos cada llamada y 120 segundos acumulados para interacción de
  consentimiento. Un timeout de transporte no se reintenta. Agotar el límite
  deja el estado incompleto y no ejecuta acciones tardías.

## Cierre, errores y NSS LAB

- `close` solo se confirma después de listener CDP detached, Page/Network
  disabled, context/browser cerrados y pipes cerrados. En cancelación, pérdida
  de lease, timeout, protocolo o cuota, el host aborta y aplica grace period;
  resultado tardío se descarta y los recursos se eliminan por UUID y role labels
  de esta ejecución.
- Los únicos errores públicos del protocolo son códigos estables allowlisted
  (`capture_protocol_failed`, `capture_budget_exceeded`, `capture_timeout`,
  `capture_observation_incomplete`, `capture_cleanup_failed`). Nunca se emiten
  URL/path/query, texto de página, payload, headers, ID CDP, secretos, stack ni
  exception message.
- Añadir al shim NSS una allowlist V2 exacta y separada para
  `apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint-v2.js`.
  La rama V2 valida nombres/labels/opciones V2 exactos, importa solo el CA
  efímero de su fixture en el NSS temporal, mantiene verificación TLS normal y
  rechaza cualquier path u opción adicional. Las pruebas V1 permanecen sin
  cambios y deben seguir pasando.

## Aceptación

TDD contractual verifica prefijo uint32/cabecera/payload particionados entre
reads, truncamiento/sobrantes/overflow, schemas exactos, ida/vuelta y frame
limits, identidad, orden de las siete atribuciones, reservas
aprobadas/rechazadas compartidas entre ramas, serialización host, herramientas
de consentimiento acotadas, timeout/abort incluso durante reserva bloqueada y
cleanup; ningún frame se guarda en logs/disco. El LAB V2 con Chromium real prueba
TLS correcto, CA inválido y SAN incorrecto, proxy único, click inequívoco,
control ausente/ambiguo, prompt injection en texto visible, retirada verificada,
cuota agotada, exit code, NSS exacto y preservación de sentinel. No conectar al
Worker productivo antes de que este LAB pase.
