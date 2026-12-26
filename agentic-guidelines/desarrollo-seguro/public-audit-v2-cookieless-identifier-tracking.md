# Seguimiento sin cookies por identificador único transmitido (V2)

Estado: **implementado y activo en producción desde el 2026-12-18** (`DS_PUBLIC_AUDIT_V2_BROWSER_COOKIELESS_ENABLED` con `:-true` en `compose.production.yaml`, decisión explícita del desarrollador). La finalidad no exenta (`identifier-purpose-rules-v2`, semilla de Google Analytics) está implementada; ver su sección. Implementado: C1 (huellas), **C2a** (medición «almacenado»), **C2b** (prueba «repetido», recarga, contexto limpio y presupuesto de 30 s), **C3b-1** (evidencia medida en el informe publicado, sin hallazgos), **C3b-2** (hallazgo CANDIDATO antes de elegir, solo prueba «repetido»), el **hallazgo ACREDITADO antes de elegir** (pruebas «almacenado» y «ambas», sección «Acreditado antes de elegir»), la **prueba «almacenado» con criterio temporal** (instantánea previa a la recarga, sustituye la comparación con la primera carga), la **variante tras rechazar** (prueba «almacenado» tras el rechazo verificado y hallazgo ACREDITADO `tracking_identifier_after_reject`, sección «Variante tras rechazar») y los **cupos auxiliares por etapa**, con tope agregado (sección «Presupuesto de las pruebas auxiliares»). Pendiente: la lista de la sección «Pendiente tras el hallazgo acreditado».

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

- `DS_PUBLIC_AUDIT_V2_BROWSER_COOKIELESS_ENABLED`: `true` o `false` estrictos. `false` por defecto en código (mismo patrón que los demás flags V2) y `:-true` en `compose.production.yaml` desde el 2026-12-18 (abierta en producción por decisión del desarrollador). Apagado en caliente: fijar `false` en el entorno del servidor y recrear coordinador y worker. Cualquier otro valor aborta el arranque con `public_audit_v2_browser_cookieless_flag_invalid`.
- Cableado como la bandera de rechazo: configuración, cliente, procesador, registro, guardia del coordinador (`cookieless_disabled` si la bandera del coordinador está apagada) y ejecutor. La entrada del contrato lleva `cookieless: true` solo cuando se pide; ausente equivale a false.

### Qué mide

- Por cada petición de tercero **completada** (`outcome === "completed"`) cuyo host reconoce el catálogo curado como proveedor de finalidad no necesaria (reutiliza `recognizedNonNecessaryProviderIdForRecognitionV1` de core y `hostRecognition` del anotador; se excluyen GTM y Matomo Cloud), se extraen huellas de sus parámetros identificadores (`extractIdentifierFingerprints`, mismos nombres y mínimo de 8 caracteres).
- **Superado por la sección «Prueba almacenada: criterio temporal»:** la lectura ya no se hace tras la primera carga sino **antes de la recarga**, y la comparación ya no se hace contra la primera carga. Límites de la lectura (vigentes): solo valores de 8 a 512 caracteres, como máximo 64 en total (prioridad localStorage, sessionStorage, cookies). Los valores que superan 512 caracteres se descartan enteros, nunca se recortan.
- El generador de huellas se crea una vez por observación y se descarta con ella. Las URLs no se guardan: el tracker avisa con la petición viva y solo se conservan huellas y el proveedor.

### Contrato publicado

Campo opcional `cookielessIdentifier` de la observación. Solo aparece en observaciones `observed` cuando la medición se pidió; si no se pidió, el campo está **ausente** (no se emite `not_measured_disabled`, estado reservado en el contrato). Desde C2b el contrato es el de la sección de C2b.

```
cookielessIdentifier: { status: "measured" | "not_measured_disabled" | "not_measured_budget" | "not_measured_failed", completedProofs: ("stored" | "repeated")[], providers: [{ providerId, proof: "stored" | "repeated" | "both" }] }
```

- `providers` va ordenado por `providerId`, sin duplicados. Máximo 64 entradas. La semántica completa de estado y prueba está en la pieza C2b. En C2a, `proof` es `"stored"`.
- Un fallo de lectura de valores o de huellas da `not_measured_failed` sin proveedores; la observación sigue `observed` y no se oculta el fallo. El diagnóstico interno es `{ type, stage, causeCode }` con códigos cerrados (`stored_values_read_failed`, `fingerprint_failed`), sin valores, URLs ni nombres de parámetro.
- El validador exige el campo en toda observación `observed` con la medición pedida (`observation_cookieless_missing`) y lo rechaza si no se pidió (`observation_cookieless_unexpected`).

### Qué no hace C2a

- No genera hallazgos ni cambia el informe público: el worker descarta el campo al anotar.
- No mide la prueba «repetido» ni recarga la página (C2b).
- No publica valores, huellas, sal, nombres de parámetro ni URLs. Solo el estado y el identificador de proveedor.

### Criterios de aceptación de C2a

- Unitarios: extracción de peticiones catalogadas frente a no catalogadas, GTM y Matomo excluidos, peticiones no completadas ignoradas, coincidencia sí/no, valores cortos ignorados en ambos lados, límites de 512 caracteres y 64 valores, fallo de lectura y de huellas con diagnóstico sin datos, serialización sin valores, bandera apagada sin campo.
- Chromium real: un valor de ≥ 8 caracteres guardado en `localStorage` y enviado como `uid` a un host catalogado produce `providers: [{ providerId, proof: "stored" }]`; un valor enviado distinto no produce proveedores; ni el resultado serializado ni los diagnósticos contienen el valor.
- Contrato: validador, entrada canónica (`cookieless` solo si es true) y expectativa de salida; coordinador con `cookieless_disabled`; test de política de Compose con `:-true` en coordinador y worker.

## Pieza C2b: prueba «repetido», contexto limpio y presupuesto (implementada tras bandera)

Alcance: la prueba «repetido» (recarga en el mismo contexto y carga en un contexto limpio), el criterio de respuesta real (aplicado también a «almacenado») y la semántica de estado. No incluye hallazgos, copy ni cambios en el informe (C3).

### Prueba «repetido»

- Tras la carga y las lecturas actuales, y antes de elegir, la observación:
  0. **Instantánea** de los valores guardados (criterio temporal de «almacenado»; ver su sección), justo antes de la recarga.
  1. **Recarga** la página en el mismo contexto (`page.reload`) y registra las peticiones a proveedores del catálogo de esa carga. Esta misma recarga es la que acredita «almacenado».
  2. Abre un **contexto limpio** nuevo (sin cookies ni almacenamiento) con la misma fábrica de contexto que la observación (misma política de red, SSRF, bloqueos, User-Agent y viewport) y carga la URL final, registrando sus peticiones.
  3. Calcula huellas con el **mismo generador** de la observación (misma sal) para la primera carga, la recarga y el contexto limpio.
- Un proveedor acredita «repetido» si alguna huella de su petición válida aparece en la primera carga **y** en la recarga, y no aparece en **ninguna** petición válida del contexto limpio (`hasRepeatedIdentifierAbsentFromCleanContext`, decidido por proveedor).
- Una carga que no llega a `load` y a reposo dentro de su plazo se considera **incompleta**: la prueba queda `failed`. Ausencia en un contexto limpio incompleto no es evidencia de ausencia.
- El contexto limpio se cierra **siempre** (en `finally`), también en fallo, presupuesto o parada.
- La observación pausa su propio registro de peticiones durante la prueba: la recarga y el contexto limpio no añaden entradas a `thirdPartyRequests`, no cambian `discardedEntries` ni la lista de terceros que usan las reglas A y B.

### Criterio de petición válida (C2b, aplicado también a «almacenado»)

Solo cuenta una petición a un proveedor del catálogo con **respuesta real del servidor**: código 2xx o 3xx y sin la cabecera `non-authoritative-reason: HSTS`. No cuentan:

- Las redirecciones internas de Chromium por HSTS (307 con esa cabecera): son del navegador, no del proveedor.
- Las respuestas 4xx y 5xx.
- Las peticiones fallidas, bloqueadas o pendientes.

Lo que se decide aquí solo afecta a la medición sin cookies. Las listas de terceros de la observación (`thirdPartyRequests`, que usan las reglas A y B) no cambian. El tracker retira las redirecciones internas de HSTS de esa lista (`retractInternalHstsLeg`), así que tampoco cuentan como petición de las reglas A y B.

