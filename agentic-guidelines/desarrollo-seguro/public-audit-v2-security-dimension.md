# V2: dimensión de seguridad (conexión, cabeceras, cookies)

Estado: **especificación. Sin implementar.** Ninguna pieza de esta spec se implementa hasta que el desarrollador indique cuál abordar (norma 17 de `AGENTS.md`). Las cifras marcadas «PROPUESTA pendiente del abogado» no son decisiones: son valores de partida para la revisión jurídica y para calibrar con dominios reales. Los hallazgos de la sección «Estado actual del código» se describen tal como están hoy en el repositorio; no se ha cambiado código.

Relación con otras specs:

- Amplía la capa 1 de [`public-audit-v2-scoring-dimensions.md`](public-audit-v2-scoring-dimensions.md) con una cuarta dimensión (seguridad). Esa spec excluye hoy la seguridad de la nota («Fuera de alcance» y criterio 9). Esta spec lo reabre por decisión del desarrollador; las contradicciones se listan en la sección «Contradicciones detectadas», sin resolverlas aquí.
- Hallazgos de transporte: [`public-audit-v2-transport-findings.md`](public-audit-v2-transport-findings.md).
- Cabeceras: [`public-audit-v2-security-header-findings.md`](public-audit-v2-security-header-findings.md).
- Dictámenes del abogado: [`legal-dictamen-24-tls-hsts-storage-logs-t7-t1.md`](legal-dictamen-24-tls-hsts-storage-logs-t7-t1.md) y [`legal-dictamen-26-27-28.md`](legal-dictamen-26-27-28.md). Los dictámenes 21, 22, 23 y 25 se citan en varias specs, pero **no hay fichero del repositorio con esos números**; ver «Dictámenes citados y no localizados».

## 1. Decisiones del desarrollador que esta spec recoge

Cerradas por el desarrollador. Se registran tal cual y se desarrollan en las secciones siguientes.

1. **Contenido.** La dimensión cubre conexión y cabeceras (TLS, HTTPS y redirección, HSTS, cabeceras de seguridad) y cookies (banderas Secure, HttpOnly y SameSite). Quedan fuera el error de servidor (5xx), el 404 y el DNS sin dirección pública.
2. **Cálculo.** Parte de 100 y resta por gravedad, sin doble conteo, como las dimensiones de privacidad y legal.
3. **Certificado inválido o caducado.** Grave, resta 40. El tope global de 50 sigue sujeto al dictamen 24 y solo se aplica si el usuario queda efectivamente expuesto.
4. **Cabeceras ausentes.** Leve por cabecera, de 3 a 5 puntos, con techo conjunto de unos 20. HSTS algo más alto que el resto.
5. **Cookies.** Solo cookies de sesión o de identificación. Las cookies de preferencias de interfaz quedan fuera (dictamen 23, que no está en el repositorio; ver sección 9).
6. **Peso en la nota final.** Medio, igual que Rendimiento ×2, calibrable con dominios reales. Ver contradicción C1.

## 2. Alcance

Dentro de alcance:

- Una dimensión nueva `security` (seguridad) en la capa 1, con puntuación 0-100 o `null`.
- Grupos de hechos de: certificado TLS no válido, protocolos TLS obsoletos, redirección HTTP→HTTPS, política HSTS, cabeceras de seguridad ausentes y banderas de cookies de sesión o identificación.
- Una tabla cerrada grupo→dimensión que amplía la de [`public-audit-dimension-table-v3.ts`](../../apps/desarrollo-seguro/core/src/public-audit-dimension-table-v3.ts) (ruta relativa al repositorio: `apps/desarrollo-seguro/core/src/public-audit-dimension-table-v3.ts`).
- Penalizaciones por hallazgo, estados, interacción con topes, cobertura y compatibilidad de rúbrica.

Fuera de alcance:

- Error de servidor 5xx (`http_server_error_v1`), 404 (`requested_url_unavailable_404_v1`) y DNS sin dirección pública (`dns_no_public_address_v1`). Decisión 1. Quedan en `outside_initial`.
- Almacenamiento de rastreadores (`tracker_storage_before_choice_v1`, `tracker_storage_after_reject_v1`). Siguen en la dimensión de cumplimiento legal. Ver pregunta jurídica J7.
- Identificadores de rastreo (privacidad).
- Transparencia y accesibilidad.
- Presentación visual de la dimensión (spec de vista aparte).
- Cuantías, importes o multas. La nota no las calcula.
- Cambios en `/app/` (V1), en la auditoría privada y en informes ya publicados.

