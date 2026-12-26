# Observación V2: carga completa de la portada

Estado: **implementado y verificado en local** (observación, validador, contrato, diagnóstico interno y recorrido integrado con Chromium real; el defecto de core de la sección 7 está resuelto con `browserLoadComplete`). Los criterios 15 y 16 (a y b) tienen prueba con Chromium real. Quedan sin prueba con Chromium real los criterios 7 y 9 (parciales) y 13 (V1 sin cambios, cubierto por la suite completa). Relacionado con [`public-audit-v2-browser-observation.md`](public-audit-v2-browser-observation.md) y con el plan de [`public-audit-v2-browser-wiring.md`](public-audit-v2-browser-wiring.md) (W6 y pendientes).

## 1. Problema y alcance

### Estado anterior a esta fase (contexto histórico: `settleMs` y espera fija ya no existen)

- `observePublicAuditV2BeforeChoice` (`apps/desarrollo-seguro/worker/src/public-audit-v2-browser-observation.ts`) navega con `page.goto(href, { waitUntil: "load", timeout })`. Espera al evento `load`, no a que la red quede en reposo.
- Después espera un retardo fijo `settleMs` (2 000 ms por defecto) y llama a `tracker.settleByteCounts()`.
- Tras esa espera, devuelve `status: "observed"` sin comprobar si quedan peticiones de red en curso.
- Las peticiones que siguen en curso se registran en `thirdPartyRequests` con `outcome: "pending"` (`public-audit-v2-browser-request-tracker.ts`). El tipo `PublicAuditV2BrowserObservation` (`public-audit-v2-browser-observation-types.ts`) solo tiene `status: "observed" | "failed"` y no tiene ningún campo que indique si la carga fue completa.
- El tipo de observación no se define en `core`: `core` solo recibe el resultado ya proyectado.

### Consecuencia

Un resultado `observed` significa hoy solo «el evento `load` se disparó y pasaron 2 s». No significa «la portada está completa». Una portada con scripts, imágenes o iframes lentos, o con peticiones que se disparan tras `load`, puede observarse a medias sin que el resultado lo indique. Los hechos del informe (cookies, almacenamiento, terceros) se calcularían sobre una carga incompleta sin que nadie lo sepa.

### Alcance

- Incluido: definir la carga completa (evento `load` más ventana de reposo de red), exponerla en el resultado con `pageLoad` y `pendingRequestCount`, y definir el comportamiento cuando la carga no se completa, con diagnóstico interno.
- Excluido: cambios en la política de privacidad, en los presupuestos de V1/V2 (`PRIVACY_BROWSER_BUDGET`), en la puerta de peticiones, en el proxy de egreso y en la activación de flags. Los flags siguen en `false`.
- El informe público estaba excluido en la primera fase; desde el 2026-12-26 muestra la causa cuando la carga agota la espera (sección 8).

## 2. Qué significa «carga completa»

Una carga de la portada es **completa** si se cumplen, en este orden, estas dos condiciones:

1. **Evento `load`** del documento principal, dentro del tiempo de navegación actual (`timeoutMs`, limitado por `MAX_OBSERVATION_DURATION_MS`, sin cambios).
2. **Reposo de red:** después del evento `load`, existe una ventana continua de **1 000 ms sin peticiones abiertas** en ningún frame de la portada.
   - Una petición está abierta desde el evento `request` hasta `requestfinished` o `requestfailed`.
   - La ventana empieza en el evento `load` si no hay peticiones abiertas en ese momento, o en el cierre de la última petición abierta.
   - Cada petición nueva que se abra durante la ventana la reinicia.
   - La ventana debe completarse antes de **30 000 ms desde el evento `load`** (tiempo máximo de espera del reposo). Si no se completa en ese plazo, la carga es **incompleta**.
   - El plazo de reposo nunca supera el **tiempo total de la observación** (`MAX_OBSERVATION_DURATION_MS`, 120 s). Si ese presupuesto se agota durante el reposo, el reposo termina como incompleto y la observación cierra con los datos reunidos hasta ese momento (decisión 15).

