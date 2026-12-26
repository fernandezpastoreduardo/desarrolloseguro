# Peticiones con identificador a proveedores de rastreo tras rechazar (V2, paso 5 de 6)

Estado: candidato. Hallazgo no acreditado: se publica como candidato, sin precepto, sin multa, sin organismo y sin consecuencia legal. Decisión del desarrollador (2026-12-17).

Nota: revisión jurídica de interpretación y redacción concluida el 2026-12-18; la acreditación técnica sigue condicionada por el dictamen. Los candidatos C y D (esta regla y la de peticiones) siguen sin precepto, sin multa y sin efecto en la nota.

Hermana del paso 4: [`public-audit-v2-tracker-request-after-reject.md`](public-audit-v2-tracker-request-after-reject.md) (`tracker_request_after_reject_v1`, código `tracking_request_after_reject`). Este hallazgo reutiliza su criterio de cualificación y añade el parámetro identificador.
Base de hechos: [`public-audit-v2-rejected-phase-facts.md`](public-audit-v2-rejected-phase-facts.md).
Observación del parámetro: [`public-audit-v2-browser-observation.md`](public-audit-v2-browser-observation.md) (`hasIdentifierParam`).
Regla de cookies tras rechazar, ya acreditada: [`public-audit-v2-legal-tracker-after-reject.md`](public-audit-v2-legal-tracker-after-reject.md).
Fuente transversal: [`legal-evidence-and-sanctions.md`](../legal-evidence-and-sanctions.md).

## Alcance

Convierte las peticiones a un host de un proveedor del catálogo curado de rastreo, medidas tras la acción de rechazo y cuya URL llevaba un parámetro identificador de usuario o de cliente, en un **hallazgo candidato** («pendiente de confirmar»). No cubre las peticiones sin identificador (eso es la regla del paso 4), ni cookies ni almacenamiento, ni peticiones antes de elegir, ni las ramas `accept_withdraw` ni las fases `accepted` y `after_withdrawal`.

El parámetro se mide con `hasIdentifierParam`: es `true` si algún parámetro de consulta cuyo nombre, en minúsculas, está en la lista cerrada de nombres que cuentan tiene un valor no vacío (tras quitar espacios). `?id=` o `?gclid=` sin valor dan `false`; en un parámetro repetido basta con que uno de los valores no esté vacío. Nunca se guardan URL, nombres ni valores de parámetros.

### Grupos de nombres (decisión tras el dictamen jurídico de 2026-12-18)

La lista vive en un módulo propio del worker (`public-audit-v2-identifier-param-names.ts`) y se divide en cuatro grupos cerrados. El dictamen los clasifica; la lista es un detector preliminar y no prueba que se transmita un identificador personal.

| Grupo | Nombres | ¿Cuenta por sí solo? |
|---|---|---|
| Clic publicitario | `gclid`, `fbclid`, `msclkid`, `ttclid` | Sí |
| Usuario o cliente | `uid`, `user_id`, `userid`, `cid`, `clientid`, `client_id`, `_ga`, `visitor` | Sí |
| Sesión | `sid`, `sessionid` | Sí |
| Ambiguos | `id` (puede ser un recurso), `vid` (un vídeo), `cd` (una dimensión de analítica) | No |

Regla de ambiguos: un parámetro del grupo ambiguo **no basta por sí solo** para que `hasIdentifierParam` sea `true`. Solo cuenta si, además, hay otro parámetro de los grupos que cuentan con valor no vacío. Así, `?id=5`, `?vid=9` o `?cd=1` dan `false`, y `?id=5&uid=7` da `true`. Los tres grupos que cuentan marcan `true` con cualquier valor no vacío.

El contrato no cambia: `hasIdentifierParam` sigue siendo un booleano, y no se publican nombres, valores ni URLs. El cambio afecta también al campo `hasIdentifierParam` de las peticiones de terceros medidas antes de elegir, que deja de marcar `true` por `id`, `vid` o `cd` solos. El campo ya viaja en la medición (`deterministicMeasurements`) y en la evidencia publicada de `third_party_request`; esta regla no añade campos.

## Regla: `tracker_identifier_after_reject_v1`

Código de hallazgo: `tracking_identifier_request_after_reject`. Un hallazgo por proveedor.

Una fila `third_party_request` cualifica cuando cumple todo lo siguiente:

- Fase `rejected`, checkpoint `after_action`, rama `reject`.
- `outcome === "completed"` o `"blocked"`. El intento que bloqueó el análisis cuenta (la página generó la petición); una fallida o pendiente no cualifica. Un proveedor cita sus filas completadas y, solo si no tiene ninguna, las bloqueadas. `hasIdentifierParam` mira solo la URL: el cuerpo no se inspecciona y el texto no afirma nada sobre él.
  Una redirección interna de Chromium por HSTS (307 con `non-authoritative-reason: HSTS`) no es una petición efectuada: la observación no la registra como fila, así que tampoco cualifica. Cuenta la petición `https` que la sustituye, si lleva identificador y tuvo respuesta real.
- `hasIdentifierParam === true`.
- `recognition` no nula, `origin: "curated"`, `providerId` no nulo y categoría `analytics`, `advertising`, `heatmap` o `social`.
- Su proveedor no está en `PUBLIC_AUDIT_TRACKER_STORAGE_EXEMPTION_CANDIDATE_PROVIDERS_V1` (`google-tag-manager`, `matomo-cloud`). La lista y el criterio de cualificación son los compartidos con el paso 4; no se duplican.

Reglas de agrupación:

- Un hallazgo por `providerId`, ordenado por proveedor (texto ascendente).
- Las referencias del hallazgo son solo las filas con identificador del proveedor, en orden de medición, sin duplicados.
- Si un proveedor tiene peticiones con y sin identificador, este hallazgo cita solo las que llevan identificador. El hallazgo del paso 4 sigue citando todas. Ninguno suprime al otro.
- Una fila `cookie` o `web_storage` nunca cualifica.

### Atributos del hallazgo

- `classification: "legal"`, `phase: "rejected"`, `status: "candidate"`, `certainty: "possible"`, `severity: "grave"`.
- `sourceRefs: []` y `legalBasisRefs: []`. Sin precepto.
- Sin `legalConsequences`.
- Un grupo de hechos (`causalRuleRef: tracker_identifier_after_reject_v1`) que cita las mismas filas. Su severidad en la rúbrica es `none`: el candidato no modifica la nota.

### Copy publicado

- Código `tracking_identifier_request_after_reject`.
- Título: «Peticiones con parámetros potencialmente identificativos tras rechazar el consentimiento».
- Descripción: «Después de ejecutar el rechazo del consentimiento se observaron peticiones a proveedores asociados a tecnologías de seguimiento que incluían parámetros habitualmente utilizados para transportar identificadores. La presencia de dichos parámetros no acredita por sí sola la transmisión de identificadores personales ni la existencia de una infracción legal.»
- La descripción no califica el hecho como incumplimiento ni menciona multa ni precepto.

### Presentación

- Aparece solo en «Pendiente de confirmar», con certeza «Posible» y fase «Tras rechazar».
- No aparece en la lista de hallazgos acreditados, en «Normativa y procedimiento», ni en el resumen.
- Mantiene la frase «Este candidato no se presenta como hecho acreditado y no forma parte de la puntuación.»

### Validación causal

`validatePublicAuditCausalGroupV1` recalcula el grupo desde la medición. Acepta el grupo solo si:

- El hallazgo es legal, candidato, de certeza `possible`, de fase `rejected` y código `tracking_identifier_request_after_reject`, sin `sourceRefs` ni `legalBasisRefs`.
- Sus `evidenceRefs` coinciden exactamente con las filas con identificador que la medición acredita para ese proveedor, y las del grupo también.
- Severidad igual a la calculada.
- Cada fila publicada es `third_party_request`, de fase `rejected`, resultado `completed`, con `hasIdentifierParam: true`, el mismo hostname y el mismo reconocimiento que la medición.

## Criterios de aceptación

1. Una petición `third_party_request` curada de analítica o publicidad, medida tras rechazar con `hasIdentifierParam: true`, produce un hallazgo candidato por proveedor, con `status: "candidate"`, certeza `possible`, sin `sourceRefs`, sin `legalBasisRefs` y sin consecuencia legal.
2. Varias peticiones con identificador del mismo proveedor se citan en un único hallazgo, en orden de medición.
3. No cualifican: `hasIdentifierParam: false`; resultado `failed` o `pending`; cookies y almacenamiento; ramas `accept_withdraw`; fase distinta de `rejected`; checkpoint distinto de `after_action`; origen `seed`; sin reconocimiento; categorías no necesarias; `google-tag-manager` y `matomo-cloud`.
4. Un proveedor con peticiones con y sin identificador produce este hallazgo con las filas con identificador y el del paso 4 con todas.
5. Sin filas que cualifiquen, el resultado es vacío y el informe es idéntico al actual (regresión).
6. El candidato no cambia la nota, no cambia el resumen y no aparece en «Normativa y procedimiento».
7. El validador rechaza fase, código, certeza, severidad, referencias (incluidas las filas sin identificador), hostname, reconocimiento o marca de identificador distintos, y filas medidas ausentes. No acepta el grupo del paso 4 como propio.
8. El informe con una petición con identificador tras rechazar y sin cookies acreditadas valida con `parsePublicAuditPublishedReportV2`. Su resumen y su nota son los de la misma medición sin esa petición, y no tiene consecuencias legales.
9. La vista muestra el candidato en «Pendiente de confirmar» con el copy vigente.
10. `hasIdentifierParam` es `false` para `?gclid=`, `?uid=+` y `?id=%20`, y `true` para `?uid=42&id=`. Los nombres en mayúsculas se comparan en minúsculas (`?UID=1`, `?GCLID=abc`). Ningún valor se guarda ni se devuelve.
10a. Cada grupo que cuenta (clic publicitario, usuario o cliente, sesión) marca `true` con un valor no vacío: `?fbclid=1`, `?uid=abc`, `?sid=7`.
10b. Los nombres ambiguos solos no marcan `true`: `?id=5`, `?vid=9` y `?cd=1` dan `false`. Combinados con un nombre que cuenta, sí: `?id=5&uid=7` da `true`.
10c. Un nombre ambiguo con valor vacío no cambia el resultado de los demás parámetros: `?id=&uid=` da `false`.
11. Una petición con identificador bloqueada tras rechazar produce este hallazgo si el proveedor no tiene ninguna completada; una fallida o pendiente no lo produce (el del paso 4 sí puede existir, con código de intento).
12. Un proveedor con una petición con identificador completada y otra bloqueada cita solo la completada.
13. Si todas las filas citadas son bloqueadas, el texto publicado dice que la web intentó transmitir y que el análisis bloqueó el envío (provisional, INT-2).

## Límites

- Sin dependencias nuevas.
- Sin cambios en la observación ni en el procesador. Solo cambia la clasificación de nombres de la lista, según los grupos de esta especificación.
- Sin revisión jurídica no se añade precepto, multa, organismo ni `legalConsequences`. Cambiar ese estado requiere decisión del desarrollador y revisión jurídica.
