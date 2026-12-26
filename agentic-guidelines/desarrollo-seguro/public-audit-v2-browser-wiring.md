# Cableado de producción del navegador V2 (plan por entregas)

Estado: especificación; activada en producción desde el 2026-12-17. `DS_PUBLIC_AUDIT_V2_WORKER_ENABLED`, `…_ADMISSION_ENABLED`, `…_BROWSER_ENABLED` y `…_READ_ENABLED` valen `true` por defecto en `compose.production.yaml`; sin variable, el código arranca con `false` (excepto lectura, que no cambia). `/app/` (V1) y la auditoría privada no se tocan.

## Hechos verificados en el código (mapa del 2026-12-16)

- V1 ejecuta Chromium en un contenedor efímero que lanza el `development-security-runtime-coordinator` por `docker run`: red `--internal`, proxy `privacy-egress` único camino de salida, `--read-only`, `--user 1001`, `--cap-drop ALL`, 1 GiB, 128 pids (`docker-runtime-coordinator-runner.ts`, `runtime-container-arguments.ts`).
- El proxy (`privacy-egress-proxy.ts`) solo admite CONNECT a 443 y GET/HEAD a 80, y revalida y fija la IP en cada petición o túnel (`privacy-egress-policy.ts`: rechaza si cualquier A-record es privado; IPv6-only rechazado). Cada redirección es una petición nueva del navegador, así que cada salto pasa por esa validación.
- El worker no tiene salida ni recursos para Chromium (256 MiB, 64 pids, red interna).
- El módulo V2 `public-audit-v2-browser-observation.ts` hoy: proxy opcional, 30 s, sin tope de peticiones ni de bytes, sin puerta de peticiones. El procesador `createPublicAuditV2BrowserProcessor` no tiene llamador de producción.

## Reglas

1. El navegador V2 nunca corre en el worker: corre en el contenedor del coordinador, igual que V1, con la misma red interna y el mismo proxy.
2. El proxy es obligatorio (`http://`) y la validación por salto es en dos capas: puerta de peticiones del navegador y proxy.
3. Los presupuestos de V2 no pueden ser mayores que los de V1 (`PRIVACY_BROWSER_BUDGET`: 120 s, 1000 peticiones, 64 MiB).
4. El contrato entre procesos (worker ↔ coordinador) se define antes de implementarlo y se prueba por separado y en el recorrido completo.
5. Los flags V2 siguen en `false` hasta que el usuario decida activarlos.
6. **Agente de usuario de una persona (decisión del desarrollador, 2026-12-25).** El navegador de observación se presenta como un Chrome de escritorio normal (`public-audit-v2-browser-user-agent.ts`: misma versión mayor que el Chromium real, sin la marca `HeadlessChrome`) en todos los sitios. Motivo: gestores de consentimiento como Didomi tratan `HeadlessChrome` como robot, no muestran aviso y marcan todos los fines como aceptados, de modo que el informe no reflejaba lo que ve una persona (heraldo.es). Límites: no se saltan captchas ni bloqueos, no se rotan identidades ni direcciones; si un sitio nos bloquea, el informe lo dice (causa de captura cerrada), no se intenta evadirlo.

## Tareas (cada una pequeña, revisable y con pruebas)

| Id | Tarea | Depende de |
| --- | --- | --- |
| W1 | Endurecer `public-audit-v2-browser-observation`: `proxyUrl` obligatorio `http://`, puerta de peticiones (reutilizar `privacy-browser-request-gate`), presupuestos alineados con V1. | — |
| W2 | Pruebas de SSRF por salto contra el proxy real: redirección a IP privada, rebinding, IPv6, puertos no permitidos; comprobar que Chromium no sale fuera del proxy. | — |
| W3 | Contrato worker ↔ coordinador para la observación V2 (entrada/salida JSON, errores, límites) y su validador, con spec. | W1 |
| W4 | Entrypoint V2 en la imagen `development-security-privacy-browser` (stdin/stdout) y operación V2 en el coordinador. | W3 |
| W5 | Fábrica del procesador con navegador V2 que invoca al coordinador; registro detrás de los flags. | W4 |
| W6 | Recorrido completo local (PG + coordinador simulado + Chromium real) y diagnóstico de todas las etapas. | W5 |
| W7 | Revisión de seguridad y legal antes de activar flags (decisión del usuario). | W6 |
| W8 | Lectura del informe con navegador: parser público y medición publicada sin `catalogVersion`. | W7 |

## Criterios de aceptación globales

- Con flags en `false` el comportamiento de producción no cambia (pruebas de regresión de `/app/` y del worker).
- Una URL cuya redirección acabe en IP privada no produce ninguna petición saliente y deja un diagnóstico seguro.
- Ninguna tarea añade dependencias.

## Evidencia W2

Pruebas: `apps/desarrollo-seguro/worker/src/privacy-egress-proxy.ssrf-per-hop.spec.ts`, sobre `createPrivacyEgressProxy` real con DNS inyectado y `connectPinned` espiado. Ningún caso consulta DNS real ni abre conexiones a Internet. Resultado local: 47 pasan y ningún caso queda marcado `it.fails`.

Cubierto:

- Redirección (segundo salto HTTP) y CONNECT a nombres que resuelven a 127.0.0.1, 10.x, 169.254.169.254 o 192.168.x: 502, sin `connectPinned`.
- IP literal privada en CONNECT o GET: 502 sin consultar DNS.
- Respuesta DNS mixta pública + privada: 502 en CONNECT y en GET.
- Rebinding: el túnel se conecta a la IP pública resuelta (`connectPinned` recibe `8.8.8.8`) y no a la privada de una segunda consulta; un túnel posterior revalida y se rechaza.
- Solo IPv6 (público o loopback): 502 en CONNECT y en GET.
- Puertos: GET a puertos distintos de 80 y `http:` a 443 devuelven 403 sin DNS; CONNECT a otros puertos no abre túnel ni consulta DNS.
- Métodos: POST, PUT, DELETE, PATCH, OPTIONS y TRACE devuelven 405 antes de DNS; GET y HEAD superan la puerta de método y solo fallan por la resolución privada.

