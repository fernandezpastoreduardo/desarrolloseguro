# Adaptador Playwright/CDP para captura pública V2

## Objetivo y límites

Implementar un adaptador pequeño entre una `Page` de Playwright ya creada y
`PublicAuditCdpObservationV2`. El adaptador abre una sesión CDP exclusiva de
esa page, inicia un observer one-shot para una atribución validada y devuelve
un snapshot V2 saneado al cerrar la ventana de observación.

Este incremento no crea el navegador/contexto ni controla navegación, clicks,
consentimiento, recargas o formularios. Tampoco conecta el opener al Worker de
producción. La sesión debe ser abierta por el runtime aislado ya especificado;
el caller confiable coordina el inicio del observer, el estímulo seguro de la
ventana y la toma de snapshot. La incompatibilidad entre esa ventana explícita
y el método actual `PublicAuditCaptureBrowserAdapterV2.captureCheckpoint()` se
documenta al final y debe resolverse antes de conectar ambos módulos.

Se mantienen intactos Playwright V1, LAB V1, auditoría privada, las rutas/API,
el opener Docker y los contratos de cola/persistencia. No se añade ni actualiza
ninguna dependencia. Playwright `1.65.0` ya está fijado en el workspace y la
imagen LAB V2.

## Contratos propietarios que se reutilizan

- `PublicAuditCdpObservationV2` en
  `apps/desarrollo-seguro/worker/src/public-audit-cdp-observation-v2.ts` es el
  único observer de esta atribución: una sesión CDP, listeners de `Page` y
  `Network`, correlación de requests/redirects/responses, TLS, cabeceras
  allowlisted y navegación top-level. No crear un segundo observer paralelo
  con `PublicAuditNavigationFactsCaptureV2`.
- `PublicAuditCaptureFactsRowBudgetV2` es monotónico por análisis y se comparte
  entre ambas ramas/checkpoints. En la implementación actual cuenta 400
  NavigationFacts globales y 400 network/TLS por branch+phase, además del tope
  agregado actual por source/branch. El adaptador pasa la misma instancia; no
  crea, reinicia ni intenta devolver cuota.
- `PublicAuditCaptureBudgetLedgerV2.reserve(byteLength)` es el único ledger de
  16 MiB por análisis. Cada reserva y copia/materialización nueva es
  monotónica; un rechazo detiene la observación como `capture_budget_exceeded`.
- `producePublicAuditCaptureCheckpointV2` valida el snapshot y lo une a DNS
  allowlisted recibido por el seam de la sesión. Debe usarse para componer el
  `PublicAuditCaptureCheckpointResultV2`; no construir DTOs por copia manual ni
  declarar complete una fuente no observada.
- El codec y host executor V2 fijan el transporte: `checkpoint_fact` por
  source/fact, secuencia creciente, un payload por frame de hasta 512 KiB,
  reserva previa y progreso/checkpoint terminal concordante. Este adaptador
  entrega DTOs al caller; no duplica codec, secuencia, grants ni state machine.

Si una discrepancia aparece entre estos contratos, falla cerrado y se corrige
el contrato propietario antes de implementar una excepción.

## Puerto del adaptador

Implementar el módulo nuevo
`apps/desarrollo-seguro/worker/src/public-audit-capture-playwright-cdp-adapter-v2.ts`
con una factory de responsabilidades acotadas. El seam conceptual es:

```ts
type PlaywrightCdpPageV2 = {
  context(): {
    newCDPSession(page: PlaywrightCdpPageV2): Promise<PlaywrightCdpSessionV2>;
  };
};

type PlaywrightCdpSessionV2 = {
  send(method: string, params: Record<string, unknown>): Promise<unknown>;
  on(eventName: string, listener: (payload: unknown) => void): void;
  off(eventName: string, listener: (payload: unknown) => void): void;
  detach(): Promise<void>;
};

type PublicAuditCdpWindowV2 = {
  snapshot(): Promise<PublicAuditCdpObservationSnapshotV2>;
  close(): Promise<void>;
};

type PublicAuditCdpAdapterV2 = {
  begin(attribution: PublicAuditCdpObservationAttributionV2): Promise<PublicAuditCdpWindowV2>;
  close(): Promise<void>;
};
```