### Presupuesto

- Toda la prueba «repetido» (recarga y contexto limpio) tiene un tope de **30 s desde su inicio**, con una señal de aborto cooperativa. Al agotarse, la prueba es `budget` y el contexto limpio se cierra.
- La carrera con el presupuesto no espera a que la operación pendiente de Playwright termine: la prueba devuelve `budget` y el cierre de la sesión libera lo que quede.
- Las peticiones y bytes de las cargas auxiliares **no** cuentan para el presupuesto principal de la observación. Cada prueba auxiliar tiene su propio cupo (sección «Presupuesto de las pruebas auxiliares»). Solo el tráfico de la observación principal puede detener la observación con `request_budget_exceeded`.

### Semántica de estado (C2b)

El estado, las pruebas completadas (`completedProofs`) y los proveedores se combinan en `buildCookielessIdentifier` (función pura). `completedProofs` es el conjunto, en orden canónico, de `stored` y `repeated` que se completaron. Es independiente del estado global: permite publicar «almacenado» completada aunque «repetido» no se haya podido medir.

| Estado | Cuándo | `completedProofs` | Proveedores |
| --- | --- | --- | --- |
| `measured` | «almacenado» y «repetido» completadas | `["stored", "repeated"]` | Con `stored`, `repeated` o `both`. |
| `not_measured_budget` | Alguna prueba agotó su presupuesto y ninguna falló | Las completadas: `[]`, `["stored"]` o `["repeated"]` | Los acreditados por las pruebas completadas. |
| `not_measured_failed` | Falló alguna prueba (un fallo real tiene prioridad sobre el presupuesto) | Las completadas | Los acreditados por las pruebas completadas. |
| `not_measured_disabled` | Bandera apagada | `[]` (el campo no se publica) | Ninguno. |

- **Una prueba completada se publica aunque la otra no.** Si «almacenado» se completó (con o sin proveedores) y «repetido» no pudo completarse, el resultado conserva «almacenado» como completada, sus proveedores `stored` siguen acreditando, y «repetido» se publica como no medida. Nunca se descarta lo medido.
- `measured` exige «almacenado» completada. Un estado no medido nunca tiene las dos pruebas completadas.
- Cada proveedor solo lleva una prueba que esté completada: `stored` exige «almacenado», `repeated` exige «repetido» y `both` exige las dos.
- `measured` no implica hallazgo: el campo sigue sin generar hallazgos ni cambiar el informe por sí solo (C3).

### Diagnósticos (códigos cerrados)

Etapas `repeat_reload` y `repeat_clean_context`. Causas: `reload_failed`, `clean_context_failed`, `load_incomplete`, `budget_exceeded`, `probe_aborted`. Nunca valores, URLs, nombres de parámetro ni huellas.

### Criterios de aceptación de C2b

- Unitarios (sin navegador): combinación de `stored`, `repeated` y `both`; exclusiones de GTM y Matomo; presupuesto agotado (la prueba responde sin esperar a la operación pendiente); fallo de recarga (no abre el contexto limpio); fallo de apertura y de carga del contexto limpio; cierre del contexto limpio siempre; carga incompleta como `failed`; parada de la observación como `probe_aborted`; criterio de respuesta real frente a HSTS 307 y 404/500; pausa del tracker.
- Chromium real con páginas y servidores loopback: identificador generado y persistido por el cliente (en `window.name`) que se repite en la recarga y no aparece en el contexto limpio → `repeated`; valor distinto en cada carga → sin proveedor; valor fijo del sitio en el contexto limpio → sin proveedor; valor en `localStorage` y repetido → `both`. Ni el resultado ni los diagnósticos contienen el valor.
- Limitación de verificación: la redirección HSTS interna de Chromium no se pudo reproducir en el laboratorio local (HSTS no se almacena con certificados sin confianza). Su exclusión se verifica con la cabecera `non-authoritative-reason` en pruebas unitarias.
- Validador: exige `completedProofs` en orden canónico y sin repetidos; `measured` exige «almacenado» completada; un estado no medido no puede tener las dos pruebas completadas; cada proveedor exige su prueba completada; rechaza `not_measured_disabled` con pruebas o proveedores.

## Presupuesto de las pruebas auxiliares

Alcance: las cargas auxiliares sin cookies. Son tres etapas: la recarga de «almacenado» y «repetido», el contexto limpio de «repetido» y la recarga de «almacenado» tras rechazar. Corrige dos fallos: (1) un cupo compartido por las etapas de una misma prueba, que en una web real dejaba «repetido» sin medir porque la recarga consumía el cupo; (2) un resultado que descartaba lo ya medido cuando «repetido» no podía completarse.

### Reglas

- **Cupo propio por etapa:** cada carga auxiliar abre su cupo nuevo de **500 peticiones y 24 MiB recibidos** (cabeceras y cuerpo). Son constantes con nombre en `public-audit-v2-cookieless-aux-budget.ts` con el dato medido: una carga real puede hacer unas 225–300 peticiones. El tope absoluto de la observación sigue siendo de 1000 peticiones.
- **Tope agregado de las etapas auxiliares:** la suma de todas las etapas auxiliares de una observación no puede superar **1000 peticiones y 48 MiB recibidos**. Es un límite sobre el conjunto, además de los cupos por etapa.
- **Pausa del tracker:** mientras la observación tiene el tracker en pausa, las peticiones terminadas no suman bytes al contador principal ni a su presupuesto.
- **Aislamiento:** mientras una etapa se ejecuta, sus peticiones cuentan solo en su cupo, y sus bytes no suman al contador de bytes ni al de peticiones de la observación principal. Entre etapas no hay cupo activo: una petición que llegara en ese hueco se bloquea y no cuenta en el principal. Al terminar la prueba, el contador principal es el mismo que antes de empezarla.
- **Degradación:** al agotarse el cupo de una etapa, esa etapa queda `budget` con el diagnóstico `budget_exceeded` de su etapa. Las etapas anteriores ya completadas se conservan (p. ej. «almacenado» completada si el contexto limpio se agota). La observación principal, su carga y sus filas ya medidas se conservan, y la observación no falla.
- **Tope duro de tiempo:** ninguna prueba auxiliar puede terminar después de 100 s desde el inicio de la observación (`COOKIELESS_AUX_HARD_DEADLINE_MS`). El tiempo de cada prueba es el menor entre su tope propio (30 s la de antes de elegir, 15 s la de tras rechazar) y lo que queda hasta ese tope. Si no queda tiempo, la prueba no se ejecuta: no lee el almacenamiento ni recarga la página, y sale en `budget` con `budget_exceeded`.
- **Tras rechazar:** la prueba es una carga más, sin excepciones. Su desbordamiento no altera la lectura posterior al clic ni las peticiones de terceros ya capturadas.
- **Tope agregado (1000 peticiones y 48 MiB sumando todas las etapas, clase `CookielessAuxTotals`):** al superarlo, la etapa en curso sale en `budget` con `budget_exceeded`. Las etapas siguientes nacen agotadas y no se ejecutan: no leen almacenamiento ni recargan la página. Lo ya medido se conserva (p. ej. «almacenado» completada sigue publicada) y el contador principal de la observación no cambia.

**Lectura acotada del almacenamiento (`readWebStorage`, `public-audit-v2-browser-state-readers.ts`):** la lectura de nombres de claves de `localStorage` y `sessionStorage` ya no usa `Object.keys` sin límite. La función que viaja a la página lee la longitud una vez por almacenamiento y enumera como máximo `MAX_STORAGE_KEYS + 1` claves con `key(i)`. El uno extra basta para que el llamador detecte el desbordamiento. Se mantiene la semántica: al superar `MAX_STORAGE_KEYS` entradas en total (sumando los frames y las bases de datos IndexedDB) se lanza `request_budget_exceeded`; con pocas claves el resultado no cambia. Un almacenamiento con longitud no válida se trata como no legible y su frame se descarta y se cuenta como descartado. La constante se pasa como argumento a la función de página, nunca se importa dentro de ella.

### Criterios de aceptación