## 3. Tabla cerrada grupo → dimensión (propuesta)

Clave: `causalRuleRef`. Reutiliza la tabla de dimensiones V3 y su regla: un grupo sin entrada se rechaza, un grupo pertenece a una sola dimensión, y **el mismo proveedor en dimensiones distintas cuenta en cada una** (decisión 9 de la spec de dimensiones). Las filas nuevas o cambiadas están marcadas.

| `causalRuleRef` | Hallazgos (`findingCode`) | Dimensión | Estado en el repositorio hoy |
|---|---|---|---|
| `tracker_storage_before_choice_v1` | `tracking_storage_before_choice` | Cumplimiento legal (sin cambio) | Tabla V3 |
| `tracker_storage_after_reject_v1` | `tracking_storage_appears_after_reject`, `tracking_storage_persists_after_reject` | Cumplimiento legal (sin cambio) | Tabla V3 |
| `no_notice_unexempt_cookies_before_choice_v1` | (regla A, ausencia de aviso) | Cumplimiento legal | **En el código, no en la tabla de la spec** (contradicción C5) |
| `tracker_identifier_*` y `tracker_request_after_reject_v1` | varios | Privacidad (sin cambio) | Tabla V3 |
| `tls_certificate_failure_v1` | `tls_certificate_expired`, `tls_certificate_not_verifiable`, `tls_certificate_hostname_mismatch`, `tls_certificate_self_signed` | **Seguridad (nueva)** | Código: `outside_initial` |
| `tls_obsolete_protocols_v1` | `tls_obsolete_protocols_accepted` | **Seguridad (nueva)** | Código: `outside_initial` |
| `https_redirect_missing_v1` | `https_redirect_missing` | **Seguridad (nueva)** | Código: `outside_initial` |
| `hsts_policy_v1` | `transport_hsts_policy` con estado `not_observed` o `active` sin cabecera válida | **Seguridad (nueva)** | Sin regla causal ni hallazgo hoy (HSTS-3 pendiente) |
| `security_header_absent_v1` | `security_header_hsts_absent`, `security_header_csp_absent`, `security_header_nosniff_absent`, `security_header_frame_protection_absent`, `security_header_referrer_policy_absent` | **Seguridad (nueva)** | Código: `outside_initial` |
| `cookie_security_flag_v1` | `cookie_secure_absent`, `cookie_httponly_absent`, `cookie_samesite_absent` (nombres propuestos) | **Seguridad (nueva)** | Sin regla ni hallazgo hoy |
| `tracker_identifier_candidate_before_choice_v1` | `tracking_identifier_candidate_repeated` | Ninguna (candidato) | Tabla V3 |
| `http_server_error_v1`, `requested_url_unavailable_404_v1`, `dns_no_public_address_v1` | — | Fuera de dimensiones (decisión 1) | Código: `outside_initial` |

Reglas de la tabla:

- Un grupo de seguridad sin entrada se rechaza con error de validación; no hay valor por defecto.
- **Penalización por hallazgo, no por regla.** Hoy `security_header_absent_v1` agrupa cinco cabeceras con la misma regla causal, y la penalización actual sale solo de la gravedad. La penalización de seguridad depende del `findingCode`. Requiere extender el cálculo (ver tarea S1); la tabla por `causalRuleRef` no basta.
- Los candidatos y los grupos de «fuera de dimensiones» no penalizan.
- Las cabeceras se agrupan una a una (un grupo por cabecera ausente), como ya hace la regla causal de cabeceras.
- Las cookies se agrupan **por proveedor (hostname del dominio de la cookie) y por bandera**: un grupo por par `(hostname, bandera)`. Propuesta; ver pregunta de producto P4.
- El mismo proveedor puede tener una cookie con bandera ausente (seguridad) y un identificador de rastreo (privacidad). Cuentan en cada dimensión según la regla de no doble conteo.

## 4. Penalizaciones por hallazgo (PROPUESTA pendiente del abogado)

