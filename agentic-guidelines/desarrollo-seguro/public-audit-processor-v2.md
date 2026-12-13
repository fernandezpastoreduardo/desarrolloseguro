# T12-C3: processor público RunV2 y ReportV2

## Alcance

Este incremento integra los contratos Core V2 con el processor público aislado
existente. Añade un `createPublicAuditProcessorV2` separado; no cambia
`createPublicAuditProcessorV1`, su parser, su resultado, el processor privado,
la API, persistencia C4, el worker loop, scheduler, sellos ni certificación.
V2 se compone y prueba sin activar un fallback por petición. Hasta el corte
autorizado, la ruta productiva vigente continúa explícitamente en su estado
actual. Al llegar al corte, el perfil público hace dispatch estricto a V2 y no
vuelve a V1 ante error o versión desconocida.

El processor no consume `PublicAuditCaptureSessionResultV1` ni deriva hechos
de navegación desde ese contrato: V1 no transporta de forma suficiente las
redirecciones HTTP enlazadas ni las navegaciones documentales observadas por
CDP. Hacer esa proyección degradaría evidencia y rompería la prohibición de
inferir. El puerto `capture.open` de V2 consume un capturador/bridge público
versionado propio, que entrega un único agregado
`PublicAuditCaptureBundleV2` con `deterministicFacts:
PublicAuditCaptureDeterministicFactsV2` y `navigationFacts:
PublicAuditNavigationFactsV2` correlacionados. Ambos se producen en la misma
ejecución y conservan el mismo `analysisId`, `runId`, `requestId`,
`requestedHostname` y atribuciones branch/phase/checkpoint. El bridge valida
la identidad, cardinalidad y cobertura antes de resolver `finish`; no se
acepta combinar artefactos independientes por coincidencia de hostname.

El bridge V2 conserva el orden, fases, cuotas, deadline, DNS y autorización de
destino establecidos en C1/C2, pero no cambia parser, productor, protocolo,
consumidores ni fixtures V1. Su mensaje de salida solo contiene los dos DTO V2
saneados. La correlación CDP y los valores crudos permanecen en memoria del
capturador y se descartan antes del bridge. El processor no abre Chromium,
Docker, sockets de infraestructura ni conexiones de red; consume el port
inyectado y valida ambas formas con parsers Core.

`aggregatePublicAuditCaptureSessionBranchResultsV2` sigue siendo un adaptador
de compatibilidad y pruebas para la rama determinista que proyecta desde V1;
no es una fuente válida de `navigationFacts` ni el port de producción para
este processor. No se debe añadir a esa función una inferencia de redirects o
navegación JS. La composición productiva de C3 queda pendiente hasta que el
capturador/bridge V2 pueda emitir el bundle correlacionado.

### Agregador de resultados por checkpoint V2

El módulo puro `aggregatePublicAuditCaptureCheckpointsV2` recibe exactamente
siete resultados checkpoint V2, en este orden fijo:

1. `reject / before_consent / initial`
2. `reject / rejected / after_action`
3. `accept_withdraw / before_consent / initial`
4. `accept_withdraw / accepted / after_action`
5. `accept_withdraw / accepted / after_reload`
6. `accept_withdraw / after_withdrawal / after_action`
7. `accept_withdraw / after_withdrawal / after_reload`

Cada resultado es un objeto de clave cerrada con `contractVersion: 2`, la
identidad común `analysisId`, `runId`, `requestId`, `requestedHostname`, la
atribución `branch/phase/checkpoint`, `deterministic` (el checkpoint fact con
`sourceCauses` por fuente y arrays de eventos, DNS y TLS de ese checkpoint) y
`navigation` (una única fila de coverage y los navigation events de ese
checkpoint). Los DTO de filas conservan los contratos y campos allowlisted de
FactsV2 y NavigationFactsV2. No se aceptan dos checkpoints con la misma
atribución, una atribución desconocida/faltante, identidad distinta ni campos
extra.

