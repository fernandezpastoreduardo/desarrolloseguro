# Seguimiento sin cookies por identificador único transmitido (V2)

Estado: **en preparación**. Entrega en piezas. La finalidad no exenta (`identifier-purpose-rules-v1`, semilla de Google Analytics) está implementada; ver su sección. C1 (huellas), **C2a** (medición «almacenado», tras bandera), **C2b** (prueba «repetido», recarga, contexto limpio y presupuesto de 30 s, tras la misma bandera), **C3b-1** (evidencia medida en el informe publicado, sin hallazgos) y **C3b-2** (hallazgo CANDIDATO antes de elegir, tras la misma bandera; el acreditado queda pendiente, ver la sección) están implementadas. La **prueba «almacenado» con criterio temporal** (instantánea previa a la recarga, sustituye la comparación con la primera carga) está implementada tras la misma bandera. Pendiente: el hallazgo acreditado y **C3 tras rechazar**.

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
- **Superado por la sección «Prueba almacenada: criterio temporal»:** la lectura ya no se hace tras la primera carga sino **antes de la recarga**, y la comparación ya no se hace contra la primera carga. Límites de la lectura (vigentes): solo valores de 8 a 512 caracteres, como máximo 64 en total (prioridad localStorage, sessionStorage, cookies). Los valores que superan 512 caracteres se descartan enteros, nunca se recortan.
- El generador de huellas se crea una vez por observación y se descarta con ella. Las URLs no se guardan: el tracker avisa con la petición viva y solo se conservan huellas y el proveedor.

### Contrato publicado

Campo opcional `cookielessIdentifier` de la observación. Solo aparece en observaciones `observed` cuando la medición se pidió; si no se pidió, el campo está **ausente** (no se emite `not_measured_disabled`, estado reservado en el contrato). Desde C2b el contrato es el de la sección de C2b.

