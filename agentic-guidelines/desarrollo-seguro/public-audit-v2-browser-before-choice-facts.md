# Hechos de navegador antes de cualquier elección de consentimiento (V2, E4-1 / E4-1c)

## Alcance

Primera entrega de la E4: contrato de **observación pasiva** del estado del navegador en la fase `before_consent`, checkpoint `initial`, en las dos ramas de captura (`reject`, `accept_withdraw`). El auditor observa y registra; **no interactúa** con el banner, no acepta, no rechaza, no recarga y no escribe nada en el perfil. El perfil es limpio en cada análisis.

Esta entrega solo define y mide. No publica hallazgos, no evalúa cumplimiento legal y no cambia `/app/` ni la auditoría privada (`internal-audit-*`, `processor-auditor-*`).

## Hechos nuevos

Cada fase de rama de `PublicAuditCapturePhaseFactsV2` gana tres listas obligatorias: `cookies`, `webStorage` y `thirdPartyRequests`. Solo pueden contener elementos en `before_consent` (checkpoint `initial`). En el resto de fases deben llegar vacías.

Cada fase gana además `browserLoadComplete` (boolean). Vale `pageLoad === "complete"` de la observación del navegador: `true` si la carga terminó, `false` si quedó incompleta (ver `public-audit-v2-browser-load-complete.md`). Es aditivo: un bundle sin el campo se interpreta como `true`, es decir, con la regla estricta de `pending`. Además vale `false` si alguna petición de terceros de la lista sigue `pending`: `pageLoad` se decide al quedar la red en reposo y la lista se lee después (aviso, rechazo), así que una petición posterior puede no tener respuesta aún. Sin esto el contrato rechazaba el informe entero (`report_validation_failed`) según el instante de esa petición. Las fases sin observación del navegador llevan `true`. El campo no altera `networkComplete` ni `sources.network`.

### CookieFact

| Campo | Tipo | Regla |
| --- | --- | --- |
| `name` | string | Token RFC 6265 de 1 a 128 caracteres. Solo el nombre, nunca el valor. |
| `domain` | string | Hostname canónico (sin punto inicial, sin esquema ni ruta). |
| `secure` | boolean | Atributo `Secure`. |
| `httpOnly` | boolean | Atributo `HttpOnly`. |
| `sameSite` | `strict` \| `lax` \| `none` \| `unspecified` | Atributo `SameSite`. |
| `session` | boolean | Cookie de sesión (sin caducidad). |
| `setBy` | `http_response` \| `script` \| `unknown` | Origen observado de la escritura. |
| `firstParty` | boolean | Debe valer `domain === requestedHostname`. |
| `recognition` | Reconocimiento \| `null` | Anotado por el worker (ver abajo). |
| `observedAt` | UTC canónico | Igual al `observedAt` del checkpoint `initial` de la fase. |

Unicidad: `(name, domain)` no se repite dentro de una fase.

### WebStorageFact

| Campo | Tipo | Regla |
| --- | --- | --- |
| `storageKind` | `local_storage` \| `session_storage` \| `indexed_db` | Tipo de almacenamiento. |
| `keyName` | string | Clave de 1 a 128 caracteres, sin caracteres de control ni de formato, sin espacios en los extremos. Nunca el valor. |
| `hostname` | string | Origen (hostname canónico). |
| `recognition` | Reconocimiento \| `null` | Anotado por el worker. |
| `observedAt` | UTC canónico | Igual al checkpoint `initial`. |

Unicidad: `(storageKind, keyName, hostname)` no se repite dentro de una fase.

### ThirdPartyRequestFact

| Campo | Tipo | Regla |
| --- | --- | --- |
| `hostname` | string | Hostname canónico distinto de `requestedHostname`. |
| `resourceType` | enum de `PUBLIC_AUDIT_CAPTURE_RESOURCE_TYPES_V2` | Igual que los hechos de red. |
| `statusCode` | `100..599` \| `null` | Obligatorio si `outcome` es `completed`; `null` en el resto. |
| `outcome` | `completed` \| `failed` \| `blocked` \| `pending` | `pending` solo es válido si `browserLoadComplete` de la fase es `false` (carga del navegador incompleta). No depende de la fuente `network`. |
| `hasIdentifierParam` | boolean | La URL contiene un parámetro con nombre típico de identificador (`uid`, `cid`, `gclid`, `fbclid`, etc.; `id`, `vid` y `cd` no bastan por sí solos). La URL y sus valores **no** se publican ni se guardan. |
| `recognition` | Reconocimiento \| `null` | Anotado por el worker. |
| `observedAt` | UTC canónico | Igual al checkpoint `initial`. |