Defecto corregido en W2: CONNECT a `example.net:8443`, `example.net:80`, `example.net:22`, `example.net` sin puerto, `localhost:443` o IPv6 literal no recibía respuesta; `handleTunnel` retornaba sin escribir nada cuando `parseAuthority` devolvía `null`, con lo que el cliente quedaba colgado y `proxy.close()` no terminaba. Ahora el proxy responde `HTTP/1.1 403 Forbidden` con `Connection: close` (mismo código que el camino HTTP para puertos no permitidos), cierra el socket con `end()` tras la respuesta y no consulta DNS ni abre túnel. Los casos son pruebas normales que afirman ese 403, la ausencia de DNS y de `connectPinned`. El cierre acotado del `afterEach` se ha eliminado porque ya no hace falta.

Limitaciones: el camino HTTP no tiene conector inyectable, así que el rebinding solo se prueba en CONNECT. Una redirección real a una IP privada no se simula de extremo a extremo; cada salto se modela como una petición nueva, como indica la regla 2.

## Contrato W3 (worker ↔ coordinador, solo especificación)

Estado: contrato definido y probado en el worker; no cableado. Ni el coordinador ni la imagen `development-security-privacy-browser` lo usan todavía (W4/W5). Código: `apps/desarrollo-seguro/worker/src/public-audit-v2-browser-run-contract.ts` y `public-audit-v2-browser-observation-validator.ts`. Pruebas: `public-audit-v2-browser-run-contract.spec.ts`.

### Entrada (línea JSON, máximo 4 KiB, terminada en `\n`)

```json
{ "protocolVersion": 1, "requestId": "<uuid con formato 8-4-4-4-12 hexadecimal>", "targetUrl": "https://dominio.publico/ruta?query",
  "budget": { "timeoutMs": 120000, "maxRequests": 1000, "maxReceivedBytes": 67108864 } }
```

- Exactamente estas cuatro claves. `proxyUrl` no pertenece al contrato: la fija el coordinador y el worker nunca la envía. Cualquier campo extra se rechaza.
- `targetUrl`: validada con `parseScanTargetUrl` de core (solo `https://`, sin puerto, usuario ni fragmento, host público, sin IP literal ni sufijos reservados). Se canonicaliza igual que en V1.
- `budget`: las tres claves son obligatorias, sin valores por defecto. Enteros seguros entre 1 y los de `PRIVACY_BROWSER_BUDGET` de core (120 000 ms, 1 000 peticiones, 64 MiB). V2 no puede pedir más que V1.

### Salida (línea JSON, máximo 1 MiB)

```json
{ "protocolVersion": 1, "requestId": "<mismo uuid>", "observation": { …PublicAuditV2BrowserObservation… } }
```

- `observation` es el resultado de `observePublicAuditV2BeforeChoice` tal como lo define `public-audit-v2-browser-observation-types.ts`.
- El validador de forma es estricto: rechaza campos desconocidos en el objeto y en cada entrada, enumeraciones fuera de rango, `failureCode` fuera de la lista cerrada, incoherencias entre `status`/`failureCode` y listas (un fallo debe llevar listas vacías), listas por encima de `MAX_COOKIES`, `MAX_STORAGE_KEYS` y `MAX_THIRD_PARTY_REQUESTS`, nombres con caracteres de control o más de 256 caracteres, y marcas temporales que no son ISO 8601 canónicas.
- Al validar la salida frente a la petición, comprueba que `requestId` coincide y que `requestedHostname` es el host de `targetUrl`.
- Si la salida supera 2 MiB (UTF-8), se devuelve `output_too_large`. El límite es una cota de seguridad frente a un proceso que emita de más. Su valor se fijó en W6 con la medición del peor caso válido (ver W6).

### Errores y diagnóstico

- Un fallo de contrato lanza `PublicAuditV2BrowserContractError` con `direction` (`input` o `output`) y una lista `issues` de códigos cerrados. El mensaje contiene solo esos códigos.
- Códigos de entrada y forma: `input_too_large`, `output_too_large`, `json_invalid`, `protocol_version_invalid`, `request_id_invalid`, `input_shape_invalid`, `target_url_invalid`, `budget_shape_invalid`, `budget_timeout_out_of_range`, `budget_requests_out_of_range`, `budget_bytes_out_of_range`, `output_shape_invalid`, `output_request_id_mismatch`, `output_hostname_mismatch`.
- Códigos de observación: `observation_*` y `cookies_*`, `web_storage_*`, `third_party_requests_*` (límite o entrada inválida), definidos en el validador de observación.
- Ningún código ni mensaje contiene URLs, nombres de cookies, claves de almacenamiento ni valores. Las listas de observación solo llevan nombres (no valores), como ya establece el tipo.
- Un fallo de contrato no se convierte en un resultado `observed`: el llamador debe tratarlo como fallo de ejecución con diagnóstico.

### Pruebas exigidas (cubiertas en el spec)

Casos válidos con canonicalización, rechazo de campos extra (incluido `proxyUrl`), presupuestos en el límite y por encima de V1, entradas no numéricas, URLs no públicas (`http:`, IP literales, loopback, `localhost`, host de una etiqueta, usuario, puerto, espacios), tamaños de entrada y salida, códigos de fallo desconocidos, incoherencias de estado, correlación y host, y round-trip de entrada y salida.

