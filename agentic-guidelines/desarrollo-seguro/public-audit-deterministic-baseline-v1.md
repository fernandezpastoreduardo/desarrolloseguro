# Baseline determinista de auditoría pública v1

## Propósito y límites

Este módulo produce observaciones iniciales de transporte para una auditoría
pública. No asigna gravedad, no calcula nota ni certificación, no decide si una
conducta es legal y no llama a Luna. No cambia perfiles existentes, persistencia,
API, runtime de captura ni contratos de la auditoría privada.

El baseline reutiliza exclusivamente el contrato
`TransportV1ObservationSource` y su implementación de red
`createTransportV1NetworkObserver` para observar DNS público, TLS negociado,
HTTP/upgrade-redirección y cabeceras. Las pruebas inyectan fuentes stub; no
dependen de destinos públicos ni introducen dependencias.

## Ejecución

`createPublicAuditDeterministicBaselineV1` recibe una fuente de observación
opcional (por defecto crea el observer de red). Conserva `execute(hostname,
signal)` para las comprobaciones de raíz y añade `executeTarget({ hostname,
targetUrl }, signal)` para una URL solicitada por un trabajo V2. Esta entrada
exige HTTP(S), hostname normalizado coincidente, URL canónica sin credenciales,
query ni fragmento. DNS se ejecuta para el hostname y TLS, HTTP y cabeceras
usan solo el `pathname` de esa URL. No sigue enlaces del documento ni publica
la ruta medida.

Ambas entradas consultan estos cuatro controles con el mismo `AbortSignal`, en
orden estable y con un máximo de dos probes concurrentes:

1. `DS-DNS-01`: `observeDns(hostname, signal)`.
2. `DS-TLS-01`: `observeTls(hostname, signal, targetPath)`; solo certificado,
   coincidencia de hostname y protocolo realmente negociado.
3. `DS-HTTP-01`: `observeHttp(hostname, "GET", signal, targetPath)`; status,
   redirección HTTP→HTTPS y esquema final, además de los datos de host/salto que
   el observer haya entregado explícitamente.
4. `DS-HDR-01`: `observeHeaders(hostname, signal, targetPath)`; esquema y cinco
   conclusiones booleanas de cabeceras ya calculadas por el transporte.

No se ejecutan sondas de TLS forzadas, rastreo de documentos, reglas de cookies,
frases de políticas, reglas históricas ni mediciones de rendimiento.

## Resultado y cobertura

El resultado lleva `policyVersion`, hostname solicitado normalizado, una
observación tipada por control en orden estable, contadores agregados en
`budget` y `coverage`. Cada observación tiene `status: observed | unknown |
failed`, evidencia allowlisted, `causeCode` o `null`, y `missingFields`.

- `observed`: están presentes y validados todos los campos mínimos definidos
  para ese control y no hay error de transporte.
- `unknown`: el transporte devolvió un error categórico permitido o faltan
  campos mínimos; conserva el código de transporte o
  `required_evidence_missing` y los nombres de campos que faltan. Esto no es una
  afirmación negativa sobre el dominio.
- `failed`: la fuente devolvió un resultado con forma inválida, contador fuera
  de límites o evidencia con un tipo/valor imposible; usa
  `observer_result_invalid`. No incluye contenido de la excepción.

Los campos mínimos son DNS: `addressClass`, `aRecordCount`, `aaaaRecordCount`;
TLS: `certificateValid`, `hostnameMatches`, `protocol`; HTTP: `statusCode`,
`redirectedToHttps`, `finalScheme`; cabeceras: `finalScheme`, `hsts`,
`nosniff`, `frameProtection`, `referrerPolicy`, `csp`. En TLS solo se publican
protocolos permitidos `TLSv1.2`/`TLSv1.3`; ausencia de uno de esos hechos deja el
control como `unknown`, no lo inventa.

`coverage.complete` es verdadero solo si los cuatro controles son `observed`.
`coverage.controls` refleja el estado y causa de cada control, sin severidad,
score ni calificación legal.