La ventana (`quietWindowMs`, por defecto 1 000) y el plazo (`quietMaxWaitMs`, por defecto 30 000) son opciones configurables e inyectables en las pruebas. No se usa `waitUntil: "networkidle"` de Playwright.

La espera fija `settleMs` (2 000 ms) deja de ser la señal de cierre: el cierre de la observación lo marcan la ventana de reposo completada o el plazo de 30 s. Antes de cerrar se sigue llamando a `tracker.settleByteCounts()`.

### Limitaciones que hay que aceptar

- **Peticiones que nunca terminan.** Long-polling, WebSockets, `EventSource` y balizas de analítica pueden mantener peticiones abiertas. Esas portadas no llegan a reposo, agotan el plazo de 30 s y quedan como carga incompleta. Es el comportamiento correcto para el criterio, pero puede ser frecuente en portadas reales.
- **Peticiones disparadas por JavaScript tras la ventana.** Solo se detectan si ocurren dentro de la ventana de reposo. La señal no es una garantía de «todo lo que la portada cargará».
- **Trabajo de cliente sin red.** Renderizado, temporizadores y animaciones no producen eventos de red. La señal no detecta una página que tarda en pintar sin pedir nada.
- **Redirecciones.** Cada salto es una petición nueva y reinicia la ventana. Se usa el host final ya adoptado por el rastreador.
- **Sin muestreo de DOM.** No se usa `document.readyState` ni el contenido visible como señal de carga.

## 3. Campos nuevos del resultado

`PublicAuditV2BrowserObservation` gana dos campos:

- **`pageLoad`**: obligatorio. `"complete"` o `"incomplete"` cuando `status` es `"observed"`; `null` cuando `status` es `"failed"`.
- **`pendingRequestCount`**: obligatorio. Entero mayor o igual que 0 (seguro en JavaScript) con el número de peticiones abiertas en el momento de cerrar la observación, en `observed`; `null` cuando `status` es `"failed"`. Vale `0` cuando `pageLoad` es `"complete"`. Es solo un recuento: no incluye URLs, hosts ni nombres de recurso.

Coherencia que valida `public-audit-v2-browser-observation-validator.ts` (cada incumplimiento tiene un código cerrado; nunca se corrige en silencio):

| Caso | Código |
|---|---|
| `pageLoad` fuera de `complete`/`incomplete` en `observed`, o no `null` en `failed` | `observation_page_load_invalid` |
| `pendingRequestCount` que no es entero >= 0 en `observed`, o no `null` en `failed` | `observation_pending_request_count_invalid` |
| `pageLoad: "complete"` con `pendingRequestCount` distinto de 0 | `observation_page_load_inconsistent` |
| Falta `pageLoad` o `pendingRequestCount` en el objeto | `observation_shape_invalid` (claves exactas) |

Cuándo se emite cada valor de `pageLoad`:

- `"complete"`: se cumplen las dos condiciones de la sección 2 y el código HTTP final del documento principal es menor que 400.
- `"incomplete"`: se dispara `load` pero la ventana de reposo no se completa antes del plazo de 30 s o del presupuesto total; o el código HTTP final del documento principal es 400 o superior (sección 4); o no se dispara `load` dentro del presupuesto total pero el documento principal ya recibió una respuesta HTTP con código de estado (decisión 11).

Si no se dispara `load` y tampoco llegó ninguna respuesta HTTP del documento principal, el resultado es `failed` (sección 4).

Cambio de forma en `public-audit-v2-browser-observation-types.ts`. La validación se hace con enumeración cerrada en `public-audit-v2-browser-observation-validator.ts`.

## 4. Comportamiento cuando la carga no se completa

Aplicado según las decisiones de la sección 6:

- **Estado con respuesta HTTP:** si el documento principal recibió una respuesta con código de estado, el resultado es `status: "observed"` con `pageLoad: "incomplete"`, tanto si el fallo es de la ventana de reposo como si `load` no llega dentro de `timeoutMs` (decisión 11). No pasa a `failed` y no existe un código `page_load_incomplete`.
- **Estado sin respuesta HTTP:** si no llegó ninguna respuesta HTTP del documento principal, el resultado es `status: "failed"`, `pageLoad: null` y `pendingRequestCount: null`, con uno de estos dos códigos de fallo:
  - `navigation_timeout`: se agota el plazo de la navegación o el presupuesto total de la observación (`TimeoutError` o tope de seguridad), por ejemplo porque el servidor no envía cabeceras.
  - `navigation_failed`: error inmediato de red que no es un timeout (conexión rechazada, DNS fallido, proxy inalcanzable).
  - `navigation_no_response`: `goto` devolvió `null`, es decir, la navegación terminó sin objeto de respuesta (decisión 13).
  La causa interna se registra en el diagnóstico interno (sección 4, último punto).
- **Reparto de los tres códigos sin respuesta HTTP (decisión 12):** `navigation_timeout` y `navigation_no_response` mapean a la causa pública `capture_timeout`; `navigation_failed` y `browser_launch_failed` (incluido el timeout de arranque, decisión 21) mapean a `capture_protocol_failed`. Los tres dan `pageLoad` y `pendingRequestCount` en `null`.
- **Datos:** cookies, almacenamiento web y terceros se publican tal cual se observaron hasta el cierre, marcados como incompletos por `pageLoad`. No se descartan ni se rellenan.
- **Peticiones abiertas:** las peticiones que siguen abiertas en el cierre aparecen en `thirdPartyRequests` con `outcome: "pending"`, como hoy.
- **Sin valores inventados:** nada se rellena con valores por defecto. Cada entrada refleja un estado real observado.
- **`discardedEntries`** mantiene su significado actual (entradas descartadas por validación o duplicadas).
- **Informe público:** una carga que agota la espera añade su causa a la cronología (sección 8). No altera nota, estado ni etapas.
- **Diagnóstico interno:** la etapa `observe` registra `pageLoad` y `pendingRequestCount`, sin URLs (regla 23 de `AGENTS.md`). En el caso `failed` sin respuesta HTTP registra además la causa interna de código cerrado de la lista de abajo. La causa nunca contiene URLs, hosts, cookies, almacenamiento ni texto crudo del error del navegador.

### Causas internas de navegación sin respuesta

Lista cerrada en `public-audit-v2-browser-navigation-cause.ts`. Solo aparece en el diagnóstico interno de `observe` (`causeCode`), nunca en el resultado público:

- `setup_timeout`: plazo agotado durante el arranque del navegador (fallo `browser_launch_failed`, decisión 21).
- `navigation_no_response`: la navegación terminó sin objeto de respuesta.
- `navigation_timeout_without_headers`: plazo de navegación agotado sin cabeceras (`TimeoutError`).
- `navigation_deadline_exceeded`: el tope de seguridad de la observación cortó la navegación.
- `navigation_dns_failed`, `navigation_proxy_failed`, `navigation_connection_failed`: errores de red reconocidos por el mensaje de Playwright (el mensaje no se guarda).
- `navigation_other_error`: cualquier otro error de navegación.

### Implementación de la observación (tarea 1)

- La navegación espera la respuesta HTTP (`waitUntil: "commit"`) y el evento `load` se mide aparte (`public-audit-v2-browser-page-load-watch.ts`). Así un `load` que no llega dentro de `timeoutMs` no se confunde con una navegación sin respuesta.
- Plazos: `timeoutMs` es el **tiempo total de la observación** desde su inicio (decisión 14). Limita la navegación, el `load` y el reposo: el reposo espera como máximo `quietMaxWaitMs` desde `load`, pero nunca más allá del presupuesto total. Si el presupuesto se agota antes de `load` sin respuesta HTTP, el fallo es `navigation_timeout`; con respuesta HTTP, la observación cierra como `incomplete`.
- Opciones inyectables: `quietWindowMs`, `quietMaxWaitMs`, `onDiagnostic`. `settleMs` desaparece.
- `navigation_no_response` se emite cuando `goto` devuelve `null`, con la misma causa interna. En la fase `navigate`, un `TimeoutError` o el tope de seguridad dan `navigation_timeout`; cualquier otro error de navegación da `navigation_failed` (`isTimeoutError` en `public-audit-v2-browser-observation.ts`).