```
cookielessIdentifier: { status: "measured" | "not_measured_disabled" | "not_measured_budget" | "not_measured_failed", providers: [{ providerId, proof: "stored" | "repeated" | "both" }] }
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
- Contrato: validador, entrada canónica (`cookieless` solo si es true) y expectativa de salida; coordinador con `cookieless_disabled`; test de política de Compose con `:-false` en coordinador y worker.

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

Lo que se decide aquí solo afecta a la medición sin cookies. Las listas de terceros de la observación (`thirdPartyRequests`, que usan las reglas A y B) no cambian. Pendiente de decisión para C3: esas reglas siguen contando como `completed` las redirecciones internas de HSTS.

### Presupuesto

- Toda la prueba «repetido» (recarga y contexto limpio) tiene un tope de **30 s desde su inicio**, con una señal de aborto cooperativa. Al agotarse, la prueba es `budget` y el contexto limpio se cierra.
- La carrera con el presupuesto no espera a que la operación pendiente de Playwright termine: la prueba devuelve `budget` y el cierre de la sesión libera lo que quede.
- La observación se detiene igual que antes si la puerta de peticiones supera su presupuesto compartido (`request_budget_exceeded`); las peticiones de las cargas auxiliares cuentan para ese presupuesto.

### Semántica de estado (C2b)

El estado y los proveedores se combinan en `buildCookielessIdentifier` (función pura):

| Estado | Cuándo | Proveedores |
| --- | --- | --- |
| `measured` | «almacenado» y «repetido» completadas | Con `stored`, `repeated` o `both`. |
| `not_measured_budget` | «repetido» agotó el presupuesto y «almacenado» se completó | Los acreditados por «almacenado» (`stored`). |
| `not_measured_failed` | Falló alguna prueba | Los acreditados por la prueba que sí se completó (`stored` o `repeated`). |
| `not_measured_disabled` | Bandera apagada | Ninguno (el campo no se publica). |

- Un fallo real tiene prioridad sobre el presupuesto agotado.
- Una prueba completada es evidencia positiva independiente: sus proveedores se conservan aunque la otra no se complete. `both` solo aparece en `measured`.
- `measured` no implica hallazgo: el campo sigue sin generar hallazgos ni cambiar el informe (C3).

### Diagnósticos (códigos cerrados)

Etapas `repeat_reload` y `repeat_clean_context`. Causas: `reload_failed`, `clean_context_failed`, `load_incomplete`, `budget_exceeded`, `probe_aborted`. Nunca valores, URLs, nombres de parámetro ni huellas.

### Criterios de aceptación de C2b

- Unitarios (sin navegador): combinación de `stored`, `repeated` y `both`; exclusiones de GTM y Matomo; presupuesto agotado (la prueba responde sin esperar a la operación pendiente); fallo de recarga (no abre el contexto limpio); fallo de apertura y de carga del contexto limpio; cierre del contexto limpio siempre; carga incompleta como `failed`; parada de la observación como `probe_aborted`; criterio de respuesta real frente a HSTS 307 y 404/500; pausa del tracker.
- Chromium real con páginas y servidores loopback: identificador generado y persistido por el cliente (en `window.name`) que se repite en la recarga y no aparece en el contexto limpio → `repeated`; valor distinto en cada carga → sin proveedor; valor fijo del sitio en el contexto limpio → sin proveedor; valor en `localStorage` y repetido → `both`. Ni el resultado ni los diagnósticos contienen el valor.
- Limitación de verificación: la redirección HSTS interna de Chromium no se pudo reproducir en el laboratorio local (HSTS no se almacena con certificados sin confianza). Su exclusión se verifica con la cabecera `non-authoritative-reason` en pruebas unitarias.
- Validador: acepta `not_measured_budget` y `not_measured_failed` con proveedores `stored` o `repeated`; rechaza `both` fuera de `measured` y proveedores con `not_measured_disabled`.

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
- Resultado combinado (`public-audit-v2-cookieless-result.spec.ts`): «almacenado» en `budget` con «repetido» completada → `not_measured_budget` con sus proveedores `repeated`.
- Chromium real (`public-audit-v2-browser-observation.chromium.integration.spec.ts`): valor guardado antes de la recarga y enviado en ella → `stored`; un valor que solo la recarga escribe y envía → `measured` sin proveedores; ni el resultado ni los diagnósticos contienen el valor. Este último caso es un guardia de contrato: no distingue por sí solo del código anterior, que tampoco acreditaba esa carga.

## Pieza C3b-1: evidencia medida publicada antes de elegir (implementada tras bandera)

Alcance: llevar el resultado categórico de la medición sin cookies (`cookielessIdentifier`, C2a/C2b) hasta la evidencia pública del informe V2, **solo** en la fase `before_consent` (checkpoint `initial`). No incluye regla, hallazgos, códigos de hallazgo ni texto legal (C3b-2 / C3), ni la fase tras rechazar.

### Forma de la evidencia medida

Dos filas nuevas en `evidence` del informe publicado (`parsePublicAuditPublishedEvidenceV1`):

- `identifier_measurement`: una por informe, con el estado de la medición. Campos: `evidenceRef`, `type`, `phase` (`before_consent`), `observedAt` y `status` (`measured` | `not_measured_budget` | `not_measured_failed`). Sirve para distinguir «medido sin hallazgo» (`measured` sin filas de proveedor) de «no medido».
- `identifier_transmission`: una por proveedor acreditado. Campos: `evidenceRef`, `type`, `phase` (`before_consent`), `observedAt`, `providerId` (identificador del catálogo, `^[a-z0-9-]{1,64}$`) y `proof` (`stored` | `repeated` | `both`).

Solo datos categóricos. Nunca aparecen valores, huellas, sal, nombres de parámetro, URLs, nombres de cookie ni de clave de almacenamiento.

### Reglas

- Coherencia estado-prueba (la misma tabla que C2b): `measured` admite `stored`, `repeated` y `both`; `not_measured_budget` solo `stored`; `not_measured_failed` admite `stored` o `repeated`, nunca `both`.
- `providers` por fase: `providerId` único y sin duplicados; el orden de publicación es el de `providerId` ascendente.
- Cada `identifier_transmission` necesita una `identifier_measurement` en su fase. Como máximo una `identifier_measurement` por fase.
- Ambas filas se publican solo desde la rama `reject`. La observación previa a la elección es una única medición y las dos ramas comparten sus hechos de navegador; la rama viaja en la identidad de `evidenceRef` pero la fila no se duplica (decisión de C3b-1, distinta de las filas de cookies, que sí se duplican por rama).
- `dataCategory` de estas filas: `unknown` (no declaran categoría de dato ni flujo; `dataFlows` sigue vacío).
- Una observación sin `cookielessIdentifier` (bandera apagada) no produce ninguna de las dos filas. El fixture compartido `test-fixtures/public-audit-v2-browser-aggregate.json` y el resto de fixtures no cambian byte a byte.

### Causalidad y contrato de hechos

- El campo viaja en la fase `before_consent` de los hechos de captura como `identifierTransmission` (opcional, ausente sin medición): `{ observedAt, status, providers }`. Solo se acepta en `before_consent` y su `observedAt` debe coincidir con el del checkpoint `initial` completo.
- La medición no tiene su propio checkpoint: se atribuye al checkpoint `initial` de la observación previa a la elección.

### Criterios de aceptación

- Core: la nueva fila acepta exactamente sus campos; rechaza campos extra, `providerId` no canónico, `proof` fuera del conjunto, `both` fuera de `measured`, `stored`-only violado en `budget`, filas sin medición, dos medidas en una fase y `providerId` duplicado; el hecho de captura acepta la clave opcional solo en `before_consent` con el `observedAt` correcto y su ausencia no cambia la salida.
- Worker: anotación con y sin campo; bundle volcado en `before_consent`; proyector de filas (sin filas si falta el campo, estados no medidos, proveedores ordenados); recorrido completo observación → anotación → bundle → agregado → `parsePublicAuditPublishedReportV2` validado; ni el informe serializado ni los diagnósticos contienen valores ni huellas.
- Fixtures: con el campo ausente el agregado compartido es idéntico.
- Web: las dos filas se muestran con copy neutro («Identificador transmitido a un proveedor (medido)» y «Medición de identificadores sin cookies»), sin lenguaje legal ni hallazgos.

## Pieza C3b-2: candidato de transmisión de identificador antes de elegir (implementada tras bandera)

Alcance: convertir la evidencia medida de C3b-1 en un hallazgo **candidato** (no acreditado), **solo** en la fase `before_consent`. Tras rechazar queda para una pieza posterior.

Esta pieza se rehízo tras el dictamen jurídico del 2026-12-18. Con lo que mide hoy el código no se puede publicar un incumplimiento **acreditado**: (a) «repetido» no acredita por sí solo el acceso al terminal; (b) «almacenado» solo vale con evidencia temporal de que el valor ya estaba en el almacenamiento antes de la petición (hoy se lee tras la carga), y además falta acreditar la finalidad no exenta por proveedor, endpoint y parámetro; (c) «ambas» solo es doble corroboración si recaen sobre la misma huella. Por eso la regla genera candidatos, y el acreditado queda pendiente (lista más abajo).

### Regla

- Identificador de regla: `tracker_identifier_candidate_before_choice_v1`. Códigos de hallazgo según la prueba observada: `tracking_identifier_candidate_stored`, `tracking_identifier_candidate_repeated` y `tracking_identifier_candidate_both`.
- Entrada: las filas publicadas de `before_consent` de la medición sin cookies (C3b-1): una `identifier_measurement` y, por proveedor, una `identifier_transmission`.
- **Solo con `status: measured`.** Con `not_measured_budget` o `not_measured_failed` no hay candidato, aunque existan filas de proveedor. Sin medición, o con más de una medición en la fase, no hay candidato.
- Un candidato por proveedor. Un proveedor exento (`google-tag-manager`, `matomo-cloud`) no genera candidato.
- Forma del candidato: estatus `candidate`, clasificación `legal`, fase `before_consent`, severidad `grave` (como los candidatos tras rechazar), certeza `possible`, `sourceRefs` y `legalBasisRefs` vacíos.
- `evidenceRefs`: la fila `identifier_transmission` del proveedor y la fila `identifier_measurement` medida.
- **Sin consecuencia legal, sin precepto, sin multa y sin autoridad.** No entra en el resumen (`confirmed_legal_violation` no se alcanza), ni en la nota (la rúbrica solo puntúa hallazgos acreditados), ni en las fuentes del informe.
- La prueba observada se publica en la fila de transmisión. La web la muestra como «Prueba observada» en la sección «Pendiente de confirmar». Nunca se publican valores, huellas, sal, nombres de parámetro ni URLs.
- Validación causal: el grupo se recalcula desde las filas publicadas de `before_consent`. Debe existir una medición `measured`, la fila de transmisión del proveedor, y el código debe coincidir con su prueba observada. Cualquier otra combinación falla.
- Con la bandera apagada no hay evidencia y, por tanto, no hay candidato. Los fixtures compartidos no cambian.

### Correlación de la prueba `both` (corrección C3b-2)

La combinación de pruebas se hace **por huella antes de agregar por proveedor** (`worker/src/public-audit-v2-cookieless-result.ts`):

- `both` solo si una **misma** huella cumple «almacenado» y «repetido».
- Si las dos pruebas recaen en huellas distintas del mismo proveedor, se publica `stored` (prueba más fuerte de las dos) y nunca `both`.
- Solo «repetido» publica `repeated`; solo «almacenado» publica `stored`.

Las huellas viajan en memoria entre las pruebas y el combinador, nunca se publican.

### Textos públicos de candidato

Títulos comunes: «Transmisión de un posible identificador de seguimiento sin consentimiento previo». Descripciones (texto del abogado, adaptado a la prueba observada, sin enumerar pruebas no obtenidas): se encuentran en `public-audit-published-copy-v1.ts`, con los códigos `tracking_identifier_candidate_*`. Todos terminan con «No se atribuye una infracción legal.».

### Pendiente para acreditar (no implementado)

Queda fuera de esta pieza y debe definirse antes de cualquier hallazgo acreditado:

1. ~~Prueba temporal de «almacenado»~~ **Implementada** en la sección «Prueba almacenada: criterio temporal» (instantánea previa a la recarga). Queda como condición de partida del acreditado, no como pendiente.
2. **Finalidad no exenta versionada** por proveedor, endpoint y parámetro: **tabla y clasificador implementados** (`identifier-purpose-rules-v1`, sección «Finalidad no exenta»), con semilla solo de Google Analytics. Falta ampliar la tabla con fuentes oficiales de cada proveedor pendiente (ver la sección y `wanna-bes.md`).
3. **Evidencia del mecanismo de acceso al terminal** (qué lo lee o lo escribe), distinta de la mera repetición del valor.
4. **Variante tras rechazar**: petición iniciada tras el rechazo y contexto limpio en condiciones equivalentes de rechazo.
5. **Texto acreditado definitivo del abogado**: «Incumplimiento legal acreditado: acceso a identificadores de seguimiento sin consentimiento»; «Durante la navegación analizada, sin haberse otorgado consentimiento, …».
6. **Bloque legal con la frase de no acumulación** de máximos, que el dictamen exige («No se sumarán multas máximas por cada proveedor, cookie o fase de observación»). Con candidatos no hay consecuencias que sumar; el hallazgo acreditado sí las tendrá.
7. **Decisión sobre la nota:** si los hallazgos acreditados de varios proveedores deben seguir acumulando penalización en la rúbrica (hoy un grupo grave fija el tope en 50, y un segundo grupo lo lleva a 0).

### Criterios de aceptación de C3b-2

- Core: la regla reconoce solo filas `measured`; no genera candidato con `budget`, `failed`, sin medición o con dos mediciones; excluye GTM y Matomo; un candidato por proveedor con su código de prueba; el candidato no tiene fuente, base legal ni consecuencia; la validación causal acepta el grupo correcto y rechaza la falta de medición `measured`, la fila ausente, un código que no coincide con la prueba o referencias ajenas; el copy registra los tres códigos con los textos indicados; la lista causal incluye la regla.
- Worker: el candidato se produce desde la evidencia publicada para «almacenado», «repetido» y «ambas»; sin medición `measured` no hay candidato; sin evidencia el resultado es vacío; el recorrido completo (observación → anotación → bundle → agregado → `parsePublicAuditPublishedReportV2`) produce el candidato sin consecuencia y el resumen no cambia; el informe serializado no contiene valores ni huellas. La correlación `both` por huella: misma huella → `both`; huellas distintas → `stored`; solo repetido → `repeated`.
- Web: el candidato aparece en «Pendiente de confirmar» con «Prueba observada», sin lenguaje legal, sin multa y sin entrar en los incumplimientos acreditados.
- Con la bandera apagada los fixtures y el informe no cambian.

## Finalidad no exenta por proveedor, endpoint y parámetro (`identifier-purpose-rules-v1`, implementada)

Alcance: decidir, por petición, si un parámetro identificador tiene finalidad de seguimiento **no exenta**. Una coincidencia con el proveedor del catálogo no basta. Sustituye, para la medición sin cookies, el criterio «proveedor del catálogo + nombre genérico de parámetro» (dictamen jurídico del 2026-12-18). No cambia las listas de terceros, ni la regla candidata de C3b-2, ni los contratos publicados.

### Versión y datos

- Versión: `IDENTIFIER_PURPOSE_RULES_VERSION = "identifier-purpose-rules-v1"`.
- Tabla cerrada en `apps/desarrollo-seguro/worker/src/public-audit-v2-identifier-purpose-rules-table.ts`. Solo datos. Cada entrada: `providerId`, `hostnames`, `pathPrefix`, `paramNames[]` y `purpose: "tracking"`.
- Clasificador puro en `apps/desarrollo-seguro/worker/src/public-audit-v2-identifier-purpose-rules.ts`: `classifyIdentifierPurpose({ providerId, hostname, pathname, paramName })` → `"non_exempt_tracking" | "undetermined"`.

### Reglas de coincidencia

- Solo una coincidencia exacta con una entrada de la tabla es `non_exempt_tracking`. Todo lo demás es `undetermined`: se mide, pero no genera un identificador de finalidad no exenta.
- **Host:** exacto o subdominio por sufijo de dominio completo (`www.google-analytics.com` sí; `evilgoogle-analytics.com` y `google-analytics.com.evil.example` no).
- **Ruta:** exacta o bajo el prefijo por segmentos (`/g/collect` y `/g/collect/x` sí; `/g/collectx` y `/collection` no).
- **Parámetro:** nombre exacto, sin distinguir mayúsculas. El valor no se mira aquí: lo filtran las reglas de extracción (mínimo de 8 caracteres).
- Sin coincidencia por proveedor no listado: todo proveedor sin entradas es `undetermined`.

### Semilla

| Proveedor | Hosts | Rutas | Parámetro | Fuente |
| --- | --- | --- | --- | --- |
| `google-analytics` | `google-analytics.com`, `analytics.google.com` | `/g/collect` | `cid` | Documentación oficial de Google Analytics (Measurement Protocol, GA4). |
| `google-analytics` | las mismas | `/collect` | `cid` | Indicada por el desarrollador (2026-12-18). Pendiente: citar la fuente oficial de esta ruta concreta. |

### Proveedores pendientes de fuente oficial

No tienen entradas: todo su tráfico es `undetermined` hasta que se cite una fuente oficial revisada. Lista: Meta (Facebook Pixel), TikTok, Microsoft Ads (UET), HubSpot, Hotjar, Adobe Analytics, Yandex Metrica, Criteo, Taboola y cualquier otro proveedor del catálogo sin documentación revisada. HubSpot se clasifica por nombre y endpoint con lista cerrada, pero **mientras no haya fuente oficial, todo HubSpot es `undetermined`** (decisión del desarrollador).

### Integración en la medición

- `CookielessLoadRecorder` (una carga: primera, recarga o contexto limpio) extrae los parámetros identificadores con su nombre, en memoria, y clasifica cada uno con el host, la ruta y el proveedor de la petición.
- Solo las huellas `non_exempt_tracking` se registran. Una petición sin ninguna huella de ese tipo no entra en la primera carga, la recarga ni el contexto limpio. Por tanto, un proveedor cuyos identificadores son todos `undetermined` no aparece en `cookielessIdentifier.providers`, ni en las filas `identifier_transmission`, ni en la regla candidata.
- Las huellas `undetermined` **se miden**: la carga emite una vez el diagnóstico `purpose_undetermined` (etapa `request_fingerprint`), sin valores, nombres ni URLs.
- La regla candidata `tracker_identifier_candidate_before_choice_v1` (core) no cambia: sigue siendo candidata y su entrada son las filas que ya producen las pruebas.

### Contratos

- Sin cambios en `cookielessIdentifier`, en las filas `identifier_measurement` ni `identifier_transmission`, ni en el validador.
- La versión de reglas **no se publica**: no existe un campo adecuado en la evidencia o la medición, y esta pieza no amplía contratos. Queda como dato de código y de esta especificación.
- Nuevo código de diagnóstico interno `purpose_undetermined` (no es un fallo: se usa para medir).

### Límite conocido: Google Analytics por http en Chromium real

`google-analytics.com` y `analytics.google.com` están en la lista HSTS precargada de Chromium. Una petición `http://` a ese host recibe un 307 interno con `non-authoritative-reason: HSTS` (que el tracker retira), y la petición `https://` que la sustituye no llega al tracker en el laboratorio. Por eso, en Chromium real, los casos de Google Analytics por http no se pueden verificar: los cuatro tests de `public-audit-v2-browser-observation.chromium.integration.spec.ts` que los usan están marcados como `skip` con su motivo. La lógica sí está cubierta con páginas falsas (`public-audit-v2-cookieless-repeat.spec.ts`, `public-audit-v2-identifier-purpose-candidate.spec.ts`). El caso no HSTS (Hotjar, `undetermined`) sí se verifica en Chromium real.

