# Seguimiento sin cookies por identificador único transmitido (V2)

Estado: **en preparación**. Entrega en tres piezas. Pendientes: **C2** (medición en el navegador) y **C3** (regla, hallazgos y copy). Solo C1 está especificada para implementación y se describe abajo.

Relacionada: [`public-audit-v2-tracker-identifier-after-reject.md`](public-audit-v2-tracker-identifier-after-reject.md) (parámetros identificadores por URL), [`public-audit-v2-browser-observation.md`](public-audit-v2-browser-observation.md) (observación del navegador), [`legal-evidence-and-sanctions.md`](../legal-evidence-and-sanctions.md) (acreditación de incumplimientos).

## Alcance

Nueva regla V2 «seguimiento sin cookies por identificador único transmitido». Acredita el incumplimiento de LSSI 22.2 (mismo bloque legal que las reglas A y B) cuando una petición **completada** a un proveedor del catálogo curado lleva un parámetro identificador cuyo valor cumple la prueba «repetido» o la prueba «almacenado».

No cubre cookies ni almacenamiento como hallazgo propio (eso son las reglas A y B), ni el `hasIdentifierParam` booleano (su comportamiento no cambia).

## Requisitos de la regla

- Se evalúa en dos fases separadas: **antes de elegir** y **tras rechazar**. Cada fase tiene sus propios hallazgos.
- Peticiones candidatas: `outcome === "completed"`, proveedor del catálogo curado (`origin: "curated"`, `providerId` no nulo), con las mismas exclusiones que A y B: `google-tag-manager` y `matomo-cloud` (lista `PUBLIC_AUDIT_TRACKER_STORAGE_EXEMPTION_CANDIDATE_PROVIDERS_V1`).
- Una petición cualifica si su URL contiene al menos un parámetro cuyo nombre (en minúsculas) pertenece a `COUNTING_IDENTIFIER_PARAM_NAMES` y cuyo valor (tras quitar espacios) tiene al menos 8 caracteres, y se cumple una de estas dos pruebas:
  - **(a) Prueba «repetido».** La misma huella aparece en dos cargas consecutivas dentro del mismo contexto y **no** aparece en un contexto limpio.
  - **(b) Prueba «almacenado».** La huella coincide con la de un valor almacenado (`localStorage`, `sessionStorage` o cookies) leído antes de la petición.
- Se publica cuál de las dos pruebas acredita el hallazgo. Si cumplen ambas, se publican ambas.
- Un valor de longitud menor de 8 caracteres no cuenta como identificador (evita falsos positivos como `?cid=1`). La constante es `MIN_IDENTIFIER_VALUE_LENGTH = 8`.

### Definiciones

- **Contexto limpio:** un contexto de navegador nuevo, sin cookies ni almacenamiento previos.
- **Mismo contexto:** dos cargas consecutivas en el contexto de la observación.

## Límites de privacidad

- Los valores de los parámetros y de los valores almacenados **nunca** se guardan, publican ni aparecen en logs, errores o serializaciones.
- Solo se comparan **huellas**: HMAC-SHA256 con una sal aleatoria de 32 bytes, distinta en cada análisis, generada con `crypto.randomBytes(32)`, en memoria y descartada al terminar el análisis.
- La sal y los valores no salen del módulo que los genera: no hay getters de la sal, `toJSON` ni `toString` que los expongan.
- Solo se publica el resultado categórico (`measured`, la prueba acreditada, el proveedor y el parámetro-grupo), nunca huellas ni nombres ni valores.

## Medición y presupuesto (C2)

- La medición requiere una segunda carga en el mismo contexto y una carga en un contexto limpio.
- Añade como máximo **30 s por análisis**. Si no cabe en ese presupuesto, el estado es `not_measured_budget` y **no hay hallazgo**.
- Va tras el flag `DS_PUBLIC_AUDIT_V2_BROWSER_COOKIELESS_ENABLED`, **apagado por defecto**. Con el flag apagado, el estado es `not_measured_disabled` y no hay hallazgo.
- Si la medición falla por cualquier otra causa, el estado es `not_measured_failed` y no hay hallazgo.
- Solo `measured` puede producir hallazgos.

| Estado | Significado | Hallazgo |
| --- | --- | --- |
| `measured` | La medición se completó dentro del presupuesto | Sí, si se cumple una prueba |
| `not_measured_budget` | No cabe en 30 s | No |
| `not_measured_disabled` | Flag apagado | No |
| `not_measured_failed` | Fallo de la medición | No |

## Regla de hallazgos y copy (C3)

Pendiente. Se definirá en C3, con el texto público revisado por el abogado antes de activar el flag. Incluirá: un hallazgo por fase y proveedor, precepto LSSI 22.2, organismo competente y prueba acreditada. No se activa el flag hasta esa revisión.

## Pieza C1: módulo de huellas (esta entrega)

Alcance exacto: solo funciones puras y el generador de huellas. No se conecta al navegador, a las reglas, al informe ni a flags. No cambia `hasIdentifierParam`.

Módulo: `apps/desarrollo-seguro/worker/src/public-audit-v2-identifier-fingerprints.ts`.

### Contrato

- `createIdentifierFingerprinter()`: devuelve un objeto con `fingerprint(value: string): string`, que es el hex de `HMAC-SHA256(sal, value.trim())`. La sal se genera una vez por llamada. Dentro de un mismo fingerprinter la huella es determinista; entre fingerprinters distintos cambia.
- `extractIdentifierFingerprints(urlInput, fingerprinter)`: devuelve `{ paramGroup, fingerprint }[]` para cada parámetro cuyo nombre (en minúsculas) esté en `COUNTING_IDENTIFIER_PARAM_NAMES` y cuyo valor tenga al menos 8 caracteres tras `trim`. `paramGroup` es `"click" | "user_or_client" | "session"`. No devuelve nombres ni valores. Una URL inválida provoca el error de `new URL`, sin capturarlo.
- `hasRepeatedIdentifierAbsentFromCleanContext(firstLoad, secondLoad, cleanContext)`: `true` si existe una huella presente en `firstLoad` y en `secondLoad` y ausente de `cleanContext`. Los argumentos son arrays de huellas (strings).
- `fingerprintStoredValues(values, fingerprinter)`: huellas de valores almacenados, aplicando el mismo mínimo de 8 caracteres.
- `hasStoredValueMatch(requestFingerprints, storedFingerprints)`: `true` si alguna huella de petición coincide con una almacenada.

Los grupos de nombres se exponen desde `public-audit-v2-identifier-param-names.ts` mediante `identifierParamGroup(name)` sin cambiar los exports existentes.

### Criterios de aceptación de C1

- Determinismo dentro de un fingerprinter; huellas distintas entre fingerprinters con el mismo valor.
- Ni el valor ni la sal aparecen en `JSON.stringify`, `String()` ni en la inspección del objeto.
- Extracción: grupos correctos, valores vacíos y de solo espacios descartados, mayúsculas en el nombre reconocidas, valores de menos de 8 caracteres descartados, URL sin parámetros devuelve `[]`, nombres ambiguos (`id`, `vid`, `cd`) no extraídos.
- Comparador «repetido»: sí cuando la huella se repite entre cargas y no está en el contexto limpio; no cuando está en el limpio, no se repite o los conjuntos están vacíos.
- Comparador «almacenado»: sí cuando coincide; no cuando no coincide o los conjuntos están vacíos.
- `tsc --noEmit`, `eslint --max-warnings=0` y `vitest run` del worker pasan.
