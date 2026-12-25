# Peticiones a proveedores de rastreo tras rechazar (V2, paso 4 de 6)

Estado: candidato. Hallazgo no acreditado: se publica como candidato, sin precepto, sin multa, sin organismo y sin consecuencia legal. Decisión del desarrollador (2026-12-17).

Nota: revisión jurídica de interpretación y redacción concluida el 2026-12-18; la acreditación técnica sigue condicionada por el dictamen. Los candidatos C y D (esta regla y la de identificador) siguen sin precepto, sin multa y sin efecto en la nota.

Base de hechos: [`public-audit-v2-rejected-phase-facts.md`](public-audit-v2-rejected-phase-facts.md) (filas `third_party_request` de `rejected`/`after_action`, delta posterior al clic, publicadas desde el paso 2b).
Regla hermana (paso 5, con identificador): [`public-audit-v2-tracker-identifier-after-reject.md`](public-audit-v2-tracker-identifier-after-reject.md) (`tracker_identifier_after_reject_v1`).
Regla hermana, ya acreditada: [`public-audit-v2-legal-tracker-after-reject.md`](public-audit-v2-legal-tracker-after-reject.md) (`tracker_storage_after_reject_v1`, cookies y almacenamiento).
Regla A: [`public-audit-v2-legal-tracker-findings.md`](public-audit-v2-legal-tracker-findings.md).
Fuente transversal: [`legal-evidence-and-sanctions.md`](../legal-evidence-and-sanctions.md).

## Alcance

Convierte las peticiones a un host de un proveedor del catálogo curado de rastreo, medidas tras la acción de rechazo, en un **hallazgo candidato** («pendiente de confirmar»). No cubre cookies ni almacenamiento (eso es la regla hermana), ni peticiones medidas antes de elegir (regla B, bloqueada, ver más abajo), ni ramas `accept_withdraw`, ni las fases `accepted` y `after_withdrawal`.

No se requiere cookie ni inspección de parámetros: la petición a un host de un proveedor reconocido tras el rechazo es la señal objetiva. El parámetro identificador (`hasIdentifierParam`) se publica como hecho medido, pero no cambia si la fila cualifica.

## Regla: `tracker_request_after_reject_v1`

Código de hallazgo: `tracking_request_after_reject`. Un hallazgo por proveedor.

Una fila `third_party_request` cualifica cuando cumple todo lo siguiente:

- Fase `rejected`, checkpoint `after_action`, rama `reject`. Cualquier `outcome` (`completed`, `failed`, `blocked` o `pending`) cualifica; el código del hallazgo depende del resultado (ver «Reglas de resultado»).
- `recognition` no nula, `origin: "curated"`, `providerId` no nulo y categoría `analytics`, `advertising`, `heatmap` o `social`.
- Su proveedor no está en `PUBLIC_AUDIT_TRACKER_STORAGE_EXEMPTION_CANDIDATE_PROVIDERS_V1` (`google-tag-manager`, `matomo-cloud`). La lista y el criterio de reconocimiento son los compartidos con la regla A y la regla de cookies tras rechazar; no se duplican.

Reglas de resultado (`outcome`), por proveedor:

- Si existe al menos una petición `completed` del proveedor, el hallazgo es `tracking_request_after_reject` y cita solo las filas `completed`, en orden de medición, sin duplicados.
- Si no hay ninguna `completed`, pero sí filas `failed`, `blocked` o `pending`, el hallazgo es `tracking_request_attempt_after_reject` y cita esas filas.
- Nunca aparecen los dos códigos para el mismo proveedor. Una petición bloqueada por el propio auditor o no completada no es una transmisión efectuada: su copy dice que la petición no llegó a completarse.
- Criterio de petición efectuada (decisión 2026-12-18): una `completed` cuenta como efectuada solo si hubo respuesta real del servidor. La redirección interna de Chromium por HSTS (307 con `non-authoritative-reason: HSTS`) no sale a la red y no es una petición al proveedor: la observación no la registra como fila, así que no cualifica ni como `completed` ni como intento. La petición `https` que la sustituye sí es una fila propia. Un proveedor cuya única pierna fuera esa redirección no produce hallazgo.

Reglas de agrupación:

- Un hallazgo por `providerId`, ordenado por proveedor (texto ascendente).
- Las referencias del hallazgo son las filas que cualifican del proveedor para su código, en orden de aparición en la medición, sin duplicados.
- Una fila `cookie` o `web_storage` nunca cualifica para esta regla.

### Atributos del hallazgo

- `classification: "legal"`, `phase: "rejected"`, `status: "candidate"`, `certainty: "possible"`, `severity: "grave"`.
- `sourceRefs: []` y `legalBasisRefs: []`. Sin precepto.
- Sin `legalConsequences`: la consecuencia legal solo existe para hallazgos acreditados.
- Un grupo de hechos (`causalRuleRef: tracker_request_after_reject_v1`) que cita las mismas filas. Su severidad en la rúbrica es `none` porque la rúbrica solo acredita hallazgos `accredited` con certeza `confirmed`: el candidato no modifica la nota.
- Severidad `grave` es criterio interno del informe y se mantiene por coherencia con la regla hermana; si la revisión jurídica cambia la calificación, la regla se reabre.

### Copy publicado