- Módulo (`public-audit-v2-cookieless-aux-budget.spec.ts`): el cupo admite exactamente 500 peticiones y bloquea la 501; los bytes que superan 24 MiB agotan el cupo; el cupo agotado aborta su señal y rechaza las peticiones siguientes; el tope duro devuelve 0 pasados los 100 s y recorta la prueba a lo que queda; cada etapa abre un cupo nuevo, una etapa agotada no consume la siguiente y entre etapas las peticiones se bloquean.
- Puerta de peticiones (mismo archivo): las peticiones auxiliares cuentan en el cupo y no en el contador principal; el desbordamiento auxiliar bloquea la petición pero no marca el presupuesto principal como superado; tras la prueba la puerta principal sigue admitiendo peticiones.
- Pruebas auxiliares sin navegador (`public-audit-v2-cookieless-repeat.spec.ts`, `public-audit-v2-cookieless-after-reject.spec.ts`): desbordamiento de bytes durante la recarga → `budget` con `repeat_reload`; desbordamiento durante el contexto limpio → «almacenado» `completed` se conserva y «repetido» es `budget` con `repeat_clean_context`; 60 + 60 bytes en dos etapas con cupo de 100 por etapa → ambas completan (cada etapa tiene su cupo); sin tiempo, la prueba no lee, no recarga y no abre contexto; la prueba tras rechazar desbordada → `not_measured_budget` con `after_reject_reload`.
- Observación sin navegador (`public-audit-v2-browser-observation.spec.ts`): desbordamiento de peticiones durante la recarga → `observed`, `not_measured_budget`, la petición del tracker principal se conserva y no hay descartes; desbordamiento durante la prueba tras rechazar → la observación sigue `observed`, la prueba queda `not_measured_budget`, y una petición posterior de la página principal sigue admitida; con el tope duro superado, no hay recarga y la medición sale en `budget`.
- Chromium real (`public-audit-v2-browser-observation.chromium.integration.spec.ts`): (a) una recarga que emite más peticiones que el cupo por etapa (520 > 500) deja «almacenado» y «repetido» sin medir (`not_measured_budget`, `completedProofs: []`), conserva la petición del tracker de la carga principal con respuesta 200 y no añade descartes; (b) 300 peticiones en la recarga y 300 en el contexto limpio (600 entre las dos) se completan ambas: `measured`, `completedProofs: ["stored", "repeated"]`, sin diagnósticos. Esto verifica el cupo por etapa en el navegador real.
- Tracker (`public-audit-v2-browser-request-tracker`): los bytes de una petición terminada con el tracker en pausa no suman al contador principal ni a su presupuesto; los de una carga auxiliar sí suman al cupo de esa carga.

## Prueba almacenada: criterio temporal (corrección tras el dictamen de 2026-12-18)

Sustituye la comparación de «almacenado» contra la primera carga (C2a). Un valor leído después de la primera carga y comparado con sus peticiones no demuestra que existiera **antes** de que empezara la petición: podría haberlo escrito la propia respuesta o el script tras esa petición. Esta prueba exige la prueba temporal.

### Mecánica

- Un único recorrido con la prueba «repetido» (C2b): la observación lee el almacenamiento **justo antes** de iniciar la recarga (instantánea) y después recarga. No hay una segunda recarga: «almacenado» y «repetido» comparten la misma recarga y el mismo presupuesto de 30 s.
- La instantánea usa la misma lectura que antes (`readStoredIdentifierValues`: localStorage, sessionStorage y cookies; límites de 8 a 512 caracteres y 64 valores) y se convierte en huellas HMAC con la sal de la observación. Nunca guarda ni publica valores.
- Un proveedor es **«almacenado»** solo si una petición **válida** de la recarga (criterio de respuesta real de C2b) lleva una huella presente en la instantánea. Así queda demostrado que el valor existía antes de que empezara esa petición.
- Las huellas de «almacenado» son las de la recarga que coinciden. La correlación `both` sigue exigiendo la **misma** huella en «almacenado» y en «repetido» (sin cambios).
- Un valor que la propia recarga escribe y envía no cuenta: no estaba en la instantánea.

### Estados

| Caso | Resultado de «almacenado» |
| --- | --- |
| Instantánea leída y recarga completada | `completed`, con los proveedores que cumplen el criterio. |
| La lectura previa falla | `failed`. Diagnóstico `stage: stored_values`, `causeCode: stored_values_read_failed`. La recarga **sigue** para «repetido», que es independiente. |
| La recarga falla o su carga queda incompleta | `failed`. |
| El presupuesto de 30 s se agota antes de completar la recarga | `budget`. Diagnóstico con la etapa en curso. |
| Parada de la observación | `failed` (`probe_aborted`), como «repetido». |

- Un fallo real tiene prioridad sobre el presupuesto. Una prueba completada se conserva aunque la otra no se complete: si la recarga se completó y «repetido» falla en el contexto limpio, «almacenado» sigue `completed`.
- Nunca se publica «sin hallazgo» cuando la recarga no se ejecutó: el estado es `budget` o `failed`.
- La forma de salida no cambia (`StoredProofOutcome`, con `budget` añadido): las reglas aguas abajo (`both` por huella, candidato antes de elegir) siguen igual.

### Límites de la prueba

- Demuestra que el valor estaba en el almacenamiento antes de la petición de la **recarga**. No acredita quién lo escribió ni por qué mecanismo: esa parte corresponde al acreditado (mecanismo de acceso al terminal, pendiente).
- Sigue sin ser un hallazgo: el candidato y el acreditado se rigen por las secciones de C3b-2 y de pendientes.

### Criterios de aceptación

- Módulo (sin navegador, `public-audit-v2-cookieless-repeat.spec.ts`): un valor en la instantánea y enviado por la recarga → `stored`; un valor que la recarga escribe y envía → no `stored`; un valor en la instantánea que la recarga no envía → no `stored`; la lectura ocurre antes de la recarga (orden); fallo de lectura → `failed` con `stored_values_read_failed` y «repetido» sigue; criterio de respuesta real (HSTS 307) aplicado a la recarga; recarga fallida → `failed`; instantánea que no llega a resolverse → `budget` con `budget_exceeded` en `stored_values`; un contexto limpio fallido no anula «almacenado» completado.
- Módulo (`public-audit-v2-cookieless-measurement.spec.ts`): fallo de huellas en la primera carga → ambas pruebas `failed`, sin tocar la página, sin valores en diagnósticos.
- Resultado combinado (`public-audit-v2-cookieless-result.spec.ts`): «almacenado» en `budget` con «repetido» completada → `not_measured_budget`, `completedProofs: ["repeated"]` y sus proveedores `repeated`. «Almacenado» completada con «repetido» en `budget` → `not_measured_budget`, `completedProofs: ["stored"]`, con sus proveedores `stored` aunque no haya ninguno (lo medido no se descarta).
- Chromium real (`public-audit-v2-browser-observation.chromium.integration.spec.ts`): valor guardado antes de la recarga y enviado en ella → `stored`; un valor que solo la recarga escribe y envía → `measured` sin proveedores; ni el resultado ni los diagnósticos contienen el valor. Este último caso es un guardia de contrato: no distingue por sí solo del código anterior, que tampoco acreditaba esa carga.

## Pieza C3b-1: evidencia medida publicada antes de elegir (implementada tras bandera)

Alcance: llevar el resultado categórico de la medición sin cookies (`cookielessIdentifier`, C2a/C2b) hasta la evidencia pública del informe V2, **solo** en la fase `before_consent` (checkpoint `initial`). No incluye regla, hallazgos, códigos de hallazgo ni texto legal (C3b-2 / C3), ni la fase tras rechazar.

### Forma de la evidencia medida

Dos filas nuevas en `evidence` del informe publicado (`parsePublicAuditPublishedEvidenceV1`):

- `identifier_measurement`: una por fase, con el estado de la medición. Campos: `evidenceRef`, `type`, `phase`, `observedAt`, `status` (`measured` | `not_measured_budget` | `not_measured_failed`) y `completedProofs` (subconjunto en orden canónico de `stored` y `repeated`). Sirve para distinguir «medido sin hallazgo» (`measured` sin filas de proveedor) de «no medido», y para mostrar «almacenado» completada aunque «repetido» no se haya medido.
- `identifier_transmission`: una por proveedor acreditado. Campos: `evidenceRef`, `type`, `phase`, `observedAt`, `providerId` (identificador del catálogo, `^[a-z0-9-]{1,64}$`) y `proof` (`stored` | `repeated` | `both`). Una prueba solo acredita si está en `completedProofs` de su medición.

