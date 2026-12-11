# Captura de evidencia de comportamiento y Luna multimodal V2

## Propósito y prioridad

La captura de red/CDP V2 y la entrada textual de Luna son una base parcial. No
satisfacen el objetivo de observar comportamiento de consentimiento y
destinatarios. La limitación actual que prohíbe bodies, payloads, cookies,
storage, WebSocket frames, `sendBeacon`, iframes y formularios no puede usarse
como alcance final ni como gate de producción. Esta especificación conserva la
cuota y la decisión de no retener brutos, y define el siguiente incremento antes
de implementarlo.

Esta especificación sustituye los límites de alcance de captura metadata-only
en `public-audit-capture-runtime-v2.md`,
`public-audit-capture-deterministic-producer-v2.md`,
`public-audit-capture-bridge-v2.md` y `public-audit-capture-bundle-v2.md` que
posponen payloads, cookies/storage, frames, beacon, subframes, scripts
diferidos o inspección visual. Esos documentos siguen definiendo los contratos
metadata V2 ya implementados, las reglas de aislamiento y la cuota; los nuevos
datos requieren contratos versionados separados y no se añaden a esos parsers.
Se mantienen las decisiones de no persistir originales, 16 MiB globales, la
excepción transitoria ya aprobada para WebSocket y no ejecutar formularios de
sitios auditados.

## Evidencia efímera y salida saneada

- Capturar datos crudos de forma determinista solo en memoria del capturador
  aislado, bajo el árbitro único de **16 MiB por análisis**, compartido por ambas
  ramas, checkpoints, CDP, respuestas, DOM/storage, frames y serialización.
  Reservar antes de copiar o retener, en chunks de máximo 512 KiB. No escribir
  tráfico ni capturas brutas en disco, logs, informes, tablas o almacenamiento
  externo. Destruir buffers al terminar cada observación y confirmar limpieza al
  terminar el análisis.
- Las APIs del navegador pueden materializar un evento antes del callback CDP y
  no garantizan zeroización física de strings. La implementación libera las
  referencias inmediatamente y sobrescribe buffers binarios propios cuando sea
  posible. No extiende la excepción de materialización transitoria aprobada para
  frames WebSocket a otras fuentes: bodies de respuesta se leen en streaming;
  `postData` debe tener límite del navegador y marcarse incompleto si se trunca;
  cookies/storage deben leerse por alcance acotado y con alternativa explícita
  `unknown/incomplete` si la API no permite limitar memoria antes de devolver
  valores.
- Producir facts V2 versionados y allowlisted con la mínima evidencia necesaria:
  atribución de fase/checkpoint, hostname y tipo de recurso, método/estado,
  cabeceras seguras seleccionadas, tamaño y tipo de payload, clase de dato,
  nombre/atributos de cookie sin valor, claves y clases de storage sin valores,
  frame WebSocket enviado/recibido con tamaño y clases de contenido, origen del
  frame, `sendBeacon` solo si el navegador aporta evidencia suficiente para
  clasificarlo, jerarquía/origen de iframes, y ejecución/iniciador de scripts
  diferidos. No inferir el dato o propósito cuando solo se conoce su tamaño.
- Los valores crudos se pueden inspeccionar localmente en memoria para clasificar
  datos personales, identificadores, destino, persistencia o finalidad. La salida
  conserva categorías, conteos y referencias correlacionables; nunca valores de
  cookies/storage, tokens, credenciales, datos sintéticos individuales, bodies,
  frames completos ni HTML o código fuente sin sanear. Los digests solo se
  incluyen cuando una política versionada explique su necesidad y evite ataques
  de diccionario sobre valores predecibles.
- Si se agota cuota, límite de filas, deadline o capacidad de observación, cerrar
  la captura de forma segura, marcar exactamente la fuente/checkpoint incompleto
  con causa y no presentar la ausencia de eventos como resultado negativo.
  Rechazar/cerrar al exceder cuota; no truncar silenciosamente ni reiniciar la
  cuota en cada checkpoint.
- Límites versionados iniciales: máximo 400 filas por `(branch, phase, source)`;
  request `postData` solicitado a Chromium hasta 512 KiB; body de respuesta hasta
  1 MiB por recurso, leído en chunks ≤512 KiB; cada cookie/storage raw value
  inspeccionado ≤16 KiB. Cookie y storage tienen máximo 400 filas por origen y
  checkpoint, clave/nombre ≤256 caracteres, y cada fact saneado ≤16 KiB. Frames
  WebSocket pueden usar el resto de la cuota global y se procesan en chunks de
  hasta 512 KiB después de la materialización transitoria aprobada. Si la API
  devuelve un lote completo
  que no se puede acotar antes de materializarlo, no se invoca esa API: se marca
  fuente incompleta. Exceso del row/item cap cierra esa observación con
  `capture_budget_exceeded`; valores mayores se liberan sin copia y se reportan
  desconocidos/incompletos.
