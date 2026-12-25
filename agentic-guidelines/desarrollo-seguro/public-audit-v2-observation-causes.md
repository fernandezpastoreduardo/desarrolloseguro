# Causas públicas de observación no completada (V2)

Estado: especificación para implementar (2026-12-24). Decisión del desarrollador (modal 2026-12-24): conservar y mostrar
las causas reales. No cambia el alcance de la sonda de cabeceras (no se siguen redirecciones de ruta) ni la nota.

## 1. Problema

Hoy dos fallos reales llegan al informe público sin causa concreta:

- Cualquier fallo de la sonda de cabeceras (`DS-HDR-01`) se publica como `headers_metadata_unavailable`, con
  independencia de su código (`redirect_path_not_allowlisted`, `https_request_failed`, `required_evidence_missing`...).
  El `else` genérico de `unavailable()` en `worker/src/public-audit-baseline-adapter-v2.ts` lo absorbe todo.
- Un fallo de carga del navegador en la etapa de consentimiento se publica como `consent_observation_failed`. La causa
  concreta (`navigation_*`, `navigation_failed`, `observation_read_failed`...) solo viaja en el diagnóstico interno.

Esta especificación define causas públicas cerradas para esos dos casos. Las causas genéricas anteriores se conservan.

## 2. Causas de cabeceras

Fuente: `headers` del adaptador. Un fallo de la sonda se mapea por el código real que devuelve la sonda en la fila
`DS-HDR-01` (`causeCode` de la fila, que llega desde `transport-v1-network-observer.ts`, `observeHeaders`).

| Código real de la sonda | Causa pública nueva | Rótulo técnico neutro (referencia para la pantalla) |
|---|---|---|
| `dns_resolution_failed` | `headers_dns_resolution_failed` | La resolución DNS no devolvió direcciones para la sonda de cabeceras |
| `connection_failed` | `headers_connection_failed` | La conexión con el servidor no se estableció |
| `broker_failed` | `headers_broker_failed` | El intermediario de salida no completó la petición |
| `https_request_failed` | `headers_https_request_failed` | La petición HTTPS no obtuvo respuesta utilizable |
| `http_request_failed` | `headers_http_request_failed` | La petición HTTP no obtuvo respuesta utilizable |
| `invalid_http_response` | `headers_invalid_http_response` | La respuesta HTTP no tenía un formato válido |
| `response_size_limit_exceeded` | `headers_response_size_limit_exceeded` | La respuesta superó el límite de tamaño de la sonda |
| `redirect_limit_exceeded` | `headers_redirect_limit_exceeded` | La cadena de redirecciones superó el límite de la sonda |
| `redirect_origin_not_allowlisted` | `headers_redirect_origin_not_observed` | La redirección apunta a un origen que la sonda no observa |
| `redirect_path_not_allowlisted` | `headers_redirect_path_not_observed` | La redirección apunta a una ruta que la sonda no observa |
| `tls_certificate_invalid` | `headers_tls_certificate_invalid` | El certificado no superó la validación en la petición de cabeceras |
| `tls_handshake_failed` | `headers_tls_handshake_failed` | El establecimiento TLS no se completó en la petición de cabeceras |
| `transport_failed` | `headers_transport_failed` | El transporte no completó la petición de cabeceras |
| `required_evidence_missing` (fila `unknown` sin código de sonda) | `headers_required_evidence_missing` | La respuesta no incluyó todas las cabeceras medidas |
| (fila observada, respuesta final redirigida) | `headers_redirect_response_not_attributable` | Las cabeceras de una respuesta redirigida no se atribuyen a la redirección registrada |

Reglas:

- Los códigos `request_aborted`, `request_timeout`, `analysis_budget_exceeded`, `observer_result_invalid` y
  `transport_metrics_unavailable` conservan su mapeo actual (`capture_timeout`, `capture_budget_exceeded`,
  `capture_protocol_failed`).
