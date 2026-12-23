# Diagnóstico seguro de respuestas del coordinador V2 (no JSON)

Estado: especificación para la tarea posterior a `68722554`. Aplica a la observación V2 con navegador entre el cliente
del worker (`public-audit-v2-browser-coordinator-client.ts`) y el coordinador.

## Problema

Producción muestra `public_consent_stage_incomplete` con `browserCodes: ["coordinator_response_invalid", "json_invalid"]`
sin datos que permitan saber qué llegó. El laboratorio local no lo reproduce. Hace falta una descripción **cerrada y sin
contenido** de la respuesta que no es JSON, para diagnosticar la siguiente ejecución.

## Reglas

1. **Sin contenido.** El diagnóstico nunca incluye texto de la respuesta, caracteres literales, URLs, nombres de
   cookies, valores ni fragmentos. Solo números y códigos cerrados.
2. **Forma de la respuesta.** Cuando el texto final de la respuesta no es JSON válido, el error de contrato `output`
   con `json_invalid` lleva un objeto `responseShape` con exactamente estas claves:
   - `bytes`: bytes UTF-8 del texto final (sin líneas de progreso).
   - `lines`: número de líneas no vacías del texto final.
   - `nonJsonLines`: líneas no vacías que no son JSON válido por sí solas.
   - `firstInvalidPosition`: posición (unidades de código UTF-16, desde 0) del primer carácter que el parser rechaza, o
     `null` si el motor no la informa.
   - `firstInvalidCharCode`: `charCodeAt` de ese carácter, o `null`.
   - `empty`: `true` si el texto final tiene longitud cero.
3. **Solo progreso.** Si el coordinador envió líneas de progreso y ninguna respuesta final, el transporte falla con el
   código cerrado `coordinator_response_progress_only` (no se pasa al parser).
4. **Truncado por límite.** Un exceso del límite de 1 MiB ya tiene código propio (`coordinator_response_too_large`). No
   se añade campo nuevo; el código basta.
5. **Canal.** El diagnóstico viaja en `browserDiagnostic` y en `consentDiagnosis` del resultado del procesador y sale
   por `public_audit_v2_diagnostic` (`browserCodes` + `responseShape`). El campo `responseShape` solo se admite si
   `browserCodes` contiene `coordinator_response_invalid`.
6. **Validación estricta.** El emisor de telemetría y el lector de `consentDiagnosis` aceptan `responseShape` solo con
   estas claves exactas y enteros no negativos (o `null` donde se indica). Cualquier otra forma se descarta.
7. **Sin relajar.** Una respuesta no JSON sigue siendo `json_invalid`. Un texto vacío sigue siendo `json_invalid`
   (con `empty: true`).

## Criterios de aceptación

- Un texto no JSON produce `responseShape` con `bytes`, `lines`, `nonJsonLines`, posición y código del primer carácter
  inválido, sin ningún carácter del texto en el objeto.
- Un texto vacío produce `empty: true`, `lines: 0`, `bytes: 0`.
- Solo líneas de progreso producen `coordinator_response_progress_only` y no `json_invalid`.
- El emisor de telemetría descarta `responseShape` con claves extra, valores negativos o no enteros, o sin
  `coordinator_response_invalid`.
- `doc/public-audit-v2-browser-observation.md` describe los campos del diagnóstico, en el mismo commit.

## Limpieza Docker: operación y timeout (diagnóstico de `docker_command_timeout`)

8. Los eventos `runtime_cleanup_retry` y `runtime_cleanup_failed` llevan dos campos nuevos, sin comando ni argumentos:
   - `operation`: nombre cerrado de la operación (`container_rm`, `network_rm`, `volume_rm`, `docker_command`).
   - `timeoutMs`: timeout configurado de esa operación (entero entre 1 y 600000).
9. Un evento con un valor fuera de vocabulario se descarta entero, como el resto de campos del emisor.

## Pendiente de decisión del desarrollador (no implementado)

- Evento del coordinador por petición con `requestId`, `exitCode`, duración por fase, bytes de stdout y stderr, límite
  y código de parseo. Requiere decidir si `jobId` debe viajar en la petición IPC (cambio de contrato estricto).
- Conteo de candidatos de control evaluados y detección de banner en `after_reject_control_not_found`. Requiere
  ampliar la salida de observación validada (cambio de contrato de salida).