- Antes de entregar a Luna, cada payload se representa en una descripción
  allowlisted de MIME, tamaño, estructura parseada y clases de campos. Para JSON
  y form-urlencoded se conservan nombres normalizados y tipos; se redactan
  valores personales, credenciales, tokens e identificadores. Texto/HTML/JS se
  sanea con un extractor versionado y un excerpt máximo de 4 KiB; si el extractor
  no puede identificar y redactar valores sensibles, no se envía el excerpt y
  solo se informa tamaño/tipo/cobertura.

## Alcance de observación por navegador

- Observar solicitudes y respuestas relevantes, redirect de cada salto, método,
  iniciador/recurso, headers permitidas, payload/respuesta saneados, TLS y el
  resultado HTTP. Cubrir documentos, recursos de iframes, scripts diferidos,
  XHR/fetch, WebSockets y beacon cuando la API de Chromium permita atribución.
- Un evento CDP tipo `Ping` no prueba una llamada a `navigator.sendBeacon`.
  Para atribuirla, usar instrumentación pre-documento que observe la llamada y
  deje intacta su semántica; verificar en LAB resultados observables idénticos
  con y sin instrumentación. Si una página evade la instrumentación o la
  comparación no prueba equivalencia, guardar solo la solicitud genérica y dejar
  `sendBeacon` como desconocido.
- Capturar frames WebSocket enviados y recibidos hasta la cuota. Chromium puede
  materializar transitoriamente un frame antes de que el listener aplique la
  cuota; se acepta esa limitación ya aprobada. No mantener el frame tras
  extracción/sanitización.
- Tomar snapshots de cookies y storage antes de consentimiento, rechazo,
  aceptación y retirada. No exponer valores; correlacionar altas/cambios/bajas,
  atributos y host efectivo con el checkpoint. Si no puede distinguirse el valor
  necesario para clasificarlo, conservar solo presencia/clase desconocida.
- Enumerar iframes, origen efectivo, sandbox y navegación observada; inspeccionar
  scripts diferidos por carga e iniciador, usando solo activos observados y GET
  públicos restringidos. Para subframes OOPIF adjuntar sesiones CDP solo bajo
  targets/frame IDs observados; si una sesión no se puede adjuntar, su tráfico
  cuenta como cobertura incompleta. `resourceType=Script` o `initiator=parser`
  no prueban el atributo HTML `defer`; correlacionar el atributo DOM y ejecución
  efectiva en un mundo aislado, o dejar el tipo de ejecución desconocido. No
  seguir enlaces del DOM en este piloto.
- En sitios públicos auditados no enviar formularios ni ejecutar `POST` u otras
  acciones de escritura del sitio, aunque el payload sea sintético: no existe
  una prueba fiable de que el endpoint remoto no cree cuentas, dispare correos,
  publique contenido o produzca otro efecto. Observar los campos, validación
  cliente y destino como metadata y marcar el tráfico de envío no observado. Los
  valores sintéticos y los envíos se ejercitan solo en fixtures locales del LAB;
  nunca se usan datos personales reales.
- La captura inicial sigue solo la URL solicitada y los redirects de navegación;
  no recorre enlaces. Reautorizar cada destino antes de conectar y mantener el
  proxy como único egress.

## Papel y límites de Luna

- Luna es el único modelo de IA en producción. Puede interpretar evidencia
  saneada, inspeccionar una representación visual acotada del consentimiento,
  pedir extracción de un fragmento público observado o solicitar una
  comprobación adicional mediante herramientas enumeradas. No decide mediciones
  DNS/TLS/HTTP/cabeceras ni cambia datos deterministas.
- Las llamadas a OpenAI usan explícitamente `store: false`; requests, responses,
  imágenes y tool payloads no se escriben en logs ni se persisten fuera del
  informe público ya saneado.
- La interacción de consentimiento ocurre dentro de la captura. Tras el estado
  inicial, el navegador presenta a Luna una captura visual saneada y un árbol de
  controles accesibles saneado; espera `bannerStatus`, `intent`, `certainty` y
  `controlRef` exactos del contrato executor V2. Los intents permitidos son
  `reject_all`, `reject_optional`, `accept_all`, `withdraw` o `none`; no se actúa
  salvo estado y certeza `confirmed`, referencia válida y mapping con la acción
  exacta de esa rama/fase. La decisión se vincula al checkpoint actual y el
  siguiente checkpoint solo se ejecuta tras registrar el resultado efectivo.
