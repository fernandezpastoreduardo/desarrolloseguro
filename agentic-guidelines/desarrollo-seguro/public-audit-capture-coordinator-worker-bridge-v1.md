# Puente efímero de capturas entre coordinador y worker v1

## Alcance

Permitir que el coordinador mantenga la autoridad Docker y ejecute Chromium,
mientras el worker conserva la clave de Luna y realiza las inferencias visuales
aprobadas. El coordinador transmite al worker, solo en memoria, capturas de UI
de consentimiento ya filtradas; el worker devuelve únicamente decisiones de
consentimiento admitidas por el protocolo de sesión existente.

Esta capacidad es pública y solo aplica a una sesión nueva de auditoría
pública. No modifica la ruta ni los contratos de la auditoría privada. No cambia
el protocolo genérico de `RuntimeCoordinatorExecutor`, cuyo límite de respuesta
sigue siendo 256 KiB. No monta el socket Docker en el worker ni en Chromium, no
guarda originales, no incorpora hallazgos, puntuación, persistencia, API o
informe y no habilita todavía producción.

## Reconciliación de cuota aprobada

La cuota de 2 MiB que aparece en la versión inicial de este contrato queda
**sustituida** por los 16 MiB agregados por análisis aprobados después y
concretados en
[`public-audit-capture-coordinator-docker-session-v1.md`](public-audit-capture-coordinator-docker-session-v1.md).
Las referencias a 2 MiB en este documento se leen como 16 MiB para el canal
bridge: mismo análisis, ambos sentidos, framing y las dos ramas secuenciales.
Los máximos por frame (PNG 512 KiB, control 64 KiB) y el límite de 256 KiB del
protocolo genérico permanecen separados e intactos.

## Decisiones de producto confirmadas

- Chromium y su red aislada viven bajo el coordinador con autoridad Docker.
- La clave `OPENAI_API_KEY` vive en la composición de confianza del worker. No
  se pasa al coordinador, al contenedor de Chromium ni a Luna desde el
  coordinador.
- La captura visual viaja al worker por un canal Unix privado y temporal.
  Ambas partes retienen bytes solo en RAM durante el turno y los descartan al
  completarlo, cancelarlo o fallar. No se escribe PNG, árbol accesible ni frame
  en volumen, filesystem temporal, base de datos, cola, informe o log.
- El máximo agregado del canal es **16 MiB por análisis**, sumando ambos
  sentidos e incluyendo encabezados y framing. Cada PNG conserva el máximo
  vigente de 512 KiB y el árbol semántico el máximo vigente de 16 KiB UTF-8.
  Si el presupuesto no basta, se declara cobertura incompleta; no se trunca ni
  se reintenta con un límite mayor.
- Luna se invoca únicamente desde el worker con el cliente Responses público
  vigente, `gpt-6-luna`, `store:false`, sin herramientas ni conversación
  persistente. Recibe solo el PNG enmascarado y el árbol allowlisted de esa
  captura. Una captura sigue siendo contenido de página no confiable y
  potencialmente sensible.

## Canal y framing

- Usar una sesión y un socket Unix dedicado al puente, dentro del límite de
  IPC protegido existente entre coordinador y worker, pero con endpoint distinto
  del socket/protocolo de una sola respuesta usado por
  `RuntimeCoordinatorExecutor`. Ese protocolo actual no admite frames múltiples
  ni 16 MiB. No ampliarlo ni reinterpretar su máximo de 256 KiB.
- El coordinador crea y elimina el nuevo endpoint en su directorio protegido
  compartido. El directorio pertenece al UID/GID configurado, no permite
  escritura de grupo ni acceso de otros; el socket pertenece a la identidad
  esperada, usa modo `0660` y no permite acceso de otros. El worker conserva el
  montaje del directorio en solo lectura y solo se conecta como cliente; no
  crea, reemplaza, enlaza ni elimina el socket ni necesita otro volumen. Antes
  de conectar valida `lstat`, tipo, UID/GID, permisos y seguridad del
  directorio. El coordinador acepta solo el cupo concurrente configurado; no
  se añade autenticación por token ni se expone puerto TCP.