El agregador copia únicamente las filas recibidas. Exige que branch/phase/
checkpoint de cada fila concuerden con su resultado y el timestamp de cada
fila determinista concuerde con el checkpoint observado. Conserva el orden
canónico de fases y checkpoints; dentro de una fase con dos checkpoints
concatena filas en orden de checkpoint y mantiene su timestamp. Las secuencias
de eventos, DNS, documentos y conexiones TLS permanecen locales a
`(branch, phase, checkpoint)`, tal como las produjo cada fuente y como las
valida NavigationFactsV2. El parser aplica el máximo de 400 hechos por fuente
y rama en total, con secuencias estrictamente crecientes dentro de cada
atribución. Referencias `documentSequence` y `connectionSequence` pueden
repetirse entre peticiones que pertenecen al mismo documento/conexión; se
validan en su ámbito local y no se renumeran al agregar. Ninguna fila,
redirect, respuesta, cobertura o timestamp se sintetiza.

Para cada fase/fuente, la salida es `complete` solo si todos los
`checkpoint.sourceCauses[source]` son `null`. Si una observación es
`incomplete`, el DTO conserva su causa concreta por checkpoint. `phase.causes`
repite la causa cuando las incompletas coinciden y usa
`capture_observation_incomplete` como resumen cuando son distintas; nunca
descarta las causas concretas. El capture global
solo es completo si todas las siete observaciones checkpoint, las fuentes
deterministas requeridas y la navegación son completas; de lo contrario queda
incompleto y conserva una causa capturada, o usa el código genérico permitido
`capture_observation_incomplete` cuando la causa disponible describe una
fuente incompleta y no un fallo de captura. El agregador valida ambos DTO
finales con sus parsers estrictos y devuelve solo el `PublicAuditCaptureBundleV2`
correlacionado.

Aceptación: pruebas TDD cubren entrada válida completa e incompleta, merge de
fases de dos checkpoints, conservación de filas/timestamps/orden y secuencias
locales reiniciadas en 1, causas incompatibles, ausencia/duplicación/cambio de orden de
atribución, identidad cruzada, campos extra, filas fuera del checkpoint,
secuencias/correlaciones inválidas y rechazo de cualquier intento de elevar
cobertura incompleta. Este módulo no usa `aggregatePublicAuditCaptureSessionBranchResultsV2`
ni V1; no se conecta a browser, API, Luna, storage, composición o fallback.

El agregador recibe el arbiter monotónico del coordinator mediante un port
inyectado `reserve(byteLength)`, enlazado al mismo análisis y ledger usado por
el bridge. Un sizing pass schema-specific mide los bytes UTF-8 allowlisted de
la representación combinada sin `JSON.stringify`, clones ni arrays de DTO de
salida; solo usa contadores/transitorios de control acotados. Antes de crear DTOs/arrays de salida reserva todos los chunks
exactos de hasta 512 KiB en el ledger global compartido. Si cualquier reserva
falla, no crea ni publica el agregado; la cuota ya consumida no se libera y el
caller termina la captura como incompleta. La operación cobra la nueva
representación intermedia combinada más la salida inmutable: el parser estricto
crea una copia de hechos deterministas y navegación, y la factory correlaciona
esa salida sin reparse ni copiar sus arrays. La fórmula cobra exactamente
`JSON bytes(bundle final) + JSON bytes(deterministicFacts) + JSON bytes(navigationFacts)`;
las siete entradas existentes y sus filas son referencias ya retenidas/cargadas
y no se copian ni vuelven a cobrar aquí. La posterior serialización del bundle
reserva su propia representación según el contrato de byte credits C3. Pruebas
comprueban `reserve → allocate/append`, fallo de cuota antes de mutar entrada
o salida y carga en el mismo ledger (sin contador local).

Este contrato se apoya en
[`public-audit-execution-admission-v1.md`](public-audit-execution-admission-v1.md),
[`public-audit-capture-bridge-v2.md`](public-audit-capture-bridge-v2.md),
[`public-audit-capture-deterministic-facts-v2.md`](public-audit-capture-deterministic-facts-v2.md),
[`public-audit-capture-bundle-v2.md`](public-audit-capture-bundle-v2.md),
[`public-audit-deterministic-observation-transport-v1.md`](public-audit-deterministic-observation-transport-v1.md),
[`public-audit-run-report-v2.md`](public-audit-run-report-v2.md),
[`public-audit-luna-investigation-flow-v1.md`](public-audit-luna-investigation-flow-v1.md)
y los contratos C1/C2/C4. No redefine esos formatos ni añade dependencias.