- Una fila de cabeceras `observed` con una respuesta redirigida produce `headers_redirect_response_not_attributable`,
  salvo que la redirección registrada quede en el mismo sitio registrable que el host analizado (p. ej. `example.org` →
  `www.example.org`, `example.org` → `shop.example.org`, `example.co.uk` → `shop.example.co.uk`). En ese caso la sonda de
  cabeceras siguió la misma redirección y sus cabeceras son las de la respuesta final, así que se publican como
  observadas. Cualquier otra redirección (otro sitio registrable, p. ej. `example.org` → `example.net` o
  `example.org.evil.net`) sigue sin atribuirse. El sitio registrable es una aproximación (dos etiquetas, o tres tras un
  sufijo de segundo nivel habitual como `co.uk`); las IP literales y nombres de una etiqueta no tienen sitio.
- Si la fila no está observada, prevalece la causa de la sonda (más específica) aunque la respuesta esté redirigida.
- Una fila ausente, o `unknown` sin código, o con evidencia de forma inválida, conserva `headers_metadata_unavailable`
  (causa legacy: se usa solo cuando no hay causa real conocida).
- Ninguna causa de cabecera atribuye culpa al sitio: son hechos de la observación técnica.

## 3. Causa de consentimiento por fallo del navegador

Se aplica cuando la etapa de consentimiento queda `indeterminate` con motivo `observation_failed` y la captura
del navegador sí se completó (caso que hoy produce `consent_observation_failed`).

El diagnóstico interno de las cargas (`PublicAuditV2ConsentDiagnosis.codes`) se reduce a una categoría pública con la
función pura `consentBrowserCauseOf(codes)`. Precedencia cuando aparecen varias: 1) bloqueada, 2) tiempo agotado,
3) red, 4) otra.

| Categoría | Códigos internos de origen | Causa pública |
|---|---|---|
| Navegación bloqueada | `navigation_blocked` (nuevo: `ERR_BLOCKED_BY_CLIENT`, `ERR_BLOCKED_BY_RESPONSE`) | `consent_browser_navigation_blocked` |
| Tiempo agotado | `navigation_timeout_without_headers`, `navigation_deadline_exceeded`, `setup_timeout`, `navigation_timeout` | `consent_browser_timeout` |
| Red | `navigation_dns_failed`, `navigation_proxy_failed`, `navigation_connection_failed`, `navigation_no_response` | `consent_browser_network_failed` |
| Otra | `navigation_failed`, `navigation_other_error`, `browser_launch_failed`, `invalid_target`, `invalid_proxy`, `request_budget_exceeded`, `observation_aborted`, `observation_read_failed` | `consent_browser_other_failure` |

Sin ningún código de fallo de navegador (p. ej. solo códigos de etapa como `consent_stage_input_invalid`), la causa sigue
siendo `consent_observation_failed` (legacy). Esta categoría no se usa cuando el motivo no es `observation_failed`.

Rótulos de referencia para la pantalla: «El navegador no pudo cargar la página para la etapa de consentimiento por una
navegación bloqueada», «... por tiempo agotado», «... por un fallo de red», «... por otro fallo del navegador».

## 4. Publicación

- Cabeceras: la causa viaja por el canal existente. `checkpoints[].sourceCauses.headers` y `causes.headers` de
  las facts de captura; la medición `DS-HDR-01` del informe publicado (`deterministicMeasurements`) expone su
  `causeCode`. `diagnostics` mantiene `assessment_incomplete`. Mientras el consentimiento está incompleto, su entrada
  es la única de `coverage.unobserved`. Con el consentimiento resuelto y algún check determinista sin medir, ese array
  lleva una entrada por check (`DS-DNS-01`, `DS-TLS-01`, `DS-HTTP-01`, `DS-HDR-01`; etapa `deterministic_checks`; causa
  de la fuente): sin ella la observación esencial quedaría incompleta sin hueco declarado y core rechaza el informe.
- Consentimiento: `stages[consent].causeCode` y `coverage.unobserved[DS-CONSENT-01].causeCode` toman la causa pública
  de la sección 3.
- El diagnóstico interno (`browserDiagnostic`, `consentDiagnosis`) conserva sus códigos cerrados y no se publica.

### 4.1 Estado `complete` con Luna fuera del MVP y captura declarada

- Luna es una etapa informativa de peso cero (fuera del MVP): `stages[luna_analysis]` queda `skipped` y `lunaModelVersion`
  es `null`. Luna no vuelve provisional la nota ni impide `complete`.
