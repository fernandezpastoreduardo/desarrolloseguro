# Procesador V2 con observación de navegador antes de elegir (E4-2b)

Estado: implementado en `apps/desarrollo-seguro/worker/src` y **registrado en producción** detrás de `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED`, activado desde el 2026-12-17 (ver «Criterios de aceptación» y «Límites», donde se describe el registro). Apagarlo requiere cambiar ese valor por defecto en Compose y redesplegar.

Fuentes de la feature: [`public-audit-v2-browser-observation.md`](public-audit-v2-browser-observation.md) (observador), [`public-audit-v2-browser-before-choice-facts.md`](public-audit-v2-browser-before-choice-facts.md) (hechos), [`public-audit-v2-legal-tracker-findings.md`](public-audit-v2-legal-tracker-findings.md) (regla A).

## Alcance

Un procesador V2 que, además de la medición de red, incorpora la observación pasiva del navegador antes de cualquier elección. Convierte las cookies y almacenamientos reconocidos como de finalidad no necesaria en hallazgos legales acreditados (regla A) y publica el resultado con el informe completo.

No cambia `/app/`, `internal-audit-*`, `processor-auditor-*`, la V1 de producción, el coordinador, el ejecutor ni el registro de procesadores.

## Módulos

- `public-audit-v2-network-stage.ts`: etapa de red reutilizable (`measure`). Ejecuta el runner de transporte y devuelve la medición o un fallo cerrado. Sin cambios de comportamiento respecto al procesador de transporte.
- `public-audit-v2-incomplete-result.ts`: ensambla el resultado incompleto compartido por los procesadores V2.
- `public-audit-v2-transport-processor.ts`: procesador de red (V2-3), compuesto sobre la etapa de red.
- `public-audit-v2-browser-processor.ts`: procesador con navegador. Usa la etapa de red sin duplicarla.
- `public-audit-before-choice-legal-findings-v2.ts`: evalúa la regla A sobre el run medido y devuelve hallazgos, grupos de hechos, consecuencias y la fuente legal.
- `public-audit-baseline-aggregate-v2.ts`: ensamblador del informe; incorpora los hallazgos legales.

## Reglas

1. **Compone, no duplica.** La medición de red sale de la etapa compartida. El procesador de navegador no vuelve a lanzar la sonda de red.
2. **Dependencia obligatoria.** `observeBeforeChoice(targetUrl, signal)` y el catálogo de rastreadores se inyectan en el constructor. No hay valor por defecto de producción.
3. **Sin inventar datos.** Solo se adjuntan hechos de navegador cuando la observación está `observed`, la red tiene checkpoint inicial (al menos una fuente de red respondió) y la anotación de reconocimiento termina. Cualquier otro caso deja la captura de red intacta.
4. **Causa cerrada.** Un navegador que no llega al informe publica en la etapa `capture` una causa cerrada: `navigation_timeout` y `navigation_no_response` → `capture_timeout`; `browser_launch_failed`, `navigation_failed` e `invalid_target` → `capture_protocol_failed`; `request_budget_exceeded` → `capture_budget_exceeded`; `observation_aborted`, `observation_read_failed`, observación sin resultado, o hechos sin checkpoint de red → `capture_observation_incomplete`. El código interno no se publica.
5. **Nunca lanza con detalle.** Un runner que lanza se trata como observación no completada. Un fallo de ensamblado devuelve `failed` con `report_validation_failed` y etapa `assembly`. Un fallo de la red devuelve `failed` con `capture_failed` y etapa `capture`; en ese caso el navegador no se ejecuta.
6. **Hallazgo legal.** Solo la regla A. Cada hallazgo añade su grupo de hechos (`tracker_storage_before_choice_v1`), su consecuencia legal y la fuente `es-lssi`. El resumen pasa a `confirmed_legal_violation` cuando existe al menos uno.
7. **Fuente en el run.** El run declara solo `{sourceRef, version}` de la fuente legal, y el informe lleva la entrada completa del catálogo. Ambas deben coincidir.
8. **Identidades duplicadas.** El observador ya deduplica cookies `(name, domain)` y almacenamiento `(storageKind, keyName, hostname)`. Si un duplicado llegase al ensamblado, el procesador devuelve `failed` con `report_validation_failed`; nunca publica un informe parcial.
9. **Progreso.** `capture` con `completed` (hechos adjuntos), `partial` (observación completa sin checkpoint de red) o `failed` (observación no completada).
10. **Progreso completo (E-1).** El procesador publica las siete fases en el orden canónico de `PUBLIC_AUDIT_V2_PROGRESS_STAGES` (core): `target_resolution`, `navigation`, `deterministic_checks`, `capture`, `consent`, `luna_analysis`, `assembly`. Ver «Progreso del análisis» más abajo.

