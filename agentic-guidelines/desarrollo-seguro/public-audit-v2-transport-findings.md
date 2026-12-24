# Hallazgos técnicos de transporte en V2 (corte 3b-3)

## Alcance

Dos hallazgos técnicos acreditados del informe V2 que nacen de la medición de transporte que V2 ya ejecuta. Ninguno lleva precepto legal (`classification: "technical"`, `legalBasisRefs: []`, `sourceRefs: []`). No tocan `/app/`, la auditoría privada ni los reportes V1.

| Hallazgo | Código de hallazgo | Regla causal | Gravedad | Tope de nota |
| --- | --- | --- | --- | --- |
| A. Protocolos TLS obsoletos aceptados | `tls_obsolete_protocols_accepted` | `tls_obsolete_protocols_v1` | moderate | ninguno |
| B. Sin redirección a HTTPS o final en HTTP | `https_redirect_missing` | `https_redirect_missing_v1` | grave | 50 |

## Decisiones del desarrollador

1. **A (2026-12-23):** V2 mide si el dominio acepta TLS 1.0 y TLS 1.1 (el control V1 `DS-TLS-02`). Se publica **un solo** hallazgo técnico que lista en el detalle las versiones aceptadas. Gravedad moderada, sin tope de nota.
2. **B (2026-12-23):** V2 mide la transición http→https con la evidencia `http`. Se publica un hallazgo técnico acreditado cuando la versión `http://` sirve contenido sin redirigir a `https://`, o cuando la cadena de redirecciones termina en `http://`. Gravedad grave con tope de nota 50, igual que los problemas de certificado.
3. **B, corrección de premisa (2026-12-23):** el borrador inicial pedía una petición HEAD/GET adicional a `http://<dominio>`. Al revisar el código se comprobó que `DS-HTTP-01` ya abre esa petición como primer paso (`requestPinnedHttpUpgrade`, `worker/src/pinned-http-upgrade.ts`) y que el adaptador V2 la descartaba cuando `finalScheme` era `http`. **Decidido por el desarrollador tras corregir la premisa: se reutiliza la petición de DS-HTTP-01, sin petición adicional.** El adaptador conserva `finalScheme: "http"` como evidencia `http`.
4. **Textos:** los títulos y descripciones nuevos son provisionales y no bloquean. Se añaden a `textos-a-comprobar-por-el-abogado.md`.
5. **Sin preceptos legales ni sanciones** en el copy ni en la evidencia.

## Reglas comunes

1. Sin evidencia no hay hallazgo: medición no disponible, timeout, presupuesto agotado, IP no pública, handshake incompleto o fallo propio del análisis nunca producen hallazgo (norma de los cortes 3b).
2. Un hallazgo solo se acredita desde hechos medidos en la fase `before_consent`, checkpoint `initial`. La validación causal recalcula el hallazgo desde esos hechos; un hecho manipulado no lo acredita.
3. La versión de `/app/` (V1) no cambia: el perfil `domain-v1…v5` conserva sus sondas exactas.

## A. Protocolos TLS obsoletos aceptados

### Medición

- `DS-TLS-01` gana dos campos booleanos, `tls10Accepted` y `tls11Accepted`, que solo existen cuando el perfil `transport-v1` pide la sonda de versiones. `true` = el handshake HTTPS con esa versión se completó; `false` = el servidor la rechazó (`tls_handshake_failed`); ausente = no medido (error propio, timeout, presupuesto).
- Para `transport-v1` la opción `probeTlsVersions` pasa a `true`. Los perfiles `domain-v1…v5` no cambian.
- La sonda de versiones prueba las cuatro versiones (TLS 1.0 a 1.3) reutilizando `TLS_VERSION_PROBES`. Cuatro peticiones extra están dentro del presupuesto de 24 peticiones por análisis; el informe debe comprobarlo.
- Si el presupuesto se agota durante las sondas, `DS-TLS-01` queda no disponible. Es el comportamiento actual del presupuesto y no se cambia.

### Reglas

1. Hallazgo si `tls10Accepted === true` o `tls11Accepted === true`. Un solo hallazgo, con todas las versiones aceptadas en su evidencia (`tls` por versión).
2. Sin hallazgo si ambos valores son `false` o ausentes.
3. Gravedad `moderate`, certeza `confirmed`, sin tope de nota.

### Contrato publicado de las versiones

- El hallazgo publicado lleva `acceptedVersions`: lista cerrada de los valores `"TLS 1.0"` y `"TLS 1.1"`, en ese orden fijo, sin texto libre, sin duplicados ni listas vacías. Solo existe en `tls_obsolete_protocols_accepted`; es obligatoria en el hallazgo acreditado y prohibida en el resto de hallazgos. Un candidato puede omitirla.
- Se proyecta desde la evidencia acreditada: `"TLS 1.0"` si `tls10Accepted === true`, `"TLS 1.1"` si `tls11Accepted === true`, sobre las mismas filas que el hallazgo.
- La validación causal compara la lista con la que sale de las mediciones; una lista distinta o ausente invalida el grupo. El contrato V1 (`public-audit-findings-v1`) no cambia para los demás códigos.

### Textos publicados (dictamen 21, A.1)

- Título: «El servidor acepta versiones obsoletas de TLS».
- Descripción: «Durante el análisis se comprobó que el servidor acepta conexiones mediante versiones obsoletas de TLS ([versiones detectadas]), que no se recomiendan para proteger las comunicaciones actuales.». El marcador se rellena con `acceptedVersions` unidas por « y » (`TLS 1.0 y TLS 1.1`).
- La resolución de copia exige una lista cerrada no vacía; sin ella lanza `public_audit_tls_versions_missing` y no publica una descripción por defecto. Los presentadores pasan `acceptedVersions` del hallazgo.

### Criterios de aceptación

