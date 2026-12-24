# Procedimiento Didomi con dominios personalizados y clasificación de `didomi_dcs` (v1)

Estado: especificación previa a implementación (norma 6 de `AGENTS.md`). Tarea T3 de la noche 2026-12-23.
Fuentes que gobiernan esta especificación:

- Dictamen 20 (2026-12-23) y la clasificación de `didomi_token` en él.
- Literal interno aprobado para `didomi_dcs` (tarea T3): «`didomi_dcs` se clasifica como almacenamiento técnico de gestión del consentimiento cuando su contenido y uso observado se limitan a conservar y aplicar las decisiones del usuario.»
- Catálogo de conocimiento: `apps/desarrollo-seguro/worker/src/privacy-knowledge-catalog.ts` (proveedor `didomi`, host `didomi.io`).
- Especificación de señales CMP: [`public-audit-v2-cmp-signals-and-representativeness.md`](public-audit-v2-cmp-signals-and-representativeness.md) (sección A, lectura de señales; no se reabre aquí).

Alcance de esta v1: lógica pura, contratos y captura en la fase inicial del observador de navegador (sección 8). No instala dependencias ni llama a servicios externos. Las pruebas de navegador usan solo fixtures en loopback.

## 1. Detección de Didomi: dos señales concordantes

- Didomi se considera **detectado** solo si hay al menos **dos tipos distintos** de señal observada en la misma sesión limpia. Tipos válidos:
  1. `sdk_global`: presencia de la API global del SDK (`Didomi`, `didomiConfig`).
  2. `sdk_event`: evento o callback del SDK (p. ej. `didomiOnReady`) disparado.
  3. `config_object`: objeto de configuración del CMP leído en la página.
  4. `cookie_created_after_init`: cookie de Didomi creada **después** de la inicialización del SDK (no antes).
- Una sola señal, aunque se repita varias veces, produce **`indeterminate`** (indeterminada). Nunca se trata como detección.
- Sin ninguna señal: **`not_detected`**.
- Las señales de cookie observadas antes de la inicialización no cuentan.
- Los nombres de cookie válidos para la señal de cookie son los del catálogo (`didomi_token`, `didomi_dcs`, `euconsent-v2`), con coincidencia exacta. Una cookie sin nombre o con nombre ajeno no cuenta.
- Todas las señales deben proceder de la misma sesión limpia (`sessionId`). Si la observación mezcla sesiones, el resultado es `indeterminate` con motivo `mixed_sessions` y sin tipos de señal.

Resultado: `detected` | `indeterminate` | `not_detected`.

## 2. Dominio propio del SDK

- Se clasifica el host desde el que se sirve o al que apunta el SDK (`sdk_host`) frente al host de la página (`page_host`):
  - `didomi_host`: el host pertenece a Didomi (`didomi.io` o subdominio). No es dominio propio.
  - `first_party_custom_domain`: el host no es de Didomi y es el host de la página o un subdominio suyo. La base registrable se aproxima por las dos últimas etiquetas, salvo bajo un ccTLD de dos letras con segunda etiqueta habitual (`co`, `com`, `org`, `net`, `gov`, `edu`, `ac`, `gob`, `nom`, `or`, `ne`, `go`), en cuyo caso son las tres últimas (`empresa.co.uk`). Es una lista mínima, no un PSL completo. Si el host de la página es en sí un sufijo de dos etiquetas (`co.uk`), no hay base y todo host ajeno es `other`.
  - `other`: cualquier otro host de tercero.
  - `unknown`: falta el host del SDK o de la página. Nunca se interpreta como uno de los anteriores.
- Un dominio propio **no** basta por sí mismo para detectar Didomi; solo puede contar como señal de configuración si se combina con otra señal de la sección 1.

## 3. Evidencia conservada

Para cada procedimiento se conserva, y solo en evidencia interna (nunca en el informe publicado):

- `url` del recurso del SDK o de la petición de configuración;
- `initiator` (origen de la petición);
- `responseStatus` (código HTTP);
- `configPresent` (booleano; el contenido de la configuración no se guarda);
- `capturedAt` (fecha ISO 8601 con fecha, hora y desfase explícito: `Z` o `±hh:mm`; otros formatos que acepta `Date.parse`, como «23 Dec 2026», se rechazan con `invalid_captured_at`).