Las peticiones idénticas en contenido pueden repetirse (son eventos, no identidades).

## Reconocimiento de rastreador

Core no importa el catálogo de rastreadores (vive en el worker, unos 143.000 dominios). El worker anota cada hecho con su reconocimiento y core valida solo la forma. `null` significa «no reconocido».

Claves de almacenamiento web (`web_storage`): primero se aplica el reconocimiento del host (`hostname` de la fila). Si el host no reconoce nada, la clave se clasifica con la misma regla que una cookie de ese nombre (`classifyTrackerCookie(keyName, hostname, siteHostname)`): el nombre debe estar declarado en `cookieNames` del proveedor y el host pertenecer a sus dominios, o bien estar en `firstParty` y el origen ser el del sitio auditado. El catálogo declara nombres de cookie, no de almacenamiento, por eso se reutiliza esa regla. Una clave no declarada sigue sin reconocimiento. Caso de referencia: `_hjSessionStorageTest` en `sessionStorage` del sitio auditado se reconoce como `hotjar`.

| Campo | Regla |
| --- | --- |
| `catalogVersion` | 1 a 64 caracteres, charset `[a-z0-9.-]`. Solo medición interna. |
| `origin` | `curated` o `seed`. |
| `providerId` | `curated`: cadena de 1 a 64 caracteres `[a-z0-9-]`. `seed`: `null`. |
| `category` | `analytics`, `advertising`, `heatmap`, `social` o `unclassified_tracker`. |

Coherencia estricta:

- `curated` exige `providerId` y no admite `unclassified_tracker`.
- `seed` exige `providerId: null` y `category: unclassified_tracker`.
- Cualquier otra combinación, clave extra o valor fuera de formato invalida el hecho.

## Límites

- Máximo 400 cookies, 400 claves de almacenamiento y 400 peticiones de terceros por rama.
- Cualquier longitud superior invalida el hecho completo (no se trunca).

## Validación estricta

- Claves exactas en cada objeto (sin campos extra). Un campo como `value`, `body` o `url` invalida el hecho.
- Tipos y enumeraciones cerrados. Hostnames canónicos mediante la política de hostnames existente.
- Timestamps UTC canónicos con el mismo formato que los hechos DNS y TLS.
- `observedAt` debe coincidir con el checkpoint `initial` de la fase `before_consent`. Si ese checkpoint no tiene `observedAt` (incompleto sin hora), las listas deben estar vacías.
- Cualquier violación lanza el error de hechos de captura V2 existente.

## Mediciones deterministas

`PublicAuditDeterministicEvidenceV1` gana tres `kind` nuevos, todos con `phase: before_consent` y `checkpoint: initial`:

- `cookie`: `name`, `secure`, `httpOnly`, `sameSite`, `session`, `setBy`, `firstParty`, `recognition` (completo, con `catalogVersion`) y `hostname` (= `domain`).
- `web_storage`: `storageKind`, `keyName`, `recognition` y `hostname`.
- `third_party_request`: `resourceType`, `statusCode`, `outcome`, `hasIdentifierParam`, `recognition` y `hostname`.

Cada fila debe reproducir los campos de al menos un hecho de su rama y fase (las peticiones de terceros idénticas pueden repetirse). El reconocimiento se compara campo a campo tras comprobar sus claves exactas; cualquier campo extra o valor que no coincida invalida la fila. Ninguna observación (`DS-*`) usa estos `kind` en esta entrega: son evidencia sin control asociado.

En el informe publicado (W8) la medición se publica sin `catalogVersion`: el reconocimiento tiene solo `origin`, `providerId` y `category`, y las claves no reconocidas aparecen como etiqueta. La validación causal interna sigue usando la medición completa del run. El parser público acepta estas filas solo en esa forma publicada.

## Evidencia publicada

Se añaden tres tipos a `PUBLIC_AUDIT_PUBLISHED_EVIDENCE_TYPES_V1`. No se reutiliza `storage`: su `operation` (`read|write|delete`) describe accesos y su `dataCategory` exige clasificar cada acceso, mientras que el hecho medido es un estado observado al inicio.

