# Codec de frames del executor Chromium V2

## Alcance

Define exclusivamente la codificación binaria de un frame V2 y su lector incremental. No orquesta mensajes, checkpoints, reservas, decisiones de consentimiento, procesos Docker, presupuesto acumulado, secuencias entre mensajes ni cleanup. No cambia el protocolo V1 ni añade dependencias.

## Formato y límites por frame

- El wire format es `uint32` big-endian con bytes de cabecera JSON UTF-8, cabecera exacta y payload exacto según `payloadBytes`. La longitud de cabecera debe ser 1..4096 bytes; el payload, 0..524288 bytes.
- El objeto JSON exterior tiene solo `protocolVersion`, `kind`, `sequence`, `payloadBytes`, `identity`, `attribution` y `metadata`. No admite claves extra ni duplicadas. `protocolVersion` es 2; `sequence` es entero seguro ≥1; el state machine verifica el orden creciente entre mensajes.
- `identity` contiene solo `analysisId`, `runId`, `requestId`, UUID válidos y distintos. `attribution` es null para `start`, `ready`, `close`, `closed`, `abort`, `error`; en otros kinds es el objeto exacto `{branch, phase, checkpoint}` dentro del calendario de siete checkpoints V2. `capture_checkpoint.metadata.checkpointIndex` debe coincidir con la posición de su attribution en ese calendario (0..6).
- Metadata exacta y tipos:
  - `start` = `{requestedHostname:string, targetUrl:string UTF-8 ≤2048 bytes,
    deadlineAt:number finito ≥0, proxyUrl:string, profileVersion:string, branch}`.
  - `ready`, `close`, `closed` = `{}`.
  - `capture_checkpoint` = `{checkpointIndex:entero 0..6}`.
  - `budget_reserve` = `{byteLength:entero 1..524288,
    purpose:captured_evidence|sanitized_bundle|retry_copy}`.
  - `budget_grant` = `{requestSequence:entero ≥1,
    decision:granted|rejected, causeCode:capture_budget_exceeded|null}`;
    causa null en grant y requerida en rechazo.
  - `consent_prompt` = `{promptId:UUID,
    requiredIntent:reject_all|reject_optional|accept_all|withdraw,
    width:entero positivo, height:entero positivo, controlCount:entero ≥0}`.
  - `consent_image` = `{promptId:UUID, mediaType:image/png}`.
  - `consent_decision` = `{promptId:UUID,
    bannerStatus:confirmed|not_found|ambiguous,
    intent:reject_all|reject_optional|accept_all|withdraw|none,
    certainty:confirmed|uncertain, controlRef:string|null}`.
  - `consent_action_result` = `{promptId:UUID,
    requiredIntent:reject_all|reject_optional,
    outcome:applied|not_applied|uncertain, causeCode}`. Cause is null only
    for `applied`; otherwise it is one of the consent-action causes listed in
    [`public-audit-capture-host-session-projection-v2.md`](public-audit-capture-host-session-projection-v2.md).
    The frame requires non-null attribution and has zero payload bytes. The
    consent-action causes are also permitted for `sourceCoverage.consent`.
  - `checkpoint_fact` = `{source, factSequence:entero ≥1}`. `source` es uno
    de `network`, `dns`, `tls`, `headers`, `navigation`, `payload`, `cookie`,
    `storage`, `websocket`, `beacon`, `iframe`, `deferred_script`, `form` o
    `consent`.
  - `checkpoint_complete` =
    `{status:complete|incomplete, causeCode:cause|null, counts, sourceCoverage}`. Las causas
    admitidas son `capture_observation_incomplete`, `capture_timeout`,
    `capture_protocol_failed`, `capture_budget_exceeded`,
    `dns_metadata_unavailable`, `dns_observation_limit_exceeded`,
    `dns_resolution_blocked`, `tls_metadata_unavailable`,
    `tls_validation_failed`, `http_metadata_unavailable`,
    `redirect_metadata_inconsistent`, `headers_metadata_unavailable`,
    `required_evidence_missing`, `observer_result_invalid` y
    `capture_cleanup_failed`. `counts` contiene exactamente una cuenta entera
    ≥0 para cada source del enum anterior. `sourceCoverage` contiene
    exactamente las mismas claves; cada valor es el objeto exacto
    `{status:complete|incomplete, causeCode}`. La causa es null exactamente
    para status complete y, en los demás casos, una causa de la lista
    allowlisted de este protocolo; se recomienda la causa genérica
    `capture_observation_incomplete` salvo que exista una causa concreta
    aplicable, como `capture_budget_exceeded`. `status:complete` exige todas
    las fuentes completas y causa total null. `status:incomplete` requiere
    causa total no nula. El codec valida forma, claves y relación estado/causa;
    la máquina host contrasta counts, hechos recibidos y pérdidas conocidas.
  - `abort`, `error` = `{causeCode:capture_protocol_failed|
    capture_budget_exceeded|capture_timeout|
    capture_observation_incomplete|capture_cleanup_failed}`.