## W4 (entrypoint V2 y operación del coordinador; implementado sin cablear)

Estado: implementado y probado en el worker. Nada lo invoca todavía: ni `observePublicAuditV2BrowserObservation` en producción, ni el procesador (W5), ni `compose`, ni `worker-composition`. El Dockerfile no cambia: `tsconfig.build.json` compila `src/**/*.ts`, así que `dist/public-audit-v2-browser-executor-entrypoint.js` entra en la imagen `development-security-privacy-browser` con el resto de `dist`. Los flags V2 siguen en `false`. V1 no cambia: solo se añaden funciones y archivos.

### Entrypoint (`apps/desarrollo-seguro/worker/src/public-audit-v2-browser-executor-entrypoint.ts`)

- Lee una línea JSON por stdin (máximo 4 KiB) y la valida con `parsePublicAuditV2BrowserRunInputText`.
- Lee el proxy de `DS_PRIVACY_PROXY_URL`. Sin variable, con valor no `http://` o con credenciales, falla sin observar.
- Rechaza presupuestos que no sean exactamente los máximos de V1 en peticiones y bytes (`budget_unsupported`). La observación solo acepta `timeoutMs` como presupuesto variable; un presupuesto menor se rechazaría en lugar de ignorarse.
- Llama a `observePublicAuditV2BeforeChoice` con `targetUrl`, `proxyUrl` y `timeoutMs`. Escribe una sola línea: la salida del contrato W3 validada frente a `requestId` y host, o un fallo.
- Fallo: `{"protocolVersion":1,"failure":{"codes":[…]}}`, con códigos de la lista cerrada `PUBLIC_AUDIT_V2_BROWSER_RUN_FAILURE_CODES` (contrato W3, observación, `proxy_missing`, `proxy_invalid`, `budget_unsupported`, `runtime_failed`, y los del coordinador). Nunca contiene URLs, valores ni textos libres.
- Códigos de salida: `0` salida o fallo de observación válida; `2` entrada inválida; `3` configuración inválida (proxy o presupuesto); `1` fallo de ejecución o salida inválida.
- Guard de ejecución directa igual que `internal-audit-entrypoint.ts`, para que el spec importe sin abrir stdin ni Chromium.

### Contrato de fallo (`public-audit-v2-browser-run-contract.ts`, aditivo)

- `PUBLIC_AUDIT_V2_BROWSER_RUN_FAILURE_CODES`, `serializePublicAuditV2BrowserRunFailure`, `readPublicAuditV2BrowserRunFailureText` (devuelve `null` si la línea no tiene forma de fallo o trae códigos fuera de la lista).
- `PublicAuditV2BrowserRunFailedError` lleva `codes`.

### Operación del coordinador (`docker-runtime-coordinator-runner.ts`, `runPublicAuditV2BrowserObservation`)

- Crea la red `--internal`, lanza el proxy `privacy-egress` con los argumentos de V1 y espera su línea `privacy_proxy_ready`. Lanza el navegador con los argumentos de seguridad de V1 (`restrictedPrivacyBrowserArguments`), la misma imagen del navegador y la entrada por stdin.
- El coordinador fija `DS_PRIVACY_PROXY_URL=http://privacy-egress:3128` con `--env`. La entrada no contiene `proxyUrl`.
- Con el navegador terminado, para el proxy y lee sus estadísticas. Con `budgetExceeded` o bytes por encima del presupuesto: `proxy_budget_exceeded`.
- Plazo de `docker stop` y de `docker logs`: 10 s cada uno. Con 1 s para `logs` y el equipo cargado se perdían estadísticas ya volcadas (medido el 25/12: parada en 544 ms, lectura cortada).
- `close()` del proxy corta toda conexión aceptada, también las peticiones a medias y los sockets rechazados que el cliente no cierra; si no, `docker stop` lo mata antes de volcar.
- Si aun así faltan las estadísticas, el coordinador escribe en stderr `privacy_proxy_stats_unavailable` con `step` (`stop`, `logs` o `stats_line`), `code`, duraciones y, en `stats_line`, `containerExitCode`, `oomKilled` y `logLines`. Sin URLs, nombres ni contenido.

#### Regla sin estadísticas del proxy o con conexiones rechazadas

El proxy cuenta en `rejectedConnections` las conexiones que no admite por sus topes (128 túneles a la vez, 300 en total). Con alguna, una observación se trata igual que sin estadísticas: la parte rechazada de la carga no llegó. El diagnóstico interno es `proxy_connections_rejected` y el coordinador anota en stderr `privacy_proxy_connections_rejected` con el número y el tipo de petición. Rendimiento y accesibilidad solo quedan anotados: sus filas no cambian.

Si el navegador observó la página, el informe no se tira; no consta que el proxy no cortara la carga, así que nada que dependa de ello se da por verificado.

| Qué depende | Sin estadísticas |
| --- | --- |
| Carga de la portada y de la lectura tras el rechazo | `incomplete`: no se concluyen ausencias (`browserLoadComplete: false`) |
| Rechazo `control_not_found` | No se da por concluido que no haya control |
| Etapa de consentimiento (y el aviso) | `indeterminate`, `page_load_incomplete` |
| Medición sin cookies sin proveedores | Sin medir y sin pruebas completadas. Con proveedores vistos no cambia: son evidencia positiva |
| Opciones de interés legítimo | No se publican |
| Informe | Causa `capture_observation_incomplete` en la captura y diagnóstico interno `proxy_stats_unavailable` |
| Rendimiento y accesibilidad | `proxy_stats_unavailable`: filas sin medir |