Si falta cualquiera de estos campos, el registro se rechaza con un código explícito (`missing_field:<nombre>`). No se usan valores por defecto (norma 23).

## 4. `didomi_dcs`: exención técnica condicionada

`didomi_dcs` se clasifica con uno de estos resultados:

- `technical_consent_management`: **exenta** solo si se cumplen **todas** las condiciones:
  - contenido limitado a estado o preferencias de consentimiento (`contentLimitedToConsentState === true`);
  - usada solo por el CMP (`usedOnlyByCmp === true`);
  - sin finalidad publicitaria, analítica ni de seguimiento (`advertisingAnalyticsOrTracking === false`);
  - sin compartir con terceros (`sharedWithThirdParties === false`);
  - sin correlación de usuarios entre sitios (`correlatesUsersAcrossSites === false`).
- `not_automatically_exempt`: **no** exenta automáticamente si alguna condición está en su valor de descalificación: `contentLimitedToConsentState === false`, `usedOnlyByCmp === false`, `advertisingAnalyticsOrTracking === true`, `sharedWithThirdParties === true` o `correlatesUsersAcrossSites === true`. En particular, la correlación entre sitios hace que deje de ser exenta automática.
- `undetermined`: falta evidencia para cualquiera de las condiciones (valor `undefined`) y ninguna descalifica. Se trata como evidencia pendiente, no como exención.

Literal interno: «`didomi_dcs` se clasifica como almacenamiento técnico de gestión del consentimiento cuando su contenido y uso observado se limitan a conservar y aplicar las decisiones del usuario.»

Nombre exacto: solo `didomi_dcs`. Variantes como `didomi_dcs2`, `Didomi_DCS` o `didomi_dcsx` no se clasifican con esta regla.

## 5. Criterios de aceptación

- CA1. Una señal aislada produce `indeterminate`; dos tipos distintos producen `detected`; ninguna señal produce `not_detected`.
- CA2. Una cookie anterior a la inicialización del SDK no cuenta como señal.
- CA3. Un host de Didomi no es dominio propio; un subdominio de la página sí; un host de tercero es `other`; host ausente es `unknown`.
- CA4. Un registro de evidencia sin algún campo obligatorio se rechaza con su código; no se rellena.
- CA5. `didomi_dcs` solo es `technical_consent_management` con todas las condiciones de la sección 4.
- CA6. Cualquier correlación entre sitios hace `not_automatically_exempt`.
- CA7. `didomi_dcs` con evidencia incompleta es `undetermined`, nunca exenta.
- CA8. Nombres de cookie cercanos (`didomi_dcs2`, `Didomi_DCS`) no se clasifican.
- CA9. Ninguna dependencia nueva; módulos puros con pruebas unitarias y de recorrido sobre la combinación de las funciones.

## 6. Pruebas

- Unitarias por módulo: detección (positivo, negativo, indeterminado, cookie previa a init), origen del SDK (los cuatro resultados), evidencia (campo faltante), `didomi_dcs` (exenta, descalificada por cada condición, indeterminada, nombres cercanos).
- Recorrido integrado: un procedimiento completo con fixtures (SDK en dominio propio y cookie tras init) que produce `detected`, host de dominio propio y evidencia completa.

## 7. Pendiente (no bloquea esta v1)

- Verificar en la documentación de Didomi los hosts del SDK en dominio propio antes de captura real (la lista actual solo contiene `didomi.io`, del catálogo).
- Pregunta L6 del dictamen 20 sobre el tratamiento de `didomi_dcs`: esta v1 aplica la regla interna aprobada; si el abogado la cambia, prevalece su criterio (norma 32).
- La definición operativa de `sdk_event` (cola `didomiOnReady` vacía con SDK presente) es provisional y debe contrastarse con el SDK real de Didomi.
- `didomi_dcs` en navegador se clasifica siempre como `undetermined` cuando aparece: el navegador no observa finalidad ni uso, y no se infiere.

## 8. Captura en navegador (fase inicial)