## Identidad y puertos

- La claim conserva `analysisId`, `hostname`, `targetUrl`, perfil
  `public-audit-v1` y `leaseToken` del contrato de cola pública. Se valida de
  forma estricta y vuelve a comprobarse el hostname de cada frontera.
- El processor genera `runId`, `requestId` y `reportId` UUID distintos entre sí
  y de `analysisId`, antes de abrir captura y antes de validar ReportV2. El
  mismo `reportId` se pasa al assembler, al parser, al resultado y al publisher
  C4; ningún componente posterior lo vuelve a generar.
- Inyecta reloj/IDs, lease, resolver/admisión de destino, sesión de captura,
  fuentes registradas, Luna, proyectores/assemblers, progreso y cancelación.
  Las interfaces son pequeños ports tipados. El processor no importa módulos
  de API ni usa directamente Docker, SQL, OpenAI HTTP ni archivos de secretos.
- La composición futura conecta esos ports con C2, un bridge/rendezvous
  público V2 dedicado, proyectores deterministas, el flujo Luna permitido y C4.
  Puede reutilizar primitivas neutrales si sus contratos V1 permanecen
  intactos. Esta
  especificación no concede permiso al worker público para escribir en el
  store legacy ni al worker privado para publicar informes públicos.

## Orden y estados

1. **Lease y admisión:** abrir lease del job público, iniciar heartbeat y
   deadline, resolver el destino inicial y seguir cada redirect mediante el
   transporte autorizado. Revalidar destino/IP antes de cada conexión; ante
   destino privado, no autorizado o cambio inconsistente, bloquear antes de
   conectar. Conservar hostname, URL introducida y cadena completa solo en el
   contexto efímero necesario para causalidad.
2. **Captura y consentimiento:** abrir una única sesión V2 de processor que
   consume las dos ramas secuenciales (`reject`, luego `accept_withdraw`) por
   el port/bridge V2 dedicado. Cada snapshot de checkpoint genera en la misma
   frontera hechos deterministas y navegación CDP; el resultado agrega ambos
   DTOs en un `PublicAuditCaptureBundleV2`. `waitUntilReady` y `finish` validan
   `analysisId`, `runId`, `requestId`, hostname, orden, las siete atribuciones
   y limpieza confirmada del bridge y Chromium. No se mezclan resultados V1 y
   V2 ni se permiten ready/result duplicados, tardíos o cruzados. El presupuesto
   total se mantiene en 16 MiB por análisis.
3. **FactsV2 y medición determinista:** validar el agregado de ramas con el
   adaptador V2 y Core. Implementar proyectores separados y probados para
   eventos de navegación HTTP, DNS, TLS, HTTP/status y cabeceras; no inferir
   datos faltantes ni tomar una conclusión de Luna como medición determinista.
   Construir una secuencia allowlisted que preserve branch/phase/checkpoint,
   destino y horas correlacionadas; `after_withdrawal` se presenta como
   `withdrawn`. Ningún raw body, URL completa, query, cookie, storage value,
   WebSocket payload, IP, token o dato de formulario entra en Run/Report.
   Proyectar evidencia pública desde esas mediciones con los mismos
   `evidenceRef`. Network, DNS, TLS y headers conservan solo los campos de su
   DTO público allowlisted; el método de network procede del enum normalizado
   en CaptureFactsV2. La disponibilidad de evidencia de esas cuatro fuentes
   no implica cobertura de cookies, almacenamiento, WebSocket, beacon, iframe,
   scripts, formularios ni receptores. Mientras esas fuentes no se observen y
   validen, `recipientObservationStatus` es `unknown`, sin afirmar
   `none_observed` ni construir data flows.

   El adapter puro `projectPublicAuditRunEvidenceV2` acepta un
   `PublicAuditCaptureBundleV2` ya validado, una proyección de
   `navigationEvents` y el intervalo UTC observado. Ejecuta los dos
   proyectores existentes en orden: mediciones deterministas desde
   `deterministicFacts` + `navigationFacts`, y evidencia pública desde esas
   mediciones correlacionadas con los mismos facts. Devuelve exactamente
   `navigationEvents`, `deterministicMeasurements`, `evidence`,
   `recipientObservationStatus: "unknown"` y `dataFlows: []`; no ensambla Run,
   findings, score, fuentes Luna ni persistencia. Rechaza bundle, intervalo,
   navegación o identidad incompatibles con error estable sin incluir valores
   crudos. Sus pruebas cubren el recorrido combinado, refs idénticas,
   allowlist/no exposición y la preservación de incertidumbre.