Los hechos vistos (cookies, peticiones) se conservan y sus hallazgos se publican. Un fallo del propio navegador conserva sus códigos.
- Salida vacía: `browser_run_failed`. Línea de fallo: los códigos que traiga. Salida por encima de 1 MiB: `output_too_large`. Salida inválida: `PublicAuditV2BrowserContractError` con sus códigos.
- Siempre elimina navegador, proxy y red. Si la limpieza falla y la operación había terminado bien, lanza `cleanup_failed`; si había fallo, conserva el fallo original.
- Una señal abortada antes de empezar no crea ningún recurso.

### Argumentos de contenedor (`runtime-container-arguments.ts`, aditivo)

- `privacyEgressProxyArguments`: mismos argumentos que V1 en el proxy.
- `publicAuditV2BrowserArguments`: igual que `privacyBrowserArguments` (mismos argumentos restringidos, red y límites), más `--env DS_PRIVACY_PROXY_URL=…`, `--entrypoint node` y la ruta `apps/desarrollo-seguro/worker/dist/public-audit-v2-browser-executor-entrypoint.js` como comando. Es la única diferencia con V1, junto con el comando.

### Pruebas

- `public-audit-v2-browser-executor-entrypoint.spec.ts` (10): entrada válida, fallo de observación como salida válida, campos extra (incluido `proxyUrl` del worker), entrada grande/vacía/no JSON, URL no pública sin eco, proxy ausente o inválido, presupuesto menor, error de observación sin salida, host incoherente, error de lectura de stdin.
- `docker-runtime-coordinator-runner.public-audit-v2.spec.ts` (16): docker simulado con `spawn` mockeado. Cubre: red interna y alias del proxy, argumentos del proxy idénticos a los de V1, argumentos del navegador idénticos a V1 salvo `--env`, `--entrypoint` y comando, stdin de cuatro claves, host y `requestId` incoherentes, salida excesiva, salida de otro run, salida vacía o no JSON, línea de fallo, presupuesto del proxy, estadísticas ausentes, error de spawn, fallo al crear la red, limpieza fallida, señal abortada.
- Regresión: `docker-runtime-coordinator-runner.spec.ts`, `runtime-container-arguments.spec.ts`, `public-audit-v2-browser-run-contract.spec.ts`, `public-audit-v2-browser-observation.spec.ts` y `public-audit-v2-browser-processor.spec.ts` pasan sin cambios (176 pruebas con los nuevos).
- `tsc --noEmit` (proyecto completo y `tsconfig.build.json`) y `eslint --max-warnings=0` sobre los archivos tocados: sin errores.

### Decisiones pendientes de revisión (para W5)

1. `--env DS_PRIVACY_PROXY_URL` explícito en lugar de depender del `ENV` de la imagen. Rompe la igualdad literal con V1 en un solo par; el resto de argumentos es idéntico.
2. Presupuesto: `maxRequests` y `maxReceivedBytes` no son configurables en `observePublicAuditV2BeforeChoice`. Hoy solo se aceptan los máximos de V1. Si se quiere presupuesto variable, hay que añadir opciones a la observación y al rastreador (W5 o W1).
3. La línea de fallo y los códigos de salida son decisiones de W4, no parte del contrato W3 original. Quedan documentadas aquí y en el código.
4. `runtime_failed`, `cleanup_failed` y similares se emiten sin diagnóstico detallado por etapa. El diagnóstico por etapa del recorrido completo queda para W6.
5. No se ha ejecutado Chromium ni la imagen: W4 no lo requiere. La prueba real del entrypoint dentro del contenedor queda para W6.

## W5 (fábrica del procesador con navegador y registro detrás de bandera; implementado y activado en producción desde el 2026-12-17)

Estado: implementado y probado en el worker y en el coordinador. Activado en producción desde el 2026-12-17: `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED` y la bandera de consumidor `DS_PUBLIC_AUDIT_V2_WORKER_ENABLED` valen `true` por defecto en Compose de producción. Sin la variable o con `false`, el registro y el comportamiento son exactamente los de antes: solo se registra el procesador de red.

### Mensaje nuevo del coordinador (aditivo)

- Una petición del socket que contiene la clave `budget` es una observación V2 (`isPublicAuditV2BrowserRequestText`). Ninguna petición V1 tiene esa clave, así que V1 sigue su camino sin cambios.
- El coordinador valida la entrada con `parsePublicAuditV2BrowserRunInputText` (W3) y ejecuta `runPublicAuditV2BrowserObservation` (W4). Responde una única línea: la salida del contrato W3 (`{protocolVersion, requestId, observation}`) o un fallo `{protocolVersion, failure: {codes}}` con códigos cerrados.
- Sin operación V2 en el runner, una línea V2 recibe `request_invalid`, igual que antes de W5.
- La operación V2 se añade en el entrypoint (`withPublicAuditV2BrowserObservation`) sobre el runner Docker; el servidor solo recibe una función `observePublicAuditV2Browser`.

### Worker