Solo datos categóricos. Nunca aparecen valores, huellas, sal, nombres de parámetro, URLs, nombres de cookie ni de clave de almacenamiento.

#### Compatibilidad de lectura (informes del 2026-12-19)

Los informes V2 publicados con el flag abierto el 2026-12-19 tienen filas `identifier_measurement` **sin** `completedProofs`. Por eso:

- Al **leer** (parser publicado, usado también al servir un informe guardado y en la validación del worker y de persistencia), `completedProofs` es **opcional**: nunca se exige.
- Si falta, se deriva con la misma regla que el transmisor para payloads antiguos (`legacyCompletedProofs`, `public-audit-identifier-transmission-v1.ts`) y con los proveedores de su misma fase: `measured` ⇒ `["stored", "repeated"]`; un estado no medido ⇒ solo las pruebas que acreditan sus proveedores (sin proveedores, `[]`). Si la derivación produce las dos pruebas en un estado no medido, la fila se rechaza por incoherencia.
- Si está presente, se valida igual que siempre: conjunto sin repetidos, `measured` exige «almacenado», un estado no medido no puede tener las dos pruebas. Una fila con `completedProofs` incoherente sigue rechazándose.
- El productor no cambia: los informes nuevos publican `completedProofs` siempre.
- Cada `identifier_transmission` sigue exigiendo que su prueba esté completada, también cuando la medición es antigua (la prueba se deriva antes de esa comprobación).

### Reglas

- Coherencia estado-prueba y pruebas completadas (la misma regla que C2b): `measured` exige `stored` en `completedProofs`; un estado no medido no tiene las dos; cada proveedor exige su prueba completada (`stored` → `stored`; `repeated` → `repeated`; `both` → las dos).
- `providers` por fase: `providerId` único y sin duplicados; el orden de publicación es el de `providerId` ascendente.
- Cada `identifier_transmission` necesita una `identifier_measurement` en su fase. Como máximo una `identifier_measurement` por fase.
- Ambas filas se publican solo desde la rama `reject`. La observación previa a la elección es una única medición y las dos ramas comparten sus hechos de navegador; la rama viaja en la identidad de `evidenceRef` pero la fila no se duplica (decisión de C3b-1, distinta de las filas de cookies, que sí se duplican por rama).
- `dataCategory` de estas filas: `unknown` (no declaran categoría de dato ni flujo; `dataFlows` sigue vacío).
- Una observación sin `cookielessIdentifier` (bandera apagada) no produce ninguna de las dos filas. El fixture compartido `test-fixtures/public-audit-v2-browser-aggregate.json` y el resto de fixtures no cambian byte a byte.

### Causalidad y contrato de hechos

- El campo viaja en la fase `before_consent` de los hechos de captura como `identifierTransmission` (opcional, ausente sin medición): `{ observedAt, status, providers }`. Solo se acepta en `before_consent` y su `observedAt` debe coincidir con el del checkpoint `initial` completo.
- La medición no tiene su propio checkpoint: se atribuye al checkpoint `initial` de la observación previa a la elección.

### Criterios de aceptación

- Core, compatibilidad: una fila `identifier_measurement` sin `completedProofs` parsea y deriva lo indicado en «Compatibilidad de lectura» (`measured` ⇒ ambas; `not_measured_budget` y `not_measured_failed` sin proveedores ⇒ `[]`, con proveedor `stored` ⇒ `["stored"]`); un proveedor `both` en estado no medido se rechaza; una fila con `completedProofs` incoherente con su estado sigue rechazándose; un informe completo con la forma previa (fixture del navegador con la fila sin el campo) sigue pasando `parsePublicAuditPublishedReportV2` y los parsers público y almacenado.
- Core: la nueva fila acepta exactamente sus campos y `completedProofs` canónico; rechaza campos extra, `providerId` no canónico, `proof` fuera del conjunto, una prueba no completada que la sostenga (p. ej. `stored` sin «almacenado» completada), `measured` sin «almacenado», filas sin medición, dos medidas en una fase y `providerId` duplicado. El hecho de captura acepta `completedProofs` opcional (sin él se deriva del estado y los proveedores, de forma conservadora) solo en `before_consent` con el `observedAt` correcto.
- Worker: anotación con y sin campo; bundle volcado en `before_consent`; proyector de filas (sin filas si falta el campo, estados no medidos, proveedores ordenados); recorrido completo observación → anotación → bundle → agregado → `parsePublicAuditPublishedReportV2` validado; ni el informe serializado ni los diagnósticos contienen valores ni huellas.
- Fixtures: con el campo ausente el agregado compartido es idéntico.
- Web: las dos filas se muestran con copy neutro («Identificador transmitido a un proveedor (medido)» y «Medición de identificadores sin cookies»), sin lenguaje legal ni hallazgos.

## Pieza C3b-2: candidato de transmisión de identificador antes de elegir (implementada tras bandera)

Alcance: convertir la evidencia medida de C3b-1 en un hallazgo **candidato** (no acreditado), **solo** en la fase `before_consent`. Tras rechazar queda para una pieza posterior.

Esta pieza se rehízo tras el dictamen jurídico del 2026-12-18. Con lo que mide hoy el código no se puede publicar un incumplimiento **acreditado**: (a) «repetido» no acredita por sí solo el acceso al terminal; (b) «almacenado» solo vale con evidencia temporal de que el valor ya estaba en el almacenamiento antes de la petición (hoy se lee tras la carga), y además falta acreditar la finalidad no exenta por proveedor, endpoint y parámetro; (c) «ambas» solo es doble corroboración si recaen sobre la misma huella. Por eso la regla genera candidatos, y el acreditado queda pendiente (lista más abajo).

### Regla

- Identificador de regla: `tracker_identifier_candidate_before_choice_v1`. Único código de hallazgo: `tracking_identifier_candidate_repeated`. Las pruebas «almacenado» y «ambas» no generan candidato: pasan a la regla acreditada (sección «Acreditado antes de elegir»). Así cada proveedor tiene como mucho un hallazgo antes de elegir por identificador.
- Entrada: las filas publicadas de `before_consent` de la medición sin cookies (C3b-1): una `identifier_measurement` y, por proveedor, una `identifier_transmission`.
- **Solo con «repetido» completada** (`completedProofs` incluye `repeated`). Sin ella no hay candidato, aunque existan filas de proveedor. Sin medición, o con más de una medición en la fase, no hay candidato.
- Un candidato por proveedor. Un proveedor exento (`google-tag-manager`, `matomo-cloud`) no genera candidato.
- Forma del candidato: estatus `candidate`, clasificación `legal`, fase `before_consent`, severidad `grave` (como los candidatos tras rechazar), certeza `possible`, `sourceRefs` y `legalBasisRefs` vacíos.
- `evidenceRefs`: la fila `identifier_transmission` del proveedor y la fila `identifier_measurement` medida.
- **Sin consecuencia legal, sin precepto, sin multa y sin autoridad.** No entra en el resumen (`confirmed_legal_violation` no se alcanza), ni en la nota (la rúbrica solo puntúa hallazgos acreditados), ni en las fuentes del informe.
- La prueba observada se publica en la fila de transmisión. La web la muestra como «Prueba observada» en la sección «Pendiente de confirmar». Nunca se publican valores, huellas, sal, nombres de parámetro ni URLs.
- Validación causal: el grupo se recalcula desde las filas publicadas de `before_consent`. Debe existir una medición de la fase con la prueba del proveedor completada, la fila de transmisión del proveedor, y el código debe coincidir con su prueba observada. Cualquier otra combinación falla.
- Con la bandera apagada no hay evidencia y, por tanto, no hay candidato. Los fixtures compartidos no cambian.

### Correlación de la prueba `both` (corrección C3b-2)

La combinación de pruebas se hace **por huella antes de agregar por proveedor** (`worker/src/public-audit-v2-cookieless-result.ts`):

- `both` solo si una **misma** huella cumple «almacenado» y «repetido».
- Si las dos pruebas recaen en huellas distintas del mismo proveedor, se publica `stored` (prueba más fuerte de las dos) y nunca `both`.
- Solo «repetido» publica `repeated`; solo «almacenado» publica `stored`.

Las huellas viajan en memoria entre las pruebas y el combinador, nunca se publican.