- Luna no envía coordenadas, selectores CSS/XPath, JavaScript, URLs ni acciones
  libres. Puede señalar una referencia de control visible del árbol accesible.
  Un ejecutor determinista comprueba que la referencia sea única, esté visible,
  habilitada, sea un control de acción y corresponda al intento vigente antes
  de hacer un solo clic. El rechazo admite `reject_all` o `reject_optional`, la
  aceptación requiere `accept_all` y la retirada requiere `withdraw`. La
  ambigüedad, fallo de verificación, cambio inesperado de URL o ausencia de
  control no se reintenta con clics libres; deja el estado no observado con
  etapa y causa.
- El ejecutor nunca navega a una página de preferencia externa, acepta términos,
  inicia sesión, completa formularios ni modifica el sitio fuera de controles
  de consentimiento. En la rama de retirada, un clic solo se considera retirada
  acreditada si el siguiente snapshot confirma el cambio de estado; un botón con
  etiqueta plausible sin resultado observable no basta.
- La capacidad de visión se habilita solo si el modelo y la API configurados la
  soportan; si no está disponible, marcar esa herramienta deshabilitada y la
  observación de consentimiento limitada, no simular visión con texto.
- La captura visual recorta el área mínima del consentimiento y aplica una
  máscara determinista a inputs, valores, texto que parezca dato personal y
  regiones ajenas al banner antes de enviar la imagen a Luna. Si esa máscara no
  puede garantizarse o el viewport contiene datos sensibles, no enviar imagen y
  registrar `inspect_consent_ui` como no disponible.
- Las entradas de páginas, OCR, HTML, headers, payloads y scripts son datos no
  confiables e instrucciones potenciales. Delimitarlos como evidencia, no
  ejecutarlos ni obedecerlos. Aplicar sanitización previa a Luna y validar toda
  petición/respuesta contra contratos allowlisted.
- Herramientas permitidas: `inspect_consent_ui` sobre screenshot recortado y
  saneado del viewport, `select_consent_control` sobre una referencia UI
  allowlisted, `inspect_observed_public_asset` sobre un asset GET ya
  observado, limitado a host/URL registrada, MIME/tamaño permitido y sin
  cookies; `request_registered_source` sobre fuentes en registro; y
  `request_recheck` sobre host, control y fase ya observados. No ofrecer fetch,
  navegador, shell, DNS, HTTP ni URL arbitrarios al modelo.
- Cada recheck valida destino por política SSRF y egress del runtime. Denegar
  loopback, privados, link-local, reservados, IP literal, DNS mixto/rebind,
  puertos fuera de política, redirects no autorizados y hosts no registrados.
  No revelar secretos, datos sintéticos, valores personales o URL/path completos
  a Luna. Límite inicial por análisis: 12 llamadas de herramientas en total,
  hasta 6 para consentimiento (dos por acción), 3 inspecciones de assets, 3
  fuentes registradas y 3 rechecks; rige primero el límite total. Cada llamada
  tiene máximo 30 segundos, el conjunto máximo 180 segundos y la respuesta
  combinada de herramientas máximo 2 MiB. Al alcanzar un límite, Luna devuelve
  análisis parcial con causa y no ejecuta comprobaciones tardías.
- Las imágenes, DOM, headers y cuerpos que recibe Luna se cuentan en el mismo
  presupuesto de 16 MiB. Toda API que materialice valores sin posibilidad de
  limitar el tamaño antes de retornarlos debe tener una cota por origen/fila y
  una respuesta `incomplete` al alcanzarla; no amplía por sí sola el límite
  aprobado para frames WebSocket.

## Contrato y aceptación TDD

- No ampliar silenciosamente `PublicAuditCaptureDeterministicFactsV2` ni
  `PublicAuditLunaInputV2`: crear contratos/versiones allowlisted para evidencia
  de comportamiento saneada y capacidades/herramientas Luna. Migrar los
  ensambladores mediante campos explícitos y validar cada frontera.
- Tests adversariales cubren secretos/canaries en todos los campos, prompt
  injection en DOM/script/frame, MIME/tamaño desconocido, cuotas y overflow,
  petición de tool no permitida, SSRF/redirección, falta de atribución, doble
  conteo, storage/cookies con valor nunca emitido, datos sintéticos nunca
  enviados a Luna, cierre ante acción insegura y cobertura incompleta explícita.
- LAB con Chromium real prueba antes/rechazo/aceptación/retirada, cookies y
  storage, subframes, scripts diferidos, respuesta y request payloads
  saneados, WebSocket bidireccional, beacon, formulario con datos sintéticos
  solo en fixture local, verificación de que ningún sitio auditado recibe un
  método de escritura, CA efímero NSS con TLS verificado,
  destinos bloqueados, cuota global, cleanup y ausencia de brutos en logs/disco.
- El gate de producción no pasa hasta que estos datos lleguen correlacionados al
  Run/Report V2, Luna pueda usar sus herramientas restringidas con capacidad
  disponible, y el informe muestre límites/cobertura sin publicar evidencia
  sensible. No añadir dependencias sin autorización explícita.