- Core: campos nuevos en la evidencia `tls` (medición, captura y publicación), evaluación `tls_obsolete_protocols_accepted` con `acceptedVersions`, copy con literales del dictamen y marcador, regla causal y validación causal con válidos y manipulados (lista distinta, ausente).
- Web: el informe muestra título y descripción del dictamen con las versiones acreditadas (`technical-findings-presenter.spec.ts`).
- Worker: el adaptador transmite los campos; el agregado publica el hallazgo solo si hay versión obsoleta aceptada; el perfil `transport-v1` pide la sonda y `domain-v1…v5` no cambian.
- Recorrido integrado: un servidor que acepta TLS 1.0 produce el hallazgo; uno que solo acepta 1.2/1.3 no lo produce.

## B. HTTP sin cifrar (corte: variante A y HSTS)

Decisiones del desarrollador (modales, 2026-12-23) y dictamen n.º 22 (aprobado). Este corte cubre solo la variante A y HSTS. Las variantes B (navegación final en HTTP) y C (HTTPS redirige a HTTP) quedan en `wanna-bes.md` hasta autorizar medir la cadena. No se añade ninguna petición nueva.

### Contrato y medición

- La fuente es la respuesta de `DS-HTTP-01` (`GET http://<host>:80/`) que ya existe.
- La portada respondida por `http://` NO entra en el bundle de captura ni en la navegación: el contrato de `navigation-events` no se relaja. El hallazgo se publica desde una medición de transporte separada. Cómo representar esa medición en el contrato de la run (nueva evidencia de transporte, su parser, evidencia publicada y validación causal) requiere decisión previa del desarrollador, porque toca contratos de core.
- Tampoco cambia `DS-HTTP-01` para la portada en `https`.

### Composición del hecho de transporte (tarea 2)

- El hecho `transport_http_homepage` (tipo y parser en core, `public-audit-transport-http-homepage-v2.ts`) entra en `deterministicMeasurements.evidence` de la run solo si el llamador lo aporta. Sin él (bandera apagada, por defecto) la run, el informe y el golden no cambian.
- El hecho se construye desde la respuesta de DS-HTTP-01 ya existente, solo si `finalScheme` es `http` con estado numérico (`buildTransportHttpHomepageFactV2`). No hay peticiones nuevas.
- El hecho es autocontenido: lleva `hostname`, `observedAt` y `statusCode`, y su validez la fija su parser (más: UUID, ventana temporal de la run y host de la run). No se cruza con el bundle de captura ni con la navegación, que no se tocan.
- Evidencia publicada (tarea 3a): el hecho se publica como fila `transport_http_homepage` (`type`, `hostname`, `scheme` `http`, `statusCode`, `phase` `before_consent`, sin cuerpo ni cabeceras). El proyector la construye directamente desde la medición (no hay fila de captura que correlacionar) y el validador del informe la acepta vía `parsePublicAuditPublishedEvidenceV1`. Con la bandera apagada no aparece ninguna fila y el golden no cambia. Su presentación y el hallazgo llegan en tareas posteriores.
- Persistencia revisada: la restricción `ds_public_audit_reports_v2_aggregate_check` (migración 090) solo valida versión de política, identificador de run, host y versión del contrato de captura; ninguna restricción enumera tipos de evidencia V2. La run se guarda como JSON y la validación del tipo ocurre en core al publicar. No hace falta migración para este tipo.
- Prueba con socket real (`public-audit-transport-http-homepage-socket-v2.spec.ts`): un servidor HTTP de loopback responde 200 por HTTP; la sonda DS-HTTP-01 existente se ejecuta sin cambios (solo se redirige el destino de la conexión a loopback) y el hecho resultante lleva a hallazgo variante A.
- Pendiente antes de activar la bandera: validar con `pnpm ci:verify postgres` (tarea aparte) y la regla/hallazgo de la variante A (tarea 3b).

### Regla (variante A)

1. Hallazgo solo si la respuesta de la portada por `http://` es 2xx: el servidor sirvió contenido sin redirigir a HTTPS. Certeza `confirmed`, gravedad `grave`, `classification: "technical"`, sin preceptos ni fuentes.
2. Sin hallazgo si la respuesta es 3xx (no se sigue el destino; corresponde a B/C), si HTTP solo devuelve error 4xx/5xx o un rechazo de conexión, si HTTP está deshabilitado y HTTPS funciona. Estos casos se muestran como «Evaluada — Sin hallazgo», sin bloque público. El código HTTP por sí solo no decide: importa el contenido servido.
3. Timeout: «No concluyente». Error de herramienta: «No evaluada».
4. Tope de nota 50 con el literal técnico del descargo D (ver «Cableado de topes de transporte»).

Implementado (tarea 3b, tras la bandera apagada): regla `https_redirect_missing_v1` en el catálogo y en la tabla de dimensiones (`outside_initial`); validación causal (`validateHttpsRedirectMissingGroup`) que recalcula el hallazgo desde las filas `transport_http_homepage` de la run y exige la fila publicada con el mismo host y código; copy `https_redirect_missing` con título y variante A literales y la nota de origen en la descripción; la dirección se sustituye en presentación por `http://<host>/`. El agregado añade el hallazgo solo con filas transport presentes. El tope de 50 llega en la tarea c, no aquí.
Pruebas: validación causal (6 casos), copy (3), agregado (200 produce el hallazgo, 404 no, sin entrada no cambia), presentación web (dirección sustituida, nota visible) y golden sin cambios.

### Dictámenes 31-33: exposición efectiva para el tope (decidido por el abogado)

Sustituye, en lo que contradiga, la regla de la variante A: una redirección correcta de HTTP a HTTPS **no genera tope**. El tope `https_redirect_missing` (50) solo procede con exposición efectiva (dictamen 33: también una redirección a otro dominio no topa por sí sola, salvo destino HTTP, TLS inválido o exposición independiente). Hechos que constituyen exposición:

- contenido servido por HTTP (respuesta 2xx sobre `http://` sin redirigir): **sí** tope;
- navegación que termina en HTTP: **sí** tope (no cubierto por la sonda actual, ver «Pendiente»);
- redirección HTTPS→HTTP: **sí** tope (no cubierto por la sonda actual, ver «Pendiente»);
- redirección correcta HTTP→HTTPS, o a otro dominio con destino HTTPS: **no** tope por sí sola;
- certificado inválido que impide HTTPS autenticado: tope TLS (dictamen 24), no este; no se activa en esta unidad;
- hechos no concluyentes (observación desconocida o fallida, sin código de estado o sin esquema final): **no** tope.

Trazado actual (I1, 2026-12-24): la sonda `DS-HTTP-01` (GET a `http://<host>/`, `worker/src/pinned-http-upgrade.ts`) solo sigue una redirección a HTTPS. Si la redirección se sigue a HTTPS, el esquema final es `https` y no se construye hecho. Si la respuesta es 3xx sin seguir, el hecho existe pero el hallazgo solo acredita 2xx. Solo una 2xx con `finalScheme` `http` genera `transport_http_homepage` (`worker/src/public-audit-transport-http-homepage-fact-v2.ts`) y el hallazgo `https_redirect_missing` grave (`core/src/public-audit-transport-http-homepage-v2.ts`), que `buildPublicAuditScoreV3PublicationSource` convierte en tope de 50. Pruebas: `core/src/public-audit-transport-http-homepage-v2.spec.ts` y `worker/src/public-audit-transport-http-homepage-fact-v2.spec.ts`.

Pendiente, no implementado en I1: detectar «navegación que termina en HTTP» (3xx sobre HTTP cuyo destino es `http://`, hoy no seguido) y «redirección HTTPS→HTTP» (la sonda HTTPS no registra un destino HTTP). Requieren cambio de sonda y se tratan aparte.

Texto del tope (dictamen 31; literales de exposición aprobados por el dictamen 34): ver `textos-a-comprobar-por-el-abogado.md` y `buildPublicAuditTechnicalCapNoteV1` (`core/src/public-audit-technical-cap-note-v1.ts`).

Dictamen 34 (prevalece): exposición = contenido servido por HTTP, navegación que termina en HTTP, datos en petición HTTP o recursos por HTTP. Una 3xx a `http://` sola NO es exposición. HTTP→HTTP a otro host es un hecho técnico sin tope.

### Literales (aprobados, dictamen n.º 22)

- Título: «El sitio sirve su contenido mediante HTTP sin cifrar».
- Variante A: «Durante el análisis se comprobó que, al acceder a [dirección examinada] mediante HTTP, el servidor sirvió contenido sin redirigir la conexión a HTTPS.»
- Nota de origen, visible junto al hallazgo (no solo en el detalle técnico): «Este resultado describe el comportamiento del servidor ante una solicitud directa de la herramienta de análisis. El comportamiento de un navegador que aplique una política HSTS puede ser diferente.»

### HSTS (RFC 6797)

Se registra por separado el comportamiento del servidor y el del navegador.

- Activa: «Se identificó una política HSTS activa en la respuesta HTTPS examinada.» Solo con una cabecera válida recibida por HTTPS y `max-age > 0` (dictamen 24 §2; sustituye al literal del dictamen 22 «Durante el análisis se identificó…»).
- No observada (ausente o solo HTTP): «No se identificó una cabecera HSTS activa en las respuestas HTTPS examinadas.»
- No conforme (cabecera inválida): «No se identificó una política HSTS activa en la respuesta HTTPS examinada porque la cabecera observada no cumplía la sintaxis aplicable.» (dictamen 24 §2, sustituye al literal de no observada que fijó el dictamen 23 B1 para cabecera inválida).
- `max-age=0`: «La respuesta HTTPS observada indicaba max-age=0, valor que desactiva la política HSTS para el host.» (dictamen 24 §2, sustituye al texto del dictamen 23 B1).
- No evaluada: «No se ha podido determinar la existencia de una política HSTS activa.»
- Dictamen 23 (B1): el motivo interno (solo HTTP, inválida, `max-age=0`, ausencia) se distingue en el evaluador. La presentación de los literales llega con HSTS-3.

### Dictamen 24 §2: HSTS con preload y valor (decidido por el abogado, sustituye la decisión previa)

Texto íntegro en `legal-dictamen-24-tls-hsts-storage-logs-t7-t1.md`. Resuelve TR-B6 y sustituye la decisión previa de tratar `preload` con valor como cabecera no conforme.

| Caso | Decisión del evaluador | Literal publicado |
|---|---|---|
| Activa (`max-age=600; includeSubDomains`) | `active` | Activa |
| Ausente por HTTPS | `not_observed` (motivo `absent`) | «No se identificó una cabecera HSTS en las respuestas HTTPS examinadas.» (dictamen 25 §2) |
| Solo HTTP, aunque sea válida | `not_observed` (`http_only`) | «Se observó una cabecera HSTS únicamente en una respuesta HTTP. Las cabeceras HSTS recibidas por HTTP no establecen una política HSTS válida.» (dictamen 25 §2) |
| `max-age=0` | `not_observed` (`max_age_zero`) | `max-age=0` |
| `preload` sin valor | se ignora; `max-age` válido activo | Activa |
| `preload=1` (valor) | `active`, `preloadObserved = true`; no se afirma inclusión en preload | Literal de activa + nota de método de preload (dictamen 25 §2; sustituye al literal combinado del dictamen 24) |
| `includeSubDomains=1` | cabecera no conforme (`invalid_header`), no activa | No conforme |
| `includeSubDomains` repetida | cabecera no conforme; no se elige ninguna repetición | No conforme |
| `preload` repetida (con o sin valor) | cabecera no conforme | No conforme |
| `max-age` duplicado, no numérico, vacío o ausente | cabecera no conforme | No conforme |
| Varias cabeceras HSTS | se evalúa la primera (RFC 6797 §8.1); si es válida, activa | Literal de la primera + «Se observaron varias cabeceras HSTS. La evaluación se realizó sobre la primera, conforme al RFC 6797 §8.1.» como nota de método |
| Mayúsculas, espacios alrededor de `;` | se tratan como antes (sin distinguir mayúsculas; OWS tolerado) | Según el caso |
| Espacios alrededor de `=` (`max-age = 31536000`, `includeSubDomains =`, `preload= 1`) | cabecera completa no conforme (`invalid_header`), no activa (dictamen 25 §2; sustituye la tolerancia del dictamen 24) | No conforme |
| Directiva desconocida | se ignora (RFC 6797 §6.1) | Según el caso |