### Textos públicos de candidato

Títulos comunes: «Transmisión de un posible identificador de seguimiento sin consentimiento previo». Descripción del candidato «repetido» (texto del abogado, sin enumerar pruebas no obtenidas): en `public-audit-published-copy-v1.ts`, con el código `tracking_identifier_candidate_repeated`. Termina con «No se atribuye una infracción legal.».

### Pendiente tras el hallazgo acreditado

El hallazgo acreditado de «almacenado» y «ambas» está implementado (sección «Acreditado antes de elegir»). Queda explícitamente **no hecho**:

1. **Variante tras rechazar, límites abiertos** (implementada; ver «Variante tras rechazar»): no hay prueba «repetido» tras rechazar ni contexto limpio; no se decide aún si el acreditado tras rechazar y el candidato por URL tras rechazar (`tracker_identifier_after_reject_v1`) deben fusionarse para el mismo proveedor; y en Chromium real el caso positivo de Google Analytics sigue sin poder verificarse por la limitación HSTS.
2. **Finalidad no exenta ampliada**: la tabla `identifier-purpose-rules-v2` está vacía tras el dictamen 32 (2026-12-24), que retiró las reglas de Google Analytics. Ampliarla exige fuentes oficiales por proveedor (sección «Finalidad no exenta» y `wanna-bes.md`).
3. **Decisión sobre la nota**: si los hallazgos acreditados de varios proveedores, o de la regla A y de esta regla, deben seguir acumulando penalización en la rúbrica (hoy un grupo grave fija el tope en 50, y un segundo grupo lo lleva a 0). Mientras no se decida, el tratamiento es el de la regla A.
4. **Mecanismo de acceso al terminal**: el dictamen jurídico (2026-12-18) permite acreditar con la prueba temporal de «almacenado» y la finalidad no exenta. No se añade una evidencia separada de qué lee o escribe el mecanismo. Si el abogado exige esa evidencia, reabrir esta decisión antes de ampliar el alcance.

### Criterios de aceptación de C3b-2

- Core: la regla exige «repetido» completada; no genera candidato sin esa prueba, sin medición o con dos mediciones; excluye GTM y Matomo; un candidato por proveedor con su código de prueba; el candidato no tiene fuente, base legal ni consecuencia; la validación causal acepta el grupo correcto y rechaza la falta de «repetido» completada, la fila ausente, un código que no coincide con la prueba o referencias ajenas; el copy registra los tres códigos con los textos indicados; la lista causal incluye la regla.
- Worker: el candidato se produce desde la evidencia publicada solo para «repetido» (las pruebas «almacenado» y «ambas» pasan a la regla acreditada); sin «repetido» completada no hay candidato; sin evidencia el resultado es vacío; el recorrido completo (observación → anotación → bundle → agregado → `parsePublicAuditPublishedReportV2`) produce el candidato sin consecuencia y el resumen no cambia; el informe serializado no contiene valores ni huellas. La correlación `both` por huella: misma huella → `both`; huellas distintas → `stored`; solo repetido → `repeated`.
- Web: el candidato aparece en «Pendiente de confirmar» con «Prueba observada», sin lenguaje legal, sin multa y sin entrar en los incumplimientos acreditados.
- Con la bandera apagada los fixtures y el informe no cambian.

## Acreditado antes de elegir (`tracker_identifier_before_choice_v1`, implementado)

Alcance: convertir en **hallazgo legal acreditado** la transmisión de un identificador antes de elegir cuya prueba incluye «almacenado» (`stored` o `both`). Solo actúa antes de elegir. No cambia las pruebas, la bandera ni la finalidad no exenta. Base: el dictamen jurídico (2026-12-18, ampliación) permite acreditar bajo las condiciones de «almacenado» temporal y finalidad no exenta.

### Regla

- Identificador: `tracker_identifier_before_choice_v1`. Código de hallazgo: `tracking_identifier_before_choice`. Clasificación `legal`, fase `before_consent`, estado `accredited`, certeza `confirmed`, severidad `grave`.
- Entrada: las filas publicadas de `before_consent` de la medición sin cookies (C3b-1). Exactamente una `identifier_measurement` con «almacenado» completada (`completedProofs` incluye `stored`; el estado global puede ser `measured` o `not_measured_budget`/`not_measured_failed` si «repetido» no se completó) y, por proveedor, sus `identifier_transmission` con prueba `stored` o `both`. Sin «almacenado» completada no hay hallazgo.
- Un hallazgo por proveedor. `google-tag-manager` y `matomo-cloud` no generan hallazgo (lista `PUBLIC_AUDIT_TRACKER_STORAGE_EXEMPTION_CANDIDATE_PROVIDERS_V1`).
- `evidenceRefs`: la fila `identifier_transmission` del proveedor y la fila `identifier_measurement`, igual que el candidato.
- Fundamento y consecuencia: los de la regla A (LSSI art. 22.2; tipificación art. 38.4.g; máximo legal de 30.000 € según art. 39.1; AEPD según art. 43.1; vía de oficio o denuncia). Sin acumulación automática: el bloque común lo indica. Solo cambia la conducta publicada: `tracker_identifier_without_consent`.
- Módulos: core `public-audit-tracker-identifier-before-choice-v1.ts` (regla, consecuencia y validación causal) y `public-audit-identifier-before-choice-rows-v1.ts` (filas medidas, compartido con el candidato). Worker `public-audit-tracker-identifier-before-choice-legal-findings-v2.ts`, fusionado en `public-audit-legal-findings-v2.ts`. La regla A no cambia.

### Casos de la prueba publicada

| Prueba publicada | Resultado |
| --- | --- |
| `stored` | Acreditado. El valor estaba en el almacenamiento antes de la petición de la recarga. |
| `both` | Acreditado. Una **misma** huella cumple «almacenado» y «repetido». |
| `repeated` | Solo candidato (`tracking_identifier_candidate_repeated`). Nunca acreditado. |

Caso `stored` o `both` con huellas distintas: el combinador (`public-audit-v2-cookieless-result.ts`) publica `stored` y nunca `both`. El hallazgo se acredita **solo por «almacenado»**, con la huella del almacenado. La prueba «repetido» de esas huellas distintas no se publica ni suma.

### Sin doble hallazgo

- Cada transmisión publicada tiene una única prueba. `stored` y `both` van a la regla acreditada; `repeated` va al candidato. Un mismo proveedor no puede tener acreditado y candidato a la vez, y la regla candidata no emite `stored` ni `both`.
- Este hallazgo es independiente de `tracking_storage_before_choice` (regla A). Un proveedor puede tener los dos. Ambos tienen el mismo tratamiento en el resumen y en la nota; la acumulación de penalización queda en la decisión 3 de «Pendiente tras el hallazgo acreditado».

### Validación causal

`validateTrackerIdentifierBeforeChoiceGroup` (core) acepta el grupo solo si el hallazgo es acreditado, legal, confirmado, de fase `before_consent` y código `tracking_identifier_before_choice`; si sus `evidenceRefs` coinciden con la medición de la fase (con «almacenado» completada) y la transmisión `stored` o `both` de un proveedor no exento; y si severidad, fuentes y base legal coinciden con el cálculo. Un hallazgo degradado a candidato o con otras filas se rechaza.

### Textos y presentación

- Copia publicada `tracking_identifier_before_choice` (`public-audit-published-copy-v1.ts`): título «Hallazgo jurídico acreditado: acceso a identificadores de seguimiento sin consentimiento». Descripción: «Durante la navegación analizada, sin haberse otorgado consentimiento, se acreditó el acceso a información del equipo terminal y la transmisión de un identificador a un proveedor para una finalidad de seguimiento no exenta. Este acceso sin consentimiento incumple el artículo 22.2 de la LSSI.» seguida del bloque jurídico común `PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1`.
- Web: aparece en la lista de «Hallazgos» acreditados con su descargo y sus referencias, y su consecuencia en «Normativa y procedimiento» (conducta «Acceso a información del equipo terminal y transmisión de un identificador de seguimiento antes de cualquier elección de consentimiento»). No muestra multa por hallazgo. El candidato «repetido» sigue en «Pendiente de confirmar».

### Criterios de aceptación

