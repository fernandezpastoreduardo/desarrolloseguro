# Seguimiento sin cookies por identificador único transmitido (V2)

Estado: **en preparación**. Entrega en tres piezas. C1 (huellas) está implementada. **C2a** (medición antes de elegir, tras bandera) está implementada y se describe abajo. Pendientes: **C2b** (recarga, contexto limpio, prueba «repetido» y presupuesto de 30 s) y **C3** (regla, hallazgos y copy).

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

## Pieza C2a: medición antes de elegir (implementada tras bandera)

Alcance: medir, en la observación previa a la elección, la prueba «almacenado» por proveedor. No incluye la recarga, el contexto limpio ni la prueba «repetido» (C2b), ni hallazgos, ni cambios en el informe (C3).

### Bandera

- `DS_PUBLIC_AUDIT_V2_BROWSER_COOKIELESS_ENABLED`: `true` o `false` estrictos. Apagada por defecto en código y `:-false` en `compose.production.yaml` (no se activa en producción). Cualquier otro valor aborta el arranque con `public_audit_v2_browser_cookieless_flag_invalid`.
- Cableado como la bandera de rechazo: configuración, cliente, procesador, registro, guardia del coordinador (`cookieless_disabled` si la bandera del coordinador está apagada) y ejecutor. La entrada del contrato lleva `cookieless: true` solo cuando se pide; ausente equivale a false.

### Qué mide

- Por cada petición de tercero **completada** (`outcome === "completed"`) cuyo host reconoce el catálogo curado como proveedor de finalidad no necesaria (reutiliza `recognizedNonNecessaryProviderIdForRecognitionV1` de core y `hostRecognition` del anotador; se excluyen GTM y Matomo Cloud), se extraen huellas de sus parámetros identificadores (`extractIdentifierFingerprints`, mismos nombres y mínimo de 8 caracteres).
- Tras la carga y antes de elegir, se leen valores de `localStorage`, `sessionStorage` y cookies del sitio. Límites: solo valores de 8 a 512 caracteres, como máximo 64 en total (prioridad localStorage, sessionStorage, cookies). Los valores que superan 512 caracteres se descartan enteros, nunca se recortan.
- Un proveedor cuenta si alguna de sus peticiones completadas tiene una huella igual a una huella de valor guardado (`hasStoredValueMatch`).
- El generador de huellas se crea una vez por observación y se descarta con ella. Las URLs no se guardan: el tracker avisa con la petición viva y solo se conservan huellas y el proveedor.

### Contrato publicado

Campo opcional `cookielessIdentifier` de la observación. Solo aparece en observaciones `observed` cuando la medición se pidió; si no se pidió, el campo está **ausente** (no se emite `not_measured_disabled`, estado reservado en el contrato).

```
cookielessIdentifier: { status: "measured" | "not_measured_disabled" | "not_measured_failed", providers: [{ providerId, proof: "stored" }] }
```

- `providers` va ordenado por `providerId`, sin duplicados, y solo con `measured`. Máximo 64 entradas. `proof` es siempre `"stored"` en C2a.
- Un fallo de lectura de valores o de huellas da `not_measured_failed` sin proveedores; la observación sigue `observed` y no se oculta el fallo. El diagnóstico interno es `{ type, stage, causeCode }` con códigos cerrados (`stored_values_read_failed`, `fingerprint_failed`), sin valores, URLs ni nombres de parámetro.
- El validador exige el campo en toda observación `observed` con la medición pedida (`observation_cookieless_missing`) y lo rechaza si no se pidió (`observation_cookieless_unexpected`).

### Qué no hace C2a

- No genera hallazgos ni cambia el informe público: el worker descarta el campo al anotar.
- No mide la prueba «repetido» ni recarga la página (C2b).
- No publica valores, huellas, sal, nombres de parámetro ni URLs. Solo el estado y el identificador de proveedor.

### Criterios de aceptación de C2a

- Unitarios: extracción de peticiones catalogadas frente a no catalogadas, GTM y Matomo excluidos, peticiones no completadas ignoradas, coincidencia sí/no, valores cortos ignorados en ambos lados, límites de 512 caracteres y 64 valores, fallo de lectura y de huellas con diagnóstico sin datos, serialización sin valores, bandera apagada sin campo.
- Chromium real: un valor de ≥ 8 caracteres guardado en `localStorage` y enviado como `uid` a un host catalogado produce `providers: [{ providerId, proof: "stored" }]`; un valor enviado distinto no produce proveedores; ni el resultado serializado ni los diagnósticos contienen el valor.
- Contrato: validador, entrada canónica (`cookieless` solo si es true) y expectativa de salida; coordinador con `cookieless_disabled`; test de política de Compose con `:-false` en coordinador y worker.

## Medición y presupuesto (C2b, pendiente)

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

## Pieza C1: módulo de huellas (implementada)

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