- Regla de conflicto: «decidido por el abogado, sustituye a la decisión previa». La cabecera con `preload=1` nunca se publica como no conforme ni como inclusión en lista preload. La nota de preload queda en el evaluador (`methodNotes`, `preloadObserved`); la fila publicada `transport_hsts_policy` solo lleva `state`, `maxAgeSeconds` e `includeSubDomains`, así que la nota de preload y la de método se publican con HSTS-3.
- Contrato estricto: ante datos mal formados el evaluador falla cerrado y no «arregla» cabeceras.
- Lectura NUEVA solo para V2 (`max-age`, `includeSubDomains`, vía HTTPS o HTTP). El booleano `hsts` de `DS-HDR-01` y todo lo que use V1 o `/app/` no cambia.

### Dictamen 25 §2: HSTS (decidido por el abogado, sustituye la decisión previa del dictamen 24)

Texto íntegro en `legal-dictamen-25-logs-hsts-t7-t1.md` (2026-12-24). Donde choque con el dictamen 24, prevalece el 25 (norma 32) y se registra aquí.

- **Espacios alrededor de `=` dentro de una directiva** (`max-age = 31536000`, `includeSubDomains =1`, `preload= 1`): ya no se toleran. La cabecera completa es no conforme (`invalid_header`), no activa. Sustituye la tolerancia del dictamen 24. Los espacios alrededor de `;` y el OWS entre directivas siguen siendo válidos.
- **Literal de ausente**: «No se identificó una cabecera HSTS en las respuestas HTTPS examinadas.» (sustituye al de «…cabecera HSTS activa…» del dictamen 22).
- **Literal de solo HTTP**: «Se observó una cabecera HSTS únicamente en una respuesta HTTP. Las cabeceras HSTS recibidas por HTTP no establecen una política HSTS válida.» (ya no el literal de no observada).
- **`preload` observado** (con o sin valor, en una cabecera sintácticamente válida): nota de método separada «Se observó una directiva preload, pero esta comprobación no acredita la inclusión del dominio en una lista preload.». Nunca se publica «dominio incluido en preload». Con `preload` sin valor la política sigue la regla de siempre (se ignora como directiva si el resto es válido).
- **Conflicto resuelto (dictamen 25 frente a 24 §2)**: el dictamen 24 daba un literal combinado para `preload` con valor («Se observó una política HSTS activa. La cabecera incluía una directiva preload con un formato no reconocido…»). Como el 25 es posterior, se mantiene el literal de activa («Se identificó una política HSTS activa en la respuesta HTTPS examinada.») y la nota de preload va como nota de método separada. Pendiente de confirmar por el abogado: literal único combinado o dos frases (`textos-a-comprobar-por-el-abogado.md`).
- Sin cambios: contrato estricto, falla cerrado (no se «arregla» ninguna cabecera), `max-age=0`, multiples cabeceras (RFC 6797 §8.1) y `not_evaluated`.

### HSTS V2: contrato del evaluador (HSTS-1)

Función pura en core (`evaluatePublicAuditHstsPolicyV2`), sin peticiones ni cableado todavía. Entrada: el esquema de la respuesta final y sus cabeceras (las mismas que ya recibe la sonda de DS-HDR-01, sin nueva petición). Salida: uno de tres estados.

- Esquema final `https` y cabeceras válidas con `max-age > 0` → `active` (con `maxAgeSeconds` e `includeSubDomains`).
- Esquema final `https` sin cabecera, con cabecera inválida o con `max-age=0` → `not_observed`. Con varias cabeceras `Strict-Transport-Security` se evalúa la primera (RFC 6797 §8.1, dictamen 23 B2; ver abajo).
- Esquema final `http` (cabecera recibida solo por HTTP, aunque esté presente) → `not_observed`, según la decisión del desarrollador.
- Sin esquema final, cabeceras no legibles o no observadas → `not_evaluated`.
- Validez de la cabecera: directivas separadas por `;`, sin distinguir mayúsculas; `max-age` exactamente una vez con dígitos (entero seguro); `includeSubDomains` sin valor y como mucho una vez; `preload` sin valor se ignora y el `max-age` válido sigue activo; `preload` con valor se registra como formato no reconocido y no invalida la cabecera (dictamen 24 §2). Directivas desconocidas se ignoran (RFC 6797 §6.1). Cualquier espacio alrededor de `=` dentro de una directiva (dictamen 25 §2), un valor en `includeSubDomains`, un `max-age` con texto no numérico y cualquier directiva `max-age`, `includeSubDomains` o `preload` repetida hacen la cabecera no conforme (dictamen 24 §2: se ignora la cabecera entera, no se elige la primera repetición).
- Varias cabeceras `Strict-Transport-Security` por HTTPS: se evalúa solo la primera (RFC 6797 §8.1, dictamen 23 B2). Las demás se conservan como evidencia. Con más de una, el evaluador entrega la nota de método «Se observaron varias cabeceras HSTS. La evaluación se realizó sobre la primera, conforme al RFC 6797 §8.1.» (dictamen 24 §2).
- Literales (dictamen 25 §2 sobre el 24 §2): `active`, `absent`, `http_only`, `invalid_header`, `max_age_zero`, `not_evaluated` y las notas de método `multiple_headers` y `preload_directive`. El literal `active_preload_unrecognized` del dictamen 24 queda sustituido (ver dictamen 25 §2).
- `evaluatePublicAuditHstsDetailV2` devuelve además el motivo interno (`active`, `http_only`, `invalid_header`, `max_age_zero`, `absent`, `not_evaluated`), el número de cabeceras, `methodNotes` (lista de notas de método: cabeceras múltiples y preload observado), `preloadObserved` y el literal publicable del estado (`literal`). `evaluatePublicAuditHstsPolicyV2` sigue devolviendo solo la política.
- El booleano `hsts` de V1 (`assessSecurityHeaders`, mínimo de seis meses) no se modifica.