- Código `tracking_request_after_reject` (peticiones completadas).
- Título: «Peticiones a proveedores asociados a tecnologías de seguimiento tras rechazar el consentimiento».
- Descripción: «Después de ejecutar el rechazo del consentimiento se observaron peticiones a dominios asociados a proveedores de analítica, publicidad o mapas de calor. La evidencia disponible no acredita por sí sola el almacenamiento o acceso no autorizado a información del equipo terminal. No se atribuye una infracción legal.»
- La descripción no califica el hecho como incumplimiento ni menciona multa ni precepto; su frase «No se atribuye una infracción legal» es negativa. El copy de la regla hermana no cambia.

### Código de intento: `tracking_request_attempt_after_reject`

- Mismo régimen de candidato: `classification: "legal"`, `phase: "rejected"`, `status: "candidate"`, `certainty: "possible"`, `severity: "grave"`, sin `sourceRefs`, sin `legalBasisRefs`, sin consecuencia legal, con un grupo de hechos `causalRuleRef: tracker_request_after_reject_v1` (la misma regla; no hay regla nueva).
- Título: «Intentos de conexión a proveedores asociados a tecnologías de seguimiento tras rechazar el consentimiento».
- Descripción: «Después de ejecutar el rechazo del consentimiento se observó un intento de conexión a dominios asociados a proveedores de analítica, publicidad o mapas de calor. La petición no llegó a completarse, por lo que no se acredita transmisión alguna. La evidencia disponible no acredita por sí sola el almacenamiento o acceso no autorizado a información del equipo terminal. No se atribuye una infracción legal.»

### Presentación

- Aparece solo en la sección «Pendiente de confirmar» del informe, con su certeza («Posible») y su fase («Tras rechazar»).
- No aparece en la lista de hallazgos acreditados, en «Alcance jurídico y metodología», ni en el resumen.
- Mantiene la frase «Este candidato no se presenta como hecho acreditado y no forma parte de la puntuación.»

### Validación causal

`validatePublicAuditCausalGroupV1` recalcula el grupo desde la medición. Acepta el grupo solo si:

- El hallazgo es legal, candidato, de certeza `possible`, de fase `rejected` y su código es el que corresponde al resultado medido del proveedor (`tracking_request_after_reject` si hay completadas; `tracking_request_attempt_after_reject` si no).
- Sin precepto: `sourceRefs` y `legalBasisRefs` vacíos.
- Sus `evidenceRefs` coinciden exactamente con las filas que la medición acredita para ese proveedor, y las del grupo también.
- Severidad igual a la calculada.
- Cada fila publicada es `third_party_request` con el mismo hostname, fase, resultado y reconocimiento que la medición.

## Regla B bloqueada (sin cambios)

La petición a un tercero antes de elegir sin cookie propia sigue bloqueada. No está definido precepto para ella. Esta regla no la resuelve: solo cubre peticiones posteriores al rechazo.

## Criterios de aceptación

1. Una petición `third_party_request` curada de analítica o publicidad medida tras rechazar produce un hallazgo candidato por proveedor, con `status: "candidate"`, certeza `possible`, sin `sourceRefs`, sin `legalBasisRefs` y sin consecuencia legal.
2. Varias peticiones del mismo proveedor se citan en un único hallazgo, en orden de medición.
3. No cualifican: filas `cookie` y `web_storage`; filas de rama `accept_withdraw`; fase distinta de `rejected`; checkpoint distinto de `after_action`; origen `seed`; sin reconocimiento; categorías no necesarias; `google-tag-manager` y `matomo-cloud`.
4. Sin filas que cualifiquen, el resultado es vacío y el informe es idéntico al actual (regresión).
5. El candidato no cambia la nota, no cambia el resumen (`confirmed_legal_violation` solo lo produce un hallazgo acreditado) y no aparece en «Alcance jurídico y metodología».
6. El validador rechaza fase, código, certeza, severidad, referencias, hostname o reconocimiento distintos, y filas medidas ausentes.
7. El informe con una petición tras rechazar y sin cookies acreditadas valida con `parsePublicAuditPublishedReportV2`; su resumen y su nota son los de la misma medición sin la petición.
8. La vista muestra el candidato en «Pendiente de confirmar» con el copy anterior.
9. Solo completadas: un proveedor con peticiones `completed` produce `tracking_request_after_reject` citando solo esas filas.
10. Solo bloqueadas: un proveedor con peticiones `blocked` (sin completadas) produce `tracking_request_attempt_after_reject` citando esas filas; el copy dice que la petición no llegó a completarse.
11. Mezcla: un proveedor con completadas y bloqueadas produce solo `tracking_request_after_reject`, citando solo las completadas. Nunca ambos códigos para el mismo proveedor.
12. Fallida y pendiente: `failed` y `pending`, sin completadas, producen `tracking_request_attempt_after_reject` con todas esas filas.
13. El validador rechaza el código de intento cuando el proveedor tiene peticiones completadas, y el código de completadas cuando solo hay intentos.
15. Pierna interna de HSTS: una redirección interna de Chromium por HSTS no genera fila; un proveedor con solo esa pierna no produce hallazgo, y con la petición `https` posterior completada produce `tracking_request_after_reject` citando solo esa petición.
14. Un informe con una petición bloqueada tras rechazar valida y no cambia resumen ni nota respecto de la misma medición sin ella.

## Límites

- Sin dependencias nuevas.
- Sin cambios en la observación, en el procesador ni en las fases `accepted` y `after_withdrawal`.
- Sin revisión jurídica no se añade precepto, multa, organismo ni `legalConsequences`. Cambiar ese estado requiere decisión del desarrollador y revisión jurídica.