La dimensión parte de 100 y resta la suma de penalizaciones de sus grupos acreditados y confirmados. La dimensión es `max(0, 100 − suma)`. No hay topes dentro de la dimensión.

| Hallazgo | Gravedad | Penalización propuesta | Origen de la cifra |
|---|---|---:|---|
| Certificado TLS no válido (caducado, no verificable, nombre no coincidente, autofirmado) | grave | **40** | Decisión 3 del desarrollador. En el código hoy la gravedad `grave` vale 50 en la escala de consecuencias (contradicción C3). |
| Protocolos TLS obsoletos aceptados (TLS 1.0 o 1.1) | moderada | 8 | Escala de consecuencias moderada (`penaltyForSeverity`). PROPUESTA sin decisión del desarrollador. |
| Sin redirección a HTTPS (variante A: 2xx por HTTP) | grave | 40 | Propuesta por analogía con el certificado. El tope 50 de este hallazgo es otra cuestión (sección 6). |
| Cabecera HSTS ausente | leve+ | 6 | Decisión 4: «algo más» que las demás. |
| Cabecera CSP ausente | leve | 5 | Decisión 4. Hoy la severidad es moderada (contradicción C4). |
| Cabecera X-Content-Type-Options ausente | leve | 3 | Decisión 4. |
| Protección de marcos ausente | leve | 3 | Decisión 4. |
| Referrer-Policy ausente | leve | 3 | Decisión 4. |
| Techo conjunto de cabeceras | — | 20 | Decisión 4. Con las cinco cabeceras ausentes, la suma es 20: el techo no actúa salvo que cambien los valores. |
| Cookie de sesión o identificación sin `Secure` | leve | 5 | PROPUESTA. Sin decisión del desarrollador. |
| Cookie de sesión o identificación sin `HttpOnly` | leve | 3 | PROPUESTA. Puede no ser un fallo si el código de la cookie necesita leerla desde JavaScript (pregunta P5). |
| Cookie de sesión o identificación sin `SameSite` (o con `None` sin `Secure`) | leve | 3 | PROPUESTA. |
| Techo de cookies | — | 15 | PROPUESTA. Evita que un sitio con muchas cookies agote la dimensión por banderas. |

Reglas adicionales:

- Dentro de un mismo grupo (`causalRuleRef` y proveedor, cuando aplique) vale la penalización de mayor gravedad, como dice la decisión 9.
- Las penalizaciones se aplican por `findingCode`, no por `causalRuleRef` (sección 3).
- Un hallazgo se acredita solo desde hechos medidos en `before_consent`, checkpoint `initial`, como hoy. Un hecho manipulado no acredita (validación causal).

## 5. Estados

Cada grupo de seguridad y la dimensión usan los estados de la spec de dimensiones y de la regla de sin evidencia no hay hallazgo.

| Estado | Penaliza | Cuenta en la dimensión | Origen |
|---|---|---|---|
| Acreditado y confirmado | Sí | Sí | Hecho medido y validado. |
| Candidato | No | No | Sin certeza suficiente. |
| No concluyente (timeout, límite de peticiones, error de herramienta) | No | No | Dictamen 13 y dictamen 27 §27.2. |
| No medido por presupuesto o por fallo propio (`not_measured_budget`, `not_measured_failed`) | No | No | Decisiones 6 y 7 de la spec de dimensiones. |
| No aplica (el control no procede por diseño, p. ej. cookies que el sitio no fija) | No | Cuenta como evaluada en cobertura | Sin cookies no hay grupo; la dimensión vale 100 solo si todos sus controles se midieron. |
| Medido sin hallazgo | No | Sí | Cabecera presente y válida, o redirección correcta, etc. |

Reglas de dimensión:

- **La dimensión de seguridad vale `null` si falta cualquier control requerido.** Controles requeridos: resultado de la conexión TLS, respuesta HTTP sin cifrar, respuesta HTTPS final con sus cabeceras, política HSTS, y observación de cookies antes de elegir. Sin uno de ellos no hay 100 por defecto (la regla «sin grupos vale 100» de la spec de dimensiones no puede usarse aquí sin esta condición).
- Una dimensión `null` se excluye de la media y de la cobertura según la regla vigente.
- Con el flag `DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED` apagado, los hechos de transporte no existen: `https_redirect_missing` y `transport_hsts_policy` quedan no medidos. La dimensión de seguridad sería `null` por la regla anterior, salvo que la medición de cabeceras y certificado sea suficiente. Ver pregunta P7.
- Una cabecera no observada por fallo de la sonda no es «ausente»: no genera hallazgo.