- Su causa es propia: `causeCode: assisted_analysis_not_available` (EE1, 2026-12-24). Ya no se reutiliza
  `capture_observation_incomplete`, que describía la captura y se mostraba bajo «Análisis asistido». El texto público es
  «El análisis asistido no forma parte de esta versión del informe; no afecta a la nota.» (pendiente de aprobación en
  `textos-a-comprobar-por-el-abogado.md`, AA-1). Los informes ya publicados con la causa antigua siguen siendo válidos y
  su texto se conserva en la interfaz.
- En `diagnostics` la omisión tiene efecto propio: `{ stage: luna_analysis, code: assisted_analysis_not_available,
  effect: stage_skipped }`, sin `controlId`. No es un fallo ni aparece como `assessment_incomplete`. Un fallo real de
  Luna (etapa no completa y no omitida) sigue como `assessment_incomplete` con `stage_failed`. El parser v1 de
  `diagnostics` acepta el efecto nuevo; los informes antiguos con `assessment_incomplete` siguen siendo válidos.
  La línea `timeline` de Luna conserva `diagnosticCode: assessment_incomplete` porque el invariante de etapa no
  completa lo exige (pendiente de decisión, ver el informe EE1-run20).
- Orden de despliegue: primero `core`, `web` y `api` (consumen el parser nuevo de `diagnostics`), después `worker`,
  único productor de `stage_skipped`. Desplegar `worker` antes que `core` hace que los informes nuevos no se lean.
- Con la observación esencial completa (`coverage.essentialObservationStatus: complete`) el run y el informe son
  `complete`. La captura de aceptación y retirada no se ejecuta en esta versión y **no** deja `stages[capture]`
  incompleta ni añade hueco: se declara como limitación `accept_withdraw_not_executed_in_version`. Con consentimiento
  `not_applicable` tampoco se exige el paso de rechazo. No se añade `DS-CAPTURE-01` sin una medida fallida.
- El contrato de core admite además un run `complete` con la captura `incomplete` si declara `DS-CAPTURE-01`; este
  productor no lo genera.
- Sin etapa de consentimiento (bandera apagada) el agregado no cambia: sigue `incomplete` y sin `DS-CAPTURE-01`.
- Un informe `incomplete` ya publicado sigue siendo válido.

## 5. Compatibilidad

- Ningún código legacy se retira: `headers_metadata_unavailable` y `consent_observation_failed` siguen siendo válidos
  en validadores, lectores y goldens. Los informes ya publicados siguen siendo válidos y no necesitan migración.
- Las listas cerradas de causas de core se amplían (no se reemplazan). No hay enumeraciones de causa en persistencia
  (SQL), por lo que no hay migración de base de datos.
- No se sube versión de contrato: la ampliación es aditiva y los lectores V2 existentes aceptan los códigos nuevos
  porque comparten los parsers de core.

## 6. Fuera de alcance

- Causas de DNS, TLS y red (`dns_*`, `tls_*`, `http_metadata_unavailable`) siguen como hoy.
- Pantalla y textos (`web`): los hace otro ejecutor sobre el contrato de esta especificación.
- Cualquier cambio de la sonda (seguir redirecciones de ruta, ampliar `allowedPaths`) o de la nota.
- Seguir redirecciones de host al mismo sitio registrable (`allowSameSiteRedirects` en `pinned-https-transport.ts`, usado
  por la sonda HTTP y la de cabeceras): bare↔www, otros subdominios y cadenas de esos saltos. Cambia el alcance de la sonda
  solo en el host, nunca en la ruta: la ruta de cada salto debe seguir en `allowedPaths`, así que los cambios de ruta
  (idioma, barra final) siguen rechazados como `redirect_path_not_allowlisted`. Con las mismas protecciones en cada salto:
  resolución y validación de IP de nuevo, solo HTTPS, puerto 443, sin credenciales, IP literales rechazadas, destino dentro
  del mismo sitio registrable, saltos y bucles limitados. Lo que se atribuye al publicar está en §2 (regla de sitio).
  Pendiente de decisión de producto: seguir cambios de ruta exige que la fila HTTP registre la redirección de ruta.
- Causas de consentimiento distintas de `observation_failed` por navegador.

## 7. Criterios de aceptación

1. Cada código real de la tabla de la sección 2 produce exactamente su causa pública en el adaptador y en el bundle.
2. Una respuesta redirigida con sonda observada produce `headers_redirect_response_not_attributable`; con sonda fallida,
   la causa de la sonda.