- `public-audit-v2-browser-config.ts`: `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED`, parseo estricto como el del consumidor (`true`/`false`, ausente = `false`, otro valor aborta con `public_audit_v2_browser_flag_invalid` antes de abrir recursos).
- `runtime-coordinator-socket-trust.ts`: la comprobación del socket del coordinador, extraída de `RuntimeCoordinatorExecutor.assertReady` y compartida con el cliente V2. Mismos códigos y mismos criterios.
- `public-audit-v2-browser-coordinator-exchange.ts`: transporte por socket Unix, una petición por conexión, respuesta acotada a 1 MiB, tiempo límite igual que V1 (`RUNTIME_COORDINATOR_CLIENT_TIMEOUT_MS`). Errores cerrados sin contenido.
- `public-audit-v2-browser-coordinator-client.ts`: construye la entrada con el presupuesto máximo de V1 (`PRIVACY_BROWSER_BUDGET`), envía la URL canónica y valida la respuesta frente a `requestId` y host. Un fallo del coordinador lanza `PublicAuditV2BrowserRunFailedError`.
- `public-audit-v2-browser-processor-from-coordinator.ts`: `createPublicAuditV2BrowserProcessorFromCoordinator`, que construye `createPublicAuditV2BrowserProcessor` con `observeBeforeChoice` sobre el cliente y el catálogo real (`createDefaultPublicAuditTrackerCatalogV2`).
- `public-audit-v2-processor-registry.ts`: `selectPublicAuditV2ProcessorFactory`. Bandera de navegador apagada: `createPublicAuditV2ProcessorFactory` de siempre. Encendida: procesador con navegador (que también mide la red primero). El consumidor sigue dependiendo de `DS_PUBLIC_AUDIT_V2_WORKER_ENABLED`: con el consumidor apagado, `createPublicAuditV2QueueConsumer` devuelve `null` y no se crea ningún procesador. El catálogo se crea la primera vez que se pide un procesador.
- `worker-composition.ts` llama a `resolvePublicAuditV2BrowserEnabled` al arrancar (antes de abrir el pool) y usa el selector.

### Criterios de aceptación de W5 (verificados)

- Bandera de navegador en `false`: el registro devuelve el procesador de red con el mismo runner; ninguna prueba de V1 cambia.
- Tres combinaciones de banderas: (navegador apagado, consumidor encendido) registra el procesador de red; (navegador y consumidor encendidos) registra el procesador con navegador; (navegador encendido, consumidor apagado) no hay consumidor ni procesador.
- Un viaje completo por socket real (cliente del worker, transporte, servidor del coordinador, ruta V2 y operación simulada) devuelve la observación validada y los fallos con sus códigos.
- Una entrada con campos extra (por ejemplo `proxyUrl`) se rechaza en el coordinador antes de ejecutar nada.

### Pruebas

- `public-audit-v2-browser-config.spec.ts`, `public-audit-v2-browser-coordinator-client.spec.ts` (transporte simulado), `public-audit-v2-browser-coordinator-exchange.spec.ts` (socket Unix de prueba: permisos, ausencia, aborto, respuesta excesiva, tiempo límite, configuración), `public-audit-v2-browser-processor-from-coordinator.spec.ts`, `public-audit-v2-processor-registry.spec.ts` (tres combinaciones, regresión con bandera apagada, bandera inválida), `runtime-coordinator-public-audit-v2-browser.spec.ts` y `public-audit-v2-browser-coordinator-roundtrip.spec.ts` (recorrido por socket real y regresión V1).
- Regresión existente en verde: `runtime-coordinator-server`, `runtime-coordinator-executor`, `runtime-coordinator-entrypoint`, `runtime-coordinator-configuration`, `runtime-coordinator-socket-policy`, `runtime-coordinator-trace`, `worker-composition`, `public-audit-v2-queue-consumer`, `public-audit-v2-worker-config`, `public-audit-worker-composition-v2`, `public-audit-v2-browser-processor`, `public-audit-v2-browser-observation`, `public-audit-v2-browser-executor-entrypoint`, `public-audit-v2-browser-run-contract`, `docker-runtime-coordinator-runner` (ambos), `runtime-container-arguments`.
- `tsc --noEmit` (proyecto y `tsconfig.build.json`) y `eslint --max-warnings=0` sobre los archivos tocados: sin errores.
- Pendiente de W6: el recorrido completo con PostgreSQL, el coordinador real y Chromium real.

### Decisiones pendientes de revisión (para W6 y para el desarrollador)

1. Discriminación por la clave `budget` en el mismo socket, en lugar de un socket o un campo `type` nuevo. Evita tocar la política del socket y el contrato W3 (que rechaza campos extra), pero acopla el reconocimiento a una sola clave.
2. **Resuelta en W6.** El diagnóstico cerrado ya viaja del cliente al procesador y al bucle (ver W6). El informe público no cambia.
3. El coordinador acepta cualquier presupuesto dentro de los límites de V1; el entrypoint del navegador rechaza los que no sean máximos (`budget_unsupported`). Decidir si el coordinador debe rechazarlos antes de lanzar la red y el proxy.
4. **Resuelta en W6.** El tope de salida pasa de 1 MiB a 2 MiB porque el peor caso válido no cabía (ver W6, medición).
5. Tiempo límite: la ruta V2 usa el de V1 (`RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS` en el coordinador, `RUNTIME_COORDINATOR_CLIENT_TIMEOUT_MS` en el cliente). Es mayor de lo necesario para una sola observación de 120 s; decidir si conviene un tope propio.
6. La ruta V2 no escribe `runtime_coordinator_trace`. Sus diagnósticos son los códigos de la respuesta y, desde W6, el diagnóstico cerrado del procesador.

## W6 (diagnóstico de todas las etapas y recorrido integrado sin Docker; implementado, parte local)

Alcance acordado: la parte local que no necesita Docker. Quedan fuera, por decisión del desarrollador, el recorrido con PostgreSQL y la imagen y el coordinador reales; se ejecutan aparte. W7 (revisión de seguridad y legal) sigue pendiente y no activa nada.

### Diagnóstico cerrado (regla 23)

