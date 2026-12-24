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
| 1 `target_resolution` | `started`, `completed` o `partial` (o `failed`) | en vivo desde la ejecución aislada de red (E-2b) |
| 2 `navigation` | `started`, `completed`, `partial` o `failed` | en vivo desde la ejecución aislada de red (E-2b) |
| 3 `deterministic_checks` | `started`, `completed` (o `failed`) | baseline determinista |
| 4 `capture` | `started`; luego `completed`, `partial` o `failed` | observación de navegador y medición de rendimiento |
| 5 `consent` | `unavailable`, o `started` + `completed`/`partial` | rechazo posterior (solo con la bandera de rechazo) |
| 6 `luna_analysis` | `unavailable` | Luna apagada |
| 7 `assembly` | `started`; luego `completed` o `failed` | ensamblado del informe |

Sin navegador (bandera apagada) el procesador de red emite `capture`, `consent` y `luna_analysis` como `unavailable`.

Si una medición falla, el progreso se detiene en la fase fallida: no se emiten las posteriores.

Desviaciones vigentes tras E-2b: (1) la medición de rendimiento se cuenta dentro de `capture`; (2) `luna_analysis` es siempre `unavailable` mientras Luna esté apagada. Las fases de red son en vivo (ver «Progreso en curso de red (E-2b)»).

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
- El coordinador emite `capture/completed` en cada observación de navegador, con o sin `onPhase` en el worker. El cliente (`createPublicAuditV2BrowserCoordinatorClient`) valida siempre cada línea frente a su petición y la descarta si no hay receptor. Sin esto, la etapa de consentimiento (que no pide progreso) recibía dos líneas y fallaba con `json_invalid` (`observation_failed` publicado). Prueba de contrato: `public-audit-v2-browser-coordinator-exchange.spec.ts`.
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

## Progreso en curso de red (E-2b)

Alcance: `target_resolution` (Localizar) y `navigation` (Visitar) se publican mientras ocurre la ejecución aislada de red, no al terminarla. Sin cambios de medición: las mismas cinco sondas, la misma concurrencia y el mismo informe.

Sondas y fases (orden de `NETWORK_PROBE_OPERATIONS`):
- Localizar: sonda `dns`.
- Visitar: sondas `tls`, `http-head`, `http-get` y `headers`. Cuentan en Visitar por decisión del desarrollador, aunque `tls` corra en paralelo a `dns`.
- Una sonda cuenta como «con evidencia» si su resultado tiene al menos una clave de `evidence`. Una sonda sin resultado (error del broker) cuenta como «sin evidencia».

Contrato del canal:
- Línea de progreso de red: `{"protocolVersion":1,"requestId":…,"progress":{"stage":…,"code":…}}` (mismo formato que la de navegador; el vocabulario que acepta cada canal es el suyo)., por el mismo canal que la observación de navegador: child de transporte (stdout) → adaptador Docker → sesión del coordinador → coordinador (socket) → `RuntimeCoordinatorExecutor` → procesador de red del worker.
- Solo se emite si la petición pide progreso de red: campo nuevo `networkProgress: true` en `TransportV1ExecutorRequest`, presente solo cuando la ejecución la pide el procesador V2. Sin ese campo el child no escribe líneas de progreso y las ejecuciones V1 no cambian.
- Eventos permitidos, y solo estos: `target_resolution` con `completed` o `partial`; `navigation` con `started`, y después `completed`, `partial` o `failed`. El `started` de `target_resolution` y el `failed` cuando la ejecución no tiene ninguna evidencia los emite el worker, como hoy: el child no los escribe.
- Validación estricta en el destino: vocabulario cerrado, `requestId` propio, forma exacta (tres claves) y `protocolVersion` 1. Una línea inválida, o una línea de progreso sin haberla pedido, hace fallar la ejecución con `executor_response_invalid` en el worker; nunca se ignora en silencio.
- Las líneas de progreso no forman parte de la respuesta final y cuentan dentro del tope de bytes de la respuesta. Ninguna línea de progreso sale tras la respuesta final.
- Sin datos observados: ninguna línea lleva hostname, URL, cabeceras, cookies, IP ni valores de sonda.

