# Productor determinista de captura pública V2

## Alcance y frontera

Esta especificación define el productor real que, en cada checkpoint de la
sesión V2, obtiene `PublicAuditCaptureDeterministicFactsV2` y
`PublicAuditNavigationFactsV2` desde una única ventana de observación. Es un
incremento previo a conectar el runtime Chromium con el bridge. No cambia la
auditoría privada, APIs, scoring, certificación, scheduler, persistencia ni
acciones de consentimiento ya definidas. No reutiliza contratos o resultados
V1 como fallback ni declara observada una fuente que el adaptador no mida.

El producer implementa puertos pequeños e inyectables: `CheckpointRuntime`
(snapshot/cancel/close), `CdpObservationPort`, `ProxyDnsFactsPort`,
`CaptureBudgetPort.reserve(byteLength)` y un reloj del host. Los adaptadores
concretos CDP y proxy son los únicos que manejan protocolos externos. El
orquestador pasa a cada puerto identidad y atribución validadas; no acepta
comandos, URL, destinos, opciones de Chromium, puertos, mounts o permisos
elegibles desde el sitio o la petición pública. La salida de un checkpoint
contiene ambos DTO V2, la misma tupla de análisis y la misma atribución. No
hay escritura de tráfico original a disco, logs, base de datos, API o Luna.

## Adquisición y correlación

- CDP `requestId`, `frameId`, `loaderId`, URL completa, método, headers y
  cualquier texto/body permanecen en RAM dentro del adaptador. Correlacionan
  request, redirect, response, frame y conexión; se eliminan al proyectar. Una
  asociación no única, tardía, huérfana o contradictoria deja incompleta la
  fuente afectada con causa cerrada; no se adivina por orden o hostname.
- Solo documentos top-level producen `PublicAuditNavigationFactsV2`.
  Solicitud, redirect HTTP y navegación documental conservan las secuencias
  originales `sourceSequence`/`destinationSequence`; iframe no se eleva a
  navegación superior. No se recorre el DOM ni se solicitan enlaces.
- Los hechos de red deterministas usan el enum V2 cerrado de `resourceType`
  (`document`, `stylesheet`, `image`, `media`, `font`, `script`, `texttrack`,
  `xhr`, `fetch`, `eventsource`, `websocket`, `manifest`, `other`). Cada evento
  observado tiene secuencia entera creciente y única **local a
  `(branch, phase, checkpoint)`**; `documentSequence` y `connectionSequence`
  también son locales a esa atribución. No se renumera al agregar checkpoints.
- Todos los hechos acreditados por el snapshot usan `observedAt` UTC asignado
  por el host al recibir ese snapshot. Solo una fuente con reloj confiable y
  correlación preservada puede aportar hora distinta. Nunca se usan relojes de
  la página o del modelo. Los hechos no observados no reciben timestamp.
- Un 404/5xx con respuesta correlacionada es respuesta observada del destino,
  no fallo interno del auditor. El fallo interno de adquisición se representa
  como `incomplete` con la etapa/cause allowlisted. No se deriva perjuicio o
  penalización en este producer.

## Observer CDP V2

`PublicAuditCdpObservationV2` es la única suscripción CDP para una sesión de
checkpoint. Recibe una sesión CDP ya abierta, atribución fija, identidad,
hostname inicial, reloj host, `reserve` y límites. No navega ni ejecuta acciones
de consentimiento. Al iniciar habilita `Page` y `Network`, captura el frame
principal y escucha `Network.requestWillBeSent`, `Network.responseReceived`,
`Network.loadingFinished` y `Network.loadingFailed`; no pide bodies ni
`postData`, no habilita snapshots DOM ni almacena contenido.

- Conserva en memoria `requestId`, `frameId`, `loaderId`, URL, método y campos
  de correlación CDP solo hasta `snapshot()`. La salida transitoria del observer
  usa una secuencia por request, método HTTP normalizado (`GET`, `HEAD`, `POST`,
  `PUT`, `PATCH`, `DELETE`, `OPTIONS`, `OTHER`), resourceType cerrado,
  hostname/scheme, documentSequence y connectionSequence; no incluye URL, path,
  query, método crudo, headers arbitrarias, dirección de socket ni IDs CDP.