## 5. Criterios de aceptación

Todos son verificables con pruebas automatizadas, sin Docker. Las pruebas que requieran Chromium real se ejecutan en el laboratorio local.

1. **Carga completa:** una portada de fixture local que termina sus recursos antes de `load` da `status: "observed"`, `pageLoad: "complete"` y `pendingRequestCount: 0`.
2. **Incompleta por petición colgada:** una fixture que mantiene una petición abierta más allá del plazo da `status: "observed"`, `pageLoad: "incomplete"` y `pendingRequestCount` mayor que 0. Si la petición es de terceros, aparece en `thirdPartyRequests` con `outcome: "pending"`. La prueba fija `quietMaxWaitMs` a un valor corto.
3. **Petición tardía que reinicia la ventana:** un script lanza una petición 300 ms después de `load` y la cierra a los 800 ms. El resultado es `pageLoad: "complete"` porque la ventana se reinicia al cierre, y la petición aparece como `completed`. La prueba usa reloj inyectable o `quietWindowMs` configurable.
4. **Sin trampas de tiempo:** ninguna prueba depende de tiempos reales fijos por encima de 1 s. Usa fixtures deterministas y ventanas configurables o reloj inyectable.
5. **Límite de tiempo:** `timeoutMs` nunca supera `MAX_OBSERVATION_DURATION_MS` (regla existente, sin cambios). `quietMaxWaitMs` por defecto vale 30 000.
6. **Código HTTP de error:** una fixture cuyo documento principal responde con cualquier 5xx (probado con 500) y recursos completos da `pageLoad: "incomplete"`.
7. **Carga incompleta sin valores inventados:** en `pageLoad: "incomplete"`, cookies, almacenamiento y terceros contienen solo lo observado hasta el cierre, cada entrada con su estado real, y no se añade ningún valor por defecto.
8. **Forma cerrada:** el validador rechaza:
   - `pageLoad` distinto de `complete`, `incomplete` o `null`;
   - `pageLoad` distinto de `null` cuando `status` es `"failed"`;
   - `pageLoad: "complete"` con `pendingRequestCount` mayor que 0 o con `status` `"failed"`;
   - `pendingRequestCount` que no sea entero mayor o igual que 0 cuando `status` es `"observed"`.
9. **Privacidad:** `pageLoad` y `pendingRequestCount` no contienen URLs, valores de cookies ni de almacenamiento. Una prueba lo comprueba con una fixture que contiene valores sintéticos.
10. **Diagnóstico:** la etapa `observe` registra `pageLoad` y `pendingRequestCount` sin URLs.
11. **Informe público sin cambios:** `BROWSER_FAILURE_CAPTURE_CAUSE` y las pruebas del informe público no cambian. Una observación incompleta no altera la causa de captura pública.
12. **Integración:** `public-audit-v2-browser-wiring.integration.spec.ts` sigue pasando. Se añade un caso con carga incompleta que recorre la respuesta del coordinador, el procesador y el diagnóstico hasta el resultado final.
13. **Sin cambios en V1:** las pruebas de `/app/` y de la auditoría privada no cambian.
14. **Documentación:** al implementar, `doc/` describe el comportamiento terminado para personas.
15. **Load no alcanzado con respuesta HTTP:** una fixture local responde 200 al documento principal, pero una imagen o script de respuesta colgada impide `load`. Con `timeoutMs` corto inyectado en la prueba, el resultado es `status: "observed"`, `pageLoad: "incomplete"` y `pendingRequestCount` mayor que 0, con la petición colgada en estado `pending` si es de terceros. No hay `failed` ni `navigation_timeout`, y cookies y almacenamiento aparecen tal como se observaron.
16. **Sin respuesta HTTP:** (a) una fixture cuyo servidor acepta la conexión pero no envía cabeceras da `status: "failed"` con `navigation_timeout`; (b) un destino de puerto cerrado en loopback da `status: "failed"` con `navigation_failed`, porque el error es inmediato y no un timeout. En ambos casos `pageLoad: null` y `pendingRequestCount: null`. La etapa `observe` registra la causa interna cerrada sin URLs, hosts ni texto crudo del error, y la prueba comprueba que esa causa aparece y que la salida pública no la contiene.

