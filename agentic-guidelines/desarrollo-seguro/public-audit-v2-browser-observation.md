# Observación de navegador antes de cualquier elección (V2, E4-2a)

> **Estado actual:** el procesador con navegador (E4-2b, `public-audit-v2-browser-processor.ts`) ya
> consume este módulo, pero no está registrado en el worker de producción. La frase «no integra el
> módulo en el flujo» de abajo describe la entrega E4-2a.

## Alcance

Módulo worker que observa la portada en un navegador efímero, **antes de cualquier elección de consentimiento**, y devuelve metadatos de cookies, almacenamiento y peticiones de terceros. Es la base técnica de los hechos `before_consent` de la E4. Esta entrega no integra el módulo en el flujo de auditoría V2 ni publica hallazgos.

No cambia `/app/`, ni `internal-audit-*`, ni `processor-auditor-*`, ni la V1 de producción (`privacy-browser-observer.ts`).

## Módulos

- `apps/desarrollo-seguro/worker/src/public-audit-v2-browser-observation-types.ts`: tipos del resultado y límites (`MAX_COOKIES`, `MAX_STORAGE_KEYS`, `MAX_THIRD_PARTY_REQUESTS`, todos 400).
- `apps/desarrollo-seguro/worker/src/public-audit-v2-browser-observation.ts`: función `observePublicAuditV2BeforeChoice`, lista `IDENTIFIER_PARAM_NAMES` y función `hasIdentifierParam`.

## Reglas

1. **Solo observar.** Prohibido hacer click, rellenar, pulsar teclas, hacer hover o seguir enlaces. Ninguna llamada de interacción puede aparecer en el código del módulo.
2. **Contexto nuevo.** Cada observación usa un `BrowserContext` nuevo, sin estado de almacenamiento previo. Se cierra siempre (contexto y navegador) en `finally` y también al abortar.
3. **Sin valores.** Nunca se guardan valores de cookies, de claves de almacenamiento, URLs completas, valores de parámetros ni cuerpos de respuesta. Las cookies se proyectan solo a `name`, `domain`, `secure`, `httpOnly`, `sameSite` y `session` (`expires === -1` o ausente).
4. **Parámetros de identificador.** `hasIdentifierParam` es `true` si algún nombre de parámetro de consulta, en minúsculas, está en la lista cerrada `IDENTIFIER_PARAM_NAMES`. Solo se devuelve el booleano.
5. **Terceros.** Se registran peticiones cuyo hostname normalizado es distinto del solicitado. Estados: `pending`, `completed` (con `statusCode`), `failed`. El estado `blocked` está reservado en el contrato y este módulo no bloquea peticiones.
6. **Hostnames inválidos.** Las entradas cuyo hostname no se puede normalizar con `normalizeHostname` de `@desarrolloseguro/core` se descartan y se cuentan en `discardedEntries`. Nunca se listan.
7. **Límites sin truncado.** Superar `MAX_COOKIES`, `MAX_STORAGE_KEYS` o `MAX_THIRD_PARTY_REQUESTS` produce `status: "failed"` con `failureCode: "request_budget_exceeded"` y listas vacías.
8. **Nunca lanza.** Cualquier error se devuelve como `status: "failed"` con un `failureCode` cerrado.
9. **Lanzamiento inyectable.** El navegador se obtiene de un `BrowserLauncher` inyectable; por defecto usa Playwright Chromium en modo headless. Si se pasa `proxyUrl`, debe empezar por `http://`.
10. **Sin dependencias nuevas.** Usa `playwright` ya presente en el worker y `normalizeHostname` de core.

## Entrada y salida

Entrada: `{ targetUrl, signal, launcher?, proxyUrl?, timeoutMs? (30000), settleMs? (2000), now? }`.

Salida: `PublicAuditV2BrowserObservation` con `status` (`observed` | `failed`), `failureCode`, `requestedHostname`, `observedAt` (UTC ISO con milisegundos), `cookies`, `webStorage`, `thirdPartyRequests` y `discardedEntries`.

## Códigos de fallo

| Código | Cuándo |
| --- | --- |
| `invalid_target` | La `targetUrl` no es http(s) o su host no se puede normalizar. No se lanza navegador; `requestedHostname` va vacío. |
| `browser_launch_failed` | Fallo al lanzar el navegador, crear contexto o página, o proxy no válido. |
| `navigation_timeout` | La carga de la portada supera `timeoutMs`. |
| `navigation_failed` | Otro fallo de navegación distinto del timeout. |
| `request_budget_exceeded` | Se supera alguno de los tres límites. |
| `observation_read_failed` | Error al leer cookies o el estado global tras la carga. |
| `observation_aborted` | La señal se aborta en cualquier etapa. |

## Criterios de aceptación

- Ningún test ni código del módulo invoca métodos de interacción sobre la página.
- La salida serializada no contiene ningún valor de cookie, de almacenamiento ni de parámetro de consulta, verificado en un test con Chromium real.
- Con 401 peticiones de terceros, cookies o claves, el resultado es `failed` con `request_budget_exceeded`; con 400 es `observed`.
- Un aborto antes de lanzar no crea navegador; un aborto durante la espera cierra navegador y contexto.
- Los errores de lanzamiento, timeout y navegación se traducen al código correcto sin lanzar excepciones.
- El test con Chromium real se ejecuta si el ejecutable de Playwright existe; si no, se salta con motivo explícito.

## Limitaciones conocidas

- El test con Chromium real usa `--host-resolver-rules` para resolver dos hostnames a `127.0.0.1` en lugar de alias de red. Verifica metadatos, no tráfico de red real hacia terceros.
- Un frame que no expone su almacenamiento (sandbox, desmontado) se ignora y cuenta en `discardedEntries`; no hace fallar la observación.
- Duplicados: `(name, domain)` en cookies y `(storageKind, keyName, hostname)` en almacenamiento se conservan una vez, la primera. Las repeticiones cuentan en `discardedEntries`.
- Redirección: las peticiones al host final de la portada no cuentan como terceros (se descartan y cuentan en `discardedEntries`). Las cookies de ese host no se atribuyen como primera parte. Solo producen falsos negativos, nunca acusaciones.
- Ventanas emergentes abiertas por la portada se cierran; el contexto no admite descargas y bloquea service workers.
- El timeout de lanzamiento del navegador es `timeoutMs`.
- Si se aborta durante el lanzamiento, el navegador devuelto se cierra en el `finally`.