3. Una fila de cabeceras sin código o ausente mantiene `headers_metadata_unavailable`.
4. Las facts de captura y el contrato de core aceptan todas las causas nuevas de cabeceras y rechazan una causa de
   otra fuente en `headers` (p. ej. `tls_*`).
5. `consentBrowserCauseOf` devuelve la categoría por la precedencia de la sección 3 y `null` sin códigos de navegador.
6. Con `observation_failed` y categoría, `coverage.unobserved` y `stages[consent]` publican la causa nueva; sin
   categoría, `consent_observation_failed`.
7. Un informe ya publicado con causas legacy sigue parseándose con los parsers de core y el lector V2.
8. Recorrido integrado: un fallo de la sonda de cabeceras (`redirect_path_not_allowlisted`) llega desde el observador
   hasta el JSON público como `deterministicMeasurements[DS-HDR-01].causeCode = headers_redirect_path_not_observed`.

## 8. Pruebas

- Adaptador: tabla de códigos reales, redirección observada y fallida, fila ausente, legacy.
- Mapeo de cabeceras: cobertura exhaustiva de `PinnedTransportErrorCode` más `required_evidence_missing`.
- Bundle y facts de captura: causas nuevas aceptadas en `headers` y rechazadas en otras fuentes.
- Core: parsers de facts y del informe publicado con causas nuevas y legacy.
- Navegación: `ERR_BLOCKED_BY_CLIENT` → `navigation_blocked`.
- Consentimiento: `consentBrowserCauseOf` por categoría y precedencia; agregado con y sin categoría.
- Recorrido integrado desde el error de la sonda hasta el JSON público (criterio 8).
- Goldens y fixtures afectados se actualizan en la misma tarea (norma 31).

## Origen de la respuesta de las cabeceras y salto de redirección (2026-12-25)

La sonda `headers` informa del host y del estado de la respuesta HTTPS final de la que salen los valores (`headersResponseHostname`, `headersResponseStatusCode`, solo evidencia V2; el ejecutor V1 los retira antes de sanear). Cuando la sonda HTTP y la de cabeceras siguieron la redirección del mismo sitio hasta el mismo destino, el paquete de captura registra dos eventos del mismo documento (la redirección, sin cabeceras, y la respuesta final con las cabeceras), el hecho de navegación `http_redirect` y, por tanto, `redirectChain` con el salto real (`bigmat.es` a `www.bigmat.es`, 301). Sin origen medido (registros antiguos) o sin destino coincidente, se conserva el comportamiento anterior: un solo evento con la redirección sin seguir.

## Cabeceras en tres estados (2026-12-25)

Las evidencias `headers` pueden llevar, opcionales y siempre juntos, `hstsPresent`, `referrerPolicyPresent`, `cspPresent` y `cspDirectives` (solo nombres de directivas CSP conocidos, nunca valores; ver `public-audit-header-presence-v1.ts` en core). Con el booleano de cumplimiento dan tres estados: no existe (presencia falsa), existe pero no protege (presencia verdadera y booleano falso) y aplicable (booleano verdadero). Sin presencia (informes anteriores) no se afirma «ausente»: se dice que no cumple sin dato de si existe. Las restas de la nota no cambian: siguen saliendo del booleano. Para la CSP se conserva el literal aprobado «no se observó una política CSP aplicable en la respuesta examinada» y se añade que existe una y qué limita; para HSTS y Referrer-Policy, un título propio cuando la cabecera existe. Textos provisionales en `textos-a-comprobar-por-el-abogado.md`.

Canal de transporte (2026-12-25): el origen de la respuesta y la presencia de cabeceras no viajan en la evidencia de los `checks` (el saneado V1 no las admite y el escaneo clásico no debe verlas), sino en `transportHeadersV2` del resultado del ejecutor `transport-v1`, que `createTransportChecksReplaySourceV2` reinyecta solo en DS-HDR-01. No se añade ningún campo a DS-HTTP-01 ni a ningún check persistido.

## Cargas que el sitio rechaza con 429 o 503 (mac/cargas)

