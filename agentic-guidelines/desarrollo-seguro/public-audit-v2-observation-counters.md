# Contadores de control de consentimiento en la salida de observación (V2)

Estado: especificación para la tarea T5 de la noche del 2026-12-23. Autorizada por el desarrollador en `handoff-2026-12-23.md` (cola, punto 1).

## Alcance

Añadir dos campos a la salida de observación del navegador de privacidad (`PrivacyBrowserObservation`, producida por el ejecutor en `worker/src/privacy-browser-observer.ts`) y a cada flujo (`PrivacyBrowserFlowObservation`):

- `bannerDetected` (en la observación): booleano que indica si la carga inicial, sin interacción, mostró al menos un control de consentimiento localizado.
- `candidatesEvaluated` (en la observación): entero que indica cuántos candidatos a control de **rechazo** se evaluaron en la primera capa de la carga inicial.
- `rejectCandidatesEvaluated` (en cada flujo): mismo recuento, calculado en la primera capa de ese flujo. `candidatesEvaluated` es igual al de `initial`.

Fuera de alcance: no cambian las decisiones de la etapa de consentimiento (`public-audit-v2-consent-stage.ts`), ni el informe, ni la persistencia, ni la API o la web. Los campos viajan por el contrato y quedan disponibles en la salida de observación; no se proyectan al informe en esta tarea.

## Límites

- Solo números y booleanos. Ningún texto de la página, etiqueta, nombre de control ni identificador DOM entra en estos campos.
- No se cambian las reglas de detección de controles (`privacy-consent-controls.ts`) ni su clasificación.
- Sin dependencias nuevas.

## Definiciones

- `bannerDetected` = `initial.consentPromptDetected`. `true` si se localizó al menos un control de consentimiento (cualquier clase) en la carga inicial; `false` si la carga inicial se leyó y no hubo ninguno; `null` si la carga inicial no llegó a leer controles.
- `rejectCandidatesEvaluated` = número de controles de clase `reject` en la primera capa del flujo (visibles o no seguros para clic), según `inspectConsentControls`. `0` cuando se leyeron controles y no hay ninguno de rechazo. `null` cuando el flujo no llegó a leer controles.
- `candidatesEvaluated` = `initial.rejectCandidatesEvaluated`.

No se cuentan los controles de la segunda capa abierta tras pulsar «configurar».

## Contrato (validación en `privacy-browser-contract.ts`)

- Los tres campos son obligatorios en la observación y en todo flujo (`accept`, `reject`, `initial`, `informationNoticeAcknowledgement` si existe).
- `bannerDetected`: `boolean | null`.
- `candidatesEvaluated` y `rejectCandidatesEvaluated`: `null` o entero seguro mayor o igual que 0.
- Coherencia: `bannerDetected` y `candidatesEvaluated` valen los de `initial`; `bannerDetected` es `null` si y solo si `candidatesEvaluated` es `null`; si `bannerDetected` es `false`, `candidatesEvaluated` es `0`.
- Si falla cualquier condición, la observación se rechaza con `executor_response_invalid`. No hay valores por defecto.
- La observación `unknown` de los caminos de error (`privacy-browser-observation.ts` y el `catch` de `privacy-browser-observer.ts`) escribe `null` en todos los campos nuevos.

## Criterios de aceptación

1. Un control de rechazo visible en la carga inicial da `bannerDetected: true`, `candidatesEvaluated: 1` (prueba unitaria del contador).
2. Solo un control de aceptar da `bannerDetected: true`, `candidatesEvaluated: 0`.
3. Sin controles, `bannerDetected: false`, `candidatesEvaluated: 0`.
4. Carga inicial no leída: ambos `null`.
5. El contrato acepta una observación válida y rechaza: campo ausente, tipo incorrecto, entero negativo o no entero, `bannerDetected` y `candidatesEvaluated` incoherentes con `initial`.
6. Recorrido integrado: JSON del ejecutor → `parsePrivacyBrowserObservation` → evaluación de privacidad: los campos llegan íntegros y la evaluación de privacidad no cambia respecto a una observación idéntica sin estos campos, salvo que el contrato los exige.
7. Ningún campo nuevo contiene texto de la página.

## Pruebas previstas

- Unitarias: `privacy-reject-candidates.spec.ts` (contador puro).
- Contrato: ampliación de `privacy-browser-contract.spec.ts`.
- Observador: ampliación de `privacy-browser-observer.spec.ts` (criterios 1 a 4 con el ejecutor simulado existente).
- Recorrido: `privacy-observation-counters.journey.spec.ts` (criterio 6).
