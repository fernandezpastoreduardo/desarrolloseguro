# Observación de navegador antes de cualquier elección (V2, E4-2a)

> **Estado actual:** el procesador con navegador (E4-2b, `public-audit-v2-browser-processor.ts`) ya
> consume este módulo, pero no está registrado en el worker de producción. La frase «no integra el
> módulo en el flujo» de abajo describe la entrega E4-2a.

## Alcance

Módulo worker que observa la portada en un navegador efímero, **antes de cualquier elección de consentimiento**, y devuelve metadatos de cookies, almacenamiento y peticiones de terceros. Es la base técnica de los hechos `before_consent` de la E4. Esta entrega no integra el módulo en el flujo de auditoría V2 ni publica hallazgos.

No cambia `/app/`, ni `internal-audit-*`, ni `processor-auditor-*`, ni la V1 de producción (`privacy-browser-observer.ts`).

## Módulos

- `apps/desarrollo-seguro/worker/src/public-audit-v2-browser-observation-types.ts`: tipos del resultado y límites (`MAX_COOKIES`, `MAX_STORAGE_KEYS`, `MAX_THIRD_PARTY_REQUESTS`, todos 400; y los presupuestos de navegación `MAX_OBSERVATION_DURATION_MS`, `MAX_OBSERVATION_REQUESTS` y `MAX_OBSERVATION_RECEIVED_BYTES`, copia de `PRIVACY_BROWSER_BUDGET` de core).
- `apps/desarrollo-seguro/worker/src/public-audit-v2-browser-observation.ts`: función `observePublicAuditV2BeforeChoice`, función `hasIdentifierParam` (la lista de nombres vive en `public-audit-v2-identifier-param-names.ts`, con `public-audit-v2-browser-urls.ts`).
- `apps/desarrollo-seguro/worker/src/public-audit-v2-browser-request-tracker.ts`: registro de terceros, marcado de peticiones bloqueadas y recuento de bytes recibidos.
- `apps/desarrollo-seguro/worker/src/public-audit-v2-browser-proxy.ts`: validación de la URL del proxy de egreso (`parseObservationProxyUrl`).

La puerta de peticiones reutiliza `installRequestGate` (`privacy-browser-request-recorder.ts`) y `PrivacyBrowserRequestGate` (`privacy-browser-request-gate.ts`) sin modificarlos. V1 no cambia.

## Reglas

1. **Solo observar.** (La interacción tras rechazar vive en módulos aparte, ver [`public-audit-v2-consent-reject-observation.md`](public-audit-v2-consent-reject-observation.md); este módulo solo invoca el callback opcional `afterObserve`.) Prohibido hacer click, rellenar, pulsar teclas, hacer hover o seguir enlaces. Ninguna llamada de interacción puede aparecer en el código del módulo.
2. **Contexto nuevo.** Cada observación usa un `BrowserContext` nuevo, sin estado de almacenamiento previo. Se cierra siempre (contexto y navegador) en `finally` y también al abortar.
3. **Sin valores.** Nunca se guardan valores de cookies, de claves de almacenamiento, URLs completas, valores de parámetros ni cuerpos de respuesta. Las cookies se proyectan solo a `name`, `domain`, `secure`, `httpOnly`, `sameSite` y `session` (`expires === -1` o ausente).
4. **Parámetros de identificador.** `hasIdentifierParam` es `true` si algún nombre de parámetro de consulta, en minúsculas, pertenece a los grupos que cuentan de la lista cerrada (módulo `public-audit-v2-identifier-param-names.ts`) y tiene valor no vacío. Los nombres ambiguos (`id`, `vid`, `cd`) no bastan por sí solos. Solo se devuelve el booleano. Detalle en [`public-audit-v2-tracker-identifier-after-reject.md`](public-audit-v2-tracker-identifier-after-reject.md).
5. **Terceros.** Se registran peticiones cuyo hostname normalizado es distinto del solicitado. Estados: `pending`, `completed` (con `statusCode`), `failed`. `blocked`: la puerta la bloqueó por el método (`method_blocked`: `POST` y demás que el análisis no deja salir); queda como intento, con `statusCode` nulo, llegue el bloqueo antes o después del evento `request`, y `requestfailed` no lo convierte en `failed`. Los bloqueos por presupuesto o destino no aparecen en `thirdPartyRequests` y se cuentan en `discardedEntries`. Un intento acredita que la página generó la petición, no que el tercero la recibiera. Los tipos `ping` (`sendBeacon`), `cspviolationreport` y `preflight` se registran como `other`. El sello de verificación de DesarrolloSeguro (`POST` a `desarrolloseguro.org` desde la web auditada) queda listado igual, pero no resta ni produce hallazgos.

   **Petición efectuada (decisión 2026-12-18).** Una petición cuenta como efectuada solo si tiene respuesta real del servidor (2xx o 3xx, sin cabecera `non-authoritative-reason: HSTS`). La redirección interna que Chromium genera por HSTS (respuesta 307 con esa cabecera, que no sale a la red) no es una petición al proveedor: no aparece como entrada de `thirdPartyRequests` y no cuenta como `discardedEntries`. La petición `https` que la sustituye sí se registra como entrada propia. Las redirecciones de red normales (301, 302, 303, 307 o 308 sin esa cabecera) se registran como hasta ahora.