Nombres exactos de exports pueden seguir las convenciones del módulo, pero
schemas y estados no se flexibilizan. Se permite inyectar `newCDPSession` como
seam de test. La factory recibe `page`, identidad/hostname canónicos, rama,
`rowBudget`, `reserve`, reloj host y prueba confiable de TLS normal. El
`analysisId` de `rowBudget` debe coincidir con la identidad. No recibe URL,
selector, comandos, red, proxy o flags controlables por página o Luna.

`begin()` solo admite exactamente las tres claves `branch`, `phase` y
`checkpoint`, una tupla del calendario V2, y crea un observer nuevo para ese
checkpoint. Copia esa atribución allowlisted; no conserva el objeto caller.
No comparte session/listeners/mapas entre atribuciones. Solo permite una
apertura pendiente o una ventana activa.
`snapshot()` es terminal: obtiene el snapshot del observer, que primero quita
listeners y deshabilita `Network`/`Page`; después hace `CDPSession.detach()` y
solo entonces resuelve el snapshot. `close()` es idempotente para cleanup y no
produce un snapshot implícito ni una observación completa.

El caller debe empezar la observación antes de la navegación/acción que desea
medir y llamar a `snapshot()` al cerrar esa ventana. El adaptador no genera
tráfico ni altera el documento. No acepta una función callback libre que pueda
navegar, ejecutar JavaScript o realizar acciones externas.

## Atribución y evidencia

- Los valores `analysisId`, `runId`, `requestId`, `requestedHostname`,
  `branch`, `phase` y `checkpoint` provienen del caller confiable. Validar
  UUIDs distintos, hostname normalizado y tupla permitida en Core; nunca
  derivarlos del DOM, URL de redirect o mensaje de sitio.
- La URL observada y el método crudo se conservan solo en RAM dentro del
  observer CDP para correlacionar requestId, frameId, loaderId y redirects; esos
  IDs/URLs/método crudo se borran en `snapshot()`. DTOs, errores, traces y logs
  no contienen path/query, URL, IP, método libre, headers arbitrarias, IDs CDP
  ni texto de página. El DTO conserva solo el enum HTTP normalizado fijado en
  `public-audit-capture-deterministic-facts-v2.md`.
- Evidencia admitida por este adaptador es solo la que ya expresa el snapshot
  CdpObserver: hostname/scheme/resourceType, outcomes/status, redirects
  correlacionados, cinco booleanos de seguridad de cabeceras, protocolo/TLS/
  hostname-match verificables y NavigationFacts top-level. Respuesta 404/5xx
  observada es un resultado del sitio, no fallo del capturador.
- Este incremento no lee request/response bodies, postData, cookies, storage,
  WebSocket frames, beacon, DOM, iframes, workers ni código de scripts. No los
  representa como ausentes/false: sus fuentes siguen incompletas/no observadas
  conforme a contratos superiores.
- DNS no se infiere de Chromium/CDP. Se suministra al producer únicamente desde
  el `dnsFacts` allowlisted que `PublicAuditCaptureDnsContextV2.readFacts()`
  devuelve para la misma atribución. Correlación por hostname/atribución sigue
  reglas Core; no enlazar por IP ni afirmar identidad de empresa/servicio.
- Header `tlsVerificationEnabled` solo puede ser `true` si la factory de
  BrowserContext confiable aplicó validación normal (`ignoreHTTPSErrors:false`)
  y no se pasaron flags de bypass. El adaptador no puede habilitar TLS
  inseguro. Si la condición no está acreditada, TLS queda incomplete/unknown.