## 6. Topes e interacción con los dictámenes

Los topes se aplican sobre la nota final, después de la media (dictamen 15 §15.2: sin compensación entre dimensiones).

| Hallazgo | Tope | Condición | Fuente |
|---|---:|---|---|
| Certificado TLS caducado | 50 | Solo si constan todas las condiciones del tope **y** el usuario queda efectivamente expuesto a la conexión no válida en el flujo analizado. | Dictamen 24 (sección 1 del fichero; la spec cita «§1.3», que no existe como numeración en el fichero); dictamen 26-27-28 §26.5 para la exposición efectiva. |
| Certificado no verificable, autofirmado, nombre no coincidente | Sin tope | — | Dictamen 24 §1: no hay tope aprobado para esas categorías. |
| Sin redirección a HTTPS | 50 | Hallazgo acreditado de gravedad grave (regla de capFindings). | Decisión del desarrollador (2026-12-23) y dictamen 22, según `public-audit-v2-transport-findings.md`. No es el dictamen 24. Ver C12 y pregunta J3. |
| Protocolos TLS obsoletos | Sin tope | — | `public-audit-v2-transport-findings.md`, sección A. |
| Cabeceras, HSTS y cookies | Sin tope | — | Propuesta de esta spec. |

Puntos que esta spec deja sin resolver para el abogado (detalle en el informe `lote2/informes/H7.md`):

- La condición de «usuario efectivamente expuesto» del dictamen 26-27-28 §26.5 **no figura** entre las siete condiciones que evalúa hoy `evaluatePublicAuditTlsTechnicalCapV1`. Hasta que se añada, el código no aplica el criterio de exposición (C6).
- El tope de 50 de sin redirección a HTTPS no está en el dictamen 24. Si el abogado lo aprueba, hay que documentarlo; si no, la gravedad grave sin tope es la alternativa.
- El dictamen 16 §16.4 fija un texto de tope («…limita esta nota a un máximo de 39/50…»). El código usa otro literal (`buildPublicAuditTechnicalCapNoteV1`). Prevalece el dictamen 16 (dictamen 17 §2) (C7).
- Dictamen 16 §16.5: concurrencia 39 y 50 → 39. Un tope de seguridad no suma a otros topes.
- Dictamen 26-27-28 §26.3: «cifra publicada = mínimo entre nota parcial y 50» y «sin cifra si se evaluó menos del 50 % del peso». Conflicto con la cobertura visible del dictamen 16 §16.1 (C9).

## 7. Cobertura y provisionalidad

- La dimensión de seguridad entra en la cobertura según la regla vigente: «no aplica» cuenta como evaluada; «no evaluada» no cuenta.
- Una nota con seguridad `null` sigue existiendo con las demás dimensiones, pero es **provisional** si alguna etapa es `indeterminate` (regla vigente).
- El sello exige cobertura 100 (criterio 3b de la spec de dimensiones), salvo que el desarrollador cambie esa regla (pregunta abierta 16.10 del dictamen 16). Con seguridad `null`, no hay sello.
- Los pesos base de cobertura serán los de la tabla de la versión nueva (ver sección 8). Los pesos efectivos con rendimiento bajo siguen siendo una tabla aparte.

## 8. Pesos y compatibilidad

### 8.1 Pesos (contradicción C1, sin resolver)

La spec de dimensiones fija hoy 45/45/10 (base) y 40/40/20 (rendimiento < 80), y suma 100. La decisión 6 de la sección 1 de esta spec pide un peso «medio» para seguridad, «igual que Rendimiento ×2». No hay cifra acordada. La interpretación no es única:

- Si «×2» es el factor de rendimiento bajo (10 → 20), «medio» sería 20 en base, y el conjunto no suma 100 sin reajustar privacidad y legal.
- Si «igual que Rendimiento ×2» quiere decir «20 cuando el rendimiento es bajo», el peso base sigue por definir.