- Código: `apps/desarrollo-seguro/worker/src/public-audit-v2-browser-diagnostic.ts`. Lista cerrada `PUBLIC_AUDIT_V2_BROWSER_DIAGNOSTIC_CODES`: códigos de transporte (`coordinator_unreachable`, `coordinator_socket_untrusted`, `coordinator_request_aborted`, `coordinator_response_too_large`), de contrato (`coordinator_response_invalid`, `contract_violation`, más los códigos de contrato y observación de W3), de procesamiento (`observation_unexpected_error`, `network_baseline_missing`), y los códigos de fallo de ejecución y de navegador ya existentes (W4 y observación).
- Forma: `{ codes: [...] }`, lista no vacía, sin duplicados, de códigos de la lista. Sin texto libre, URLs ni valores. `readPublicAuditV2BrowserDiagnostic` rechaza cualquier otra forma.
- Traducción: el cliente lanza códigos de transporte y de contrato. El diagnóstico los convierte en la lista cerrada. Un error no previsto se convierte en `observation_unexpected_error`, nunca en un fallo genérico del coordinador. Un fallo de navegador `failed` se diagnostica con su propio `failureCode`. Una observación con navegador completada pero sin checkpoint de red se diagnostica como `network_baseline_missing`.
- Recorrido: el procesador lo añade como campo `browserDiagnostic` del resultado (solo cuando el navegador no llega al informe). El bucle lo valida (forma exacta, códigos cerrados; un diagnóstico con forma inválida produce `report_validation_failed`; desde 2026-12-25 también acompaña a resultados `complete`, porque un sitio sin opción de rechazo completa su informe y conserva el motivo), lo emite por su canal interno como `public_browser_observation_incomplete` con `browserCodes`, y **no lo entrega al almacén**: `publishResult` solo lee `run`, `captureFacts`, `report` y `requestedUrl404Context`.
- Público: la causa de captura publicada no cambia. Los fallos de transporte y de contrato siguen publicándose como `capture_observation_incomplete`, y los de navegador con la tabla de siempre (`BROWSER_FAILURE_CAPTURE_CAUSE`). Ninguna pieza del informe contiene un código interno.

### Medición del tamaño de la salida (regla 23, criterio B)

Medido con `serializePublicAuditV2BrowserRunOutput`, 400 entradas en cada una de las tres listas, 253 caracteres en hostnames y 256 caracteres en nombres:

| Nombres de 256 caracteres | Bytes | Con el tope de 1 MiB |
| --- | --- | --- |
| ASCII | 626 114 | cabe |
| Comillas (escapadas como `\"`) | 830 914 | cabe |
| Caracteres de 4 bytes en UTF-8 (p. ej. emoji) | 1 240 514 | **no cabe** (`output_too_large`) |
| Sustitutos aislados (escapados como `\uXXXX`) | 1 650 114 | **no cabe** (`output_too_large`) |

Decisión: el tope pasa a **2 MiB** (`PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES`). Así cabe el peor caso que admite el validador, sin cambiar los límites de listas ni de nombres. El tope se usa igual en el cliente, en el socket del coordinador y en el runner de Docker. La prueba «fits the largest output the validator admits» en `public-audit-v2-browser-run-contract.spec.ts` lo comprueba.

Pendiente, decisión del desarrollador: un nombre de clave de `localStorage` de más de 256 caracteres, o con caracteres no admitidos, hace que la observación entera falle con `web_storage_entry_invalid` en lugar de descartar esa entrada y contarla en `discardedEntries`. Es un fallo cerrado, pero la descarte documentada sería preferible: el informe perdería solo esa entrada.

### Recorrido integrado sin Docker

`apps/desarrollo-seguro/worker/src/public-audit-v2-browser-wiring.integration.spec.ts`. Encadena:

1. Cliente del coordinador (`createPublicAuditV2BrowserCoordinatorClient`, el real).
2. Transporte simulado que ejecuta de verdad `runPublicAuditV2BrowserExecutor` (el entrypoint V2) con `observePublicAuditV2BeforeChoice` y Chromium real, con `proxyUrl` de loopback y un fixture HTTPS local.
3. Procesador con navegador (`createPublicAuditV2BrowserProcessorFromCoordinator`) y catálogo de pruebas.

Comprueba cada etapa por separado: entrada (una línea, cuatro claves, sin `proxyUrl`), observación (cookies, almacenamiento, terceros; salida por el proxy), salida (una línea validada, dentro del tope), anotación de reconocimiento (`synthetic-analytics` en los hechos), hallazgo legal (`tracking_storage_before_choice` acreditado, `confirmed_legal_violation`), progreso y publicación (ningún valor secreto).

Fallos por etapa, cada uno con su diagnóstico exacto:

- Proxy inalcanzable: Chromium falla la navegación. Diagnóstico `navigation_failed`; causa pública `capture_protocol_failed`.
- Salida manipulada (host distinto): el cliente rechaza la respuesta. Diagnóstico `coordinator_response_invalid` + `output_hostname_mismatch`; causa pública `capture_observation_incomplete`.
- Coordinador caído: diagnóstico `coordinator_unreachable`, sin ninguna ejecución de navegador.

Sustitutos, declarados en la prueba: la línea base de red (DNS, TLS, HTTP) es simulada con checks válidos porque el entorno no resuelve red. La navegación, el proxy de salida y el fixture son reales (loopback). El certificado del fixture es autofirmado, generado en un directorio temporal con `openssl` durante la prueba, y el lanzador de pruebas añade `--ignore-certificate-errors`. Nada de eso existe en producción. Si falta Chromium u `openssl`, la suite se omite como las demás pruebas con Chromium.

### Pruebas añadidas o actualizadas