- Core: `stored` y `both` producen hallazgo acreditado con `[fila de transmisión, medición]`; `repeated` no; `budget`, `failed`, sin medición, dos mediciones, otra fase y proveedores exentos no producen. La consecuencia coincide con la de la regla A salvo la conducta. El texto pasa el parser de copia y consecuencias. La validación acepta el grupo correcto y rechaza degradarlo a candidato o citar otras filas. La lista causal incluye la regla.
- Worker: la evaluación combinada produce el acreditado y el candidato «repetido» por separado. El recorrido completo (observación → anotación → bundle → agregado → `parsePublicAuditPublishedReportV2`) con `both` produce `tracking_identifier_before_choice` con `summaryCode: confirmed_legal_violation` y ningún candidato; con `repeated`, solo el candidato y sin consecuencia.
- Web: el acreditado aparece en la lista de acreditados con su título y su conducta, y no en «Pendiente de confirmar»; el candidato «repetido» sigue con «Prueba observada» y sin lenguaje legal.
- Con la bandera apagada, fixtures e informe no cambian.

### Lo que no hace

- No cubre la variante tras rechazar.
- No cambia `DS_PUBLIC_AUDIT_V2_BROWSER_COOKIELESS_ENABLED`, que sigue siendo `false` por defecto en código y está abierta en producción desde el 2026-12-18.
- No cambia la nota por sí misma: la acumulación de penalizaciones queda pendiente (decisión 3).

## Variante tras rechazar (`tracker_identifier_accredited_after_reject_v1`, implementada tras bandera)

Alcance: la prueba «almacenado» con una petición iniciada DESPUÉS del rechazo verificado, y el hallazgo ACREDITADO por proveedor en la fase `rejected`. Es una pieza independiente de la medición antes de elegir: sus evidencias van separadas y no mezcla filas con la fase `before_consent`.

### Condiciones de medición

- Solo si el paso de rechazo se ejecutó y quedó verificado: `afterReject.status === "applied"` (la acción de consentimiento revalida el clic). Con cualquier otro estado (`control_not_found`, `control_ambiguous`, `click_not_applied`, `click_uncertain`, `capture_failed`, `reading_failed`) la medición tras rechazar es **no medida**: no genera hallazgo ni filas de esa fase.
- Requiere la bandera `DS_PUBLIC_AUDIT_V2_BROWSER_COOKIELESS_ENABLED` (la misma, sin bandera nueva). Apagada, no hay campo ni filas.
- Tras la lectura posterior al clic (cookies, almacenamiento y peticiones del delta, que no cambian):
  0. **Instantánea** de los valores guardados (`readStoredIdentifierValues`, mismos límites) justo antes de la recarga.
  1. **Recarga** de la página ya tras el rechazo, con el tracker en pausa (sus peticiones no entran en las listas de la observación). Cuenta como «almacenado» una petición válida (criterio de respuesta real de C2b) con una huella presente en la instantánea y de finalidad `non_exempt_tracking` (`identifier-purpose-rules-v2`).
- **Intento bloqueado (decisión del usuario, 2026-12-26: el intento bloqueado SÍ resta).** El análisis bloquea los `POST` de la página (p. ej. `POST /g/collect` de GA4). Tras un clic aplicado:
  - Los `POST` bloqueados a un proveedor no necesario del catálogo **siguen en la lista de terceros** de `afterReject`, con `outcome: "blocked"`. Otros bloqueos (otro método, host no reconocido) y todo lo anterior al clic no cambian.
  - En la recarga, un `POST` bloqueado cuyo identificador coincide con la instantánea se anota aparte, en `cookielessAttemptedProviders` (solo identificadores de proveedor, nunca se publica). Una petición fallida sin bloqueo del análisis, o bloqueada con otro método, no cuenta.
  - Un proveedor visto **solo** por intento bloqueado necesita **dos observaciones concordantes**: una segunda carga limpia con su propio rechazo aplicado en la que la prueba «almacenado» termine `measured` y lo vuelva a ver (por intento o con respuesta). Si la repetición del consentimiento ya hizo esa segunda carga, se usa; si no, se hace solo para esto. Sin confirmación no hay fila ni hallazgo.
  - **Texto según lo que salió** (decisión de la central, 2026-12-26). La fila  lleva  cuando ninguna de las dos cargas tuvo una petición respondida con el valor. Entonces el texto dice «intentó transmitir»; «se acreditó la transmisión» solo si la petición se completó (textos provisionales INT-1 a INT-4 y GA-3). Para saber qué se bloqueó, la recarga anota además  (no se publica).
  - **Finalidad por cookie de medición.** La tabla de finalidad por parámetro está vacía (dictamen 32). Tras rechazar, además, un identificador cuyo valor es el de una cookie de medición documentada por nombre en el catálogo (p. ej. el `cid` de `_ga`) cuenta como medición acreditada (decisión del usuario: medición con identificador sin consentimiento es hallazgo), con respuesta o bloqueada. Pide también las dos cargas concordantes.
  - Sin doble resta: el proveedor confirmado entra una vez en `identifierTransmission.providers`, con la misma regla (P3) que el resto. Un proveedor con respuesta real sigue acreditándose con una carga, como hasta ahora.
- **Presupuesto propio de 15 s** desde el inicio de la prueba (`COOKIELESS_AFTER_REJECT_BUDGET_MS`), con señal cooperativa. No comparte el presupuesto de 30 s de «repetido» antes de elegir. Si la instantánea no se lee, no hay recarga y la prueba es `failed`.
- **Sin prueba «repetido» ni contexto limpio tras rechazar.** Reproducir el estado de rechazo en un contexto limpio no es fiable (límite documentado): no se hace. Por tanto, tras rechazar no hay candidato «repetido» y `both` no aparece en esta fase.
- Misma sal de huellas que la observación.

### Estados y contrato

- La medición va en la lectura `afterReject` (`applied`) como `cookielessIdentifier`, solo con la prueba `stored`:
  - `measured`: la recarga se completó (`completedProofs: ["stored"]`). Puede traer proveedores o ninguno (medido sin hallazgo).
  - `not_measured_budget`: el presupuesto de 15 s se agotó. Sin proveedores ni pruebas completadas (`completedProofs: []`).
  - `not_measured_failed`: lectura de la instantánea, recarga o carga incompleta fallida. Sin proveedores ni pruebas completadas.
- El validador exige el campo en una lectura `applied` solo si la medición tras rechazar se pidió, y rechaza `repeated`, `both` y `not_measured_disabled` (`after_reject_cookieless_invalid`). La fase `rejected` solo admite la prueba «almacenado»: el validador del core (`checkPhaseProofs` en `public-audit-published-report-evidence-v1.ts`) rechaza `repeated` en la fase `rejected`, también en filas derivadas de informes antiguos.
- Diagnósticos internos nuevos (códigos cerrados, sin valores): etapa `after_reject_reload` con `reload_failed`, `load_incomplete`, `budget_exceeded`, `probe_aborted`; etapa `stored_values` con `stored_values_read_failed`.

### Hechos y filas publicadas

- El hecho de captura de la fase `rejected` (checkpoint `after_action`) lleva `identifierTransmission` opcional con el `observedAt` de ese checkpoint, igual que `before_consent` lo lleva en `initial`. Ausente sin medición.
- Filas `identifier_measurement` e `identifier_transmission` con `phase: "rejected"`, desde la rama `reject`. Se validan por fase: como mucho una medición por fase, y cada transmisión necesita la medición de su misma fase. Las filas de `before_consent` no cambian.
- `dataCategory` `unknown`. Sin valores, huellas, sal, nombres de parámetro, URLs ni nombres de cookie o de clave.

### Regla y hallazgo