5a. **Puerta de peticiones.** Todas las peticiones del contexto pasan por `installRequestGate` antes de crear la página. Se permiten solo GET y HEAD a http(s) en puertos 80/443 con hostname no IP literal (`authorizePrivacyTarget`). Cualquier otra petición (POST, OPTIONS, WebSocket, esquema o puerto no permitido) se aborta con `blockedbyclient`. Superar `MAX_OBSERVATION_REQUESTS` (1000) aborta la observación con `request_budget_exceeded`. La validación por salto contra IPs privadas la hace el proxy de egreso (capa 2).
5b. **Proxy obligatorio.** `proxyUrl` es obligatorio. Debe ser `http://host[:puerto]` sin credenciales, consulta, fragmento ni ruta. Si no cumple, el resultado es `invalid_proxy` y no se lanza ningún navegador. El navegador se lanza siempre con ese proxy y con `bypass: "<-loopback>"`.
5c. **Presupuestos.** El tiempo total de la observación es `timeoutMs` (por defecto y máximo `MAX_OBSERVATION_DURATION_MS` = 120 s; un valor mayor se limita a ese máximo). Al agotarse produce `navigation_timeout`. Los bytes recibidos (cabeceras y cuerpo de cada petición terminada) no pueden superar `MAX_OBSERVATION_RECEIVED_BYTES` (64 MiB); si lo superan, `request_budget_exceeded`. Si no se puede leer el recuento de bytes de una petición, `observation_read_failed`.
6. **Hostnames inválidos.** Las entradas cuyo hostname no se puede normalizar con `normalizeHostname` de `@desarrolloseguro/core` se descartan y se cuentan en `discardedEntries`. Nunca se listan.
7. **Límites sin truncado.** Superar `MAX_COOKIES`, `MAX_STORAGE_KEYS`, `MAX_THIRD_PARTY_REQUESTS`, `MAX_OBSERVATION_REQUESTS` o `MAX_OBSERVATION_RECEIVED_BYTES` produce `status: "failed"` con `failureCode: "request_budget_exceeded"` y listas vacías.
8. **Nunca lanza.** Cualquier error se devuelve como `status: "failed"` con un `failureCode` cerrado.
9. **Lanzamiento inyectable.** El navegador se obtiene de un `BrowserLauncher` inyectable; por defecto usa Playwright Chromium en modo headless, siempre con el proxy validado.
10. **Sin dependencias nuevas.** Usa `playwright` ya presente en el worker y `normalizeHostname` de core.

## Entrada y salida

Entrada: `{ targetUrl, proxyUrl (obligatoria), signal, launcher?, timeoutMs? (120000, máximo 120000; tiempo total de la observación, que manda sobre cualquier otro plazo), quietWindowMs? (1000, ventana de reposo de red tras `load`), quietMaxWaitMs? (30000, tope del reposo desde `load`), onDiagnostic?, now? }`. No existe `settleMs`.

Salida: `PublicAuditV2BrowserObservation` con `status` (`observed` | `failed`), `failureCode`, `requestedHostname`, `observedAt` (UTC ISO con milisegundos), `pageLoad` (`complete` | `incomplete`, `null` si falla), `pendingRequestCount` (`null` si falla), `cookies`, `webStorage`, `thirdPartyRequests` y `discardedEntries`.

## Códigos de fallo

| Código | Cuándo |
| --- | --- |
| `invalid_target` | La `targetUrl` no es http(s) o su host no se puede normalizar. No se lanza navegador; `requestedHostname` va vacío. |
| `invalid_proxy` | `proxyUrl` no es `http://` válida (sin credenciales, ruta, consulta ni fragmento). No se lanza navegador. |
| `browser_launch_failed` | Fallo al lanzar el navegador, crear contexto o página. |
| `navigation_timeout` | Se agota el tiempo total de la observación (`timeoutMs`, máximo 120 s) o el plazo de navegación sin cabeceras HTTP. |
| `navigation_failed` | Error inmediato de red sin respuesta HTTP que no es un timeout (conexión rechazada, DNS, proxy inalcanzable). |
| `navigation_no_response` | `goto` devuelve `null`: la navegación termina sin objeto de respuesta. |
| `request_budget_exceeded` | Se supera alguno de los límites de listas, de 1000 peticiones o de 64 MiB recibidos. |
| `observation_read_failed` | Error al leer cookies o el estado global tras la carga. |
| `observation_aborted` | La señal se aborta en cualquier etapa. |

## Criterios de aceptación