## Bytes y límites

- Usar el `reserve(byteLength)` de la ejecución y la misma row-budget de todo el
  análisis. En la callback CDP, reservar la representación allowlisted antes
  de retenerla; al actualizar un hecho con su respuesta, reservar la nueva
  representación según observer vigente. Para el snapshot, transferir los
  arrays de hechos ya reservados sin copiarlos; reservar antes de construir sus
  wrappers, la lista de navegación que valida el parser y las demás estructuras
  nuevas. El observer carga un margen conservador fijo de 8 KiB para metadatos
  y estructuras temporales del parser, más 64 bytes por evento de navegación
  para listas/referencias temporales. El parser valida cada evento y devuelve
  el mismo objeto por referencia; no copia sus campos. Medir filas por separado; no
  serializar la proyección completa para calcular su cuota. El producer también
  reserva antes de construir DTO. Toda serialización posterior a
  `checkpoint_fact` consume de nuevo la cuota conforme al protocolo host.
- Ningún objeto, string de evidencia retenido ni frame payload supera 512 KiB;
  el payload del codec tiene máximo 524.288 bytes. Si un hecho saneado no cabe
  o no se puede medir antes de asignarlo, se descarta con causa allowlisted y
  se marca incompleta; no se trunca ni se fragmenta arbitrariamente una fila.
- Mantener counters/rows como propiedad de la instancia compartida. El observer
  no reinicia cuota al iniciar una ventana nueva o una segunda rama. Al llegar
  al row cap, no conservar la fila siguiente y preservar `capture_budget_exceeded`.
- La memoria de CDP/Playwright nativa no promete zeroization. El adapter
  descarta referencias al observer, CDPSession y promesa de finalización al
  cerrar/cancelar; el observer limpia mapas de correlación, frame IDs y arrays
  internos. El snapshot solo contiene los siete campos de atribución explícitos
  y sus proyecciones allowlisted. Nunca serializa raw CDP. No escribe disco,
  stdout, stderr, logs Docker, traces, base de datos o Luna.

## Ciclo, cancelación y errores

Estados por ventana: `created → observing → snapshotted → detached`; cierre
prematuro: `created|observing → closing → closed`. Rechazar `begin` duplicado,
`snapshot` duplicado, llamadas tras cierre o atribución que no coincida con
la fijada al abrir.

- Si `newCDPSession`, observer `start`, `snapshot` o `detach` fallan, no devolver
  snapshot exitoso. Intentar cleanup idempotente de listeners, dominios y
  session; el caller cierra luego page/context/browser y opener limpia
  container/proxy/network. El adapter no hace Docker cleanup.
- Propagar solo causas estables: `capture_timeout`, `capture_cancelled`,
  `capture_budget_exceeded`, `capture_protocol_failed`,
  `capture_observation_incomplete`, `capture_cleanup_failed`. Nunca propagar
  `exception.message`, URL, bytes, error CDP o stack.
- Observar `AbortSignal` durante apertura/ventana; tras abort dejar de retener
  inmediatamente, retirar listeners y detach. Límite de espera y grace period
  vienen del deadline/cleanup del caller; no inventar timers globales paralelos.
- Si close/abort compite con `newCDPSession`, rechazar begin inmediatamente; si
  la sesión aparece tarde, detach exactamente una vez en la continuación de
  cleanup. Si close observa que la creación sigue pendiente y no puede confirmar
  detach, devolver `capture_cleanup_failed` sin esperar indefinidamente. Una
  creación tardía después se detach igualmente y nunca produce una ventana.
- Si close/abort compite con `observer.start`, detach la sesión para desbloquear
  la operación y no devolver ventana. La finalización de apertura y el cierre
  esperan la misma promesa terminal de cleanup: listener removal, disable y
  detach. Un fallo de `off` o de dominios se propaga como
  `capture_cleanup_failed`; close no se confirma antes de ese resultado.