- `cookie`: `hostname`, `name`, `secure`, `httpOnly`, `sameSite`, `session`, `setBy`, `firstParty`, `recognition`.
- `web_storage`: `hostname`, `storageKind`, `keyName`, `recognition`.
- `third_party_request`: `hostname`, `resourceType`, `statusCode|null`, `outcome`, `hasIdentifierParam`, `recognition`.

Los nombres y claves se publican porque son evidencia del hallazgo y no datos personales: el contrato no admite valores.

El reconocimiento publicado tiene solo `origin`, `providerId` y `category`, con la misma coherencia que el interno. **No incluye `catalogVersion`**: la versión del catálogo queda en la medición interna para reproducibilidad, sin salir al informe público. Esta decisión es del orquestador y no rompe ningún consumidor de core.

Categoría de datos para flujos: `cookie` y `web_storage` → `unknown` (sin clasificación de identificador); `third_party_request` → `network_metadata`.

## Criterios de aceptación

1. Core: un informe con los tres tipos de hecho válidos se parsea sin cambios.
2. Claves extra, valores fuera de rango, enumeraciones inválidas, hostnames con URL, `keyName` de 129 caracteres, `statusCode` 99, `firstParty` incoherente, `observedAt` que no coincide, listas no vacías fuera de `before_consent`, `pending` con la carga del navegador completa (`browserLoadComplete: true`) y reconocimiento incoherente se rechazan. Ese rechazo por `pending` declara el campo `thirdPartyRequests.outcome` en el error (`validationField`); el worker lo publica en el diagnóstico `public_assembly_rejected` como ruta cerrada, nunca con el valor (`public-audit-assembly-rejection-v2.ts`).
3. Duplicados de `(name, domain)` y de `(storageKind, keyName, hostname)` se rechazan.
4. Límite: 400 elementos aceptados, 401 rechazados en cada lista.
5. Mediciones: cada fila coincide con su hecho, incluido el reconocimiento; una fila manipulada se rechaza.
6. Evidencia publicada: los tres tipos se aceptan con sus campos exactos; `catalogVersion` nunca aparece; la categoría de flujo `cookie_identifier` sobre evidencia `cookie` se rechaza.
7. Todos los fixtures existentes de core se actualizan y la suite completa pasa.

## Decisiones

1. **Completitud**: no se añade una fuente `browser_state`. Las listas vacías significan **no observado**; nunca se afirma ausencia de cookies o de almacenamiento. Ninguna conclusión puede decir que el navegador "no guarda" algo solo porque una lista esté vacía.
2. **Primera parte (limitación documentada)**: se usa exact-host (`domain === requestedHostname`). Un subdominio propio (`www.` frente a `example.org`) cuenta como tercero. No hay lista de sufijos públicos en el proyecto, así que no se usa eTLD+1.
3. **Nombres de cookie y claves de almacenamiento**: se publican (ver evidencia publicada).
4. **Unicidad por ruta**: el contrato no incluye `path`. Dos cookies con el mismo nombre en rutas distintas no pueden representarse; la captura deduplica por `(name, domain)`. Esta regla está documentada y aceptada.
   - Implementado: el observador conserva una sola vez cada `(name, domain)` (la primera) y cada `(storageKind, keyName, hostname)`. Las repeticiones cuentan en `discardedEntries`.
5. **Origen de la escritura (`setBy`)**: el contrato admite `http_response`, `script` o `unknown`, pero el observador registra siempre `unknown`. Pendiente de implementar si se quiere distinguir el origen.

## Mismo sitio (2026-12-25)

`firstParty` de una cookie y la lista de peticiones a terceros usan el criterio de dominio de `isThirdPartyPrivacyHost` (core): el sitio solicitado, `www.` y sus subdominios cuentan como el mismo sitio. Así `www.bigmat.es` es primera parte y `cdnstatic.bigmat.es` no es un tercero. El validador de core exige `firstParty === !isThirdPartyPrivacyHost(sitio, dominio)`. El reconocimiento de rastreadores por catálogo no cambia: un host reconocido de otro dominio sigue siendo tercero. Los informes publicados antiguos se leen igual (el parser de evidencias publicadas solo exige un booleano).