- El method se proyecta desde `Network.requestWillBeSent.request.method` al
  enum cerrado antes de retener el evento. Los verbos estándar admitidos
  conservan su valor; un token válido fuera del enum se convierte en `OTHER`.
  Si el campo falta o no es un token HTTP válido, network queda incompleto con
  `http_metadata_unavailable`; no se adivina `GET` ni se filtra la cadena.
- Cada response se correlaciona por `requestId` con el request actual, incluyendo
  hops de redirects. Status, destino de redirect y timestamp se proyectan solo
  si la respuesta corresponde a ese hop. Eventos huérfanos, duplicados,
  contradictorios o tardíos marcan la fuente incompleta con causa; no se
  correlacionan por orden o IP.
- `Network.responseReceived.response.connectionId` se mantiene efímero y se
  mapea a un ordinal local `connectionSequence`; los eventos de red mantienen
  el mismo ordinal aunque Chromium reutilice una conexión. El ID CDP no se
  emite. `securityDetails` se lee del mismo response y se enlaza a ese ordinal,
  conservando también el hostname validado por Core. Protocol, certificate status y
  hostname match solo se proyectan si Chromium expone campos verificables y el
  LAB confirma su semántica. Falta, conflicto, certificado inválido o
  validación TLS deshabilitada nunca produce `valid`; evidencia no interpretable
  queda `unknown` e incompleta. No se hace conexión TLS paralela ni se usa
  CONNECT o IP como sustituto. La equivalencia de `connectionId` a la sesión TLS
  de destino debe probarse en LAB a través del proxy configurado.
- En memoria, para respuesta del documento principal se inspeccionan solo las
  cinco familias de cabecera reconocidas con Core `assessSecurityHeaders`
  (rúbrica versionada). El DTO lleva cinco booleanos, nunca claves o valores
  raw. Una respuesta HTTPS completa evaluable produce el resultado de esa
  rúbrica; falta de respuesta/correlación devuelve `null` e incompleto.
- Solo `Document` del frame principal pasa al collector NavigationFactsV2;
  iframe se conserva como `resourceType: document` en hechos de red pero no se
  eleva a navegación top-level. Todas las demás clases de request quedan
  categorizadas por el enum V2. `Network.webSocket*`, beacon payloads,
  request/response bodies, cookies y storage no se leen en este incremento y
  dejan su subsistema/cobertura incompleto donde corresponda.
- Máximo 400 filas por fuente y rama agregada; el observer aplica un máximo
  por checkpoint derivado del presupuesto restante y detiene/abrevia al
  alcanzar el límite, marcando causa `capture_budget_exceeded` o
  `http_metadata_unavailable` según corresponda. Nunca trunca y conserva
  `complete`. Reserva la representación allowlisted antes de retener eventos;
  cada chunk reservado tiene máximo 512 KiB y usa el árbitro global de 16 MiB.
- `snapshot()` es terminal para la atribución: desregistra listeners, deshabilita
  dominios CDP y limpia mapas/IDs/URLs. Si cleanup falla, no devuelve snapshot
  exitoso. No puede abrir más de un snapshot ni reutilizar estado entre
  checkpoints; una nueva atribución empieza con collector nuevo.

Pruebas contractuales cubren request/response/hops, todos los resourceTypes,
host/scheme de redirects, iframe, main document, respuestas 404/5xx,
status/headers, `securityDetails` correlacionado y malformado, request huérfano,
IDs repetidos, límites, canaries raw, cleanup/cancelación y timestamps. Un
mock CDP no acredita la semántica del Chromium concreto: el LAB V2 debe verificar
redirect/certificado válido, certificado no confiable y hostname mismatch con
validación normal y CA efímero confiado por NSS, además de proxy-only egress.

## DNS, TLS y cabeceras