## 6. Decisiones

Decisiones del desarrollador, definitivas:

1. La carga completa es el evento `load` más una ventana de reposo de red (no solo `load`).
2. El reposo usa una ventana propia y configurable, no `networkidle` de Playwright.
3. La ventana de reposo es de 1 000 ms sin peticiones abiertas.
4. Una carga incompleta da `status: "observed"` con `pageLoad: "incomplete"`, no `failed`.
5. El tiempo máximo de espera del reposo es de 30 s. Si no se calma en ese plazo, la carga queda incompleta.
6. Cookies y almacenamiento de una carga incompleta se publican tal cual, marcados como incompletos.
7. Un código 4xx o 5xx de la portada cuenta como carga incompleta.
8. Una carga incompleta solo genera diagnóstico interno en esta fase. El informe público no cambia. Mostrarla en el informe público queda aplazado hasta después (ver `wanna-bes.md`).
9. Se añaden los campos `pageLoad` (`"complete"` | `"incomplete"`) y `pendingRequestCount` (peticiones abiertas al terminar).
10. No se usa `document.readyState` ni el contenido visible como señal.
11. Si el evento `load` no llega dentro de `timeoutMs`, el resultado depende de si el documento principal recibió respuesta HTTP:
    - **Con respuesta HTTP** (cualquier código de estado): `status: "observed"`, `pageLoad: "incomplete"`, `pendingRequestCount` con las peticiones abiertas al cerrar la observación.
    - **Sin respuesta HTTP:** sigue siendo `status: "failed"`, con `pageLoad` y `pendingRequestCount` en `null`. El código es `navigation_timeout` si el plazo se agota, o `navigation_failed` si el error de red es inmediato (decisión 12). La causa interna se registra en el diagnóstico interno de la etapa `observe`, sin datos sensibles.

Detalles de forma fijados al redactar esta especificación, derivados de las decisiones anteriores y pendientes de confirmación:

- `pageLoad` y `pendingRequestCount` valen `null` cuando `status` es `"failed"`.
- `pendingRequestCount` vale `0` cuando `pageLoad` es `"complete"`.
- Los nombres de opción `quietWindowMs` y `quietMaxWaitMs` son provisionales.

### Decisiones aplicadas en la tarea 2 (desarrollador, definitivas)

12. **Código `navigation_failed` restituido (corrección de la tarea 2, decisión del desarrollador A).** La tarea 2 lo retiró partiendo de la premisa falsa de que nunca se emitía: el código original lo emitía la fase `navigate` ante cualquier error de navegación que no fuera timeout. Vuelve a `PUBLIC_AUDIT_V2_BROWSER_FAILURE_CODES` y al mapeo a causa pública. El informe público no cambia respecto a HEAD. Reparto de los códigos sin respuesta HTTP:
    - `navigation_timeout` (timeout de navegación o presupuesto total agotado) → `capture_timeout`;
    - `navigation_failed` (error inmediato de red, no timeout: conexión rechazada, DNS, proxy inalcanzable) → `capture_protocol_failed`;
    - `navigation_no_response` (`goto` devuelve `null`) → `capture_timeout`.