- `public-audit-v2-browser-diagnostic.spec.ts` (nuevo): lista cerrada, traducción de cada mensaje de transporte, error no previsto, listas de fallo, contrato de entrada y de salida, validación de forma.
- `public-audit-v2-browser-processor.spec.ts`: diagnóstico por cada código de transporte, de fallo de navegador, de contrato y de línea de fallo; `network_baseline_missing`; sin diagnóstico en el caso completo. Las aserciones que buscaban el código interno en todo el resultado se acotan ahora a `run`, `captureFacts` y `report`.
- `public-audit-worker-loop-v2.spec.ts`: el diagnóstico llega al canal interno y no al almacén; forma inválida y diagnóstico en resultado `complete` producen `report_validation_failed`.
- `public-audit-v2-browser-run-contract.spec.ts`: peor caso de tamaño dentro del tope.
- `public-audit-v2-browser-wiring.integration.spec.ts`: recorrido completo y fallos por etapa (arriba).

### Resultados locales

- `tsc --noEmit` (proyecto y `tsconfig.build.json`) sin errores; `eslint --max-warnings=0` sobre los archivos tocados sin errores.
- `vitest run src scripts` excluyendo los `*.postgres.spec.ts`: 208 archivos y 2062 pruebas en verde.
- Integración con Chromium real (`public-audit-v2-browser-observation.chromium.integration.spec.ts` y `public-audit-v2-browser-wiring.integration.spec.ts`): en verde con loopback.

### Pendiente

- Recorrido con PostgreSQL, imagen y coordinador reales (`pnpm ci:verify postgres` y prueba de contenedor): lo ejecuta el desarrollador.
- Activación de flags: no se hace en W6. W7 decide.
- Las decisiones 3 y 5 de W5 siguen abiertas.

## W7 – correcciones de seguridad

### Correcciones aplicadas

1. **Bandera en el coordinador.** `runtime-coordinator-entrypoint.ts` añade la operación V2 con navegador solo si `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED` vale exactamente `true` (parser estricto `resolvePublicAuditV2BrowserEnabled`, que aborta el arranque antes de abrir el socket ante cualquier otro valor). Con la bandera ausente o en `false`, el runner es exactamente el de V1 (solo `execute`), y una petición con clave `budget` recibe `request_invalid`. En `compose.production.yaml`, el servicio `development-security-runtime-coordinator` recibe `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: ${DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED:-true}`.
2. **EPIPE en stdin del adaptador Docker.** `docker-process-adapter.ts` escucha `error` en `child.stdin` y lo trata como `docker_runtime_unavailable`, el mismo camino que el error del proceso. Un proceso que sale sin leer stdin ya no provoca excepción no manejada.
3. **Nombres de claves de almacenamiento no reconocidas (hallazgo 2, decisión del desarrollador por privacidad).** Una clave de `localStorage`, `sessionStorage` o `IndexedDB` no reconocida nunca se publica por su nombre; un sitio puede usar emails, tokens o ids como nombre de clave. Core asigna la etiqueta `clave no reconocida #n` (módulo `public-audit-unrecognized-storage-key-labels-v1.ts`): numeración por orden canónico (tipo de almacenamiento, host, nombre), una etiqueta por identidad dentro del informe, la misma en las dos ramas. Una clave reconocida (origen `curated` con proveedor) conserva su nombre. Las etiquetas se aplican en tres puntos: la evidencia publicada del proyector del worker (`public-audit-published-evidence-projector-v2.ts`), la medición publicada de `parseReport` (`deterministicMeasurements`) y la guarda del parser de evidencia publicada, que rechaza una clave no reconocida con nombre real. El cruce interno entre medición y evidencia usa el nombre real. Los nombres de cookies no cambian. La regla A (`tracker_storage_before_choice_v1`) lee la medición interna y no cambia: sigue acreditando claves reconocidas y nunca cita por nombre una no reconocida.

### Pruebas

- `runtime-coordinator-entrypoint.spec.ts`: flag inválido (`TRUE`) rechazado antes de abrir el socket; flag ausente y `false` con runner V1 exacto; flag `true` con operación V2; con socket real, petición `budget` → `request_invalid` con flag ausente y con `false`.
- `docker-process-adapter.spec.ts`: error de stdin simulado (EPIPE) → `docker_runtime_unavailable`; proceso real que sale sin leer un payload de 8 MiB → `docker_runtime_unavailable`.

### Hallazgos aceptados o pendientes

- **2. Dos claves de almacenamiento publicadas. Resuelto en W7** (corrección 3): las no reconocidas se publican solo como etiqueta; las reconocidas conservan su nombre.
- **3. `docker.sock` montado en el coordinador, heredado de V1.** Aceptado para esta entrega; sin cambio en W7.
- **4. Chromium sin sandbox, heredado de V1.** Aceptado para esta entrega; sin cambio en W7.
- **5. Sin barrido de contenedores huérfanos.** Pendiente; no bloquea W7.
- **7. Proxy accesible a toda la red de egreso.** Pendiente; no bloquea W7.
- **9. Falsos negativos por host final tras redirección.** Pendiente; no bloquea W7.
- **10-13. Hipótesis menores.** Registradas, sin corrección en W7.

### Pruebas de la corrección 3