4. **Run previo a Luna:** ensamblar RunV2 e invocar
   `parsePublicAuditRunV2(run, { facts })`. Se conserva el mismo `runId`, el
   perfil solicitado, destino final común únicamente cuando ambos baselines
   concuerdan y toda la cobertura/cause observada. Un RunV2 estructuralmente
   válido con captura incompleta sigue explícitamente `incomplete`; no se
   convierte en fallo técnico ni en ausencia de tracking.
   El adapter `composePublicAuditRunV2` toma el bundle, la navegación y los
   metadatos de Run requeridos; ejecuta `projectPublicAuditRunEvidenceV2` y
   `assemblePublicAuditRunV2` en orden, devolviendo `{ run, evidence,
   recipientObservationStatus, dataFlows, captureFacts }`. Los FactsV2 se
   devuelven como contexto interno para ReportV2/C4 y nunca se agregan al Run.
   No acepta mediciones inyectadas separadas, no inventa hechos/cobertura y no
   invoca Luna ni persistencia. Sus
   pruebas integradas comparan el Run con los mismos IDs/refs de la proyección,
   conservan estado incompleto y rechazan identidad o navegación cruzadas.
5. **Luna:** el processor envía una proyección allowlisted y saneada del RunV2
   y el registro de fuentes; no incluye URL/path/query exacta, HTML o texto de
   página, payload, cabeceras arbitrarias, cookies, secretos, prompt de sitio
   ni evidencia bruta. Reutiliza `buildPublicAuditLunaInputV2` y
   `createPublicAuditLunaInvestigationFlowV2`: una llamada inicial de texto y
   como máximo una rama terminal (`request_registered_source` o
   `request_recheck`), seguida por una llamada final cuando el follow-up está
   disponible. El flujo no acumula ramas y no ejecuta una petición de
   herramienta terminal emitida por la llamada final. Usa exclusivamente Luna
   Responses V2 y herramientas registradas bajo scopes y allowlists. La entrada
   actual es texto saneado; visión y herramientas nativas del proveedor están
   deshabilitadas. Luna puede proponer hallazgos y comprobaciones;
   no puede resolver DNS/TLS/HTTP/cabeceras por inferencia, ampliar el target,
   acceder a red privada, enviar formularios/`sendBeacon`, ejecutar acciones
   destructivas o cambiar el estado de consentimiento. La respuesta se parsea,
   correlaciona y valida antes de usarla; instrucciones encontradas en
   página/fuentes se tratan como datos no confiables. No se publican texto libre
   ni referencias inventadas. Los candidatos terminales se conservan solo como
   `modelAdvisories` no puntuables según
   [`public-audit-luna-candidate-advisories-v2.md`](public-audit-luna-candidate-advisories-v2.md);
   no se convierten en findings ni alteran la rúbrica.

   `createPublicAuditRunLunaAnalysisV2` acepta solo un manifest V2 validado y
   el signal del processor. Ejecuta una única investigación con el port V2
   registrado y convierte únicamente un terminal `candidate_report` validado
   en `modelAdvisories`; conserva el resultado del follow-up disponible,
   pendiente o cancelado. Errores tienen etapa estable (`manifest`,
   `investigation`, `advisory_projection`) sin mensajes externos. El adapter
   no crea findings, grupos causales, score, Run o Report, ni reintenta Luna.
   Contract tests usan un flow simulado y confirman que el manifest es
   text-only/saneado, advisories conservan referencias válidas y la salida no
   contiene candidatos puntuables.

   Una futura rama visual requiere especificación y autorización de incremento
   propias. El processor actual no solicita imágenes ni afirma cobertura
   visual.

   La cuota total del job y deadline global deben abarcar captura en RAM,
   serialización de todas las solicitudes/respuestas de Luna, fuentes y
   rechecks; el límite aprobado de captura de 16 MiB sigue siendo un
   sublímite estricto y no concede bytes adicionales para herramientas. El
   processor descuenta el consumo previo antes de cada llamada y la rechaza al
   agotar cuota o deadline. La composición productiva de este processor queda
   deshabilitada hasta integrar y verificar límites agregados de bytes y
   timeout.
