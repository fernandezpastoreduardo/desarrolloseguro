# Cableado de producción del navegador V2 (plan por entregas)

Estado: especificación. Nada de esto activa V2: `DS_PUBLIC_AUDIT_V2_WORKER_ENABLED`, `…_ADMISSION_ENABLED` y `…_READ_ENABLED` siguen en `false`. `/app/` (V1) y la auditoría privada no se tocan.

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
- Si la salida supera 1 MiB (UTF-8), se devuelve `output_too_large`. El límite es una cota de seguridad frente a un proceso que emita de más; el tamaño real de un resultado con listas en su límite está pendiente de medir en W6.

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
- Con el navegador terminado, lee las estadísticas del proxy. Sin estadísticas: `proxy_stats_unavailable`. Con `budgetExceeded` o bytes por encima del presupuesto: `proxy_budget_exceeded`.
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

## W5 (fábrica del procesador con navegador y registro detrás de bandera; implementado sin activar)

Estado: implementado y probado en el worker y en el coordinador. Nada se activa: `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED` vale `false` por defecto en Compose y la bandera de consumidor `DS_PUBLIC_AUDIT_V2_WORKER_ENABLED` también. Con la bandera de navegador en `false` (o ausente) el registro y el comportamiento son exactamente los de antes: solo se registra el procesador de red.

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
2. El fallo de transporte o de contrato llega al procesador como `observeOrNull` → `null` y se publica `capture_observation_incomplete`. El código concreto (`coordinator_unavailable`, `coordinator_socket_untrusted`, etc.) no llega al informe, y tampoco a la telemetría del worker. Regla 23: decidir si se propaga un diagnóstico cerrado.
3. El coordinador acepta cualquier presupuesto dentro de los límites de V1; el entrypoint del navegador rechaza los que no sean máximos (`budget_unsupported`). Decidir si el coordinador debe rechazarlos antes de lanzar la red y el proxy.
4. El tope de 1 MiB de salida (`output_too_large`) es una salvaguarda: con listas de 400 entradas válidas no se alcanza. W6 debe medir el tamaño real.
5. Tiempo límite: la ruta V2 usa el de V1 (`RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS` en el coordinador, `RUNTIME_COORDINATOR_CLIENT_TIMEOUT_MS` en el cliente). Es mayor de lo necesario para una sola observación de 120 s; decidir si conviene un tope propio.
6. La ruta V2 no escribe `runtime_coordinator_trace`; sus diagnósticos son solo los códigos de la respuesta.