Esta spec **no fija pesos**. Propuesta de estructura: cuatro dimensiones con la misma tabla de dos columnas (base y rendimiento bajo), y la suma normalizada en el módulo de pesos, con una prueba que compruebe el ejemplo numérico de la sección «Nota final» de la spec de dimensiones. Requiere decisión del desarrollador (pregunta P1).

### 8.2 Versionado

- Nueva versión de rúbrica: `public-audit-rubric-v3` (la versión propuesta en la spec de dimensiones) pasa a incluir seguridad, o se crea `public-audit-rubric-v4`. Decisión pendiente (P2).
- Nueva versión de tabla: `public-audit-dimension-table-v2` (la actual es `public-audit-dimension-table-v1`).
- Los informes ya publicados conservan nota, versión y dimensiones. No se recalculan (decisión 5 de la spec de dimensiones).
- La etiqueta de informes antiguos usa «Metodología anterior» (dictamen 16 §16.6), no «rúbrica anterior».
- Los hallazgos de cabeceras y TLS ya publicados en informes V2 no cambian de texto ni de código; solo cambia su dimensión en la nota nueva.
- El parser de informes acepta la versión anterior y la nueva. Los campos de dimensiones solo existen en la nueva.

## 9. Dictámenes citados y no localizados

Verificado en el repositorio (rama `nodo/H7`, origen `f425114a`):

- **Dictamen 24**: existe en `agentic-guidelines/desarrollo-seguro/legal-dictamen-24-tls-hsts-storage-logs-t7-t1.md`. Su sección 1 trata el certificado; no tiene subapartado «1.3».
- **Dictamen 26-27-28**: existe en `agentic-guidelines/desarrollo-seguro/legal-dictamen-26-27-28.md`.
- **Dictamen 25**: se cita como `legal-dictamen-25-logs-hsts-t7-t1.md` en `public-audit-v2-transport-findings.md`. **El fichero no existe en el repositorio.** Su contenido (HSTS, dictamen 25 §2) solo se conoce por las citas de otros documentos.
- **Dictamen 23**: se cita en varios documentos (B1, B2, A, «no preferencias de interfaz» en la decisión de esta spec) y se enlaza a `legal-dictamen-23-provisional-note-hsts-storage-adobe-didomi-2026-12-23` que **no existe**. No se ha reconstruido.
- **Dictamen 22**: citado en transport-findings («dictamen n.º 22 (aprobado)», literales de HTTP sin cifrar). **No hay fichero.**
- **Dictamen 21**: citado en transport-findings (A.1, D: literales TLS obsoletos y nota de tope). **No hay fichero.**
- **Dictamen 10** existe como `legal-dictamen-no-notice-cookies.md`; **dictamen 13** como `legal-dictamen-texts-controls-evidence.md`; **dictamen 14** como `legal-dictamen-14-texts-catalog-luna.md`; **dictamen 15** como `legal-dictamen-15-*`; **dictamen 16** como `legal-dictamen-16-etapa-consentimiento-evaluacion-global.md`; **dictamen 17** como `legal-dictamen-17-regimen-sancionador-consolidacion-luna.md`; **dictamen 18** como `legal-dictamen-18-textos-accesibilidad-rendimiento.md`.

Consecuencia: cualquier cifra o literal atribuido a 21, 22, 23 o 25 en esta spec procede de la cita en otro documento, no de su texto. El abogado debe confirmar esas citas.

## 10. Preguntas abiertas

Estas preguntas bloquean tareas concretas. Las jurídicas están numeradas en el informe `lote2/informes/H7.md` para el abogado.