Este mismo comportamiento puede afectar a una petición real `http://` de Google Analytics en producción (el tracker no ve la pierna `https`). Queda pendiente de análisis y de decisión del desarrollador; no se cambia aquí.

### Criterios de aceptación

- Tabla: solo hay entradas de `google-analytics` con `purpose: "tracking"`; hosts, rutas y parámetros en minúsculas; la versión es `identifier-purpose-rules-v1`.
- Clasificador (módulo): coincidencia exacta → `non_exempt_tracking`; subdominio legítimo → `non_exempt_tracking`; `evilgoogle-analytics.com` y `google-analytics.com.evil.example` → `undetermined`; ruta distinta o con prefijo engañoso → `undetermined`; parámetro distinto (`uid`, `_ga`) → `undetermined`; proveedor no listado (Meta, HubSpot, Hotjar, GTM) → `undetermined`.
- Integración (sin navegador): una petición de Google Analytics con `cid` guardado antes de la recarga produce `stored` y la regla candidata `tracking_identifier_candidate_stored`; un `cid` repetido y ausente del contexto limpio produce `repeated`; un `uid` de Google Analytics, o cualquier identificador de Hotjar, no produce proveedor ni candidato, y solo deja el diagnóstico `purpose_undetermined` sin valores; una petición con `cid` y `uid` cuenta solo el `cid`.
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