- DNS procede del resolver del proxy que autorizó y fijó la conexión. No se
  hace una segunda resolución para crear evidencia. Se proyectan hostname,
  estado, cantidades A/AAAA, clase de dirección y autorización; nunca IP,
  CNAME ni respuesta DNS raw. El hostname se correlaciona con el intento y
  contexto inmutable del proxy al iniciarlo. Si el proxy no observa AAAA o no
  puede demostrar que las familias relevantes fueron consideradas, la fuente
  DNS es incompleta/unknown, no `all_public`. La autorización de conexión
  actual es IPv4; no se permite egress IPv6 hasta que exista una política
  explícita de pinning y filtrado IPv6.
- El proxy V1 actual registra cada intento bajo branch/phase/checkpoint y
  hostname antes de resolver, y emite una secuencia local y los conteos de
  ambas familias sin direcciones. V2 puede correlacionar DNS a nivel de
  hostname y atribución temporal; no afirmará un enlace a un `requestId` CDP
  individual. La fuente es completa solo si cada hostname de red tiene una
  observación DNS inequívoca en esa atribución, se observan A y AAAA, y la
  autorización de egress de la familia usada está acreditada. El proxy V1
  conecta por IPv4; AAAA no se usa para egress. Si hay observaciones ambiguas,
  faltan familias o la clase/autorización no se puede demostrar, DNS queda
  incompleto. La evidencia sigue describiendo resolución/clase, no identidad
  de empresa o servicio.
- DNS/IP solo describe resolución y clase de seguridad. No acredita empresa,
  producto, servicio ni jurisdicción; ninguna unión por IP puede atribuirlos.
- TLS se atribuye a la conexión real de Chromium y a su hostname mediante
  `Network.responseReceived.securityDetails` (o fuente equivalente cuya
  semántica se pruebe en LAB), no al túnel CONNECT del proxy. Protocol,
  certificado y hostname match solo se publican si la fuente permite
  verificarlos; de lo contrario se usa `unknown` y cobertura incompleta. No se
  desactiva la verificación TLS para producir un hecho positivo.
- Las cinco señales de cabecera (`hsts`, `nosniff`, `frameProtection`,
  `referrerPolicy`, `csp`) son booleanos calculados en memoria desde la
  respuesta correlacionada del documento principal. `true` significa que una
  cabecera reconocida está presente conforme a la regla determinista
  versionada; no se serializan nombres arbitrarios ni valores. Cabeceras
  ausentes en una respuesta completa dan `false`; respuesta/lectura o
  correlación incompleta da `securityHeaders: null` y causa de fuente, nunca
  cinco falsos.

## Datos sensibles y presupuesto

El único límite es el árbitro compartido de **16 MiB por análisis**, a través
de ambas ramas, checkpoints, retries, buffers retenidos y serialización. El
producer no mantiene una cuota propia ni reinicia/libera reservas. Reserva
bytes antes de copiar o retenerlos; ningún frame o evidencia individual puede
superar **512 KiB**. Solicitudes de reserva/transporte se fraccionan en chunks
de hasta 512 KiB conforme al protocolo del árbitro. Al agotarse cualquiera de
los límites, marca incompleta, detiene captura y cierra runtime. Se
acepta la excepción previamente aprobada: Chromium puede materializar un frame
WebSocket grande antes del callback; se cierra al detectar exceso y no se
afirma un límite duro de memoria nativa.

El productor no solicita cuerpos de petición ni postData. No guarda valores de
cookies/storage, credenciales, tokens, secretos, HTML/texto, valores de
cabecera, payloads, query/path o URLs en DTOs, errores, traces o logs. Frames
WebSocket, beacon, cuerpos relevantes, cookies y storage requieren lectores
específicos ya acotados, proyección allowlisted y reserva previa; si aún no
están implementados, declaran cobertura incompleta. Secretos y campos de
formulario no se leen para inferir evidencia. Ningún contenido raw se entrega
a Luna.

## Acciones seguras y fallos

El productor es observador, no actor de producto. Solo continúa solicitudes
permitidas por el gate/proxy público vigente (GET/HEAD/OPTIONS); bloquea
métodos de escritura, credenciales, destinos no autorizados y solicitudes con
cuerpo. No envía formularios, `sendBeacon`, alta, pago, mensaje ni acción
destructiva. Un control de consentimiento se ejecuta únicamente por el
adaptador de consentimiento ya especificado; este producer no decide por
visión o heurística si el control es inequívoco y no cambia la atribución.
No se rellenan ni envían formularios del sitio auditado, aunque la petición
parezca segura: se desconoce el efecto de handlers JavaScript y servicios de
terceros. La cobertura de tráfico con datos sintéticos solo puede validarse
con fixtures locales aisladas, valores sintéticos fijos y observación de
GET/HEAD/OPTIONS; cualquier POST u otro método de escritura queda bloqueado
antes del egress. Sin esa fixture, se deja como no observado/incompleto.