- **P1 (bloquea S2, pesos).** Peso exacto de seguridad y estructura de pesos (C1).
- **P2 (bloquea S2 y S4).** ¿Nueva rúbrica v3 que incluya seguridad o v4?
- **P3 (bloquea S1).** Penalización del certificado: ¿40 para todas las causas o distinta por causa (caducado frente a autofirmado)?
- **P4 (bloquea S3, cookies).** Agrupación de cookies: ¿por hostname y bandera, por proveedor (`tracker` reconocido) o por cookie concreta?
- **P5 (bloquea S3, cookies).** ¿`HttpOnly` ausente penaliza siempre, o solo en cookies de identificación?
- **P6 (bloquea S3, cookies).** ¿Qué cuenta como cookie de sesión o identificación? Hoy hay `session` (boolean) y `recognition` (anotador de rastreadores); no hay una clasificación «identificación» separada.
- **P7 (bloquea S2).** Con el flag de transporte apagado, ¿la dimensión de seguridad es `null` o se calcula solo con cabeceras y certificado?
- **P8 (bloquea S2, HSTS).** ¿El hallazgo HSTS usa el criterio de la política V2 (`max-age > 0`) o el booleano V1 de cabeceras (`HSTS_MINIMUM_SECONDS`, según el documento de transporte, seis meses)? (C8)
- **P9 (bloquea S3).** ¿La medición de cookies se limita a la fase antes de elegir, o se mide también después de rechazar?
- **P10 (bloquea S4).** ¿El informe muestra la dimensión de seguridad con texto propio (sin cifra cuando `null`)? Se aplica la regla de «notas por partes sin ceros» del dictamen 15 §15.3.

## 11. Contradicciones detectadas (sin resolver)

- **C1. Pesos.** La spec de dimensiones fija 45/45/10 y 40/40/20 (suma 100). La decisión 6 de la sección 1 de esta spec pide un peso «medio» para seguridad, «igual que Rendimiento ×2». «×2» coincide con el paso de 10 a 20 de la tabla de rendimiento bajo, pero «medio» no tiene cifra, y añadir seguridad obliga a reajustar los tres pesos existentes. Ver 8.1. Sin resolver.
- **C2. Exclusión de la nota.** La spec de dimensiones excluye seguridad de la nota («Fuera de alcance», criterio 9). Esta spec la incluye. El texto de esa spec queda desactualizado si se aprueba; no se ha tocado.
- **C3. Penalización grave.** Decisión 3 (certificado grave resta 40) frente a `penaltyForSeverity` (grave = 50, en `public-audit-rubric-v2.ts`). Son escalas distintas; falta decidir si la escala de seguridad es propia.
- **C4. Severidad de cabeceras.** El código y `public-audit-v2-security-header-findings.md` dan `moderate` a HSTS y CSP (penalización 8 en la escala actual). La decisión 4 pide «leve» (3 a 5, HSTS algo más). Es un cambio de severidad, no de penalización.
- **C5. Tabla de dimensiones.** La tabla de la spec de dimensiones tiene catorce filas. `public-audit-dimension-table-v3.ts` tiene además `no_notice_unexempt_cookies_before_choice_v1 → legal` (con el comentario «T5: entrada exigida por el catálogo»). La spec no lo recoge. Y `tls_obsolete_protocols_v1` y `https_redirect_missing_v1` aparecen en el código como `outside_initial` sin fila equivalente en la spec.
- **C6. Tope de certificado.** El dictamen 26-27-28 §26.5 exige que el usuario quede efectivamente expuesto. Las siete condiciones de `evaluatePublicAuditTlsTechnicalCapV1` (transport-findings, «Condiciones del tope») no incluyen esa exposición.
- **C7. Texto del tope.** El dictamen 16 §16.4 fija «…limita esta nota a un máximo de 39/50 sobre 100 por un hallazgo acreditado que se detalla…». El código y transport-findings usan «…por un hallazgo acreditado, conforme a los criterios de evaluación…» (`buildPublicAuditTechnicalCapNoteV1`, dictamen 21 D). El dictamen 16 prevalece, pero el código no lo refleja.
- **C8. Criterio de HSTS.** El booleano `hsts` de V1 usa un umbral mínimo (`HSTS_MINIMUM_SECONDS`, descrito como seis meses en transport-findings), y la política V2 usa `max-age > 0`. Con `max-age` entre 1 segundo y seis meses, V1 dice «ausente» y V2 dice «activa». Sin resolver (P8).
- **C9. Mínimo de peso para publicar cifra.** Dictamen 26-27-28 §26.3: sin cifra si se evaluó menos del 50 % del peso. Dictamen 16 §16.1: la cobertura visible deja de ser porcentaje. Y la spec de dimensiones usa «cobertura 100» para el sello. Tres criterios distintos.
- **C10. Tope de 50 del certificado.** La spec de dimensiones (sección «Topes») dice que en el MVP solo se activa el tope de `non_exempt_installation…` y que el tope de 39 queda fuera. El documento de transporte (cableado de topes, 2026-12-23) dice que `capFindings` activa también `tls_certificate_expired` y `https_redirect_missing`. Son estados distintos de la misma pieza. Sin resolver.
- **C11. Nota provisional sin cifra.** Dictamen 24 §7 y 26-27-28 §26.3 piden texto «Nota provisional no disponible» sin cifra si la observación está incompleta; el dictamen 16 §16.3 pide «Nota calculada con las comprobaciones que se pudieron evaluar». El dictamen 16 prevalece por norma 32/17, pero la nota provisional con 50 sigue en `public-audit-v2-provisional-note-http.md`. Sin resolver.
- **C12. Origen del tope de redirección.** El tope de 50 por «sin redirección a HTTPS» viene de una decisión del desarrollador citando el dictamen 22. El dictamen 24 aplica condiciones al tope de certificado y no lo extiende a la redirección. Sin resolver (J3).
- **C13. Criterio de «no aplica» en cookies.** La spec de dimensiones no define «no aplica». Esta spec lo define para cookies (sin cookies no hay grupo) pero no lo ha validado el abogado.