- Un error de una source de CDP puede devolver snapshot con esa source
  `incomplete` y causa concreta solo si el observer terminó su cleanup. Un
  fallo de protocolo, presupuesto o detach no se suaviza como una observación
  vacía exitosa.
- El browser/context y container tienen dueño externo. El adapter solo posee
  su `CDPSession` y observer. El cierre global se confirma únicamente después
  de que adapter cierre, BrowserContext/Browser terminen y opener confirme
  eliminación de Docker resources.

## Consentimiento no incluido

No emitir `consent_prompt`, `consent_image` o `consent_decision`. No leer árbol
accesible con intención de identificar controles, capturar screenshots, llamar
a Luna, hacer clicks, rechazar/aceptar/retirar consentimiento o recargar por
cuenta propia. El adapter observa solo el estado de página que su caller
establezca. Si el caller no demuestra la transición que corresponde a una
atribución de fase, el resultado no puede marcar esa transición complete; no se
fabrican fases ni se publican cifras basadas en ellas.

## Aceptación TDD

1. Contratos prueban la única sesión CDP creada desde la page exacta, un
   observer nuevo por checkpoint, configuración TLS no-bypass y ausencia de
   URL/selector/flags arbitrarios en el API.
2. Con CDPSession real y fixture LAB se observa el redirect y final response
   HTTPS, correlación de TLS/connectionId, resourceType, status, headers
   booleanas y NavigationFacts top-level. Los tests fijan `newCDPSession`,
   Page/Network enable-disable y `detach` una vez en cada ciclo.
3. Pruebas adversariales cubren eventos CDP malformed, duplicados, huérfanos,
   redirects inconsistentes, timestamps no monotónicos, TLS insecure,
   listener registration errors, detach fallido, snapshot/cierre repetidos,
   cancelación y deadline.
4. Quota tests comparten ledger de 16 MiB y row-budget entre dos ventanas y
   ramas; exact 400 acepta, siguiente fila se descarta/incompleta, +1 byte
   falla antes de retener. Miden la representación nueva y serialización en
   chunks ≤512 KiB.
5. Producer tests combinan snapshot y DNS de la misma atribución en un único
   `PublicAuditCaptureCheckpointResultV2`; identidad, branch, phase, checkpoint,
   hostnames, secuencias y UTC deben validar con parsers Core. DNS ausente deja
   DNS incomplete sin inventar IP/servicio.
6. Canary tests verifican que ningunos raw IDs, URLs/path/query, IP, headers,
   cuerpos, cookies, storage, texto/HTML, errores/stack o secretos aparecen en
   el resultado público, errores, stdout, stderr o logs.
7. El LAB V2 usa Chromium/Playwright real, TLS normal, proxy aislado, fixture
   sintético y cleanup completo. Suites privadas y LAB V1 siguen pasando; no
   se modifica V1. Los tests unitarios no sustituyen integración CDP/Chromium.

El incremento no conecta el adapter al Worker público de producción. No
declara cobertura completa de consentimiento, payload, storage o APIs que no
observa. Antes de push siguen obligatorios Worker completo, typecheck, lint,
SonarQube local, Lighthouse según `AGENTS.md` y recorrido integrado de los
módulos que se conecten.

## Hueco del seam de integración actual

`PublicAuditCaptureBrowserAdapterV2.captureCheckpoint(attribution, context)`
del opener recibe una sola llamada atómica. Para observar navegación o una
transición debe abrir el CDP observer antes del estímulo y tomar snapshot
después; ese contrato hoy no expone begin/end de ventana ni un port de estímulo
seguro. La recomendación es mantener este módulo como ventana `begin()` /
`snapshot()` y, en un incremento posterior ya especificado, adaptar el caller
para delimitar el estímulo y la observación. No introducir callback arbitrario
ni abrir la integración de producción como parte de este módulo.