- Codificar cada frame como longitud unsigned de 32 bits big-endian seguida de
  un byte de tipo y el payload exacto. Tipos permitidos: control JSON UTF-8
  (`0x01`) y bytes PNG (`0x02`). Rechazar longitud cero, overflow, tipo
  desconocido, JSON inválido, control superior a 64 KiB, PNG superior a 512
  KiB, frame truncado, bytes posteriores al mensaje terminal y cualquier
  acumulación que supere los 16 MiB por análisis. No asignar buffers según una
  longitud no validada.
- Control JSON es un objeto estricto con claves versionadas y sin claves
  adicionales. Debe ligar cada mensaje a `analysisId` (ID de job UUID),
  `runId` (UUID aleatorio de la sesión), `requestId`, `turnId` monotónico,
  `phase` allowlisted y `kind`. El worker verifica todos los vínculos
  contra el job reclamado y el estado de sesión; el coordinador verifica los
  mismos vínculos antes de aceptar una decisión.
- El primer frame de control de cada conexión es siempre `start` y lo envía el
  worker cliente. Contiene exactamente `protocolVersion: 1`, `kind: "start"`,
  `scenario`, `analysisId`, `runId`, `requestId` y `hostname`. `scenario` solo
  puede ser `reject` o `accept_withdraw`; el coordinador impone el orden de
  ambas ramas dentro de un análisis. `analysisId` debe ser el UUID
  del job que el worker ya reclamó; `runId` y `requestId` se generan nuevos con
  UUID criptográficamente aleatorio para esa sesión. `hostname` debe ser el
  hostname canónico del job (la normalización devuelve el mismo valor). No se
  acepta URL, esquema, puerto, ruta, query, fragmento, credenciales ni campo
  `targetUrl`. No hay frames antes del start ni un segundo start en una
  conexión. El coordinador aplica además la validación de destino público y
  protección SSRF/egress ya vigentes antes de crear recursos o navegar; la
  canonicalización por sí sola no autoriza el destino.
- Tras aceptar start, el coordinador enlaza una única sesión de browser a esos
  IDs y hostname, inicia el runtime aislado y responde con el primer snapshot
  `before_consent` de turno 1, ligado al `requestId`/`runId` y a un `snapshotId`
  nuevo. Si start es inválido, hay sesión concurrente no permitida, el hostname
  no es canónico o falla el setup, se cierra con error categórico y se limpian
  los recursos que pudieron crearse; nunca se inicia navegación con entrada
  inválida.
- Después del primer snapshot, el flujo es alternado y de un solo turno
  pendiente: worker `decision`/`close` para el snapshot exacto; coordinador
  `action_result`; si la sesión sigue, el snapshot siguiente permitido. El
  coordinador no emite un snapshot nuevo antes de resolver la acción anterior.
  Tanto resultado como siguiente snapshot repiten y validan todos los IDs,
  `turnId` y fase. `close` termina la sesión. EOF, desconexión o cancelación
  antes del estado terminal abortan la sesión y limpieza.
- Un snapshot anuncia `screenshotBytes` y SHA-256 del PNG. Inmediatamente le
  sigue exactamente un frame PNG con el tamaño anunciado; no puede intercalarse
  otro control ni asociarse a más de un snapshot. Verificar tamaño, firma PNG,
  SHA-256, fase, turno, viewport y esquema de nodos antes de exponerlo a Luna.
  El hash solo correlaciona el frame en tránsito y no se persiste.
- Solo se admiten las fases públicas de consentimiento ya definidas por el
  protocolo de sesión: `before_consent`, `rejected`, `accepted`,
  `after_withdrawal` y `after_withdrawal_reload`, con los turnos y transiciones
  de ese protocolo. No crear navegación, fases, controles ni ciclos de decisión
  libres dentro del puente.
- Un análisis compara rechazo y aceptación en contextos de navegador
  independientes y secuenciales: la primera sesión ejecuta la rama `reject` y
  termina tras observar el rechazo; la segunda ejecuta `accept_withdraw` y puede
  continuar por aceptación, recarga, retirada y recarga. Cada conexión lleva un
  `runId` y `requestId` nuevos, y ambas comparten el mismo `analysisId`. El
  primer `start` añade exactamente `scenario: "reject" | "accept_withdraw"`;
  el coordinador permite únicamente las acciones de esa rama y verifica que
  ambas se completaron antes de tratar la cobertura como completa.