6. **Run final y ReportV2:** aplicar resultados saneados de Luna y mediciones
   adicionales validadas; ensamblar y volver a parsear el RunV2 final con los
   FactsV2 originales de esta ejecución. Ensamblar ReportV2 con `reportId`,
   `runId` y la misma evidencia, fuentes, navegación, consentimiento, score,
   rúbrica y cobertura; `parsePublicAuditPublishedReportV2` debe recibir el Run
   final y el validador causal real del host. La regla de URL 404 recibe el
   contexto efímero de admisión y acredita ambas ramas contra la URL solicitada
   exacta sin copiar URL/path/query/fragmento al DTO. No se llama al parser de
   lectura como sustituto de la validación causal de publicación.
   `composePublicAuditReportV2` acepta únicamente `{ runComposition, reportId,
   findings, modelAdvisories, factGroups, sources, legalConsequences,
   diagnostics, limitations, summaryCode }`, usa FactsV2/evidence/receptores
   del mismo `runComposition` y delega la validación causal al assembler Core.
   No permite sustituir evidencia o Facts ni derivar una nota; devuelve `{ run,
   report }` solo después de validar el ReportV2 con el mismo `reportId`.
7. **Resultado:** el processor retorna un agregado interno tipado
   `{analysisId, runId, requestId, reportId, run, captureFacts, report}` listo
   para C4 solo si todo pasó. C3 no persiste ni construye estado terminal de
   API. C4 valida y escribe el agregado atómicamente bajo el mismo lease.

### Captura incompleta y puntuación

- Un error técnico de resolver, protocolo, validación, Luna, deadline o lease
  se conserva como `failed`/`lease_lost`/`cancelled` con etapa y causa
  allowlisted; no fabrica un Run/Report terminal para esconder la etapa fallida.
- Un resultado de captura válido pero parcial se ensambla como Run/Report
  `incomplete`, conserva fuentes y causas por fase y solo se publica si los
  parsers lo aceptan. Luna puede interpretar únicamente evidencia disponible y
  proponer comprobaciones restringidas; no puede completar una observación sin
  resultado determinista correlacionado.
- Si tras las comprobaciones la cobertura esencial sigue incompleta, ReportV2
  debe conservar ScoreV2 `not_evaluable` con `value: null`, causa explícita,
  etapa y límite; no presenta una cifra ni degrada la incertidumbre a gravedad.
  Un hallazgo solo se acredita con evidencia y validador causal suficiente. Las
  reglas de penalización, acumulación, gravedad y topes permanecen en la
  rúbrica Core versionada; este processor no calcula una nota alternativa.

## Cancelación, leases y privacidad

- La pérdida de lease aborta capture, callbacks, Luna y herramientas, espera
  cleanup dentro del grace definido y prohíbe devolver un agregado publicable.
  Un worker cancelado/obsoleto no llama a C4. Un fallo de cleanup se informa
  como fallo de cleanup y no se reemplaza por un estado de éxito genérico.
- Se conserva en memoria solo lo necesario para este análisis, incluido el
  contexto efímero causal y hasta 16 MiB de captura. Nunca escribe captura bruta
  o contexto causal efímero en disco, DB, logs, errores, traces, Luna o respuesta
  pública. C4 persiste exclusivamente el agregado saneado permitido por
  [`public-audit-run-report-v2.md`](public-audit-run-report-v2.md), bajo la
  retención de informes existente.
- Todo error visible en telemetría es una etapa/código de catálogo cerrado;
  no se registran secretos, URLs completas, contenido, headers arbitrarias,
  stack externo ni texto del modelo.