Timeout, cancelación, pérdida de lease, exceso de cuota, cierre incompleto,
CDP/proxy defectuoso o mismatch de identidad detienen el checkpoint y conservan
una causa cerrada en la fuente/etapa correspondiente. Cleanup quita listeners,
resuelve/cancela pausas CDP, cierra browser y proxy, y elimina solo recursos
etiquetados con el UUID del análisis; se confirma antes de devolver éxito. Un
fallo de cleanup impide resultado publicable. Mensajes y logs no contienen
stack externo ni datos crudos.

## Aceptación previa a integración

1. Pruebas de contrato demuestran ambos DTOs V2 del mismo snapshot, identidad,
   rama/fase/checkpoint, secuencias locales preservadas y `observedAt` común.
   Incluyen redirect correlacionado, iframe excluido, request huérfano,
   respuesta tardía, 404/5xx y orden no monotónico.
2. Pruebas DNS demuestran que la respuesta del resolver que fijó el socket es
   la proyectada, con A y AAAA; la prueba cubre correlación request/socket y
   permiso de egress de cada familia. DNS fallido, AAAA no observado, mezcla
   pública/privada, mismatch de contexto o límite de respuestas nunca queda completo.
   Canary IP/CNAME no aparece en salida ni logs.
3. Pruebas TLS usan `securityDetails` ligado a conexión/hostname; certificado
   válido, hostname distinto y certificado no confiable se distinguen sin
   desactivar verificación. CONNECT sin evidencia TLS no completa el control.
4. Pruebas de cabeceras verifican positivo, ausencia real (`false`), falta de
   response/correlación (`null`) y que valores arbitrarios no escapan.
5. Canaries de URL/path/query, ids CDP, cookies/storage, headers, cuerpo,
   payload, credencial y formulario no aparecen en DTOs, errores, logs ni
   salida del proceso. GET/HEAD/OPTIONS pueden observarse; POST y acciones de
   formulario no se emiten. Cuota exacta, +1 byte antes de copia, backpressure,
   frame WebSocket sobredimensionado, cancelación y cleanup quedan cubiertos.
6. El LAB usa Chromium real, proxy aislado y fixture HTTPS local con CA efímero
   confiado en NSS. Comprueba navegación/redirect, DNS vinculado al socket,
   TLS verificado normalmente, cabeceras, denegación de egress directo y
   cleanup terminal. No depende de Internet ni Sonar externo; los gates de
   Sonar local, suite privada y Lighthouse aplicables se ejecutan según
   `AGENTS.md`. Hasta pasar LAB e integración extremo a extremo, el productor
   permanece desconectado de API/jobs y la cobertura real no se presenta como
   disponible.

## Decisiones aún no determinadas

- La política actual no autoriza egress IPv6: este contrato exige no conectar
  por AAAA y marcar observación incompleta cuando impida afirmar la cobertura
  DNS requerida. Habilitar IPv6 exige una decisión/spec de seguridad aparte.
- Los lectores de body, cookie/storage, beacon o payload aún no están
  implementados; cuando se añadan deberán respetar el máximo de 512 KiB por
  evidencia, 16 MiB total, reserva previa fraccionada en chunks de hasta
  512 KiB y transformación allowlisted. La
  aprobación de 16 MiB no autoriza por sí sola nuevas acciones o formas de
  envío. Los formularios de sitios auditados continúan fuera del piloto; solo
  fixtures locales sintéticas prueban ese flujo.
- La evidencia `securityDetails` de Chromium y las señales booleanas de
  cabecera deben verificarse contra versión/runtime concreto en LAB; si no se
  prueba su semántica/correlación, se informa incompleto, sin sustituirla por
  la inspección de CONNECT ni una consulta separada.