- Ningún test ni código del módulo invoca métodos de interacción sobre la página.
- La salida serializada no contiene ningún valor de cookie, de almacenamiento ni de parámetro de consulta, verificado en un test con Chromium real.
- Con 401 peticiones de terceros, cookies o claves, el resultado es `failed` con `request_budget_exceeded`; con 400 es `observed`.
- Sin `proxyUrl` válida, o con una `http://` con credenciales, ruta o consulta, el resultado es `invalid_proxy` y el lanzador no se invoca.
- Una petición bloqueada por el método aparece en `thirdPartyRequests` como `blocked`; bloqueada por esquema, puerto, IP literal o presupuesto no aparece y se cuenta en `discardedEntries`. En ambos casos da igual el orden entre el evento `request` y el bloqueo.
- La redirección interna de Chromium por HSTS (307 con `non-authoritative-reason: HSTS`) no aparece en `thirdPartyRequests` ni cuenta en `discardedEntries`; la petición `https` que la sustituye sí aparece. Una redirección 301 o 302 de red sigue registrándose como antes. Prueba unitaria del tracker con respuestas simuladas (la prueba unitaria simula la respuesta; el laboratorio HTTPS con túnel de la sección siguiente reproduce el HSTS en Chromium real).
- Superar 1000 peticiones por la puerta o 64 MiB recibidos produce `request_budget_exceeded`; superar el tiempo total produce `navigation_timeout`.
- Un aborto antes de lanzar no crea navegador; un aborto durante la espera cierra navegador y contexto.
- Los errores de lanzamiento, timeout y navegación se traducen al código correcto sin lanzar excepciones.
- El test con Chromium real se ejecuta si el ejecutable de Playwright existe; si no, se salta con motivo explícito.

## Limitaciones conocidas

- El test con Chromium real levanta un proxy HTTP loopback mínimo que reenvía al servidor de fixtures y registra los hostnames recibidos. Las URL usan el puerto implícito 80, porque la puerta solo admite 80/443. Verifica metadatos y que la salida pasa por el proxy, no tráfico de red real hacia terceros.
- Las pruebas de Google Analytics por `http://` con Chromium real usan el laboratorio HTTPS de la sección siguiente. Son las únicas que negocian TLS con un certificado efímero autofirmado.

## Laboratorio HTTPS para analítica por `http://` hacia dominios HSTS

Alcance: solo el laboratorio de pruebas del worker (`public-audit-v2-browser-observation.chromium.integration.spec.ts`). No cambia el módulo de observación, la puerta de peticiones ni los argumentos de lanzamiento de producción.

Reglas:
- Un servidor TLS loopback sirve `www.google-analytics.com` con un certificado efímero autofirmado generado en el test (`createEphemeralHttpsFixture`, fuera del repositorio).
- El proxy de prueba acepta `CONNECT` solo hacia `www.google-analytics.com:443`, lo tuneliza al servidor TLS y el servidor reenvía al servidor de fixtures. Cualquier otro `CONNECT` se destruye, como hasta ahora.
- El lanzador de prueba añade `--ignore-certificate-errors` solo en estas pruebas. Producción no lo usa.
- Los hostnames recibidos por el proxy incluyen `www.google-analytics.com` y se registran como el resto.

Criterios de aceptación:
- Las cuatro pruebas de Google Analytics por `http://` (sin saltar) pasan en Chromium real: prueba de la proof almacenada, de la escritura solo en recarga, de la proof repetida y de ambas proofs.
- Chromium convierte la petición `http://` en una redirección interna por HSTS que no llega al proxy, y la petición `https://` sí llega al proxy por el túnel y aparece en `thirdPartyRequests` con `hasIdentifierParam: true`.
- Ningún valor de identificador aparece en la salida serializada.
- Si el ejecutable de Chromium no existe, las pruebas se saltan con el mismo motivo que el resto del archivo.

- Un frame que no expone su almacenamiento (sandbox, desmontado) se ignora y cuenta en `discardedEntries`; no hace fallar la observación.
- Duplicados: `(name, domain)` en cookies y `(storageKind, keyName, hostname)` en almacenamiento se conservan una vez, la primera. Las repeticiones cuentan en `discardedEntries`.
- Redirección: las peticiones al host final de la portada no cuentan como terceros (se descartan y cuentan en `discardedEntries`). Las cookies de ese host no se atribuyen como primera parte. Solo producen falsos negativos, nunca acusaciones.
- Ventanas emergentes abiertas por la portada se cierran; el contexto no admite descargas y bloquea service workers.
- Excepción de registro (dictamen 49): el POST abortado a `clarity.ms/collect` se lista como intento (`blocked`), con las categorías de su cuerpo; ver [`public-audit-v2-session-replay-request-evidence.md`](public-audit-v2-session-replay-request-evidence.md).
- La puerta bloquea también las peticiones no GET/HEAD de la portada (por ejemplo, balizas POST al cargar). Esto puede dejar recursos sin cargar y se registra como bloqueado; es preferible a permitirlas sin observar.
- La validación de IP privadas por salto (redirecciones, rebinding, IPv6) corresponde al proxy de egreso y se prueba en la tarea W2.
- El timeout de lanzamiento del navegador es el tiempo restante de la observación (`timeoutMs`).
- Si se aborta durante el lanzamiento, el navegador devuelto se cierra en el `finally`.