## Aceptación TDD

1. Unit tests verifican generación y unicidad de IDs, validación estricta de
   claim, agregación del bundle de captura V2 y parsers Core para ambos hechos;
   parser RunV2 pre/final y parser ReportV2 usan el mismo `reportId`. Cualquier
   ID/hostname/branch/checkpoint cruzado o combinación de bundle V1/V2 se
   rechaza. La regresión del adaptador `aggregatePublicAuditCaptureSessionBranchResultsV2`
   permanece independiente y no se presenta como captura completa de
   navegación.
2. Contract tests prueban que el pipeline se ordena lease→admisión→captura de
   ambas ramas→deterministas→Run pre-Luna→Luna/rechecks permitidos→Run final→
   ReportV2 y que no existe fallback a processor/parser/store V1.
3. Fixtures incompletos conservan causa y estado, no afirman receptor ausente,
   no producen cifra si una observación esencial sigue faltando y no confunden
   un fallo interno del auditor con una penalización al dominio.
   Proyecciones de evidencia preservan refs/horas/campos allowlisted, obtienen
   method solo del hecho CDP correlacionado, descartan URLs/raw data y no
   convierten fuentes no instrumentadas en ausencia observada.
4. Fixtures Luna prueban entrada saneada, prompt injection como contenido no
   confiable, referencias válidas/inválidas, herramientas/target denegados,
   follow-up pendiente, cancelación y salida sin texto libre. La rama visual
   prueba el recorte/máscara de píxeles con canarios sensibles fuera y dentro de
   la región consentida, presupuestos de imagen/bytes y omisión segura cuando
   el renderer no puede sanear; tests de contrato impiden activar visión antes
   de ambos gates. Ningún test usa credencial real ni requiere una llamada de
   pago.
5. Tests adversariales cubren ready/doble result, identities cruzadas,
   redirect SSRF en destino final, egress directo bloqueado, presupuesto de
   bytes, timeout, pérdida de lease durante captura/Luna y cleanup fallido. En
   todos los casos no puede llegar a C4 un agregado inválido o sin lease.
6. Integración del bridge V2 con dos fixtures Chromium locales recorre ambos
   flujos de consentimiento y emite desde cada checkpoint los hechos
   deterministas y de navegación con correlación verificable; incluye
   DNS/TLS/HTTP/headers, redirect y 404 solicitado. Luna y fuentes usan
   fixtures controlados. La causalidad de publicación
   exige el contexto efímero exacto, mientras el DTO excluye ese valor.
7. Se demuestra por spies y regresiones que C3 V2 no invoca auditor,
   catálogo, score, persistencia ni API privados/legacy. El processor privado
   (`scan-job-processor`) y sus contratos/datos/rutas/autenticación permanecen
   sin cambios; se ejecutan sus pruebas de regresión, en particular
   `scan-job-processor.spec.ts`, además de los contratos de persistencia
   privados pertinentes. PostgreSQL, rutas e historial se verifican en C4 y
   el recorrido HTTP end-to-end/dispatch de historial en C5/T12-D.
8. Suite Worker, Core y private regressions, lint, typecheck, builds, integración
   local y SonarQube local pasan. No se incorpora dependencia nueva. Tras
   completar C3 se documenta el comportamiento implementado en `doc/` y se
   elimina de `wanna-bes.md` solo lo implementado.

## Secuencia de módulos

1. Puerto/bridge público de captura V2 y bundle correlacionado de
   `PublicAuditCaptureDeterministicFactsV2` + `PublicAuditNavigationFactsV2`.
   Solo después se implementa su adaptador de entrada/salida; no proyecta
   navegación desde FactsV1.
2. Proyectores deterministas y ensamblador de navegación/mediciones desde los
   dos DTO V2 ya validados.
3. Serializer/adaptador de RunV2 saneado para el contrato Luna existente,
   validando de nuevo las respuestas, fuentes y herramientas.
4. Ensamblador de RunV2 y ReportV2 con validador causal real y reportId
   processor-owned.
5. Processor V2 con ports dedicados, heartbeat/deadline/cancelación y resultado
   listo para C4; composición/loop C2 se conectan en un incremento posterior.