- La rama `reject` solo admite `reject` en `before_consent/1`; debe resultar
  `applied`, producir `rejected/2` y cerrar allí. La rama `accept_withdraw` solo
  admite, en orden, `accept` en `before_consent/1`, `reload_after_accept` en
  `accepted/2`, `withdraw` en `accepted/3` y `reload_after_withdrawal` en
  `after_withdrawal/4`; todos deben resultar `applied` y terminar en
  `after_withdrawal_reload/5`. Cerrar antes, no identificar un control con
  certeza suficiente o una acción no aplicada deja esa rama incompleta.
- Cuota, contadores y deadline de captura pertenecen al análisis, no a cada
  conexión. El worker y el coordinador conservan un contexto efímero por
  `analysisId` entre las dos ramas, contabilizan en él los bytes de ambas
  conexiones y lo eliminan al terminar, abortar o expirar el análisis. La
  segunda sesión no reinicia ni amplía el límite agregado de 16 MiB. Si falta
  una rama o se agota cualquier presupuesto, el resultado queda incompleto.
- Una decisión de vuelta al coordinador debe ser un comando de sesión validado
  y ligado al mismo snapshot (`requestId`, `runId`, `turnId`, `snapshotId`, fase
  y selección exacta). Reutilizar la política allowlist vigente para rechazo,
  aceptación o retirada. No aceptar URL, selector CSS/XPath, JavaScript, HTML,
  texto libre de herramienta ni orden generada por Luna.
- Solo puede existir un snapshot pendiente de respuesta. Después de cada
  decisión el coordinador confirma el resultado del click/recarga según el
  protocolo existente y envía el siguiente snapshot permitido. Una segunda
  inferencia solo es admisible cuando la secuencia pública existente la
  autoriza; no crear un bucle de herramientas.

## Confianza, cancelación y diagnóstico

- La composición del worker valida que el socket, directorio y UID/GID del
  coordinador corresponden a su configuración de confianza. Chromium no ve el
  socket, la clave de Luna, el canal, credenciales ni el socket Docker.
- Solo el worker puede abrir `https://api.openai.com/v1/responses`. El
  coordinador recibe como máximo una decisión estructurada allowlisted; no
  recibe headers, API keys, cuerpo HTTP, respuesta del proveedor, reasoning ni
  excepción de Luna.
- En timeout, cancelación, pérdida de lease, cierre de proceso, limpieza
  fallida, hash/tamaño incorrecto, fase/turno/request no coincidente o
  presupuesto agotado: abortar la sesión, cerrar el socket, descartar buffers,
  terminar Chromium y limpiar los recursos exactos del run. Nunca devolver
  resultado publicable ni reintentar una llamada facturable. La observación
  fallida debe conservar etapa y causa categóricas para el diagnóstico integral.
- La cancelación del `AbortSignal` del worker cierra la conexión; el coordinador
  trata el EOF/close antes del estado terminal como aborto de sesión y ejecuta
  el mismo cleanup. No requiere un frame `cancel` que pueda competir con una
  decisión en vuelo.
- Logs y telemetría solo pueden contener tipo de evento, etapa allowlisted,
  causa, contadores y duración. No incluir contenido JSON completo, PNG, hash
  correlacionable de captura, etiqueta UI, host/URL, cookies/storage, tráfico,
  credenciales ni cuerpos de Luna.
- Un error al exceder el límite produce una causa explícita de cobertura
  incompleta. No convertir ausencia de captura, respuesta parcial, Luna fallida
  o diagnóstico de transporte en “sin hallazgos”.

## Contratos que se deben implementar

El módulo de transporte del worker acepta un socket prevalidado ya creado por
el coordinador y una sesión `AbortSignal`; el módulo del coordinador conserva
Chromium, Docker y sus recursos. `RuntimeCoordinatorExecutor` y el protocolo
genérico siguen produciendo solo la respuesta agregada existente. El puente no
devuelve snapshots a través de `ScanRunInput`/`ScanExecutorResult`, no recibe
credenciales ni autoridad Docker y no cambia los contratos de la auditoría
privada.