Partición de la tarea (una a la vez, norma 17): HSTS-1 evaluador puro con tests (esta unidad); HSTS-2 lectura desde la respuesta HTTPS final de la sonda hacia la run V2 detrás de bandera, con medición y fila publicada; HSTS-3 presentación de los tres literales.

### HSTS-2: lectura desde la respuesta HTTPS final (contrato)

- La sonda HTTPS del documento final (`requestPinnedHttpsTransport`, la misma respuesta que ya usa DS-HDR-01) devuelve además `hstsPolicy`, calculado con `evaluatePublicAuditHstsPolicyV2` sobre sus cabeceras y el esquema `https`. No hay petición nueva. El campo `securityHeaders` (booleano `hsts` de V1) no cambia.
- Hecho `transport_hsts_policy` (autocontenido, como `transport_http_homepage`): `kind`, `evidenceRef` (UUID), `phase` `before_consent`, `checkpoint` `initial`, `hostname` (el de la run), `observedAt` (dentro de la ventana de la run), `state` (`active` | `not_observed` | `not_evaluated`), `maxAgeSeconds` e `includeSubDomains`. Con `state` `active`, `maxAgeSeconds` es entero positivo e `includeSubDomains` booleano; con los otros dos estados ambos son `null`. Cualquier otra combinación es inválida.
- Medición V2 (`deterministicMeasurements.evidence`) y fila publicada `transport_hsts_policy` (`type`, mismos campos; sin cabeceras ni cuerpo). Entran solo por la lista opcional de hechos de transporte de la run; con la bandera apagada no aparecen y el golden no cambia.
- Sin hallazgo ni literal público en esta unidad: los tres literales del dictamen se presentan en HSTS-3.
- Cuando la sonda HTTPS no produce respuesta, no hay fila: el estado «no evaluada» público llega en HSTS-3 (dictamen 22 §1.3).
- Criterios HSTS resueltos por el abogado (dictámenes 23 y 24 §2, sustituyen a la decisión previa): varias cabeceras se evalúan por la primera; `preload` con valor no invalida la cabecera y se registra como formato no reconocido; `includeSubDomains` con valor o repetida, y cualquier directiva `preload` repetida, hacen la cabecera no conforme. Ver `legal-dictamen-24-tls-hsts-storage-logs-t7-t1.md`.

### Criterios de aceptación (cuando se implemente)

- Core: evidencia y regla de la variante A con válidos y no válidos; literales; nota de origen; validación causal con manipulados.
- Worker: la medición separada produce el hallazgo solo con 2xx por HTTP; HTTP con solo error queda «Evaluada — Sin hallazgo»; timeout y error de herramienta no producen hallazgo.
- Presentación: título, literal, nota de origen y tope visibles; HSTS con sus tres literales.
- Los perfiles V1 (`/app/`) no cambian.

## Certificado TLS no válido (dictamen 24, 2026-12-24)

**Decidido por el abogado, sustituye a la decisión previa** (norma 32 de `AGENTS.md`): el certificado TLS no válido era un tope de 50 sin condiciones y un hallazgo con título «Certificado TLS caducado» y texto sin condiciones. Dictamen íntegro en `legal-dictamen-24-tls-hsts-storage-logs-t7-t1.md`.

### Calificación

- Es un **hallazgo técnico** (`classification: "technical"`, `legalBasisRefs: []`). Un certificado inválido no es por sí solo un incumplimiento legal acreditado.
- El tope de 50 no es legal. Es un tope técnico que solo aplica si se cumplen las condiciones de la sección «Condiciones del tope».
- Ningún texto publicado afirma «incumplimiento», «infracción» ni «sitio inseguro» por este hallazgo. El literal aprobado contiene la fórmula «no determina por sí solo la existencia de una infracción legal», que es un descargo y se mantiene literal.

### Casos y tratamiento

Los códigos se asignan desde la clasificación de la sonda (`classifyTlsCertificateFactV1`, core) y su origen en Node (`transport-v1-certificate-failure-reason.ts`).