- Regla: `tracker_identifier_accredited_after_reject_v1`. Se usa este nombre porque `tracker_identifier_after_reject_v1` ya es la regla CANDIDATA por URL tras rechazar (`tracking_identifier_request_after_reject`).
- Código: `tracking_identifier_after_reject`. Clasificación `legal`, fase `rejected`, estado `accredited`, severidad `grave`, certeza `confirmed`.
- Entrada: exactamente una `identifier_measurement` de la fase `rejected` con «almacenado» completada (`completedProofs: ["stored"]`) y, por proveedor no exento (`google-tag-manager` y `matomo-cloud` quedan fuera), su `identifier_transmission` con prueba `stored`. Un hallazgo por proveedor. `evidenceRefs`: la fila de transmisión y la medición tras rechazar.
- Fundamento y consecuencia: los de la regla antes de elegir (LSSI art. 22.2; tipificación 38.4.g; máximo legal de 30.000 € según 39.1.c; AEPD según 43.1; vía de oficio o denuncia), con la conducta `tracker_identifier_after_reject`. Sin acumulación automática.
- Texto publicado (`tracking_identifier_after_reject`): título «Hallazgo jurídico acreditado: acceso a identificadores de seguimiento tras rechazar el consentimiento»; descripción «Después de rechazar el consentimiento, se acreditó el acceso a información del equipo terminal y la transmisión de un identificador a un proveedor para una finalidad de seguimiento no exenta. Este acceso sin consentimiento incumple el artículo 22.2 de la LSSI.» más el bloque jurídico común. Conducta en la web: «Acceso a información del equipo terminal y transmisión de un identificador de seguimiento tras rechazar el consentimiento».
- Validación causal: recalcula el hallazgo desde las filas `rejected` medidas; exige `accredited`, `confirmed`, fase `rejected` y `evidenceRefs` exactas.
- Módulos: core `public-audit-tracker-identifier-accredited-after-reject-v1.ts`; compartido `public-audit-identifier-before-choice-rows-v1.ts` (ahora por fase, sin cambiar el comportamiento antes de elegir); worker `public-audit-tracker-identifier-accredited-after-reject-legal-findings-v2.ts`, fusionado en `public-audit-legal-findings-v2.ts`; prueba `public-audit-v2-cookieless-after-reject.ts`.

### Sin doble hallazgo y convivencia

- Un proveedor puede tener, tras rechazar, el hallazgo acreditado (esta regla) y el candidato por URL (`tracker_identifier_after_reject_v1`). Son hechos distintos: uno mide la transmisión de un valor almacenado y el otro la presencia de un parámetro identificador en una petición. **Decisión pendiente:** no se fusionan. Ambos aparecen, cada uno en su sección (acreditado y «Pendiente de confirmar»), y su acumulación en la nota queda en la decisión 3 de «Pendiente tras el hallazgo acreditado».
- En la misma fase no puede haber acreditado y candidato «repetido» para un proveedor: tras rechazar no hay candidato «repetido».

### Criterios de aceptación

- Core: `stored` tras rechazar produce hallazgo acreditado con `[fila de transmisión, medición rejected]`; `repeated`, `budget`, `failed`, sin medición, dos mediciones de la misma fase, filas `before_consent` y proveedores exentos no producen; la consecuencia coincide con la de antes de elegir salvo la conducta; la validación acepta el grupo correcto y rechaza degradarlo o citar filas de otra fase. La lista causal incluye la regla.
- Filas: la validación admite una medición y sus transmisiones en `rejected` y rechaza una transmisión sin medición de su fase; una medición por fase.
- Worker, módulo sin navegador (`public-audit-v2-cookieless-after-reject.spec.ts`): valor en la instantánea enviado por la recarga → `stored`; valor escrito y enviado por la recarga → sin proveedor; valor de la instantánea no enviado → sin proveedor; HSTS 307 no cuenta; instantánea ilegible → `failed` sin recarga; recarga fallida → `failed`; instantánea o recarga que no llegan → `budget`; parada → `probe_aborted`; sin valores en diagnósticos.
- Worker, reject-step (`public-audit-v2-consent-reject-step.spec.ts`): la medición se pide solo tras un clic `applied`, después de la lectura posterior; no se pide con control no encontrado, clic no aplicado o lectura fallida; sin la medición pedida no hay campo.
- Worker, recorrido sin navegador (`public-audit-identifier-transmission-journey-v2.spec.ts`): la fase `rejected` produce sus filas en `after_action`, un hallazgo acreditado con su conducta y `confirmed_legal_violation`; antes y tras rechazar son hallazgos separados; estado no medido sin hallazgo; sin medición el informe no cambia; el valor sintético no aparece en el informe.
- Worker, validador y contrato de la salida: lectura `applied` con la medición solo si se pidió; `repeated`, `both` y `not_measured_disabled` rechazados.
- Chromium real (`public-audit-v2-consent-reject-step.chromium.integration.spec.ts`): tras un rechazo aplicado, la portada escribe un valor en `localStorage`, la recarga se ejecuta y la medición publica `measured` sin proveedores (el host no está en el catálogo) y sin valores. **Límite:** el caso positivo con Google Analytics no se puede comprobar en Chromium real por la limitación HSTS de `identifier-purpose-rules-v2`; se cubre con el módulo sin navegador.
- Con la bandera apagada no hay campo, filas ni hallazgos y los fixtures no cambian.

## Finalidad no exenta por proveedor, endpoint y parámetro (`identifier-purpose-rules-v2`, implementada)

Alcance: decidir, por petición, si un parámetro identificador tiene finalidad de seguimiento **no exenta**, y registrar la tecnología observada por endpoint documentado. Una coincidencia con el proveedor del catálogo no basta. Sustituye, para la medición sin cookies, el criterio «proveedor del catálogo + nombre genérico de parámetro» (dictamen jurídico del 2026-12-18). No cambia las listas de terceros, ni la regla candidata de C3b-2, ni los contratos publicados.

**Decidido por el abogado (dictamen 32, 2026-12-24); sustituye a la decisión previa del desarrollador** (norma 32 de `AGENTS.md`), que mantenía `/g/collect` y `/collect` con `cid` como reglas activas de Google Analytics:

- `/collect` con `cid` se retira como regla activa de identificadores. Su petición se registra con el literal «Tecnología de analítica no identificada de forma concluyente.» Ni atribuye Google Analytics ni finalidad no exenta, ni genera hallazgo, tope ni penalización.
- `/g/collect` con `cid` pasa a **indeterminado**: sin regla activa, sin hallazgo ni penalización. Se mide como cualquier finalidad indeterminada.
- Ninguna regla activa, por sí sola, produce el hallazgo «seguimiento de Google Analytics». La cookie `_ga` del catálogo de tecnologías (`tech-catalog-v2`) sigue siendo una entrada aparte; ningún endpoint de Google Analytics queda confirmado en el catálogo.
- La observación se conserva como hecho técnico, sin atribución a Google Analytics, sin tope ni penalización y sin decir que es seguimiento no exento. Texto visible provisional admisible para lo indeterminado: «Se observó una petición a un servicio de Google que incluía un identificador o parámetro de correlación. No se ha podido confirmar mediante documentación actual del proveedor que la petición corresponda a una implementación de Google Analytics ni determinar con seguridad su finalidad.» Detalle interno: «Se observó una petición HTTPS a un dominio de Google Analytics que incluía el parámetro cid.»
- El literal «Tecnología de analítica no identificada de forma concluyente.» se usa cuando el informe afecta a la atribución sin afectar a la nota.
- Informes ya publicados: no se recalculan. Siguen la metodología anterior; la corrección proporcional la decide el desarrollador según el dictamen.

### Versión y datos

- Versión: `IDENTIFIER_PURPOSE_RULES_VERSION = "identifier-purpose-rules-v2"`.
- Tabla de identificadores, cerrada, en `apps/desarrollo-seguro/worker/src/public-audit-v2-identifier-purpose-rules-table.ts`, `IDENTIFIER_PURPOSE_RULES`. Cada entrada: `providerId`, `hostnames`, `pathPrefix`, `paramNames[]` y `purpose: "tracking"`. **Vacía en producción**: ninguna petición es hoy de finalidad no exenta.
- Tabla de tecnología por petición, en la misma fuente, `REQUEST_TECHNOLOGY_RULES`. Cada entrada: `providerId`, `hostnames`, `pathPrefix`, `requiredQueryParams[]` (nombre y, si procede, patrón del valor), `level` (`probable_technology` o `inconclusive`), `active` y el literal `registration`.
- Clasificador de identificadores en `public-audit-v2-identifier-purpose-rules.ts`: `classifyIdentifierPurpose({ providerId, hostname, pathname, paramName })` → `"non_exempt_tracking" | "undetermined"`. El tercer argumento opcional (reglas) existe solo para probar la rama de coincidencia.
- Clasificador de tecnología en `public-audit-v2-request-technology-rules.ts`: `classifyRequestTechnology({ providerId, hostname, pathname, queryParams })` → `{ level, registration } | null`. Nunca produce finalidad ni hallazgo.
- Coincidencias de host y ruta compartidas en `public-audit-v2-rule-matching.ts`.