- Alcance: solo la fase `initial` del observador (`privacy-browser-observer.ts`). Resultado en `initial.didomi` (campo opcional de `PrivacyBrowserFlowObservation`), validado por forma exacta en `privacy-browser-contract.ts`. No se usa en el informe publicado.
- Indicio: hay indicio de Didomi si existe `window.Didomi` o `didomiConfig` (objeto) en la línea base o tras la espera, o si se ha registrado al menos una petición candidata. Sin indicio, `captureDidomiProcedure` devuelve `null`, el observador no añade `initial.didomi` y la salida es la misma que sin captura. Una cookie del catálogo sin SDK ni petición candidata no crea bloque `didomi`.
- Espera: solo si hay indicio. Entonces se sondea hasta 3 s (12 × 250 ms) a la espera de `window.Didomi`. Sin indicio no hay espera.
- Lecturas de página: presencia de `window.Didomi`, `window.didomiConfig` (objeto) y cola `didomiOnReady` vacía. Sin valores de configuración.
- Línea base: nombres de cookie y lectura de la página tras la carga (`domcontentloaded`).
- Cookie tras init: nombre nuevo del catálogo respecto a la línea base, solo si el SDK no estaba inicializado en la línea base. Sin valores de cookie.
- Peticiones: respuestas de `didomi.io` (y subdominios) o de un dominio propio con `didomi` en la ruta. Se guardan `url` e `initiator` **saneados**: solo origen + ruta, sin query, fragmento ni credenciales (`sanitizeUrlForEvidence`, `privacy-didomi-browser-probe.ts`). Además se guardan estado HTTP, fecha ISO 8601 y `configPresent` (de la lectura de página). Máximo 50 respuestas.
- Detección y evidencia: se alimentan `detectDidomi` (sesión `initial`), `classifyDidomiSdkOrigin` (host de la primera petición candidata) y `buildDidomiEvidenceRecord`. Si la captura falla, `captureStatus` es `failed` y el resto queda a `null`: no equivale a «no detectado». Un fallo se publica en `initial.didomi` aunque no haya indicio, porque es diagnóstico de error y no afirma nada sobre Didomi.
- Limitación: el filtro de egreso del observador puede bloquear peticiones a terceros, en cuyo caso no se registran y la evidencia es incompleta.

Limitaciones conocidas de la v1 (documentadas, sin corregir en esta versión):
- `sdk_event` es heurístico: se deriva de la misma condición que `sdk_global` (`window.Didomi` definido y cola `didomiOnReady` vacía). Con solo `window.Didomi` las dos señales salen juntas; no son concordancia independiente.
- `sessionId` es constante (`"initial"`) en la captura real, así que la regla `mixed_sessions` no se activa en producción; la lógica pura sí está probada.
- `euconsent-v2` es una cookie TCF de IAB usada por muchos CMP: el nombre no basta para atribuirla a Didomi.
- `didomi_dcs` en navegador se marca siempre como `undetermined` cuando aparece (no hay evidencia de finalidad ni de uso): es un marcador, no una clasificación.
- Coste: en una observación con indicio sin SDK visible, la espera añade hasta 3 s; sin indicio, no hay espera.

Criterios de aceptación (sección 8):
- CA10. Con SDK en dominio propio y cookie del catálogo creada tras init, `detected`, `first_party_custom_domain` y evidencia completa (Chromium real, fixture en loopback).
- CA11. Sin Didomi, la captura devuelve `null` sin esperar, y el observador no añade `initial.didomi`.
- CA12. Cookie de nombre cercano no produce señal de cookie.
- CA13. `url` e `initiator` del registro no contienen query, fragmento ni credenciales (prueba unitaria de `sanitizeUrlForEvidence` y prueba con Chromium real).
- CA14. El contrato `parsePrivacyBrowserObservation` acepta solo la forma exacta de `initial.didomi` y rechaza URL con query o fragmento, claves extra y valores fuera de catálogo.
- CA15. Recorrido con el observador (`observePrivacyBehavior`): sin indicio la salida no contiene `didomi`; con captura, `initial.didomi` llega intacto y pasa el contrato.