- Solo `consent_prompt`, `consent_image` y `checkpoint_fact` llevan payload, y esos payloads deben tener longitud positiva. `consent_image` debe tener firma PNG; los dos payloads JSON deben ser UTF-8 válido, representar un objeto JSON y tener profundidad máxima 16. Los demás kinds, incluido `start`, llevan exactamente cero bytes de payload. `targetUrl` solo aparece en metadata.
- El codec trata los payloads como bytes opacos salvo firma PNG o validez estructural JSON. El payload de `consent_prompt` tiene el schema versionado exacto `{schemaVersion:'public-audit-consent-prompt-v1', controls:[{controlRef,role,name,visible,enabled}]}` definido en [`public-audit-capture-executor-protocol-v2.md`](public-audit-capture-executor-protocol-v2.md); el codec solo valida JSON estructural y el host aplica ese schema y sus límites antes de exponer una proyección no confiable a Luna. El caller valida también el schema versionado exacto de cada source antes de interpretar facts; el codec no convierte JSON sintácticamente válido en evidencia confiable ni permite fields libres en facts saneados.
- El encoder rechaza payload cuya longitud contradiga el header y devuelve un solo frame. El decoder incremental limita la copia de cabecera y llama a `authorize(header, encodedHeaderBytes)` una vez validado el header, donde `encodedHeaderBytes` es el tamaño UTF-8 real leído del wire, no una reserialización. El host usa ese valor para reservar el contador de cabeceras por análisis antes de que el codec asigne/copie el payload. El decoder entrega como máximo un frame por llamada. Devuelve los bytes sobrantes como una vista del chunk de entrada, sin copiarlos ni procesarlos; el llamador solo puede volver a entregarlos después de autorizar/procesar el frame devuelto.
- EOF sin bytes pendientes entre frames es válido. EOF durante prefijo, cabecera o payload es truncamiento y falla con un código estable. El prefijo desbordado, cero o mayor de 4096, JSON inválido, UTF-8 inválido, frame/metadata inválidos y payload incompleto fallan cerrados sin exponer contenido.
- Los límites por análisis de 140.000 frames, 65.536 reservas y 64 MiB de control se aplican en la composición/state machine compartida, no en este codec stateless. Este módulo sí impone los topes de tamaño por frame.

## Aceptación TDD

Tests cubren round-trip de cada kind/payload permitido; schemas exactos exteriores y por kind; UUID distintos y attribution válida; longitud prefijo big-endian y límites; fragmentación del prefijo/header/payload; UTF-8, JSON duplicado e inválido; rechazo de payload antes de copiarlo; un frame por llamada con remainder no copiado; EOF en boundary y truncamientos en cada sección; kinds con payload prohibido/obligatorio; PNG inválido y discrepancia de bytes. Solo codec puro; no conecta runtime, entrypoint, NSS ni Docker.