## 12. Estado actual del código (hechos verificados)

Qué existe hoy, por dimensión propuesta. «Medido» significa que el hecho se produce; «acreditado» que hay hallazgo publicado.

| Control | Hecho medido hoy | Hallazgo hoy | Dónde |
|---|---|---|---|
| Certificado TLS no válido | Sí, por la sonda TLS (`DS-TLS-01`); categoría derivada, no el código original | Sí: `tls_certificate_failure_v1`, gravedad grave, técnico, sin base legal | `core/src/public-audit-tls-certificate-v1.ts` (`evaluatePublicAuditTlsCertificateFindingV1`); llamado desde `worker/src/public-audit-baseline-aggregate-v2.ts` |
| Protocolos TLS obsoletos | Sí, con el perfil `transport-v1` (`tls10Accepted`, `tls11Accepted`) | Sí: `tls_obsolete_protocols_v1`, moderada | `core/src/public-audit-tls-obsolete-protocols-v1.ts` |
| Redirección HTTP→HTTPS | Sí, con el flag `DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED`; hecho `transport_http_homepage` | Sí, solo variante A (2xx por HTTP), grave; tope 50 en el cableado | `core/src/public-audit-transport-http-homepage-v2.ts`; `worker/src/public-audit-v2-score-v3-source.ts` |
| Política HSTS (V2) | Sí, evaluador puro y hecho `transport_hsts_policy`, con flag | No: sin hallazgo ni literal público (HSTS-3 pendiente) | `core/src/public-audit-hsts-policy-v2.ts`; `core/src/public-audit-transport-hsts-policy-v2.ts` |
| Cabeceras ausentes (HSTS, CSP, nosniff, marcos, referrer) | Sí, DS-HDR-01, en `before_consent` `initial`, sin flag | Sí: una por cabecera (`security_header_*`), moderadas (HSTS, CSP) o leves | `core/src/public-audit-security-headers-v1.ts`; `core/src/security-header-evidence.ts` |
| Cookies: `secure`, `httpOnly`, `sameSite`, `session`, `recognition` | Sí, antes de elegir (`before-choice`) | **No.** Ninguna regla evalúa las banderas | `core/src/public-audit-browser-before-choice-facts-v2.ts`; `core/src/public-audit-published-report-evidence-v1.ts` (tipo `cookie`) |
| Error de servidor 5xx | Sí | Sí (fuera de alcance) | `core/src/public-audit-http-server-error-v1.ts` |
| 404 | Sí | Sí (fuera de alcance) | `core/src/public-audit-requested-url-404-v1.ts` |
| DNS sin dirección pública | Sí | Sí (fuera de alcance) | `core/src/public-audit-dns-non-public-v1.ts` |

Hallazgos que habría que medir o añadir: la regla de cookies (`cookie_security_flag_v1`) con su productor; la regla HSTS (`hsts_policy_v1`) con su copy (HSTS-3); la penalización por `findingCode` en el cálculo de dimensiones; y la condición de exposición del tope de certificado.