## Criterios de aceptación

- Con una cookie reconocida de proveedor curado de analítica, el informe publica el hallazgo legal con su consecuencia (`es-lssi`, 38.4.g, 30.000 € máximo) y `summaryCode: confirmed_legal_violation`. La puntuación queda `not_evaluable` con tope 50.
- Si el navegador falla, el informe sale con la parte de red, sin hallazgo legal, con la causa cerrada en la etapa `capture`, y el código interno no aparece en la salida.
- Una cookie no reconocida no produce hallazgo.
- Una petición a un tercero sin cookie queda como hecho medido sin hallazgo.
- Un runner de red que falla no invoca al navegador.
- Con la base PostgreSQL, un job con observación de navegador se publica, se persiste y se sirve por `ds_read_public_audit_report` con el hallazgo legal (caso `realbrowser-`, catálogo de producción).

## Progreso del análisis (E-1)

Vocabulario en core (`public-audit-v2-progress.ts`): fases en orden canónico y códigos `started`, `completed`, `partial`, `unavailable`, `failed`. El emisor del worker (`public-audit-v2-progress-sequence.ts`) rechaza cualquier evento que retroceda, salte una fase, cierre una fase sin abrirla o repita un resultado; el error (`public_audit_v2_progress_sequence_invalid`) no se convierte en fallo del informe.

Secuencia de un análisis completado con navegador:

| Fase | Evento | Origen |
|------|--------|--------|
| 1 `target_resolution` | `started`, `completed` (o `failed`) | fin de la ejecución aislada de red |
| 2 `navigation` | `started`, `completed` | mismo punto (la visita ocurre en la ejecución aislada) |
| 3 `deterministic_checks` | `started`, `completed` (o `failed`) | baseline determinista |
| 4 `capture` | `started`; luego `completed`, `partial` o `failed` | observación de navegador y medición de rendimiento |
| 5 `consent` | `unavailable`, o `started` + `completed`/`partial` | rechazo posterior (solo con la bandera de rechazo) |
| 6 `luna_analysis` | `unavailable` | Luna apagada |
| 7 `assembly` | `started`; luego `completed` o `failed` | ensamblado del informe |

Sin navegador (bandera apagada) el procesador de red emite `capture`, `consent` y `luna_analysis` como `unavailable`.

Si una medición falla, el progreso se detiene en la fase fallida: no se emiten las posteriores.

Desviaciones vigentes tras E-2: (1) `target_resolution` y `navigation` siguen emitiéndose al terminar la ejecución aislada de red, porque el worker solo ve su final (ver «Progreso en curso (E-2)»); (2) la medición de rendimiento se cuenta dentro de `capture`; (3) `luna_analysis` es siempre `unavailable` mientras Luna esté apagada.