13. **Código `navigation_no_response` añadido.** Es el código de fallo y la causa interna cuando `goto` devuelve `null`. Su causa pública es la misma que la de `navigation_timeout` (`capture_timeout`); el informe público no cambia en esta fase.
14. **Presupuesto total de 120 s.** `timeoutMs` (por defecto `MAX_OBSERVATION_DURATION_MS`) es el tiempo total de la observación. El presupuesto total de 120 s manda siempre sobre navegación y reposo; la lectura final de cookies y almacenamiento queda fuera del tope. El tope anterior de `timeoutMs + quietMaxWaitMs` (150 s) queda eliminado.
15. **Corte del reposo por presupuesto.** Si el presupuesto total se agota durante el reposo, el reposo termina y la observación devuelve `status: "observed"` con `pageLoad: "incomplete"` y los datos reunidos hasta ese momento. No se aborta la lectura ni se marca como fallo.

### Criterios añadidos en la tarea 2

17. **Corte por presupuesto total:** con `timeoutMs` corto y `quietMaxWaitMs` mayor, una petición colgada tras `load` cierra la observación dentro del presupuesto, con `observed` e `incomplete`. Prueba en `public-audit-v2-browser-observation.spec.ts`.
18. **Códigos cerrados:** el validador acepta `failureCode` `"navigation_failed"` y `"navigation_no_response"`, y rechaza cualquier código fuera de `PUBLIC_AUDIT_V2_BROWSER_FAILURE_CODES` como `observation_failure_code_invalid`. Prueba en `public-audit-v2-browser-run-contract.spec.ts`.
19. **Coherencia de `pageLoad` y `pendingRequestCount`:** la tabla de la sección 3 se prueba en `public-audit-v2-browser-run-contract.spec.ts`, incluido el caso de campos ausentes (`observation_shape_invalid`).
20. **Carga incompleta publicada sin cambios:** el procesador publica el mismo informe para `pageLoad: "incomplete"` y no añade diagnóstico (prueba en `public-audit-v2-browser-processor.spec.ts`).

### Transporte de la causa interna (tarea 3, aprobado por el desarrollador: opción A)

`observe` emite la causa por `onDiagnostic`. El ejecutor (`public-audit-v2-browser-executor-entrypoint.ts`) es el único que llama a `observe` y puede estar en otro proceso que el worker, así que la causa viaja de forma interna en la línea de salida como el campo opcional `navigationCauseCode` de la observación fallida. Solo aparece con `status: "failed"` y un código de navegación; el validador (`observation_navigation_cause_invalid`) rechaza cualquier otro valor. El procesador la añade a `browserDiagnostic.codes` junto al código de fallo, y el worker la emite por su canal interno (`public_browser_observation_incomplete`). Nunca entra en el informe publicado ni en la causa de captura.

### Timeout de arranque del navegador (decisión del desarrollador, opción A)

21. **`setup_timeout`.** Un plazo agotado durante la fase de arranque del navegador (el presupuesto total o un `TimeoutError` del lanzamiento) da `status: "failed"` con `failureCode: "browser_launch_failed"`, no `navigation_timeout`. Registra la causa interna `setup_timeout` en el diagnóstico de `observe`, sin URLs ni texto crudo. El validador acepta `setup_timeout` solo junto a `browser_launch_failed`, y cualquier causa de navegación solo junto a un fallo de navegación.
    - **Efecto público (cambio respecto a HEAD):** `browser_launch_failed` se traduce a `capture_protocol_failed` (tabla de `public-audit-v2-browser-processor.ts`), mientras que `navigation_timeout` se traduce a `capture_timeout`. Por tanto, un timeout de arranque que antes publicaba `capture_timeout` ahora publica `capture_protocol_failed`. El resto de casos no cambia: un `browser_launch_failed` sin timeout ya publicaba `capture_protocol_failed`. Este cambio afecta al caso raro de que el arranque agote el presupuesto.
    - Pruebas: `public-audit-v2-browser-observation.spec.ts` (timeout del lanzamiento y lanzamiento que supera el presupuesto), `public-audit-v2-browser-run-contract.spec.ts` (pareja de causa y código).

### Criterios cubiertos por cada prueba (tarea 3)

