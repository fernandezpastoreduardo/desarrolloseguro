# Hechos de navegación pública V2

## Objetivo

Definir un agregado versionado producido en el límite de Chromium que permita proyectar eventos de navegación confiables sin cambiar el transporte ni el productor V1. El capturador y agregado nuevos pueden implementarse de forma aislada bajo estos límites.

## Privacidad y correlación en Chromium

Chromium/CDP puede usar `requestId`, `frameId`, `loaderId` y datos de URL solo en memoria para correlacionar solicitudes, respuestas y cambios de documento. Se descartan antes del límite de transporte. Nunca se persisten ni se envían esos identificadores, URLs, paths, query strings, HTML, texto, cuerpos ni cabeceras arbitrarias.

El agregado sanitizado contiene únicamente secuencias enteras acotadas y allowlisted con branch, phase, checkpoint, tiempos UTC, tipo de transición, iniciador categorizado, status, scheme+hostname de origen/destino y referencias de secuencia para el enlace causal. El esquema exacto debe mantener las claves adicionales cerradas y límites compatibles con `PublicAuditNavigationEventsV1` y `PublicAuditCaptureDeterministicFactsV2`.

## DTO exacto

La envoltura estricta tiene exactamente `contractVersion: 2`, `analysisId`, `runId`, `requestId`, `requestedHostname`, `coverage` y `events`. Los tres identificadores son UUID distintos; `requestedHostname` está normalizado. Se permiten como máximo 400 eventos. Una captura por fase puede llevar una cobertura y el agregador del branch debe combinar las siete atribuciones distintas. Cada evento tiene claves exactas `branch`, `phase`, `checkpoint`, `sequence`, `kind`, `observedAt`, `responseObservedAt`, `destinationStatusCode`, `destinationObservedAt`, `fromHostname`, `fromScheme`, `toHostname`, `toScheme`, `statusCode`, `initiatorType`, `sourceSequence` y `destinationSequence`.

`kind` es `requested_document`, `http_redirect` o `document_navigation`. `initiatorType` es `script`, `parser`, `other` o `unknown` para navegación documental y `null` en los otros tipos. El evento `requested_document` lleva el hostname y scheme solicitados en `fromHostname`/`fromScheme`, con el par `to*` nulo. En transiciones ambos extremos son obligatorios. `statusCode` es entero HTTP 100–599 o null; cuando existe respuesta de solicitud, `responseObservedAt` y `statusCode` deben aparecer juntos. Los otros dos campos de destino de respuesta solo se usan en redirect y deben aparecer juntos. Las redirecciones HTTP incluyen `sourceSequence` y `destinationSequence` distintos, crecientes, y solo se consideran seguidas si la respuesta destino tiene status y tiempo. La navegación documental enlaza el documento previo y el nuevo por esas secuencias, sin clasificarse como redirect HTTP. Los eventos de una misma atribución mantienen secuencias crecientes y tiempos no decrecientes. El primer documento debe coincidir con `requestedHostname`; en `before_consent` también debe usar HTTPS. Una atribución solo es `complete` si existe la respuesta del documento solicitado y están correlacionadas con respuesta las transiciones y sus destinos seguidos. `coverage` combina exactamente las siete atribuciones válidas de branch/phase/checkpoint de la auditoría con estado `complete` o `incomplete` y causa allowlisted obligatoria solo si está incompleta. No se convierte una cobertura incompleta en un evento.

## Pruebas de atribución

- Distinguir documento top-level de iframe usando la correlación CDP en memoria. Documentos de iframe no se publican como navegación superior.
- HTTP redirect requiere respuesta redirect observada y su solicitud destino correlacionada; enlaza source/destination por secuencia y conserva status. Un redirect no seguido no inventa destino observado.
- JavaScript navigation requiere evidencia de documento superior en el mismo frame, loader nuevo y respuesta correlacionada. La clasificación de iniciador usa categorías allowlisted; si no se conoce, `unknown`, sin afirmar que fue script.
- Rechazar como evidencia de transición IDs cruzados, eventos huérfanos, cambios de fase/checkpoint ambiguos, destinos contradictorios, tiempos fuera de orden y atributos incompletos. Marcar cobertura incompleta con causa; no inventar una transición negativa.
- Verificar que en el agregado y en la serialización no aparezcan IDs CDP, URL/path/query, HTML o texto.

## Integración

El módulo nuevo se mantiene al lado de FactsV2 actual y no altera `PublicAuditCaptureSessionSnapshotV1`, su transporte, ni el productor V1. Un adaptador versionado producirá los hechos V2 sanitizados y un proyector separado los convertirá a `PublicAuditNavigationEventsV1`. El RunV2 solo recibe el DTO validado; no recibe identificadores CDP ni material crudo.

## Gate

El límite de captura debe comprobarse con casos de Chromium real además de fixtures CDP. Si el entorno no demuestra la correlación top-level, redirect y nueva navegación documental, se limita el resultado a cobertura incompleta y se registra la limitación; nunca se rellena con inferencias. La inferencia visual de Luna permanece desactivada hasta verificar recorte/máscara de píxeles y el presupuesto global de bytes y tiempo; el viewport entero sin sanear no puede enviarse.
