# Identidad de la petición del coordinador V2 (jobId) y evento por petición

Estado: especificación del cambio de contrato IPC autorizado por el desarrollador (2026-12-23). Complementa
`public-audit-v2-coordinator-response-diagnostic.md`.

## Objetivo

Correlacionar cada ejecución del coordinador con el trabajo del worker que la pidió, sin depender de la hora (±50 s),
y registrar por petición su resultado operativo. Sin datos del dominio ni personales.

## 1. Contrato de la petición IPC (cambio de contrato)

- La petición V2 (`public-audit-v2-browser-run-contract.ts`, `parsePublicAuditV2BrowserRunInput`) admite una clave
  opcional `jobId`.
- `jobId` es el identificador opaco del trabajo que ya usa el worker: un UUID. Se valida con el mismo patrón UUID que
  `requestId` (insensible a mayúsculas). Ningún otro dato del trabajo viaja en la petición.
- **Compatibilidad hacia atrás (decisión justificada):** `jobId` es opcional. Una petición **sin** `jobId` es válida y
  se procesa igual; el coordinador la registra con `jobId` ausente. Motivo: worker y coordinador se despliegan juntos,
  pero una petición en vuelo o de un worker anterior no debe romperse. Una petición **con** `jobId` mal formado se
  rechaza con el código cerrado `job_id_invalid`, igual que `request_id_invalid`: no se degrada en silencio.
- El conjunto de claves admitidas pasa a `INPUT_OPTIONAL_KEYS` con `jobId`. Cualquier otra clave sigue rechazada.
- La forma canónica de la entrada solo contiene `jobId` si viene en la petición (sin valores por defecto).

## 2. Evento por petición del coordinador

Una línea JSON por petición V2 con navegador o de rendimiento, en stderr (mismo canal que el resto de diagnósticos del
coordinador), tipo `public_audit_v2_coordinator_request`, con solo estos campos:

- `requestId` (UUID), `jobId` (UUID o ausente).
- `exitCode`: código de salida del proceso `docker run` del navegador, entero, o `null` si no llegó a ejecutarse o
  terminó por señal.
- `durationMs` por fase: `networkSetupMs` (red, proxy y espera al proxy), `browserRunMs` (contenedor del navegador),
  `cleanupMs` (estadísticas del proxy y borrado). Enteros no negativos.
- `stdoutBytes` y `stderrBytes`: bytes brutos recibidos por el proceso `docker run` del navegador.
- `maxBytes`: límite de salida de la operación (`PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES`).
- `parseCode`: `ok` si la salida se validó; si no, uno de: el primer código de contrato de salida (p. ej. `json_invalid`,
  `output_too_large`), `run_failure` (línea de fallo del ejecutor o error de Docker) o `runtime_error` (cualquier otro).
- `outcome`: `observed` o `failed`.
- `kind` (opcional, diagnóstico de tiempos, mac/tiempos 2026-12-25): tipo cerrado de la petición, `observe`, `after_reject`, `cookieless`, `consent_stage`, `performance` o `accessibility`. Permite repartir el tiempo del análisis por etapa. Además, cada sonda de red escribe una línea `network_probe_timing` (`hostname`, `operation`, `durationMs`, `outcome`), sin contenido.

Ningún campo contiene texto de la respuesta, URLs, comandos ni argumentos. Un valor fuera de vocabulario o de rango
descarta el evento entero (mismo criterio que el emisor de diagnósticos).

## 3. Diagnósticos de limpieza con identidad

Los `runtime_diagnostic` emitidos durante una operación V2 llevan `requestId` y `jobId` (si existe), validados con el
mismo criterio que el evento de petición.

## Criterios de aceptación

- Petición con `jobId` UUID válido: se acepta, se reenvía en la línea IPC y aparece en el evento.
- Petición sin `jobId`: se acepta igual que antes; el evento omite `jobId`.
- Petición con `jobId` no UUID o de otro tipo: `job_id_invalid`, sin ejecutar Docker.
- El evento por petición contiene exactamente sus campos; sin contenido ni URLs.
- El worker envía el `jobId` del trabajo reclamado en la petición de observación, de rendimiento y de consentimiento.

## Estado de la implementación

- Implementado: `jobId` opcional en la petición (contrato de entrada y cliente), evento por petición y `requestId`/`jobId`
  en los diagnósticos de limpieza de la operación V2.
- El worker envía el `jobId` de la reclamación en las peticiones de observación, consentimiento (dos cargas) y rendimiento.
- Pendiente (decisión separada del desarrollador): candidatos y banner de `after_reject_control_not_found`.