Reglas de la secuencia (en el child, con el resultado de cada sonda):
1. Al terminar `dns` con evidencia: `target_resolution completed`, y después `navigation started`. El evento marca el momento en que se abre Visitar (cuando Localizar cierra), no el despacho de la primera sonda HTTP: con concurrencia 2, `tls` puede terminar antes que `dns` y la primera sonda HTTP puede despacharse antes.
2. Al terminar `dns` sin evidencia: `target_resolution` queda abierto y `navigation` no se abre todavía. Al terminar la ejecución:
   - si alguna sonda tiene evidencia, `target_resolution partial` y después `navigation started` y su cierre;
   - si ninguna sonda tiene evidencia, la ejecución falla con `NetworkObservationUnavailableError` como hoy, y el worker cierra `target_resolution failed`.
3. `navigation` se cierra cuando terminan sus cuatro sondas (`tls`, `http-head`, `http-get`, `headers`):
   - `completed` si las cuatro tienen evidencia;
   - `partial` si al menos una tiene evidencia y al menos una no;
   - `failed` si ninguna tiene evidencia (la ejecución sigue con evidencia de `dns`, así que el informe se publica como parcial).
4. Una fase de red nunca se cierra dos veces ni se cierra `navigation` antes de que cierre `target_resolution`.

Reglas del procesador de red (`public-audit-v2-network-stage.ts`):
- Cada línea válida se reenvía al emisor de secuencia en cuanto llega. Un error del emisor (`public_audit_v2_progress_sequence_invalid`) se propaga como error de programación y no se convierte en fallo del informe, aunque la ejecución haya llegado a fallar después.
- Si la ejecución termina con éxito y alguna fase de red queda abierta, es una violación del contrato de salida: se lanza `public_audit_v2_progress_sequence_invalid`.
- Si la ejecución falla con una fase de red abierta, esa fase se cierra `failed` (`target_resolution` si no hay `navigation` abierto; `navigation` en otro caso). Después el fallo sigue el camino actual (`capture_failed`).

Criterios de aceptación E-2b:
- Módulo: serialización, validación y rechazo de líneas de red, con forma exacta, `requestId` y vocabulario, y escritor que solo existe si se pide (`public-audit-v2-network-progress-line.spec.ts`); reglas de cada caso de la tabla anterior, incluido TLS terminando antes que DNS y DNS fallido con evidencia en otras sondas (`transport-v1-network-phase-tracker.spec.ts`); emisión en vivo por la ejecución de red, y cierre `partial` de Localizar (`transport-v1-executor.spec.ts`).
- Protocolo: el campo `networkProgress` es opcional y solo admite `true`; sin él la validación V1 no cambia (`transport-v1-executor-protocol.spec.ts`).
- Cadena: el adaptador Docker entrega las líneas en curso y las saca de la salida final (`docker-process-adapter.spec.ts`); `RuntimeCoordinatorExecutor` pide el progreso, valida cada línea y reenvía los errores del emisor (`runtime-coordinator-executor.spec.ts`); el servidor del coordinador escribe las líneas solo si se piden (`runtime-coordinator-server.spec.ts`).
- Procesador: las fases de red llegan al sumidero antes de que termine la ejecución; una fase abierta que falla se cierra `failed`; un error de secuencia se propaga y no se vuelve fallo del informe; una ejecución correcta sin Visitar cerrada es violación del contrato (`public-audit-v2-network-stage.spec.ts`); el procesador de transporte conserva su secuencia (`public-audit-v2-transport-processor.spec.ts`).
- Recorrido integrado: un ejecutor de red que emite Localizar y Visitar llega al sumidero en vivo a través del socket real del coordinador y del ejecutor del worker, y un fallo cierra Visitar como `failed` (`public-audit-v2-network-progress-chain.integration.spec.ts`). El recorrido completo con la observación de navegador conserva su orden (`public-audit-v2-browser-wiring.integration.spec.ts`).
- Sin progreso pedido (V1): la secuencia de eventos del coordinador y de la sesión no cambia.

## Límites

- El procesador está registrado en `public-audit-v2-processor-registry.ts` detrás de `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED`, activado en producción desde el 2026-12-17 (valor por defecto `true` en Compose).
- Un fallo del navegador se distingue solo en la causa de la etapa `capture`; no hay código de fallo propio publicado.
- Peticiones a terceros sin cookie: sin conducta legal definida (regla B bloqueada).