```ts
type PublicAuditCaptureBridgeStartV1 = {
  protocolVersion: 1;
  kind: "start";
  analysisId: string; // UUID del job reclamado por el worker
  runId: string; // UUID aleatorio nuevo
  requestId: string; // UUID aleatorio nuevo
  hostname: string; // hostname canónico del job, sin URL ni targetUrl
  scenario: "reject" | "accept_withdraw";
};

type PublicAuditCaptureBridgeSnapshotV1 = {
  protocolVersion: 1;
  kind: "snapshot";
  analysisId: string;
  runId: string;
  requestId: string;
  turnId: number;
  snapshotId: string;
  phase: "before_consent" | "rejected" | "accepted" | "after_withdrawal" | "after_withdrawal_reload";
  viewport: { width: number; height: number };
  nodes: Array<{ role: string; text: string; states: Record<string, boolean> }>;
  screenshotBytes: number;
  screenshotSha256: string;
};

type PublicAuditCaptureBridgeActionResultV1 = {
  protocolVersion: 1;
  kind: "action_result";
  analysisId: string;
  runId: string;
  requestId: string;
  turnId: number;
  snapshotId: string;
  status: "applied" | "not_applied" | "uncertain";
  phase: "before_consent" | "rejected" | "accepted" | "after_withdrawal";
  causeCode: PublicAuditCaptureBridgeCauseV1 | null;
};

type PublicAuditCaptureBridgeCauseV1 =
  | "consent_action_cancelled"
  | "consent_action_input_invalid"
  | "consent_capture_unavailable"
  | "consent_control_stale"
  | "consent_control_not_actionable"
  | "consent_action_outcome_uncertain"
  | "capture_timeout"
  | "capture_navigation_failed"
  | "capture_protocol_failed"
  | "capture_cleanup_failed"
  | "capture_observation_incomplete"
  | "capture_tls_failed"
  | "capture_proxy_tunnel_failed"
  | "capture_dns_failed"
  | "capture_network_failed"
  | "request_budget_exceeded"
  | "cookie_name_budget_exceeded"
  | "network_metadata_unavailable"
  | "capture_budget_exceeded";

type PublicAuditCaptureBridgeDecisionV1 = {
  protocolVersion: 1;
  kind: "decision";
  analysisId: string;
  runId: string;
  requestId: string;
  turnId: number;
  snapshotId: string;
  phase: "before_consent" | "rejected" | "accepted" | "after_withdrawal";
  command: PublicAuditCaptureSessionWorkerActionV1;
};

type PublicAuditCaptureBridgeCloseV1 = {
  protocolVersion: 1;
  kind: "close";
  analysisId: string;
  runId: string;
  requestId: string;
  turnId: number;
  snapshotId: string;
  phase: "before_consent" | "rejected" | "accepted" | "after_withdrawal" | "after_withdrawal_reload";
};

type PublicAuditCaptureBridgeFrameV1 =
  | PublicAuditCaptureBridgeStartV1
  | PublicAuditCaptureBridgeSnapshotV1
  | PublicAuditCaptureBridgeActionResultV1
  | PublicAuditCaptureBridgeDecisionV1
  | PublicAuditCaptureBridgeCloseV1;
```

El tipo final debe ser una unión discriminada estricta; cada variante tiene su
propio conjunto exacto de claves. Implementar y probar parsers estrictos en
ambos lados para `start`, `snapshot`, `action_result`, `decision` y `close` antes
de abrir el socket o crear recursos. `action_result` debe seguir los estados,
fases y causas allowlisted del `PublicAuditCaptureSessionResultV1` existente
(applied/not_applied/uncertain); nunca incluye snapshot ni contenido de captura.
Si es `applied`, le sigue un frame snapshot correlacionado; si no, no se emite
snapshot posterior y la sesión termina. Los parsers rechazan propiedades
adicionales, selecciones duplicadas, estados imposibles, IDs o turnos fuera de
secuencia, y cualquier campo de captura en una decisión, start, close o
resultado. No introducir una dependencia externa para framing, hash, sockets
o validación.

## Aceptación TDD

### Liberación del cupo entre escenarios secuenciales

- El cupo concurrente limita sesiones de captura activas, no sockets que aún
  están terminando el cierre TCP. Tras recibir `close` o un resultado terminal,
  el coordinador primero espera el cleanup de la sesión, actualiza el contexto
  del análisis y libera exactamente una vez el cupo lógico; después envía FIN
  con `socket.end()`. El socket sigue bajo seguimiento hasta su evento `close`.