| Criterio | Prueba | Estado |
|---|---|---|
| 1. Carga completa | `public-audit-v2-browser-observation.spec.ts` («reports a complete load…»); `public-audit-v2-browser-observation.chromium.integration.spec.ts`; `public-audit-v2-browser-wiring.integration.spec.ts` (a) | Pasa (Chromium real y mock) |
| 2. Petición colgada incompleta | `observation.spec.ts` («reports an incomplete load…»); wiring (b) | Pasa (Chromium real y mock, incluido wiring (b) tras la sección 7) |
| 3. Petición tardía reinicia la ventana | `observation.spec.ts` («restarts the quiet window…»); wiring (d) | Pasa (mock y Chromium real) |
| 4. Sin trampas de tiempo | Ventanas inyectadas en todas las pruebas de recorrido (`QUIET_WINDOW_MS`, `QUIET_MAX_WAIT_MS`, `SHORT_TIMEOUT_MS`) | Pasa |
| 5. Límite de tiempo y 30 000 ms | `observation.spec.ts` («caps the observation timeout…», «uses 1 000 ms… and a 30 000 ms maximum wait…») | Pasa |
| 6. Código HTTP de error | wiring (c) usa HTTP 500 (criterio: cualquier 5xx) | Pasa con 500 |
| 7. Sin valores inventados | `observation.spec.ts` («cuts the quiet wait…», «reports an incomplete load…») | Parcial: no hay prueba que compare cookies y almacenamiento de una carga incompleta con Chromium real |
| 8. Forma cerrada | `public-audit-v2-browser-run-contract.spec.ts` (tabla de `pageLoad` y `pendingRequestCount`) | Pasa (tarea 2) |
| 9. Privacidad | wiring (a) y (b) comprueban que los secretos no aparecen en el resultado publicado | Parcial |
| 10. Diagnóstico `observe` sin URLs | Wiring «closed navigation cause» (proxy cerrado); `public-audit-v2-browser-executor-entrypoint.spec.ts` (causa en la salida, sin host ni texto crudo) | Pasa |
| 11. Informe público sin cambios | wiring (b) y `public-audit-v2-browser-processor.spec.ts` (carga incompleta publica el mismo informe) | Pasa (wiring (b) y procesador) |
| 12. Integración | wiring (a) a (e) | Pasan (a) a (e) |
| 13. V1 sin cambios | No ejecutado en esta tarea | Sin verificar aquí |
| 14. Documentación en `doc/` | No hecho en esta tarea | Pendiente |
| 15. Load no alcanzado con respuesta HTTP | `observation.spec.ts` («observes the load as incomplete when load does not arrive…»), con mock; `observation.chromium.integration.spec.ts` («reports an incomplete load when the document answers 200…»), con Chromium real | Pasa (mock y Chromium real) |
| 16. Sin respuesta HTTP | `observation.spec.ts` (`navigation_no_response`, `navigation_failed`, causa interna sin texto crudo); wiring «closed navigation cause» (puerto cerrado en loopback, Chromium real); `observation.chromium.integration.spec.ts` («fails with navigation_timeout when the proxy accepts…», Chromium real) | (a) y (b) pasan con Chromium real |
| 17. Corte por presupuesto total | `observation.spec.ts` («cuts the quiet wait at the total budget…») | Pasa |
| 18 a 20 | `run-contract.spec.ts`, `processor.spec.ts` | Pasan |

### Puntos no cubiertos por el spec (sin resolver)

- Ninguno en esta fase. El caso del proxy inalcanzable queda resuelto por la decisión 12 (`navigation_failed` → `capture_protocol_failed`, como en HEAD).

## 7. Defecto de core que bloqueaba el criterio 2 y el 11 (resuelto)