### Reglas de coincidencia

- Solo una coincidencia exacta con una entrada de identificadores es `non_exempt_tracking`. Todo lo demás es `undetermined`: se mide, pero no genera un identificador de finalidad no exenta.
- **Host:** exacto o subdominio por sufijo de dominio completo (`www.google-analytics.com` sí; `evilgoogle-analytics.com` y `google-analytics.com.evil.example` no).
- **Ruta:** exacta o bajo el prefijo por segmentos (`/collect/x` sí; `/collection` no).
- **Parámetro:** nombre exacto, sin distinguir mayúsculas. El valor no se mira aquí: lo filtran las reglas de extracción (mínimo de 8 caracteres).
- Sin coincidencia por proveedor no listado: todo proveedor sin entradas es `undetermined`.

### Semilla

| Tabla | Entrada | Resultado |
| --- | --- | --- |
| Identificadores | (ninguna) | Todo es `undetermined`. Antes: `google-analytics` con `/g/collect` y `/collect` y `cid`; retiradas por el dictamen 32. |
| Tecnología | `google-analytics`, hosts oficiales, `/collect`, `cid` | `inconclusive`, literal «Tecnología de analítica no identificada de forma concluyente.», activa. |
| Tecnología | `google-analytics`, hosts oficiales, `/mp/collect`, `measurement_id` con patrón `^G-[A-Z0-9]+$` | `probable_technology`, literal de Measurement Protocol, **inactiva**. |
| Tecnología | `/g/collect` | Sin entrada: indeterminado. |

La regla `/mp/collect` está documentada pero **no activa**. Fuentes (consultadas 2026-12-24): `developers.google.com/analytics/devguides/collection/protocol/ga4/reference` y `developers.google.com/analytics/devguides/collection/protocol/ga4/verify-implementation`. Se activará solo cuando se cumplan **todas** estas condiciones: endpoint oficial `/mp/collect`; host oficial compatible; estructura de petición documentada; `measurement_id` y parámetros coherentes; documentación vigente; y observación anterior a cualquier elección si se valora consentimiento. La mera presencia de `cid` nunca basta. Hoy no se cumple la última condición: el registro de peticiones no etiqueta la fase de cada una, y la corroboración con el script o la etiqueta no es posible con la captura actual. Por eso queda inactiva y su literal no aparece en ningún resultado. Cuando se active, identifica tecnología probable: no acredita finalidad jurídica ni falta de consentimiento, y no genera hallazgo.

### Proveedores pendientes de fuente oficial

No tienen entradas: todo su tráfico es `undetermined` hasta que se cite una fuente oficial revisada. Lista: Meta (Facebook Pixel), TikTok, Microsoft Ads (UET), HubSpot, Hotjar, Adobe Analytics, Yandex Metrica, Criteo, Taboola y cualquier otro proveedor del catálogo sin documentación revisada. HubSpot se clasifica por nombre y endpoint con lista cerrada, pero **mientras no haya fuente oficial, todo HubSpot es `undetermined`** (decisión del desarrollador).

### Integración en la medición

- `CookielessLoadRecorder` (una carga: primera, recarga o contexto limpio) extrae los parámetros identificadores con su nombre, en memoria, y clasifica cada uno con el host, la ruta y el proveedor de la petición.
- Solo las huellas `non_exempt_tracking` se registran. Con la tabla de producción vacía, ningún proveedor entra en la primera carga, la recarga ni el contexto limpio, ni en `cookielessIdentifier.providers`, ni en las filas `identifier_transmission`, ni en la regla candidata.
- Las huellas `undetermined` **se miden**: la carga emite una vez el diagnóstico `purpose_undetermined` (etapa `request_fingerprint`), sin valores, nombres ni URLs. Una petición de tecnología `inconclusive` emite el mismo diagnóstico, una vez por carga. Una petición `probable_technology` no emite nada.
- La regla candidata `tracker_identifier_candidate_before_choice_v1` (core) no cambia.
- **Límite de implementación:** el literal de registro lo devuelve el clasificador y está probado, pero no se persiste en la evidencia ni en el informe: no hay campo para ello y esta pieza no amplía contratos.

### Contratos

- Sin cambios en `cookielessIdentifier`, en las filas `identifier_measurement` ni `identifier_transmission`, ni en el validador.
- La versión de reglas **no se publica**: queda como dato de código y de esta especificación.
- Versión del catálogo de tecnologías: `tech-catalog-v2` (se retira el endpoint `/g/collect` de la entrada de Google Analytics; la cookie `_ga` no cambia).
- Código de diagnóstico interno `purpose_undetermined` (no es un fallo: se usa para medir).

### Pruebas con regla sintética

Las pruebas de la mecánica del pipeline (medición, repetición, «almacenado» tras rechazar, presupuestos, candidatos y Chromium real) necesitan una regla de finalidad no exenta. Se inyecta con `vi.mock` desde `public-audit-v2-identifier-rules-test-fixture.ts` (`TEST_IDENTIFIER_PURPOSE_RULES`), que reproduce la forma de la regla retirada solo para pruebas. Ese módulo no lo importa código de producción. La tabla de producción se verifica vacía en `public-audit-v2-identifier-purpose-rules.spec.ts`.

### Límite conocido: Google Analytics por http en Chromium real

`google-analytics.com` y `analytics.google.com` están en la lista HSTS precargada de Chromium. Una petición `http://` a ese host recibe un 307 interno con `non-authoritative-reason: HSTS` (que el tracker retira), y la petición `https://` que la sustituye no llega al tracker en el laboratorio. Por eso, en Chromium real, los casos de Google Analytics por http no se pueden verificar: los cuatro tests de `public-audit-v2-browser-observation.chromium.integration.spec.ts` que los usan están marcados como `skip` con su motivo. La lógica sí está cubierta con páginas falsas (`public-audit-v2-cookieless-repeat.spec.ts`, `public-audit-v2-identifier-purpose-candidate.spec.ts`). El caso no HSTS (Hotjar, `undetermined`) sí se verifica en Chromium real.

Este mismo comportamiento puede afectar a una petición real `http://` de Google Analytics en producción (el tracker no ve la pierna `https`). Queda pendiente de análisis y de decisión del desarrollador; no se cambia aquí.

### Criterios de aceptación

- Tabla de identificadores: vacía en producción; la versión es `identifier-purpose-rules-v2`.
- Tabla de tecnología: `/collect` con `cid` activa y `inconclusive`, con su literal; `/mp/collect` inactiva; `/g/collect` sin entrada.
- Clasificador de identificadores (módulo): con la tabla de producción, todo es `undetermined` (incluidos `/g/collect` y `/collect` con `cid`). Con una regla inyectada, coincidencia exacta y subdominio legítimo → `non_exempt_tracking`; `evilgoogle-analytics.com`, `google-analytics.com.evil.example`, ruta distinta o con prefijo engañoso, parámetro distinto y proveedor no listado → `undetermined`.
- Clasificador de tecnología (módulo): `/collect` con `cid` → literal inconclusivo; `/collect` sin `cid`, `/g/collect` con `cid`, host falso y ruta que solo comparte prefijo → sin resultado. `/mp/collect` inactiva → sin resultado aunque tenga `measurement_id`; activa (solo en prueba) → `probable_technology` con `measurement_id` `G-…`; sin `measurement_id`, con `cid` solo, con `measurement_id` mal formado, con otro host o con otro proveedor → sin resultado.
- Integración (sin navegador, con regla sintética): una petición con `cid` guardado antes de la recarga produce `stored` y el hallazgo acreditado; un `cid` repetido y ausente del contexto limpio produce `repeated` y solo el candidato; un `uid` de Hotjar no produce proveedor ni candidato y deja solo `purpose_undetermined`; una petición con `cid` y `uid` cuenta solo el `cid`. Sin regla sintética (producción), `/collect` o `/g/collect` con `cid` no producen proveedor ni hallazgo, solo `purpose_undetermined`.
- Chromium real: Hotjar (`uid`) guardado y enviado → `measured` sin proveedores y diagnóstico `purpose_undetermined`, sin valores en el resultado. Los casos de Google Analytics por http quedan omitidos por la limitación HSTS.
- Sin cambios en el informe con la bandera apagada, ni en los fixtures compartidos.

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