- Causa medida de la intermitencia de bigmat.es (`consent_page_load_incomplete`): una de las cargas seguidas de una auditoría recibía `429`. Ni `load` ni el reposo de red fallaban (0 peticiones abiertas, 3 s): `pageLoad` es `incomplete` por el estado HTTP `>= 400`.
- La observación publica, solo en el diagnóstico interno de `observe`, `loadDetail`: `statusCode`, `retryAfterSeconds` (si el sitio lo envía como entero), `loadOutcome`, `quiet`, `elapsedMs` y las peticiones abiertas (host, tipo de recurso y antigüedad; nunca URL ni valores). Es un campo opcional del diagnóstico: no entra en ningún mensaje persistido ni en el contrato de salida del ejecutor.
- Regla: si una observación queda `incomplete` con estado `429` o `503` y la red en reposo, el ejecutor espera `Retry-After` (máximo 20 s; 15 s si no lo indica) y repite la observación UNA vez, con un `afterObserve` nuevo. Se conserva la segunda observación, sea cual sea. No se reintenta ningún otro estado ni una carga lenta. No se rebaja ninguna exigencia: una segunda negativa sigue siendo carga incompleta y el informe lo dice como hasta ahora.
- Un script de terceros que no responde impide el evento `load`: la carga se agota por presupuesto (`loadOutcome: load_timeout`) y la observación es `incomplete`. Ese caso no se ha cambiado (ver la pregunta pendiente en el informe de la tarea).

## Lectura estable de cookies y almacenamiento, y tercera carga (mac/cargas)

- Medido en grumphya.com (1 de 4 pasadas `loads_discordant`): la carga 1 leyó 0 claves y la 2 leyó `grumphya-theme`, escrita por la página tras `load`. Es el mismo defecto que el de bigmat: leer antes de que la página esté estable.
- La observación lee cookies y claves de almacenamiento (solo nombres) hasta que cuatro lecturas seguidas separadas por un intervalo coinciden: intervalo `min(500 ms, ventana de reposo)`, máximo 6 s, cuatro lecturas iguales seguidas (`public-audit-v2-browser-stable-state.ts`). Si se agota el máximo con el estado aún cambiando, se usa la última lectura. Las lecturas intermedias no suman descartes; solo la final. Límite conocido: una clave escrita más tarde que el intervalo sin cambios no se ve.
- Etapa de consentimiento: si las dos cargas ven conjuntos distintos de cookies o claves (nombres, nunca valores), se hace UNA tercera carga. Se conserva la pareja de cargas idénticas (preferida la que incluye la tercera) solo si la carga descartada ve MENOS que la pareja. Una carga que ve algo que las otras no ven (una cookie en una sola carga) nunca se descarta: sigue siendo `loads_discordant`. Sin pareja idéntica, se conservan las dos primeras. No se rebaja ninguna exigencia: la decisión de la etapa no cambia.
- `diagnosePendingHosts` (solo laboratorio): sin él, `loadDetail.pending` va vacío para no escribir hosts de terceros en el diagnóstico; el recuento `pendingRequestCount` se mantiene.

## Tercero colgado (mac/tercero, paso 1: observación)

- Decisión del desarrollador (a, b y c de la consulta): con el documento principal cargado (`DOMContentLoaded`), si las únicas peticiones abiertas son de terceros y llevan 10 s o más abiertas desde ese momento, la carga se da por «tercero colgado» sin agotar los 30 s. Si hay alguna petición abierta del propio sitio, no aplica: sigue siendo carga incompleta.
- La observación sigue con `pageLoad: "incomplete"` y añade `loadHungThirdParty` (campo opcional: la lista de hosts de terceros que no respondieron, 1 a 5; el validador lo rechaza si la carga es completa, la observación falló o la lista no es de nombres de host únicos). El snapshot del aviso se toma como con una carga con `load` (se espera la ventana de asentamiento). La lectura estable de cookies y almacenamiento se aplica igual.
- Un único reintento en carga limpia (espera de 1 s). Si se repite, la segunda observación lo dice con la misma marca.
- Este paso solo observa; los pasos 2 y 3 están en [`public-audit-v2-third-party-hung.md`](public-audit-v2-third-party-hung.md). Antes de ellos: los controles de ausencia pasan a «no evaluado» con la categoría «un servicio externo no respondió» (la nota sigue las reglas de cobertura de `public-audit-v2-single-score.md`; no se bloquea por esta marca) y el texto de interfaz, que va a la lista del abogado.
