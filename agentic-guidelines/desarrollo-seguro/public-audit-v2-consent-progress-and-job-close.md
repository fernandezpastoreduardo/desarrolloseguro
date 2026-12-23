# Progreso de la etapa de consentimiento y cierre del job V2

Especificación de la corrección del bloqueo de la etapa de consentimiento (2026-12-23). Describe el contrato vigente;
sustituye al apunte «progreso `consent_stage`» de `public-audit-v2-mvp-integration.md`.

## Causa

El procesador emitía progreso `{ stage: "consent_stage", code: "decided" | "indeterminate" | "policy_failed" | "completed" | "failed" }`.
`consent_stage` no pertenece al vocabulario cerrado de `@desarrolloseguro/core` (`PUBLIC_AUDIT_V2_PROGRESS_STAGES`). El bucle
del worker lo rechazaba como `public_progress_invalid`, marcaba `progressInvalid`, abortaba el procesador y salía sin
finalizar el job. El heartbeat se detenía y el lease caducaba (`lease_expired`), con el job colgado en `consent/started`.
Las pruebas no lo detectaban porque su sink aceptaba cualquier valor.

## Alcance

- El progreso publicado usa solo `PUBLIC_AUDIT_V2_PROGRESS_STAGES` y `PUBLIC_AUDIT_V2_PROGRESS_CODES`.
- La etapa de consentimiento no emite progreso propio: su resultado se refleja en la fase `consent`.
- El valor publicable de la etapa (`consentStage`) y el informe no cambian.

## Mapeo a la fase `consent`

La fase `consent` se abre (`started`) y se cierra con un único resultado mediante `createPublicAuditV2ProgressSequence`.
El resultado de la fase es el peor (`failed` > `partial` > `completed` > `unavailable`) entre:

1. la lectura posterior al rechazo (`completed` si entró, `partial` si se pidió y no entró, `unavailable` si no se pidió);
2. el código de la etapa de consentimiento:

| Resultado de la etapa de consentimiento | Código de la fase |
|---|---|
| Cargas fallidas (excepción o contrato roto en una carga) | `failed` |
| Decisión `decided` | `completed` |
| Decisión `indeterminate` | `partial` |
| Lectura de política `policy_failed` | `partial` |
| Sin lectura de política (bandera apagada) | `partial` |
| Etapa apagada | no aporta código |

Si la fase no está abierta cuando se cierra y el resultado no es `unavailable`, se abre antes (`started`). El orden es
siempre «solo hacia delante». Un fallo de la observación principal (`browser.progressCode = failed`) deja la fase en `failed`.

## Bucle del worker: sin salidas silenciosas

Cada salida del bucle para un job reclamado termina en un estado explícito bajo el lease:

| Causa | Comportamiento |
|---|---|
| Progreso fuera del vocabulario, o mal formado | Se aborta el procesador y se cierra con `fail` (`report_validation_failed`, etapa `assembly`), si el lease sigue siendo nuestro. |
| Excepción del procesador | `fail` bajo el lease, con el código de la última fase publicada (ver abajo). |
| Plazo del procesador (`deadline`) | Igual, tras confirmar la limpieza. |
| Procesador sin confirmar la parada (`cleanup_unconfirmed`) | `fail` con el código de la última fase bajo el lease y después el bucle termina con error. El proceso se detiene porque el procesador puede seguir vivo. |
| Fallo al publicar el informe | `fail` (`persistence_failed`) bajo el mismo lease, sin repetir el análisis. |
| Resultado inválido | `fail` (`report_validation_failed`). |
| Apagado del proceso o lease perdido | Sin `fail`: el job no es nuestro o el proceso se detiene. |

El heartbeat se detiene antes de cualquier `fail`.

La correspondencia entre fase y código está en la sección 2 de
[`public-audit-v2-internal-error-view.md`](public-audit-v2-internal-error-view.md).

## Plazos

- Las dos cargas de consentimiento comparten la señal del procesador: un aborto o el plazo global corta la carga en curso.
- La lectura de política tiene su propio límite de tiempo (`COOKIE_POLICY_PAGE_LIMITS.timeMs`).
- Las evaluaciones pequeñas de la captura del aviso (presencia de la API TCF) tienen un plazo de 5 s; si vence, la captura
  falla como `observation_read_failed` y no se supone ausencia.

## Criterios de aceptación

1. Todo evento de progreso que emite el procesador con la etapa de consentimiento activa pertenece al vocabulario de core.
2. Un procesador que emite progreso fuera de vocabulario produce un `fail` bajo el lease; nunca un job sin estado terminal.
3. Con la bandera de consentimiento encendida, la fase `consent` termina en `completed`, `partial` o `failed` según el mapeo.
4. `cleanup_unconfirmed` falla el job antes de detener el bucle.
5. La captura del aviso no espera más de 5 s por una evaluación pequeña.
6. Las etiquetas de los controles y de los nodos del aviso (`labelText`) no contienen caracteres de control ni saltos de
   línea: se colapsan a un espacio antes de recortar a 64 caracteres. El snapshot capturado en Chromium real pasa
   `consentStageCaptureIssues` sin incumplimientos.

## Hallazgo de la sonda en vivo (2026-12-23)

Con las banderas de producción, las dos cargas de consentimiento de bigmat.es y de desarrolloseguro.org fallaban con
`consent_stage_capture_invalid`: el productor del aviso (`labelOf`) emitía textos con saltos de línea y el validador los
rechaza. Corregido en el mismo cambio. Tras la corrección, ambas cargas quedan `observed` y la decisión `decided`.

## Pruebas

- `public-audit-v2-browser-processor.spec.ts`: vocabulario de progreso, secuencia de la fase `consent` (decidida y con
  cargas fallidas).
- `public-audit-worker-loop-v2.spec.ts`: progreso fuera de vocabulario → `fail`; `cleanup_unconfirmed` → `fail` y después error.
- `public-audit-v2-notice-snapshot-deadline.spec.ts`: plazo de las evaluaciones pequeñas.
- `public-audit-v2-notice-snapshot-capture.chromium.integration.spec.ts`: etiquetas con saltos de línea → snapshot válido.
- `public-audit-v2-consent-live-probe.live.spec.ts`: sonda en vivo opt-in (`DS_LIVE_V2_CONSENT_PROBE=1`). No corre en CI.
  Mide cada etapa contra dominios de prueba autorizados con el ejecutor de navegador de producción. No cubre la etapa de
  red ni el informe publicado, que necesitan el coordinador de runtime.