La cuota por análisis suma los contadores de los resultados procesados en orden
fijo bajo los límites `MAX_TRANSPORT_REQUESTS_PER_SCAN` (24) y
`MAX_TRANSPORT_BYTES_PER_SCAN` (2 MiB). El baseline ejecuta como máximo dos
probes concurrentes y procesa cada pareja en orden de control. Si agregar el
resultado siguiente excede cualquiera de los límites, oculta la evidencia de
ese control y los posteriores, no inicia la pareja siguiente, cancela trabajo
en vuelo si lo hubiera y marca los controles restantes como `unknown` con
`analysis_budget_exceeded`. En ese caso ambos contadores agregados son `null`;
no se devuelven subtotales como si fueran totales exactos. Si la fuente produce
una forma inválida que impide contabilizar con seguridad, se abortan las
operaciones cooperantes que sigan activas y se detienen los probes posteriores;
los contadores agregados quedan `null` con `observer_result_invalid`. Los
errores de transporte devueltos en `TransportV1ProbeResult.errorCode` conservan
sus contadores categóricos y permiten continuar con los controles siguientes.
Una excepción lanzada, en cambio, puede no incluir métricas: deja ese control
`unknown` con su código categórico, aborta la operación concurrente cooperante
y detiene los probes posteriores. En ese caso los controles posteriores quedan
`unknown` con `transport_metrics_unavailable`, y `budget` muestra contadores
`null`. Si no hay corte ni excepción sin métricas, `budget` contiene el total
exacto.

Este control limita la proyección y probes posteriores; no es un hard cap de
tráfico. `TransportV1ObservationSource` devuelve contadores al terminar cada
operación y el observer impone límites por operación, sin aceptar presupuesto
remanente ni detener lectura al alcanzar una cuota agregada. Por eso el
baseline no puede garantizar 24 requests/2 MiB antes de recibir resultados. No
se debe habilitar como control de egress de producción hasta que el transporte
acepte presupuesto compartido aplicado durante la lectura de respuestas.

## Evidencia permitida y redirecciones

La proyección usa listas cerradas por control. Nunca devuelve direcciones IP,
cabeceras crudas, URLs, rutas, payloads, cookies, valores de storage,
excepciones ni claves no reconocidas. `budget.requestsCount` y
`budget.bytesCount` son enteros no negativos dentro de los límites existentes
de `transport-v1`, o `null` cuando no se puede comunicar un total exacto.

HTTP puede incluir una descripción de redirección solo cuando el observer
entregue explícitamente los campos compatibles: hostname solicitado/final,
hostname origen/destino, status de redirect y hostname canónico. Se validan
como nombres DNS normalizados, se exige que el solicitado coincida con la
entrada y se exige consistencia entre origen y destino. No se deduce el destino
de la IP, del hostname de entrada ni de una URL. Si faltan campos, se omite la
descripción de salto; no se sintetiza un destino final.

El resultado no atribuye host a servicio, empresa, jurisdicción o responsable.

## Criterios de aceptación

- Tests stub verifican las cuatro llamadas, hostname normalizado, señal de
  cancelación, máximo dos llamadas simultáneas, orden estable, datos completos,
  datos parciales y errores por control, sin hacer una llamada de red externa.
- `executeTarget` valida URL solicitada y mide su ruta exacta con una sola
  solicitud por control; rechaza otro origen, credenciales, query o fragmento,
  no rastrea enlaces y no incluye la ruta en el resultado.
- Tests suman requests/bytes entre controles y verifican el corte seguro y la
  cobertura incompleta al exceder cualquiera de las dos cuotas.
- Un error de transporte DNS devuelto en el resultado, con contadores, no impide
  observar TLS, HTTP ni cabeceras. Una excepción sin métricas deja solo el
  control que la lanzó con su causa, detiene probes posteriores y oculta los
  contadores del baseline.
- Las promesas concurrentes resueltas fuera de orden se contabilizan y
  clasifican en el orden fijo de controles.
- Tests adversariales inyectan claves extra sensibles, IP, URL, tipos
  incorrectos, contadores imposibles y redirects inconsistentes; el resultado
  no expone secretos ni acepta datos inválidos.
- Se prueban las causas concretas `required_evidence_missing`, códigos
  categóricos de transporte y `observer_result_invalid`.
- No se modifican archivos del puente, módulos privados ni perfiles de
  ejecución existentes.
- Typecheck, lint y diff-check del incremento pasan.