Piezas existentes para reutilizar: `core/src/public-audit-dimension-table-v3.ts`, `core/src/public-audit-dimension-scores-v3.ts`, `core/src/public-audit-rubric-v3-score.ts`, `core/src/public-audit-performance-dimension-v3.ts`, `worker/src/public-audit-v2-score-v3-source.ts`, `worker/src/public-audit-v2-score-v3-adapter.ts`, `worker/src/public-audit-v2-score-v3-weights.ts`.

## 13. Troceo propuesto

Cada tarea es un cambio revisable por separado. Ninguna se implementa sin que el desarrollador indique cuál abordar.

- **S0. Aprobación.** Esta spec, con las decisiones P1 a P10 y las cifras del abogado. Depende del desarrollador y del abogado.
- **S1. Tabla y penalización por hallazgo (core).** Tabla v2, extensión de la penalización a `findingCode`, validador que rechaza grupos sin entrada. Sin cambio de nota. Depende de S0 (P3).
- **S2. Dimensión y nota con cuatro dimensiones (core).** `calculatePublicAuditDimensionScoresV3` con seguridad, regla de `null` por control requerido, pesos y ejemplo numérico. Depende de S1 y de P1, P2, P7.
- **S3. Productor de hechos de cookies y regla (core y worker).** `cookie_security_flag_v1` sobre los hechos `before-choice`, con agrupación por P4 y P6. Spec de detalle aparte. Depende de P4, P5, P6, P9.
- **S4. HSTS-3 y hallazgo HSTS (core y worker).** Literales, regla `hsts_policy_v1` y criterio de P8. Depende de P8 y del HSTS-2 ya existente.
- **S5. Adaptador del worker.** `public-audit-v2-score-v3-source.ts` pasa los grupos de seguridad y los topes con la condición de exposición. Depende de S2 y de C6 resuelta.
- **S6. API y publicación.** Campos de dimensión de seguridad en el informe, etiqueta «Metodología anterior», parser de dos versiones. Depende de S2 y de P2.
- **S7. Interfaz.** Presentación de la dimensión sin ceros ni barras si es `null` (dictamen 15 §15.3). Spec de vista aparte. Depende de S6 y de P10.
- **S8. Revisión del abogado y activación.** Dictamen sobre tabla, penalizaciones y topes (J1 a J8 del informe). La activación es un flag separado; no se activa sin dictamen. Depende de S0 y de que el dictamen cubra la tabla.
- **S9. Documentación.** `doc/` tras implementar. Depende de S6.

## 14. Criterios de aceptación

1. La dimensión `security` existe y cada grupo de seguridad pertenece a una sola dimensión según la tabla. Un grupo sin entrada produce error de validación.
2. Con un control requerido no medido, la dimensión de seguridad vale `null` y no 100.
3. Un hallazgo de cabecera ausente penaliza solo con su valor propio; cinco cabeceras ausentes suman 20 y no superan el techo.
4. Un certificado caducado penaliza 40 en seguridad. Su tope de 50 solo se aplica si constan las condiciones de la matriz **y** la exposición efectiva del usuario; la prueba comprueba ambos casos.
5. El tope de 50 del certificado no altera la dimensión de seguridad, solo la nota final.
6. Una cookie sin bandera solo penaliza si es de sesión o identificación. Una cookie de preferencias (o no clasificada) no penaliza. Hay prueba para cada caso.
7. Un hallazgo que aparece en dos grupos o un grupo en dos dimensiones se rechaza.
8. Con seguridad incluida, los pesos suman 100 y el ejemplo numérico de la spec de dimensiones se reproduce.
9. Informes con `public-audit-rubric-v3` (o la versión anterior) se leen igual, sin recálculo, y se etiquetan «Metodología anterior».
10. Con el flag de transporte apagado, la nota no cambia respecto a la versión anterior de seguridad salvo lo que dependa de cabeceras y certificado. Hay golden de regresión.
11. Ningún texto del resultado contiene cuantías, importes ni palabras de sanción (criterio 8 de la spec de dimensiones).
12. Accesibilidad y transparencia siguen fuera de la nota final.
13. No se publica «sitio inseguro», «incumplimiento» ni «infracción» por un hallazgo técnico de seguridad (dictamen 24 §1 y §4).