Criterios de aceptación de progreso:
- Recorrido completo: secuencia monótona que cubre las siete fases en el orden canónico (`public-audit-v2-browser-processor.spec.ts`, `public-audit-v2-browser-wiring.integration.spec.ts`).
- Sin navegador: `capture`, `consent` y `luna_analysis` como `unavailable` (`public-audit-v2-transport-processor.spec.ts`).
- Con la bandera de rechazo, `consent` es `completed` si la lectura entró en el informe y `partial` si se pidió y no entró.
- Un error de orden lanza y no se publica como fallo del informe.

## Progreso en curso (E-2)

Alcance: `capture` y `consent` se publican mientras ocurre la observación de navegador, no al terminar. `target_resolution` y `navigation` no cambian en E-2.

Contrato del canal (`public-audit-v2-browser-progress-line.ts`):
- La observación emite dos eventos, y solo dos: `capture/completed` cuando la lectura previa a elegir está completa (antes del paso posterior al rechazo) y `consent/started` justo antes de ese paso. Solo se emiten si la observación los pide (`onPhase`); sin callback la salida no cambia.
- Cada evento viaja como una línea `{"protocolVersion":1,"requestId":…,"progress":{"stage":…,"code":…}}` antes de la respuesta final, por el mismo canal del ejecutor de navegador, del coordinador y del socket. Nunca lleva datos observados, URLs ni valores.
- El destino valida la línea frente a su petición: vocabulario cerrado, `requestId` propio y forma exacta. Una línea inválida hace fallar la observación de navegador con un código cerrado; nunca se ignora en silencio.
- Las líneas de progreso no forman parte de la respuesta final y cuentan dentro del tope de bytes de la respuesta.
- Cancelación: la señal del worker cierra el socket y el coordinador aborta la ejecución, como antes de E-2; ninguna línea de progreso llega tras la respuesta final.

Reglas del procesador:
- `capture` pasa a `completed` cuando llega `capture/completed` y la red tiene checkpoint; `partial` si no lo tiene. Si la observación falla antes, `capture` queda `failed` al terminar.
- `consent` se abre con `consent/started` y cierra con el resultado de la lectura posterior al rechazo (`completed` o `partial`).
- Si la observación falla después de la lectura previa, `capture` queda `completed` (se publicó en curso) y `consent` queda `failed`. El informe sigue siendo el que define el resultado final.
- Un progreso fuera de orden lanza `public_audit_v2_progress_sequence_invalid` y no se convierte en fallo del informe.

Criterios de aceptación E-2:
- Módulo: serialización, validación y rechazo de líneas (`public-audit-v2-browser-progress-line.spec.ts`); fases emitidas por la observación en orden, y ninguna sin `onPhase` (`public-audit-v2-browser-observation.spec.ts`); ejecutor, coordinador, cliente, intercambio por socket y adaptador Docker reenvían y validan las líneas (`public-audit-v2-browser-executor-entrypoint.spec.ts`, `runtime-coordinator-public-audit-v2-browser.spec.ts`, `public-audit-v2-browser-coordinator-client.spec.ts`, `public-audit-v2-browser-coordinator-exchange.spec.ts`, `docker-runtime-coordinator-runner.public-audit-v2.spec.ts`).
- Procesador: `capture` y `consent` llegan al sumidero antes de que la observación termine, y el fallo tras la lectura cierra `consent` como `failed` (`public-audit-v2-browser-processor.spec.ts`).
- Recorrido integrado con Chromium: `capture:completed` y `consent:started` llegan antes de que el intercambio devuelva la respuesta final, y la secuencia completa es monótona (`public-audit-v2-browser-wiring.integration.spec.ts`).
- Sin navegador: la secuencia del procesador de red no cambia (`public-audit-v2-browser-wiring.integration.spec.ts`).

## Límites

- El procesador está registrado en `public-audit-v2-processor-registry.ts` detrás de `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED`, activado en producción desde el 2026-12-17 (valor por defecto `true` en Compose).
- Un fallo del navegador se distingue solo en la causa de la etapa `capture`; no hay código de fallo propio publicado.
- Peticiones a terceros sin cookie: sin conducta legal definida (regla B bloqueada).