Hallado por el caso (b) del recorrido integrado (`public-audit-v2-browser-wiring.integration.spec.ts`), con Chromium real y una petición de terceros colgada tras `load`. La observación era correcta (`pageLoad: "incomplete"`, `pendingRequestCount: 1`, la petición en `thirdPartyRequests` con `outcome: "pending"`), pero la validación de core rechazaba el `pending` porque `networkComplete` (fuente `sources.network`, la línea base HTTP) era verdadero. Eso hacía fallar cualquier carga incompleta con un tercero abierto, en el caso normal.

**Decisión del desarrollador (A), definitiva:** la carga del navegador tiene su propio campo y `networkComplete` no cambia.

- **Campo nuevo `browserLoadComplete`** (boolean) en el contexto de hechos del navegador (`PublicAuditBrowserBeforeChoiceContextV2`, core) y en cada fase del bundle de captura (`PublicAuditCapturePhaseFactsV2`). Vale `pageLoad === "complete"` de la observación. Viaja así: observación (`pageLoad`) → anotador del worker (`annotateBrowserObservationWithRecognition`, fija `browserLoadComplete`) → bundle de línea base (`createPublicAuditBaselineCaptureBundleV2`, lo vuelca en cada fase) → parser del bundle en core (`parsePublicAuditCaptureDeterministicFactsV2`, que construye el contexto).
- **Regla nueva en core:** un hecho de tercero con `outcome: "pending"` solo es válido si `browserLoadComplete` es `false`. Con `true` se rechaza.
- **Aditivo:** el parser acepta fases sin el campo y lo interpreta como `true` (regla estricta de siempre), así que los bundles existentes no se invalidan. Un valor no booleano se rechaza.
- **Sin cambios:** `networkComplete`, `sources.network`, DS-HTTP-01 y las causas públicas. El informe público no cambia.
- **Fixture compartido:** `apps/desarrollo-seguro/test-fixtures/public-audit-v2-browser-aggregate.json` gana 5 líneas `"browserLoadComplete": true` (una por fase de la línea base). No cambia nada del informe.

Especificación de hechos: `public-audit-v2-browser-before-choice-facts.md`.

## 8. Causa en el informe público (2026-12-26)

Retoma la idea «Carga incompleta en el informe público». Decisiones tomadas por el agente, pendientes de que el usuario las revise.

1. **Cuándo.** Solo cuando la primera carga de la portada agota la espera: `load` no llega o la red no queda en reposo, y el código HTTP del documento principal es menor que 400. La observación lo marca con `loadTimedOut: true` (opcional; solo con `observed` e `incomplete`).
2. **Cuándo no.** Con código 4xx o 5xx (no es una cuestión de tiempo), sin las estadísticas del proxy de egreso (`egressUnverified`: no consta qué cortó la carga) y en las cargas posteriores (rechazo, segunda carga).
3. **Texto.** Literal del dictamen 16, C4: «No se pudo completar la observación de la carga de la página dentro del tiempo previsto para el análisis.» No atribuye el hecho a la web.
4. **Contrato.** Campo opcional `pageLoadCauseCode: "page_load_incomplete"` en el informe V2. Ausente en los informes anteriores, que se leen igual.
5. **Presentación.** En la cronología de «Cómo se hizo», en la fila de captura, junto a la causa que ya tuviera. Esa fila no dice «Completada»: muestra «Incompleta», el rótulo que ya usa la cronología (decisión del usuario, 2026-12-26). Solo cambia el texto; el estado publicado de la etapa (`complete`) es el mismo. La causa `consent_page_load_incomplete` de la etapa de consentimiento usa el mismo literal.
6. **Sin efecto** en nota, rúbrica, hallazgos, estado del informe, estado de las etapas ni cobertura. Las causas de fallo de navegación (`BROWSER_FAILURE_CAPTURE_CAUSE`) no cambian.

Criterios: la observación marca el plazo agotado y no el error HTTP; el procesador publica el campo sin cambiar nada más; core acepta solo ese valor; la web muestra el literal una vez y nada sin el campo; con el campo la fila de captura dice «Incompleta» y las demás filas no cambian. Los criterios 11 y 20 quedan sustituidos por esta sección para las cargas que agotan la espera.