| Caso del dictamen | Origen en la sonda | Tratamiento |
| --- | --- | --- |
| Certificado caducado | `CERT_HAS_EXPIRED` → `tls_certificate_expired` | Hallazgo técnico acreditado |
| Certificado aún no válido | `CERT_NOT_YET_VALID` → `tls_certificate_not_verifiable` | Hallazgo técnico acreditado |
| Nombre de host no coincidente | `ERR_TLS_CERT_ALTNAME_INVALID` → `tls_certificate_hostname_mismatch` | Hallazgo técnico acreditado |
| Autofirmado | `DEPTH_ZERO_SELF_SIGNED_CERT`, `SELF_SIGNED_CERT_IN_CHAIN` → `tls_certificate_self_signed` | Hallazgo técnico acreditado |
| Autoridad no confiable | `CERT_UNTRUSTED` → `tls_certificate_not_verifiable` | Hallazgo técnico acreditado |
| Cadena incompleta | `UNABLE_TO_GET_ISSUER_CERT*` → `tls_certificate_not_verifiable` | Hallazgo técnico **solo si el fallo es reproducible**. Pendiente: la sonda agrupa esta causa con las demás de «no verificable» y no la distingue. Hoy se publica con la observación disponible. |
| Certificado revocado | `CERT_REVOKED` → `tls_certificate_not_verifiable` | **Fuera del hallazgo.** No se comprueba la revocación de forma fiable. Pendiente: la causa se agrupa en «no verificable» y el clasificador también alimenta `/app/` (V1), así que no se excluye en esta unidad. Hoy el hallazgo puede publicarse con esta causa. |
| Error puntual de la herramienta | Errores de transporte sin causa de certificado (`tls_handshake_failed`, `tls_certificate_invalid` de la herramienta) | No produce hecho de certificado ni hallazgo confirmado: queda **no concluyente**. El clasificador no asigna causa a códigos desconocidos (prueba existente). |
| Certificado válido en otro host | Hecho limitado al host examinado | Solo afecta al host observado; el hallazgo nombra la dirección examinada. |
| CDN o proxy con certificado distinto | El hecho corresponde al endpoint que la sonda alcanza | Se evalúa el endpoint accesible; no se extiende a otros hosts. |

### Evidencia mínima

| Campo del dictamen | Producido hoy por la sonda |
| --- | --- |
| Host | Sí (`hostname` del hecho TLS) |
| Fecha y hora | Sí (`observedAt`) |
| Certificado recibido | No |
| Cadena | No |
| Autoridad de confianza | No |
| Nombre observado | No (solo `match`/`mismatch`) |
| Error de validación | Parcial: categoría derivada (`expired`, `self_signed`, `mismatch`, `invalid`), no el código original |

Los campos que faltan requieren una tarea de producción de hechos, no incluida aquí. Mientras tanto el hallazgo se publica con los campos disponibles, y la lista de faltantes queda en esta sección.

### Condiciones del tope

El tope de 50 por `tls_certificate_expired` aplica solo si constan **todas** las condiciones (`evaluatePublicAuditTlsTechnicalCapV1`, core):

| Condición | Estado con los hechos actuales |
| --- | --- |
| `approved_in_matrix`: categoría con tope aprobado en la matriz (`SCORE_CAP_VALUES`; hoy solo `tls_certificate_expired`) | Consta |
| `reproduced_on_examined_host`: al menos dos hechos de certificado del mismo código en ramas distintas, host examinado, antes de la elección, checkpoint inicial | Consta cuando hay dos ramas |
| `https_not_authenticable`: todos los hechos citados muestran el código del hallazgo | Consta |
| `not_auxiliary_validation_only`: el fallo es una validación primaria usada por navegadores | Consta por construcción (los cuatro códigos son primarios) |
| `other_host_not_correct`: no existe otro host correctamente configurado | **No consta**: no se mide ningún otro host. Falta: resultado TLS de hosts alternativos. |
| `not_secondary_path_only`: el error no afecta solo a una ruta secundaria | **No consta**: el handshake se mide por host, no por ruta. Falta: medición por ruta. |
| `navigation_certificate_not_valid`: el certificado es válido para la navegación realmente ofrecida | **No consta**: no se registra el destino final de la navegación. Falta: resultado TLS del destino final. |

**Consecuencia hoy:** el tope no se aplica a ninguna observación. El hallazgo se publica sin tope, y `tlsCapEligibleFindingIds` del informe queda vacío. Cuando la producción de hechos registre las tres condiciones pendientes, el tope volverá a evaluarse sin cambiar esta sección.

El tope no aplica en ningún caso a `tls_certificate_self_signed`, `tls_certificate_hostname_mismatch` ni `tls_certificate_not_verifiable`: no tienen tope aprobado en la matriz.

### Literales

- **Título (todos los códigos de certificado):** «El certificado TLS del sitio no es válido para la conexión observada».
- **Descripción:** «Durante el análisis, la conexión HTTPS a [dirección examinada] no pudo validarse correctamente: [motivo técnico]. El resultado describe la conexión observada por la herramienta y no determina por sí solo la existencia de una infracción legal.». La dirección es `https://<host>/`. El motivo técnico se fija por código:
  - caducado: «el certificado presentado había caducado»;
  - autofirmado: «el certificado presentado está autofirmado y no lo emitió una autoridad de confianza»;
  - nombre no coincidente: «el certificado presentado no está emitido para el nombre examinado»;
  - no verificable: «el certificado presentado no pudo verificarse con una autoridad de confianza».
- **No reproducible (sin productor todavía):** «Se observó un error de validación TLS durante el análisis, pero no pudo reproducirse de forma suficiente para confirmarlo como una deficiencia persistente.». Constante `PUBLIC_AUDIT_TLS_NOT_REPRODUCIBLE_TEXT_V1` para el estado «no concluyente».

Los textos anteriores («Certificado TLS caducado», «Certificado TLS autofirmado», «Certificado TLS emitido para otro nombre», «Certificado TLS no verificable») quedan sustituidos.

### Pruebas

- Core (`public-audit-tls-certificate-v1.spec.ts`): clasificación por caso; literal de los cuatro códigos; dirección `https`; cada condición del tope no constante bloquea el tope; hechos posteriores a la elección no cuentan.
- Worker (`public-audit-v2-score-v3-technical-caps.spec.ts`): el tope de caducado solo con elegibilidad; sin elegibilidad, el hallazgo se publica sin tope; `https_redirect_missing` no cambia.
- Worker recorrido (`public-audit-v2-tls-cap-chain.spec.ts`): captura con certificado caducado → hallazgo con literal y sin base legal → condiciones del tope no constantes → fuente de la nota sin tope; con elegibilidad, el tope se activa.
- Web (`technical-findings-presenter-https.spec.ts`): título y literal con dirección `https://` del informe, sin palabras de incumplimiento.