- El server usa TCP half-close explícito: un FIN enviado por el cliente no hace
  que Node envíe automáticamente el FIN del server. El cliente solo observa EOF
  después de que cleanup, actualización del contexto y liberación del cupo hayan
  terminado.
- Si el cleanup falla, no se libera el cupo lógico: el coordinador cierra el
  socket y rechaza nuevas capturas en ese proceso para evitar solapar recursos
  cuyo estado final no está confirmado.
- Una conexión nueva del mismo `analysisId` puede comenzar inmediatamente al
  recibir el FIN de la anterior. La anterior ya no puede conservar browser,
  driver ni recursos de captura cuando se libera el cupo. Un segundo escenario
  mientras la primera sesión aún está capturando sigue rechazado; no se
  incrementa la concurrencia de browser ni se permiten sesiones solapadas.
- Una conexión rechazada por el gate concurrente emite únicamente la causa
  categórica allowlisted `concurrent_connection_limit`, sin identificadores ni
  datos del protocolo.
- Una regresión secuencial debe abrir la rama siguiente sin retardo artificial
  tras observar el FIN, y comprobar también que una conexión verdaderamente
  concurrente se rechaza mientras el cleanup de la primera sesión continúa.

1. Tests de contrato del framing cubren fragmentación del stream, varios frames
   por lectura, longitud/overflow, límite de 16 MiB agregado, máximo PNG 512 KiB,
   control 64 KiB, texto UTF-8, firma/hash, truncamiento, frame extra y claves
   desconocidas. El primer frame del cliente debe ser un `start` válido antes
   de crear recursos o navegar; start duplicado, ausente, fuera de orden,
   propiedades adicionales, IDs inválidos/malformados, IDs no correlacionados,
   hostname no canónico, URL/query/puerto o `targetUrl` son rechazados y no
   inician Chromium.
2. Tests del worker rechazan peer/socket/directorio no confiable, request/run/
   analysis/turn/fase no coincidentes, snapshot duplicado, respuesta fuera de
   orden y decisión que no corresponde al snapshot; verifican que Luna recibe
   solo el PNG y árbol saneados y que la clave nunca se serializa.
3. Tests del coordinador demuestran que solo acepta comandos de consentimiento
   existentes, una decisión por snapshot, sin selector/URL/script/libre texto,
   con fase y acción validadas y cleanup en cada salida.
4. Tests de integración con fixtures recorren aceptación y retirada/recarga
   reales en Chromium a través del puente; verifican estado terminal, bytes
   agregados medidos, y que un canary binario no aparece en logs, telemetría,
   informe ni almacenamiento. No se llama a OpenAI real.
5. Tests cubren cancelación antes del start, cancelación después de start y
   durante Luna, timeout, pérdida de lease, disconnect abrupto,
   frame malformado, presupuesto excedido, error de Luna y fallo de cleanup.
   Todos descartan el resultado y eliminan los recursos de su run.
6. Una integración secuencial usa un mismo `analysisId` con dos `runId` y
   `requestId` distintos: primero completa rechazo, después aceptación,
   retirada y recarga. Comprueba que las acciones quedan limitadas por
   `scenario`, que el total de bytes y tiempo no se reinicia al reconectar y
   que no se declara completa la cobertura si una rama no termina.
7. La prueba privada existente cubre la ruta privada hasta su resultado
   terminal. No cambian rutas, autenticación, DTOs, grants, datos, dependencias
   ni resultado privado.
8. Typecheck, lint, build, pruebas de módulo/contrato/integración, suite completa
   del worker y puerta local de Sonar pasan. No se instala ninguna dependencia.
   Tras verificar la implementación, completar `doc/` para operadores y
   desarrolladores antes de integrar el puente en la composición productiva.

## Límites

Este puente no persiste evidencia original ni es una bóveda. El resultado de
Luna no acredita por sí solo un hecho ni modifica una nota. El límite de 16 MiB
puede dejar la cobertura incompleta si las capturas múltiples no caben; no se
amplía automáticamente. El presupuesto se comparte con la captura efímera que
el coordinador remite por este canal, no es una cuota adicional independiente.
Este incremento tampoco conecta la cola, catálogo histórico, informe ni API y
no habilita deploy.