- `public-audit-unrecognized-storage-key-labels-v1.spec.ts` (core): numeración canónica independiente del orden de entrada, misma etiqueta para la misma clave en varias ramas y otro host distinto, claves reconocidas sin etiqueta, fallo cerrado sin etiqueta, medición publicada sin nombres reales y medición interna sin cambios.
- `public-audit-published-report-evidence-v1.spec.ts` (core): una clave no reconocida con nombre real se rechaza (también con `seed`, `#0` y `#01`); una clave reconocida se acepta con su nombre.
- `public-audit-published-evidence-projector-v2.spec.ts` (worker): reconocida visible, no reconocida etiquetada y sin rastro del nombre real, determinismo ante el orden de las filas, distintas etiquetas para claves distintas, y cruce por nombre real (una medición con otro nombre se rechaza).
- `public-audit-browser-before-choice-pipeline-v2.spec.ts` (worker, regresión): el nombre no reconocido no aparece en el informe publicado; la medición interna sí lo conserva; la regla A acredita la clave reconocida y no cita por identidad ninguna no reconocida.
- `public-audit-report-browser-state-presenter.spec.ts` y `public-audit-report-browser-state-section.spec.tsx` (web): la etiqueta se muestra tal cual, la reconocida conserva su nombre, y la sección explica que no se publican los nombres de las claves no reconocidas.

### Pendiente observado en W7 (resuelto en W8)

- **Catálogo en la medición publicada.** Resuelto en W8: ver «W8», punto 2.
- **El parser público rechaza filas de navegador en la medición.** Resuelto en W8: ver «W8», punto 1.

## W8 – lectura del informe con navegador

Cierra los dos defectos que bloqueaban activar el procesador con navegador. Sin cambios de flags ni de producción.

### Correcciones aplicadas

1. **Parser público y medición publicada admiten filas de navegador.** `validatePublicMeasurements` (core, `public-audit-published-report-v2.ts`) acepta las filas `cookie`, `web_storage` y `third_party_request` de `deterministicMeasurements.evidence` solo en su forma publicada: fase `before_consent`, checkpoint `initial`, reconocimiento con `origin`, `providerId` y `category` (sin `catalogVersion`), y claves no reconocidas solo como etiqueta. Las reglas de campo son las de la evidencia publicada: el parser `parsePublicAuditPublishedEvidenceV1` es el único dueño de ellas. Las claves exactas (`branch`, `checkpoint`, `kind` y cualquier campo extra) se comprueban antes. Una fila desconocida, un campo extra o un `catalogVersion` invalida el informe entero.
2. **Medición publicada sin `catalogVersion`.** Nuevo módulo `core/src/public-audit-published-deterministic-measurements-v1.ts` (`publishDeterministicMeasurementsV1`): copia la medición del run quitando `catalogVersion` del reconocimiento y aplicando las etiquetas de claves no reconocidas. La medición interna del run no cambia y la validación causal sigue usando la medición completa. El ensamblador del worker (`public-audit-report-assembler-v2.ts`) publica esa forma, y `parseReport` (lectura almacenada y validación de publicación) compara el informe contra esa proyección. Antes, la lectura almacenada comparaba contra la medición completa y fallaba en cuanto había etiquetas o `catalogVersion`.
3. **Observaciones `DS-*` incompletas.** La regla pública exigía `causeCode: null` en toda observación que no fuera `failed`, y rechazaba las no observadas con causa. El parser interno exige lo contrario: una fila no observada tiene causa y una observada no la tiene. La regla pública pasa a ser la del parser interno (`observationCoherent`). Esto afectaba a cualquier informe V2 incompleto, no solo a los de navegador. La fixture de la web se corrige en consecuencia (`capture_observation_incomplete`).

### Agregado compartido de prueba

`apps/desarrollo-seguro/test-fixtures/public-audit-v2-browser-aggregate.json` es un agregado V2 real (`run`, `captureFacts`, `report`) generado por el pipeline del worker con hechos de navegador y el hallazgo legal `tracking_storage_before_choice`. Lo consumen core, persistence, api y web. `worker/src/public-audit-browser-aggregate-fixture-v2.spec.ts` comprueba que el pipeline sigue produciendo ese JSON; si el pipeline cambia de forma intencionada, regenera con `DS_REGENERATE_PUBLIC_AUDIT_FIXTURES=1` y revisa el diff.

### Pruebas

- Core, `public-audit-published-report-v2-browser.spec.ts`: round-trip del informe completo por el parser público, el almacenado y el causal; el informe publicado no contiene `catalogVersion` ni nombres reales de claves no reconocidas; la validación causal interna falla si el grupo no se verifica; rechazos (`catalogVersion` en el reconocimiento, tipo de fila desconocido, campo extra, enumeración inválida, checkpoint incorrecto, nombre real de clave no reconocida, fila que no coincide con el run) comprobados en los tres parsers cuando procede.
- Core, `public-audit-published-deterministic-measurements-v1.spec.ts`: la proyección quita `catalogVersion`, etiqueta claves y no muta la medición interna.
- Worker, `public-audit-browser-aggregate-fixture-v2.spec.ts`: la fixture coincide con el pipeline y el informe no contiene `catalogVersion`.
- Persistence, `public-audit-v2-report-store.spec.ts`: el informe con navegador pasa la validación antes del SQL y el agregado guardado no contiene `catalogVersion` en el informe. No se ejecutan pruebas PostgreSQL.
- API, `public-audit-v2-read.service.spec.ts`: lectura almacenada de un informe con navegador y rechazo si la medición publicada trae `catalogVersion`.
- Web, `public-audit-v2-api.spec.ts`: el cliente lee el informe con navegador y rechaza los mismos casos de forma inválida (`invalid_response`).
- Regresión: informes V2 sin navegador, informes V1 y la sección de estado de navegador siguen pasando (core `public-audit`, worker `public-audit`, persistence store, api read-v2, web `public-audit-v2` y `public-scan-portal`).

### Pendiente

- La activación de `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED` en producción la decidió el desarrollador desde el 2026-12-17; el rollback está en `doc/ci-cd.md`.
- Las decisiones 3 y 5 de W5 siguen abiertas.

### Decisiones pendientes

- La activación de `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED` en producción quedó decidida por el desarrollador desde el 2026-12-17; el valor por defecto del compose es `true`.