## Cableado de topes de transporte

- `SCORE_CAP_VALUES` declara `tls_certificate_expired` (50) y `https_redirect_missing` (50). El cálculo de topes debe activarlos desde los hallazgos publicados, no solo desde `tracker_storage_before_choice_v1`.
- `capFindings` (worker, `public-audit-v2-score-v3-source.ts`) recibe el código de cada hallazgo. Activa:
  - `tls_certificate_failure_v1` con código `tls_certificate_expired` y gravedad grave o crítica, con motivo `tls_certificate_expired`, solo si cumple las condiciones de la sección «Condiciones del tope» (dictamen 24);
  - `https_redirect_missing_v1` con gravedad grave o crítica, con motivo `https_redirect_missing`.
  - Los otros códigos de certificado (autofirmado, nombre, no verificable) no tienen tope.
- Solo cuentan hallazgos acreditados de gravedad grave o crítica; los candidatos y los de gravedad moderada o inferior no limitan la nota.
- El tope mínimo prevalece y no se acumulan (`assessPublicAuditScoreV3`).
- Literal de la nota de tope (dictamen #21 D), visible en la presentación solo detrás de la bandera, generado por `buildPublicAuditTechnicalCapNoteV1` (core): «La evaluación global está limitada a un máximo de [N] sobre 100 por un hallazgo acreditado, conforme a los criterios de evaluación de DesarrolloSeguro.» La presentación todavía no pinta topes; la nota no tiene consumidor web hasta que exista la presentación de la nota V3.
- Sin el argumento `findings` (bandera apagada) no hay topes técnicos.
- Criterios: prueba de nota con cada tope (worker `public-audit-v2-score-v3-technical-caps.spec.ts`); regresión: un informe sin esos hallazgos produce la misma nota y las mismas filas (golden sin cambios).

## Producción de los hechos de transporte (tarea 4, diseño opción B)

Decisión del desarrollador (opción B): la política HSTS y el hecho HTTP viajan por un canal aditivo opcional, separado de la evidencia V1. Ninguna clave nueva entra en DS-HDR-01 ni en la captura.

### Canal aditivo de la sonda

- `observeHeaders` (`worker/src/transport-v1-network-observer.ts`) devuelve, además de `TransportV1ProbeResult`, un campo opcional `hstsPolicy: PublicAuditHstsPolicyV2`. Solo se rellena cuando `page.tlsAuthorized` es verdadero; si no, el campo está ausente.
- `TransportV1ProbeResult.evidence` no cambia. El campo `hstsPolicy` nunca se escribe en `evidence`.
- El ejecutor de red expone el campo a la baseline como salida opcional nueva (`transportHsts`), junto a las filas. No es una fila de control ni una clave de `allowedFields`.
- Sin bandera o sin llamador productivo, el campo no se lee: la baseline, las filas y el golden quedan idénticos.

### Contratos que NO se tocan

- `allowedFields` y `requiredFields` de DS-HTTP-01 y DS-HDR-01 (`public-audit-deterministic-baseline-v1.ts`).
- `TransportV1Evidence` y la evidencia V1 de DS-HDR-01.
- Captura: `core/src/public-audit-navigation-events-v1.ts`, `core/src/public-audit-capture-deterministic-facts-v2.ts` (`parseSecurityHeaders` con claves exactas) y el adaptador `public-audit-baseline-adapter-v2.ts`.
- Golden de flags apagados.

### Productor (llamador de producción)

- Módulo nuevo en `worker/` (`public-audit-transport-facts-producer-v2.ts`), con una sola responsabilidad: convertir la baseline y el canal aditivo en hechos. No hace peticiones.
- `transport_http_homepage`: `buildTransportHttpHomepageFactV2` sobre la fila DS-HTTP-01 de la baseline. Sale de `requestPinnedHttpUpgrade`, no de la sonda HTTPS.
- `transport_hsts_policy`: `buildTransportHstsPolicyFactV2` sobre el campo `transportHsts` del canal aditivo.
- Se pasan al agregado (`transportHttpHomepage`, `transportHstsPolicy`) solo con la bandera de transporte V2 encendida. Con la bandera apagada el productor no se invoca.

### Diagnóstico cuando la sonda no responde

- Si DS-HDR-01 no está `observed`, o el canal no trae `hstsPolicy` por ausencia de TLS autorizado o error de sonda, el productor emite `transport_hsts_policy` con `state: "not_evaluated"` y campos `null`. No se inventa ni `active` ni `not_observed`.
- La causa (`errorCode` o `headers_metadata_unavailable`) queda en la cobertura de la run, como hoy. El hecho no la repite.
- Si DS-HTTP-01 no está `observed`, no se emite `transport_http_homepage` (no hay hecho que publicar).

### Criterios de aceptación (tests antes del código)

1. Sonda con TLS autorizado y cabecera: el canal lleva `hstsPolicy` y el productor produce `active`/`not_observed` según la evaluación.
2. Sonda con TLS no autorizado o error: no hay campo; el productor produce `not_evaluated` con campos `null`.
3. Con la bandera apagada: ni canal leído, ni productor invocado, ni claves nuevas en filas ni evidencia; golden idéntico.
4. `allowedFields` de DS-HDR-01 y `TransportV1Evidence` sin cambios. `allowedFields` filtra: una clave de sonda fuera del conjunto se descarta, no hace fallar la fila. Test ya existente en `worker/src/public-audit-deterministic-baseline-v1.spec.ts` («keeps DS-HDR-01 closed…»): `hstsMaxAgeSeconds` no aparece en la evidencia.
5. Captura intacta: `parseSecurityHeaders` sigue rechazando claves extra.
6. Integración: run completa con bandera encendida produce ambos hechos en la composición y en la proyección publicada, con evidencia de cada etapa.

### Producción de transport_http_homepage (bandera DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED)

- Bandera: `DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED` (`resolvePublicAuditV2TransportFactsEnabled`). Solo `true` la enciende; ausente o `false` la deja apagada; cualquier otro valor aborta el arranque.
- Con la bandera encendida, la etapa de red construye `transport_http_homepage` desde la fila DS-HTTP-01 de la baseline reproducida (`buildTransportHttpHomepageFactV2`) y la lleva en la medición (`transportHttpHomepage`). Sin respuesta HTTP observada, o con respuesta por https, no hay fila.
- El procesador de solo red recibe la fila en el agregado y publica `https_redirect_missing` como acreditado de gravedad grave (prueba de recorrido). El procesador con navegador recibe la misma bandera por el registro y la medición; su recorrido no tiene prueba propia todavía.
- Con la bandera apagada la medición no lleva la clave: el informe no cambia.
- Límite conocido: el informe solo de red es «sin nota». La nota con tope exige observación esencial completa; con el documento final en http://, la línea base no produce respuesta final https (`baseline_response_missing`) y la observación queda incompleta. Por eso el tope de 50 no llega al informe en este corte; queda pendiente de decisión de producto.
- HSTS (`transport_hsts_policy`) no entra en este corte. Su vía de producción es la opción B (campo `transportHsts` en el protocolo del ejecutor), a especificar aparte.

### HSTS en producción: campo `transportHsts` en el protocolo del ejecutor (opción B)

Decisión del desarrollador (2026-12-23). La política HSTS viaja fuera de los checks: no entra en la evidencia de ningún control, en el sanitizador ni en la persistencia de checks. Su único destino es el hecho `transport_hsts_policy` de la medición V2.

**Contrato de la sonda.** `TransportV1ProbeResult` gana `hstsPolicy?: PublicAuditHstsPolicyV2`. Solo lo lleva el resultado de la operación `headers` y solo si `tlsAuthorized` es verdadero. Sin esa condición la clave está ausente.

**Forma estricta de `PublicAuditHstsPolicyV2`** (exactamente estas claves):
- `{ state: "active", maxAgeSeconds: entero 0..2147483647, includeSubDomains: boolean }`
- `{ state: "not_observed" }`
- `{ state: "not_evaluated" }`
Cualquier otra clave, tipo o estado invalida el valor completo.

**Fronteras (cada una valida, ninguna reenvía lo que no reconoce):**
1. Broker (`worker/src/transport-v1-egress-broker.ts`, `validateProbeResult`): acepta `hstsPolicy` solo en `headers` y con la forma estricta. Si no, la operación termina con `broker_failed`, como cualquier otra respuesta inválida.
2. Cliente IPC (`worker/src/transport-v1-egress-ipc.ts`): reconstruye el resultado. Acepta `hstsPolicy` con la misma regla y, si es inválido, lanza `egress_broker_response_invalid`.
3. Protocolo del ejecutor (`worker/src/transport-v1-executor-protocol.ts`): `ScanExecutorResult.transportHsts?` con la forma estricta. Solo para el perfil `transport-v1`. Si está presente e inválido, lanza `executor_result_invalid` y el trabajo falla cerrado.
4. Coordinador y su adaptador (`runtime-executor-response-adapter.ts`): pasan el resultado sin reinterpretarlo.

**Ejecutor.** `TransportV1NetworkExecutor` añade `transportHsts` al resultado solo cuando la sonda `headers` trajo `hstsPolicy`. Con cualquier otro caso, la clave está ausente. No cambia `checks`, `verdict` ni `metrics`.

**Etapa de red.** El runner devuelve `{ checks, transportHsts? }`. Con la bandera `DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED` encendida, la etapa construye `transport_hsts_policy` con `buildTransportHstsPolicyFactV2`:
- `transportHsts` presente → su política.
- `transportHsts` ausente (sonda sin TLS autorizado, o DS-HDR-01 no observada) → `{ state: "not_evaluated" }`. No se infiere ni `active` ni `not_observed`.
- La fila se añade a la lista `transportHttpHomepage` de la medición, que el proyector despacha por `kind`. Un nombre más preciso es pendiente de limpieza.
Con la bandera apagada la medición no cambia.

**Decidido por el responsable técnico; sin objeción previa del desarrollador.** Un `transportHsts` malformado falla cerrado (`executor_result_invalid`), coherente con los demás contratos estrictos y con la norma 23: no se esconde un error de la sonda con un estado ambiguo. `not_evaluated` se reserva para campo ausente o sonda sin respuesta.

**Criterios de aceptación.**
1. Forma estricta: aceptar las tres formas; rechazar claves extra, tipos y rangos inválidos.
2. Broker: `hstsPolicy` solo en `headers`; con forma inválida, `broker_failed`.
3. Cliente IPC: misma regla; forma inválida, `egress_broker_response_invalid`.
4. Protocolo: `transportHsts` solo en `transport-v1`; forma inválida, `executor_result_invalid`.
5. Ejecutor: adjunta `transportHsts` solo con `hstsPolicy` en la sonda `headers`.
6. Etapa de red con bandera: presente → política; ausente → `not_evaluated`; sin fila si la respuesta HTTP no existe (no cambia).
7. Bandera apagada: medición idéntica al golden.
8. V1 intacto: `checks`, `allowedFields`, evidencia de DS-HDR-01 y sanitizador sin cambios.
9. Recorrido integrado: ejecutor → etapa de red → agregado → informe publica `transport_hsts_policy` con el estado correcto.

## Verificación

- El informe V1 (`/app/`) queda idéntico (pruebas existentes sin modificar).
- Si el informe de un sitio sin estos hechos no cambia, la prueba de regresión lo demuestra.
- Gates locales: tests de core y worker afectados, typecheck, lint. PostgreSQL solo si el corte toca persistencia.
