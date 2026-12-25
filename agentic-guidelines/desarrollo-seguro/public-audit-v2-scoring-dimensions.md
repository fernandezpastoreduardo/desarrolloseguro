# V2: puntuación por dimensiones y evaluación global

Estado: **especificación.** Esta versión describe la rúbrica con cuatro dimensiones (privacidad, cumplimiento legal, rendimiento y seguridad) y sustituye la versión de tres dimensiones, que ya no es requisito del producto (norma 14 de `AGENTS.md`).

Implementación: **ninguna pieza de esta versión está implementada.** El código vigente sigue con la rúbrica de tres dimensiones y pesos 45/45/10 (sección 13.1). La rúbrica de cuatro dimensiones (sección 13.2) se implementa por tareas (sección 14) y solo cuando el desarrollador indique cuál abordar (norma 17 de `AGENTS.md`).

Fuentes de las decisiones:

- Dictamen 31 del abogado, decidido el 2026-12-24. Prevalece sobre las decisiones previas del desarrollador en lo jurídico y de redacción publicable (norma 32 de `AGENTS.md`). Lo transmite la sesión central de coordinación; no consta como fichero del repositorio.
- Dictamen 30 del abogado, decidido por el abogado (sustituye a la decisión previa). Lo transmite la sesión central; no consta como fichero del repositorio.
- Dictámenes del repositorio: 15 (`legal-dictamen-15-cierre-reservas-piloto-denominacion-sello.md`), 16 (`legal-dictamen-16-etapa-consentimiento-evaluacion-global.md`), 24 (`legal-dictamen-24-tls-hsts-storage-logs-t7-t1.md`) y 26-27-28 (`legal-dictamen-26-27-28.md`).
- Entrevistas y decisiones del desarrollador del 2026-12-19 y 2026-12-24, en la medida en que el dictamen 31 no las sustituya.
- Especificación de la dimensión de seguridad: [`public-audit-v2-security-dimension.md`](public-audit-v2-security-dimension.md). Es la fuente de los controles, penalizaciones y topes de seguridad.

**Naturaleza de la puntuación.** La evaluación global es una valoración comparativa de controles observados. No es una sanción, no calcula ninguna cuantía ni importe, no es una certificación de cumplimiento normativo y no declara que un sitio incumpla la ley. Las infracciones legales acreditadas se nombran como tales en el informe conforme a [`../legal-evidence-and-sanctions.md`](../legal-evidence-and-sanctions.md) (norma 19 de `AGENTS.md`); la puntuación solo las pondera. Los hallazgos técnicos (por ejemplo, un certificado TLS no válido) se describen como hallazgos técnicos y nunca como infracción legal, incumplimiento o «sitio inseguro».

## 1. Alcance

Dentro de alcance:

- Cuatro dimensiones: privacidad, cumplimiento legal, rendimiento y seguridad. Cada una tiene una puntuación de 0 a 100 o no tiene puntuación.
- Una evaluación global ponderada con pesos fijos y versionados.
- Una tabla cerrada y versionada que asigna cada grupo de hechos a una única dimensión.
- Topes sobre la evaluación global, nunca dentro de una dimensión.
- Notas parciales y provisionales con sus reglas de cifra, cobertura y sello.
- Versionado de la rúbrica; los informes anteriores se conservan intactos.

Fuera de alcance:

- **Accesibilidad.** Dimensión futura con peso cero en esta versión (dictamen 9; [`public-audit-v2-accessibility.md`](public-audit-v2-accessibility.md)). No modifica la evaluación global.
- **Transparencia.** Sin medición propia; no entra en la evaluación global.
- **Error de servidor 5xx, 404 y fallo de resolución DNS.** Categorías de observación, no dimensiones (sección 9.3).
- **Cuantías, multas o importes** de ninguna clase.
- **Cambios en `/app/`, en la auditoría privada y en la V1.**
- **Presentación visual** de las dimensiones. Se decide en una spec de vista aparte.
- **Recalcular informes ya publicados.** Quien quiera la puntuación nueva debe reanalizar el dominio.

## 2. Decisiones vigentes y decisiones retiradas

Registro de decisiones que esta spec recoge. Cuando una decisión queda sustituida, se indica expresamente.

### 2.1 Decisiones vigentes

1. **Estructura en dos capas.** Puntuación por dimensión (0-100 o sin puntuación) y evaluación global ponderada. Desarrollador, 2026-12-19.
2. **Pesos fijos (decidido por el abogado, sustituye a la decisión previa).** Privacidad 35, cumplimiento legal 35, rendimiento 10 y seguridad 20; suma 100. Dictamen 31. Los pesos se fijan antes de publicar y no se modifican por informe.
3. **Sin ajuste por rendimiento bajo.** No existe ninguna tabla alternativa con rendimiento bajo. Si en el futuro se quisiera una ponderación adaptativa, deberá definirse con su fórmula completa y ejemplos publicados antes de usarse. Dictamen 31 (sustituye la decisión de rendimiento ×2 bajo 80 del 2026-12-19 y la decisión 11 del 2026-12-24).
4. **Seguridad como dimensión técnica independiente.** Entra en la evaluación global. Es una valoración técnica, no una certificación jurídica. Dictamen 31.
5. **Sin penalizar dos veces el mismo hecho** (sección 6.5). Dictamen 31.
6. **Certificado TLS no válido: hallazgo técnico.** No se describe como infracción legal, incumplimiento ni «sitio inseguro». Dictamen 24 §1 y dictamen 31.
7. **Regla general de errores técnicos propios.** Todo error técnico de nuestra aplicación no altera la puntuación. Desarrollador, 2026-12-19 (decisión 6 de la versión anterior, vigente).
8. **Rendimiento no medido.** Si no se mide por presupuesto o por fallo propio, la dimensión no puntúa ni penaliza (sección 6.3). Desarrollador, 2026-12-19 (decisión 7 de la versión anterior, vigente).
9. **Una penalización por proveedor y dimensión.** Un mismo proveedor con almacenamiento (legal) e identificador (privacidad) cuenta en cada dimensión (sección 3.3). Desarrollador, 2026-12-19, corregida.
10. **Versión nueva de rúbrica.** Los informes anteriores conservan nota y versión; no se recalculan.
11. **Denominación.** La puntuación agregada se denomina «Evaluación global». Dictamen 15 §15.1.
12. **Sin compensación entre dimensiones.** Puntuaciones altas en rendimiento no neutralizan incumplimientos o hallazgos graves de otras dimensiones. Dictamen 15 §15.2.
13. **Partes no medidas, no aplicables y renormalización (decidido por el abogado, dictamen 30; sustituye a la regla anterior que contaba «no aplica» como evaluada en la cobertura).** «No aplica» no vuelve provisional la nota y sale del denominador. «No evaluada» queda fuera del cálculo y produce un informe provisional con cobertura y causa. Cuando falta una parte evaluable, su peso se excluye y los pesos de las partes medidas se renormalizan para calcular la nota provisional; la renormalización se aplica siempre igual (resuelve P12). Sección 9.5.
14. **Rúbrica aprobada (dictamen 33, complementado por el dictamen C.bis).** Crédito parcial, C1 a C6, topes, HSTS como control propio fuera de C5, CSP leve (5) y pesos fijos 35/35/10/20 congelados antes del análisis. Sección 6.4 y anexo A de la spec de seguridad.

### 2.2 Decisiones retiradas

- **Decisión 11 del 2026-12-24 (rendimiento menor de 80: peso ×2 y renormalización sobre 110, 35/35/20/20).** Retirada por el dictamen 31. No hay ×2 de rendimiento bajo y no hay divisor 110.
- **Tope de 50 por redirección HTTP→HTTPS (decisión del desarrollador del 2026-12-23).** Retirado por el dictamen 31 §3: una redirección por sí sola no justifica el tope. Prevalece el dictamen 31 (norma 32); véase sección 8.5.
- **Pesos 45/45/10 y 40/40/20 como rúbrica objetivo.** Quedan como «vigentes en código» hasta la implementación (sección 13.1). No son la rúbrica objetivo.
- **Exclusión de la seguridad de la evaluación global** («Fuera de alcance» de la versión anterior). Superada por la decisión 4.
- **Regla genérica «grave → 50, critical → 39»** para topes. Retirada por el dictamen 10 §3 (ya en la versión anterior).
- **Literal alternativo del dictamen 16 §16.4 para el tope TLS** («…por un hallazgo acreditado que se detalla en este informe»). Retirado para el tope TLS; se usa el texto único de la sección 8.1.
- **Escala de penalización de consecuencias** (`penaltyForSeverity`: 3, 8, 50, 61) como escala de la dimensión de seguridad. La seguridad usa sus valores fijos (sección 5.2).

## 3. Capa 1: dimensiones

| Dimensión | Qué recoge | Controles |
|---|---|---|
| Privacidad | Transmisión de identificadores y peticiones a terceros que el usuario no ha aceptado. | Grupos de hechos de privacidad de la tabla (sección 4). |
| Cumplimiento legal | Acceso o almacenamiento en el navegador sin base válida, y su persistencia tras rechazar. | Grupos de hechos de cumplimiento legal de la tabla (sección 4). |
| Rendimiento | Métricas medidas en el laboratorio propio (spec [`public-audit-v2-performance-lab.md`](public-audit-v2-performance-lab.md)). | Un control: ambos perfiles (móvil y escritorio) medidos. |
| Seguridad | Conexión, cabeceras y banderas de cookies de sesión o identificación. | Seis controles obligatorios (sección 5.3), congelados por el dictamen 33. |

Cada dimensión tiene una puntuación de 0 a 100 o no tiene puntuación. Una dimensión sin puntuación no vale 0 ni 100 (sección 6.2).

### 3.1 Controles obligatorios y binarios

- Cada dimensión tiene una **lista cerrada de controles obligatorios**. Un control es **medido** o **no medido**; no hay crédito parcial dentro de un control.
- Un control **medido** es el que tiene uno de estos estados: acreditado y confirmado, candidato o medido sin hallazgo (sección 6.1). «No aplica» no es medido ni no medido: sale del denominador (dictamen 30).
- Un control **no medido** es el que tiene una categoría de no concluyente, de no medido por presupuesto o por fallo propio, o de no evaluado. No aporta penalización ni crédito.
- La lista de controles de privacidad y de cumplimiento legal queda pendiente de la tarea de tabla (sección 14, tarea 2). Hasta entonces su `n_d` no está congelado y la nota global de esas dos dimensiones no tiene cifra (sección 6.4, comprobación de influencia).

### 3.2 Tabla cerrada grupo → dimensión

Clave: `causalRuleRef`. Un grupo sin entrada en la tabla **se rechaza con error de validación**. No se asigna a una dimensión por defecto ni se ignora en silencio.

| `causalRuleRef` | Hallazgos (`findingCode`) | Dimensión | Efecto |
|---|---|---|---|
| `tracker_storage_before_choice_v1` | `tracking_storage_before_choice` | Cumplimiento legal | Penaliza según la escala de la dimensión (`grave`). |
| `tracker_storage_after_reject_v1` | `tracking_storage_appears_after_reject`, `tracking_storage_persists_after_reject` | Cumplimiento legal | Penaliza según la escala de la dimensión (`grave`). |
| `no_notice_unexempt_cookies_before_choice_v1` | Ausencia de aviso (regla A) | Cumplimiento legal | Penaliza. Entrada exigida por el catálogo (`public-audit-dimension-table-v3.ts`). |
| `tracker_identifier_before_choice_v1` | `tracking_identifier_before_choice` | Privacidad | Penaliza según la escala de la dimensión (`grave`). |
| `tracker_identifier_after_reject_v1` | `tracking_identifier_request_after_reject` | Privacidad | Penaliza solo con certeza `confirmed`. El productor actual emite `possible`: no penaliza. |
| `tracker_identifier_accredited_after_reject_v1` | `tracking_identifier_after_reject` | Privacidad | Penaliza según la escala de la dimensión (`grave`, certeza `confirmed`). |
| `tracker_request_after_reject_v1` | `tracking_request_after_reject`, `tracking_request_attempt_after_reject` | Privacidad | Penaliza solo con certeza `confirmed`. El productor actual emite `possible`: no penaliza. |
| `tracker_identifier_candidate_before_choice_v1` | `tracking_identifier_candidate_repeated` | Ninguna (candidato) | No penaliza. |
| `tls_certificate_failure_v1` | `tls_certificate_expired`, `tls_certificate_not_verifiable`, `tls_certificate_hostname_mismatch`, `tls_certificate_self_signed` | Seguridad | Sección 5.2 y 8. |
| `tls_obsolete_protocols_v1` | `tls_obsolete_protocols_accepted` | Seguridad | Sección 5.2. |
| `https_redirect_missing_v1` | `https_redirect_missing` | Seguridad | Sección 5.2 y 8.5. |
| `hsts_policy_v1` | `transport_hsts_policy` (estados de la sección 5.4) | Seguridad | Sección 5.4. |
| `security_header_absent_v1` | `security_header_hsts_absent`, `security_header_csp_absent`, `security_header_nosniff_absent`, `security_header_frame_protection_absent`, `security_header_referrer_policy_absent` | Seguridad | Sección 5.2. Un grupo por cabecera. |
| `cookie_security_flag_v1` | `cookie_secure_absent`, `cookie_httponly_absent`, `cookie_samesite_absent` | Seguridad | Sección 5.5. Un grupo por `(proveedor, bandera)`. |
| `http_server_error_v1` | `http_server_error` | Fuera de dimensiones | No penaliza (sección 9.3). |
| `requested_url_unavailable_404_v1` | `requested_url_unavailable_404` | Fuera de dimensiones | No penaliza (sección 9.3). |
| `dns_no_public_address_v1` | `dns_no_public_address` | Fuera de dimensiones | No penaliza (sección 9.3). |

Reglas de la tabla:

- Un hallazgo solo puede estar en un grupo, y un grupo solo en una dimensión.
- La clase `classification` del hallazgo **no decide** la dimensión. La decide la tabla.
- La distribución (`scaleBasis`) queda fuera de esta versión (sección 15).

### 3.3 Mismo proveedor en dos dimensiones

- Los hallazgos de almacenamiento (legal) y de identificador (privacidad) de un mismo proveedor forman grupos distintos, uno por dimensión, y cada uno penaliza en su dimensión (decisión 9).
- Son hallazgos distintos con identificadores independientes. Cuentan dos veces en la evaluación global. Es consecuencia aceptada de la decisión 9, no un doble conteo del mismo hecho (sección 6.5).

## 4. Penalizaciones de privacidad y cumplimiento legal

Escala de consecuencias de la versión vigente en código (`penaltyForSeverity`): leve 3, moderada 8, grave 50, critical 61. La distribución entre organizaciones verificadas no está implementada (sección 15, P3). Ningún productor V2 genera hoy la clase `privacy` ni `verifiedOrganizations`.

- La penalización de un grupo acreditado y confirmado de privacidad o legal es la de su gravedad en la escala vigente.
- Dentro de un mismo grupo (proveedor y dimensión) vale la penalización de mayor gravedad entre sus hallazgos (decisión 9).
- La dimensión es `max(0, 100 − suma)`.

Esta escala **no** se usa para la dimensión de seguridad (sección 5.2).

## 5. Dimensión de seguridad

Contenido: conexión y cabeceras (TLS, HTTPS y redirección, HSTS, cabeceras de seguridad) y banderas de cookies de sesión o identificación. Detalle en [`public-audit-v2-security-dimension.md`](public-audit-v2-security-dimension.md).

### 5.1 Naturaleza

- Dimensión técnica independiente. No es certificación jurídica ni declara cumplimiento normativo.
- Sus valores son fijos en esta spec y se fijan antes de publicar. No se calibran por informe.

### 5.2 Penalizaciones por hallazgo

La dimensión parte de 100 y resta las penalizaciones de sus grupos acreditados y confirmados. Las penalizaciones se asignan **por `findingCode`**, no por regla causal (la regla causal de cabeceras agrupa cinco cabeceras).

| Hallazgo | Gravedad | Penalización |
|---|---|---:|
| Certificado TLS no válido (caducado, no verificable, nombre no coincidente, autofirmado) | grave | 40 |
| Protocolos TLS obsoletos aceptados (TLS 1.0 o 1.1) | moderada | 8 |
| Sin redirección a HTTPS (variante: respuesta 2xx por HTTP) | grave | 40 |
| Cabecera HSTS ausente o defectuosa (estados de la sección 5.4) | leve | 5 |
| Cabecera CSP ausente (dictamen C.bis: leve; no puntúa además en privacidad ni legal) | leve | 5 |
| Cabecera X-Content-Type-Options ausente | leve | 3 |
| Protección de marcos ausente | leve | 3 |
| Referrer-Policy ausente | leve | 3 |
| Techo conjunto de cabeceras | — | 20 |
| Cookie de sesión o identificación sin `Secure` | leve | 5 |
| Cookie de sesión o identificación sin `HttpOnly` | leve | 3 |
| Cookie de sesión o identificación sin `SameSite` (o `None` sin `Secure`) | leve | 3 |
| Techo de cookies | — | 15 |

Reglas:

- **Certificado: 40 para todas las causas** (caducado, no verificable, nombre no coincidente, autofirmado). Decisión 3 del desarrollador; el dictamen 31 no pide diferenciar por causa.
- **Techo de cabeceras (20) y de cookies (15):** topes de la suma de su grupo dentro de la dimensión. Con las cuatro cabeceras de C5 ausentes la suma es 14; el techo no actúa con los valores vigentes (dictamen C.bis).
- Un hallazgo se acredita solo desde hechos medidos en la fase antes de elegir (`before_consent`, checkpoint `initial`). Un hecho manipulado no acredita.
- Las cabeceras se miden una a una. Una cabecera no observada por fallo de la sonda no es «ausente» y no genera hallazgo.

### 5.3 Controles obligatorios de la dimensión

| Control | Qué se mide | Estado si no se mide |
|---|---|---|
| C1 Certificado TLS | Resultado de la conexión TLS al host examinado. | No medido. |
| C2 Protocolos TLS | Protocolos aceptados (perfil `transport-v1`). | No medido. |
| C3 Redirección HTTP→HTTPS | Respuesta HTTP sin cifrar y, si procede, redirección. | No medido. |
| C4 HSTS | Política HSTS de la respuesta HTTPS examinada (estados de la sección 5.4). | No medido. |
| C5 Cabeceras de seguridad | Cuatro cabeceras (CSP, X-Content-Type-Options, protección de marcos, Referrer-Policy) de la respuesta HTTPS final. HSTS va en C4. | No medido. |
| C6 Cookies de sesión o identificación | Banderas `Secure`, `HttpOnly` y `SameSite` de las cookies de sesión o identificación observadas antes de elegir. | No medido. |

Cada control es binario. Un control medido puede no tener hallazgo (sin penalización) o tener hallazgo acreditado (con su penalización). «No aplica» cuenta como medido: por ejemplo, C6 sin cookies de sesión o identificación observadas.

### 5.4 HSTS: estados

Se evalúa la **primera** cabecera HSTS de la respuesta HTTPS examinada (RFC 6797 §8.1). Si hay varias, se indica «varias cabeceras» en el informe, con el literal de la sección 8.4.

| Estado | Penalización | Notas |
|---|---:|---|
| Activa válida | 0 | Sintaxis conforme y `max-age` válido. Ver criterio pendiente P8. |
| Ausente (host con HTTPS evaluable) | 5 | Hallazgo `security_header_hsts_absent`, control C4. |
| Solo HTTP | 5 si hay HTTPS evaluable sin HSTS válida; 0 si no hay HTTPS evaluable | Dictamen C.bis. Sin doble conteo con C3. |
| `max-age=0` | 5 | Desactiva la política para el host: equivale a ausente. |
| No conforme | 5 | Cabecera con sintaxis no aplicable, o `includeSubDomains=1`, o directiva repetida: la cabecera completa no se considera activa. |
| Directiva desconocida ignorada | 0 | Por ejemplo `preload` con formato no reconocido, si el `max-age` y el resto son conformes. |

Reglas HSTS:

- `preload` y `includeSubDomains` **no se penalizan aparte** si ya se penalizó la cabecera defectuosa.
- No se afirma nunca la inclusión del dominio en una lista preload. Literal de la sección 8.4.
- Repetición de directiva: la cabecera completa se trata como no conforme (dictamen 24 §2).

### 5.5 Cookies: banderas

Alcance: solo cookies de **sesión, autenticación o identificación** observadas antes de elegir.

- **Identificación** (definición, dictamen 31): un valor que sirve para reconocer un navegador o un visitante, correlacionar peticiones o mantener una identidad seudónima.
- **Sesión** e **identificación** no son excluyentes: una cookie puede ser ambas.
- Banderas evaluadas:
  - `Secure`: aplica a cookies establecidas por HTTPS. En un host que solo sirve HTTP no hay bandera que evaluar.
  - `HttpOnly`: aplica a cookies de sesión o identificación.
  - `SameSite`: según el flujo en el que se establece o se envía la cookie.
- **No se aplica** a técnicas de almacenamiento que no son cookies, a cookies de preferencias y a la herramienta de consentimiento (CMP). Estas cookies no penalizan en seguridad.
- **Identificador antes del consentimiento** y **falta de bandera** son hallazgos distintos: privacidad el primero, seguridad el segundo, con identificadores independientes (`tracking_identifier_before_choice` y `cookie_*_absent`).
- **Regla de no duplicación:** la existencia del identificador se penaliza solo en privacidad; la falta de una bandera se penaliza solo en seguridad. Una misma cookie puede aparecer en ambas dimensiones, pero cada hecho cuenta una vez en su dimensión.
- Agrupación: un grupo por par `(hostname del dominio de la cookie, bandera)` (pregunta P4).

### 5.6 Hallazgos fuera de la puntuación (categorías)

- Error de servidor 5xx, 404 y fallo de resolución DNS: sección 9.3.

## 6. Cálculo

### 6.1 Estados por grupo o control

| Estado | Penaliza | Cuenta como medido | Origen |
|---|---|---|---|
| Acreditado y confirmado | Sí | Sí | Hecho medido y validado. |
| Candidato | No | Sí, sin penalización | Sin certeza suficiente. |
| Medido sin hallazgo | No | Sí | Cabecera presente y válida, redirección correcta, etc. |
| No aplica | No | No: sale del denominador y no vuelve provisional (dictamen 30) | El control no procede (por ejemplo, sin cookies de sesión o identificación). |
| No concluyente (tiempo agotado, límite de peticiones, respuesta no procesable, bloqueo no reproducible) | No | No | Dictamen 13; dictamen 26-27-28 §27. |
| No medido por presupuesto o por fallo propio (`not_measured_budget`, `not_measured_failed`) | No | No | Decisiones 7 y 8 de la sección 2.1. |
| Categoría DNS (sección 9.3) | No | No | Dictamen 31. |

### 6.2 Dimensión

- Si ningún control de la dimensión está medido, la dimensión **no tiene puntuación**. No vale 0 ni 100.
- Si algún control está medido, la dimensión tiene puntuación: `max(0, 100 − suma de penalizaciones de los controles medidos)`. Sin penalizaciones, vale 100.
- Una dimensión «no evaluada» (ningún control medido) sale del cálculo y de la cobertura, y la evaluación global es provisional (sección 9.5). Una dimensión «no aplica» sale sin provisionalidad (dictamen 30).

### 6.3 Rendimiento

- Puntuación: media redondeada de las puntuaciones `scan-performance-v1` de móvil y escritorio. Es un único control binario: exige ambos perfiles medidos, sin crédito parcial. Si falta uno, la dimensión queda incompleta: se excluye, se renormalizan las demás y la evaluación global es provisional (dictamen 30; sección 9.5). No se sustituye por el otro perfil. Si el perfil no corresponde al servicio, la parte es «no aplica» y sale sin provisionalidad.
- No tiene penalizaciones de grupos.
- Si no se mide por presupuesto o por fallo propio, no puntúa ni penaliza (decisión 8).
- **Decidido por el abogado (dictamen 37, punto 8). Sustituye a la decisión previa 8 en lo relativo a la completitud:** una dimensión con peso no medida (rendimiento con una de las dos mediciones o sin ninguna) hace la evaluación parcial (`completeness` «partial»), la nota **provisional** y **sin sello**. Sigue sin puntuar ni penalizar. Los informes ya publicados no se recalculan.

### 6.4 Crédito parcial por dimensión

**Rúbrica aprobada por el dictamen 33** (complementado por el dictamen C.bis). Fija el peso efectivo de cada dimensión según sus controles medidos. La renormalización de las partes medidas es la del dictamen 30 y se aplica siempre igual (sección 9.5).

Para cada dimensión `d`, con peso fijo `w_d` (sección 7.1), `n_d` controles obligatorios y `m_d` controles medidos:

- `e_d = m_d / n_d` (fracción de controles medidos).
- `w'_d = w_d × e_d`. Si `m_d = 0`, la dimensión queda fuera de la evaluación global (no vale 0 ni 100).
- `S_d` es la puntuación de la dimensión calculada solo sobre sus controles medidos (sección 6.2).

Reglas:

- **Sin crédito parcial dentro de un control binario.** Un control medido aporta su penalización; uno no medido no aporta nada.
- **Nunca 0 ni 100 artificial.** Un control no medido no suma puntos a favor ni en contra: sale del numerador y del denominador.
- **`m_d` cuenta solo controles evaluados** (acreditado, candidato o medido sin hallazgo). Un control no medido no cuenta como medido ni como aprobado. Un control no aplicable sale de `n_d` y de `m_d`.
- **Pesos y controles congelados** antes del análisis. Cobertura insuficiente: provisional o sin nota (sección 10.2).
- **Comprobación de influencia (dictamen 33).** Con crédito completo cada dimensión aporta su peso fijo `w_d` sea cual sea `n_d`, así que `n_d` no da más influencia total a una dimensión con menos controles. Sí cambia el peso de cada control (`w_d / n_d`): 35 por control de privacidad con `n = 1` frente a 3,33 por control de seguridad con `n = 6`. No se ajusta la fórmula; es duda para el abogado. Privacidad y cumplimiento legal tienen `n_d` sin congelar (tarea 2): hasta congelarla, su nota global no tiene cifra.
- La **cobertura ponderada** (sección 10) es `Σ w'_d / Σ w_d` sobre las cuatro dimensiones.

Ejemplo ilustrativo (no es un caso medido): si las cuatro dimensiones están completas, `e_d = 1` para todas y la fórmula es la de la sección 7.2. Si seguridad tiene 3 de 6 controles medidos, `w'_S = 20 × 3/6 = 10`, y entra en el denominador con 10.

### 6.5 Sin penalizar dos veces el mismo hecho

- Un hecho se penaliza una vez en la dimensión de su grupo (sección 3.2).
- Un mismo hecho no genera penalizaciones en dos dimensiones. Los hechos distintos de un mismo proveedor sí pueden penalizar en dos dimensiones (decisión 9).
- Un tope (sección 8) **no es una penalización**. Limita la evaluación global. Cuando el hecho que activa un tope también tiene penalización en su dimensión, el tope se aplica sobre la evaluación global una sola vez, y la penalización no se repite. Esta coexistencia es la única permitida y queda documentada en el informe.
- Varias condiciones sobre los mismos hechos no suman topes (sección 8.5).

## 7. Evaluación global

### 7.1 Pesos fijos

| Dimensión | Peso |
|---|---:|
| Privacidad | 35 |
| Cumplimiento legal | 35 |
| Rendimiento | 10 |
| Seguridad | 20 |
| **Suma** | **100** |

- Los pesos viven en un único objeto versionado de la rúbrica.
- No hay tabla alternativa por rendimiento (sección 2.1, decisión 3).
- Los pesos actuales en código son distintos hasta la implementación (sección 13).

### 7.2 Fórmula

Con `P`, `L`, `R` y `S` las puntuaciones enteras de privacidad, legal, rendimiento y seguridad, con peso y crédito parcial de la sección 6.4:

`N = Σ_d w'_d × S_d / Σ_d w'_d`, sobre las dimensiones con puntuación.

Con todas las dimensiones medidas: `N = (35·P + 35·L + 10·R + 20·S) / 100`.

Redondeo: una sola vez, al final. Mitad hacia arriba: `cifra = ⌊N + 1/2⌋`. Sin redondeos intermedios.

Ejemplos (ilustrativos, no son casos medidos):

- Privacidad 50, legal 100, rendimiento 90, seguridad 80: `(35·50 + 35·100 + 10·90 + 20·80) / 100 = 7750/100 = 77,5` → **78**.
- Privacidad 50, legal 100, rendimiento 70, seguridad 80: `(35·50 + 35·100 + 10·70 + 20·80) / 100 = 7550/100 = 75,5` → **76**.

### 7.3 Denominación

- La puntuación agregada se denomina **«Evaluación global»**: «Evaluación global: N de 100». Dictamen 15 §15.1.
- Pie aprobado: «Resultado basado en las comprobaciones y criterios definidos en la metodología de DesarrolloSeguro.»
- Explicación aprobada (dictamen 15 §15.1): «La evaluación global de DesarrolloSeguro combina los resultados de las dimensiones analizadas conforme a los criterios y ponderaciones establecidos en su metodología. La puntuación refleja exclusivamente el alcance de las comprobaciones efectuadas y no constituye una acreditación general de cumplimiento normativo ni de ausencia de riesgos.»
- No usar «Certificación de cumplimiento legal», «Certificación ética» ni «Evaluación integral». «Evaluación ética» queda sustituida por «Evaluación global».

### 7.4 Sin compensación

Puntuaciones altas en rendimiento o en cualquier otra dimensión no neutralizan hallazgos graves acreditados. Los topes de la sección 8 se aplican sobre la evaluación global con independencia de las demás dimensiones (dictamen 15 §15.2).

## 8. Topes

Los topes se aplican sobre la evaluación global, **después de la media**. Nunca dentro de una dimensión.

### 8.1 Texto único del tope TLS

Para el tope por certificado TLS, el texto publicado es:

> La evaluación global está limitada a un máximo de 50 sobre 100 porque el certificado TLS del host examinado no pudo validarse correctamente durante la conexión observada. Este tope se aplica al comportamiento observado en el host y flujo examinados.

Composición: el texto de la regla es «…limitada a un máximo de 50 sobre 100 por una deficiencia técnica acreditada: [descripción concreta]. Este tope se aplica…». Para TLS, «por una deficiencia técnica acreditada: » se sustituye por «porque », para no duplicar la preposición. Esta composición es el literal que fija el dictamen 31 (J-doc-1 resuelta).

Para este tope no se usa el literal de dictamen 16 §16.4 («…limita esta nota a un máximo de 50 sobre 100 por un hallazgo acreditado que se detalla en este informe»): queda retirado para TLS. Los topes de 39 y 50 que no son TLS (sección 8.6) conservan ese texto del dictamen 16 §16.4. El enlace bajo cualquier tope es «Consultar el hallazgo que determina este límite.» (dictamen 16 §16.4).

### 8.2 Condiciones del tope TLS (dictamen 24 §1; dictamen 26-27-28 §26.5)

El tope de 50 solo se aplica si se cumplen **todas** estas condiciones:

1. La categoría de certificado es caducado, no verificable, nombre no coincidente o autofirmado (dictamen 24 §1). Un certificado no válido **no** es infracción legal ni motiva un tope legal.
2. El fallo es **reproducible** con evidencia suficiente: host, fecha y hora, certificado recibido, cadena, autoridad de confianza, nombre observado y error de validación (dictamen 24 §1). Un fallo aislado no reproducible es no concluyente y no penaliza ni limita.
3. **Exposición efectiva** (sección 8.3).
4. No existe un host equivalente correctamente configurado en la ruta de navegación observada (dictamen 26-27-28 §26.5: host exacto y su variante con o sin www, si ambas son del servicio, o el host final de la redirección si es el destino efectivo; no subdominios arbitrarios ni otros servicios).

Si la navegación termina en otro host, se conservan y se evalúan ambos.

Un fallo solo en ruta secundaria, un error de una validación auxiliar que los navegadores no usan, o un certificado válido para la navegación realmente ofrecida no activan el tope (dictamen 24 §1).

### 8.3 Exposición efectiva

Hay exposición efectiva cuando se cumplen **todas** estas condiciones:

- El host solicitado falla de forma reproducible.
- El usuario no puede establecer una conexión HTTPS autenticada con el host examinado.
- No existe ruta equivalente correcta en el flujo analizado.

Y además se da **una** de estas circunstancias en el flujo analizado:

- El host inicial sirve contenido o una conexión no válida.
- El destino final de la navegación es HTTP.
- El flujo deja al usuario expuesto a la conexión no válida.

**Una redirección a otro dominio no justifica el tope por sí sola.**

Mientras falten hechos de estas condiciones, el tope no se aplica (dictamen 26-27-28 §26.5: «no se aplica mientras falten hechos»).

### 8.4 Literales de HSTS y de cabeceras

- Activa: «Se identificó una política HSTS activa en la respuesta HTTPS examinada.»
- Nota metodológica de preload: «Se observó una directiva preload, pero esta comprobación no acredita la inclusión del dominio en una lista preload.»
- No conforme: «No se identificó una política HSTS activa en la respuesta HTTPS examinada porque la cabecera observada no cumplía la sintaxis aplicable.»
- `max-age=0`: «La respuesta HTTPS observada indicaba max-age=0, valor que desactiva la política HSTS para el host.»
- Varias cabeceras: «Se observaron varias cabeceras HSTS. La evaluación se realizó sobre la primera, conforme al RFC 6797 §8.1.»

### 8.5 Concurrencia

- Si varios topes están activos, se aplica el mínimo.
- Los topes no se acumulan. Varios hallazgos sobre los mismos hechos no suman restricciones.
- Un tope de seguridad no suma a los topes de privacidad o legal.
- Los hallazgos activos sin motivo de tope (candidatos, no localizados, no concluyentes) no limitan la evaluación global.
- **Tope de redirección HTTP→HTTPS retirado (dictamen 31 §3, confirmado por el dictamen 32).** La penalización de 40 aplica dentro de la dimensión y no hay tope sobre la evaluación global por esta causa. El tope de 50 que la versión anterior asociaba a esta categoría (decisión del desarrollador del 2026-12-23) queda sin efecto: una redirección por sí sola no lo justifica. Prevalece el dictamen 31 (norma 32). Pregunta J3 resuelta.

### 8.6 Otros topes vigentes (no TLS)

Topes de privacidad y cumplimiento legal, sin cambios en esta versión (dictamen 10 §3, dictamen 12 §2.b y §7, dictamen 16 §16.5):

| Supuesto acreditado | Tope |
|---|---:|
| Instalación previa de cookies no exentas sin mecanismo de consentimiento visible acreditado | 39 |
| Instalación previa con mecanismo visible o con resultado visual indeterminado | 50 |
| Incumplimiento informativo acreditado (falta o insuficiencia de información) | 50 |
| Concurrencia de un tope de 39 y otro de 50 | 39 |
| Información sobre cookies no localizada (candidato) o comprobaciones no concluyentes | Sin tope |

Texto visible del tope 39 o 50: «La metodología de DesarrolloSeguro limita esta nota a un máximo de 39 sobre 100 por un hallazgo acreditado que se detalla en este informe.» (dictamen 16 §16.4, con «50» en el segundo caso). Cada tope queda vinculado internamente a la regla y a la evidencia que lo justifican (dictamen 16 §16.9.6).

**Cableado de los topes L1 (SEC4W-7, decisión del abogado; sustituye al cableado de SEC4W-5/6, que aplicaba 50 a todo L1 verificado):**

- **39**: solo con ausencia de mecanismo visible **verificada y reproducible en dos cargas**. Es la etapa aplicable con motivo `unexempt_cookies_normal_flow` y señal de cookies no exentas `true`.
- **50**: con mecanismo visible (motivo `consent_control_located`) o con resultado visual indeterminado (etapa `indeterminate`).
- **Sin tope** (el hallazgo cuenta en la dimensión y no limita la nota): sin etapa publicada, etapa no aplicable, ausencia sin reproducibilidad, y «Política de cookies no localizada» (`cookie_policy_not_located`), que **nunca** activa el 39 ni el 50.
- La rama de topes sin criterio escrito en un dictamen (tope 50 por incumplimiento informativo acreditado, dictamen 12 §2.b) no está cableada a ningún hallazgo: no existe una regla escrita que diga qué hallazgo es ese incumplimiento. Su valor 50 se mantiene en la tabla. Queda anotada en `textos-a-comprobar-por-el-abogado.md`.
- Un informe publicado con `appliedCap` 39 lo acepta el parser público desde su versión actual: 39 ya figura en los valores permitidos (`SCORE_CAP_VALUES`). No hay motivos ni campos nuevos en el informe.

## 9. Estados de la evaluación y categorías

### 9.1 Evaluación global

- Si la observación esencial no está completa, la evaluación global no tiene cifra con motivo `essential_observation_incomplete`.
- Si ninguna dimensión tiene puntuación, la evaluación no tiene cifra con motivo `no_evaluable_dimensions`.
- Una evaluación sin cifra no equivale a 0 ni a 100, no es valoración desfavorable, no permite sello y no entra en rankings.
- Texto genérico cuando no hay causa concreta: «No se dispone de resultados suficientes para calcular una nota mediante la metodología aplicable a este análisis.»

### 9.2 Completitud y cobertura visibles

- Completitud: propiedad interna (dictamen 16 §16.2). No se muestra como etiqueta «Completa» o «Parcial».
- Cobertura visible: «N de M comprobaciones resueltas.» (dictamen 16 §16.1). No es porcentaje de cumplimiento.
- La cobertura ponderada interna de la sección 10 es un criterio distinto y no se muestra como porcentaje.

### 9.4 Nota provisional global

- Una evaluación global con comprobaciones esenciales no concluyentes se muestra como **«Provisional»**, junto a la cobertura visible de la sección 9.2.
- Texto breve: «Nota calculada con las comprobaciones que se pudieron evaluar.» (dictamen 16 §16.3). Texto ampliado: dictamen 16, sección D6.
- Un informe provisional no invalida los hallazgos acreditados de forma independiente.
- Conflicto abierto: el dictamen 24 §7 y el 26-27-28 §26.3 piden «Nota provisional no disponible» sin cifra cuando la observación está incompleta. Prevalece el dictamen 16 §16.3 por la norma 32, salvo confirmación del abogado (pregunta J9).

### 9.3 Categorías fuera de la puntuación

| Categoría | Penaliza | Tope | Dimensión | Texto |
|---|---|---|---|---|
| Error de servidor 5xx | No | No | No (`http_server_error_v1`) | Categoría de observación. |
| 404 de la URL pedida | No | No | No (`requested_url_unavailable_404_v1`) | Categoría de observación. |
| Fallo de resolución DNS | No | No | No (`dns_no_public_address_v1`; categoría propia de fallo DNS) | «No se pudo resolver el nombre del servidor durante la observación. La comprobación no permite determinar si el sitio estaba disponible desde otra red.» |

- El fallo DNS tiene categoría propia y **no penaliza**. Se usa el literal del dictamen 31, que prevalece sobre el dictamen 26-27-28 §27.6 para esta categoría (el dictamen 31 es posterior; norma 32).
- Estas categorías son no concluyentes para los controles afectados: los controles que no se han podido medir salen del cálculo (sección 6.4).
- Un error técnico de nuestra aplicación no altera la puntuación (decisión 7).

### 9.5 Partes no medidas, no aplicables y provisionalidad (dictamen 30)

- **Regla final:** una parte obligatoria no medida hace provisional la evaluación global. Una parte no aplicable se excluye sin provisionalidad.
- **«No aplica»:** no vuelve provisional la nota y sale del denominador.
- **«No evaluada»:** queda fuera del cálculo, produce un informe provisional y se muestra con su cobertura y su causa.
- **Renormalización:** «Cuando falta una parte evaluable, su peso se excluye y los pesos de las partes medidas se renormalizan para calcular una nota provisional.» Se aplica siempre igual (sección 6.4).
- **Rendimiento:** si falta una de las dos mediciones (móvil o escritorio), la dimensión es incompleta, la evaluación global es provisional con las partes disponibles y queda fuera de rankings. Texto: «La evaluación global es provisional porque falta una medición de rendimiento correspondiente a este sitio. La nota se ha calculado únicamente con las partes disponibles.» Si el perfil no corresponde al servicio: «No aplica», sin provisionalidad.
- **Compatibilidad con el dictamen 31:** en seguridad, cobertura ponderada menor del 50 % sin cifra (spec de seguridad, sección 7.4).
- Una evaluación provisional no concede ni mantiene el sello.

## 10. Cobertura, nota provisional y sello

### 10.1 Cobertura ponderada (interna)

- Cobertura ponderada de la evaluación global: `Σ w'_d / Σ w_d` (sección 6.4).
- Cobertura ponderada de la dimensión de seguridad: `m_S / 6` (sección 5.3).
- Los pesos son los fijos de la sección 7.1. Nunca se usa una tabla alternativa.

### 10.2 Nota provisional de seguridad

Regla aprobada por el dictamen 31:

- Si la cobertura ponderada de seguridad es **menor del 50 %**, no se publica cifra. Se muestra «Nota provisional no disponible.»
- Si es **del 50 % o más**, se publica una **nota parcial provisional** de seguridad, calculada solo con los controles medidos.
- Si no se cumple lo anterior, «Nota provisional no disponible».
- La nota provisional de seguridad queda **fuera de rankings** y de comparativas.
- El texto que acompaña a la cifra parcial de seguridad no está fijado en esta spec: su literal debe aprobarse por el abogado antes de publicarse (pregunta J-doc).

### 10.3 Sello

- El sello exige **todos los controles obligatorios evaluados**: cada dimensión con `m_d = n_d` y sin hallazgo grave o crítico sin resolver. Este criterio sustituye al criterio 3b de la versión anterior (cobertura 100 por pesos).
- Una nota provisional **no concede ni mantiene** el sello.
- Un hallazgo técnico (por ejemplo, certificado no válido) no es incumplimiento legal, pero si está acreditado y sin resolver, el sello no se concede.
- Régimen de suspensión («Verificación pendiente», máximo siete días), retirada (por incumplimiento o por imposibilidad de verificación) y reactivación: dictamen 14, sección 8, y sus textos aprobados (`legal-dictamen-14-texts-catalog-luna.md`). Dictamen 15 §15.4 y [`footer-verified-badge.md`](footer-verified-badge.md).
- Estados de comprobación no concluyente (`timeout`, `request_limit`, `document_too_large`, `network_error`, `access_restricted`, `unsupported_format`): penalización 0 y completitud «No concluyente» (dictamen 13, secciones 1.a, 1.b y 6; sección 6.1 de esta spec).

## 11. Versionado y compatibilidad

- Nueva versión de rúbrica: nombre pendiente (pregunta P2). Puede ser `public-audit-rubric-v3` o `public-audit-rubric-v4`.
- Nueva versión de tabla: `public-audit-dimension-table-v2`. La versión actual es `public-audit-dimension-table-v1`.
- Los pesos, topes y tabla viven junto a la constante de versión.
- Los informes publicados conservan nota, versión y dimensiones. No se recalculan.
- Nueva versión de metodología de la nota parcial (`public-audit-rubric-v4`, pesos fijos 45/45/10, sin tabla por rendimiento): [`public-audit-v4-partial-score.md`](public-audit-v4-partial-score.md). Detrás de `DS_PUBLIC_AUDIT_V4_PARTIAL_SCORE_ENABLED`, apagada. Esta sección 13 y la versión 3 siguen vigentes para los informes publicados.
- Informes con la rúbrica anterior: etiqueta «Metodología anterior». Texto: «Nota calculada con una versión anterior de la metodología de DesarrolloSeguro. No es directamente comparable con las notas obtenidas mediante la metodología actual.» (dictamen 16 §16.6).
- El parser de informes acepta la versión anterior y la nueva. Los campos de dimensiones solo existen en la nueva.
- Quien quiera la puntuación nueva debe reanalizar el dominio. El reanálisis genera un informe nuevo.

## 12. Criterios de aceptación

1. Cada grupo de hechos pertenece a exactamente una dimensión según la tabla. Un grupo sin entrada produce error de validación.
2. Un hallazgo técnico no implementado, o con error de nuestra aplicación, no modifica la puntuación (decisiones 7 y 8).
3. Una dimensión sin controles medidos no tiene puntuación: no vale 0 ni 100 artificial.
4. Un hallazgo que aparece en dos grupos, o un grupo en dos dimensiones, se rechaza.
5. Evaluación global: la media usa los pesos fijos 35/35/10/20 de la sección 7.1, sin tabla alternativa por rendimiento. Se comprueban los ejemplos de la sección 7.2.
6. Crédito parcial: con controles no medidos, la dimensión entra con `w_d × m_d / n_d` y el denominador lo refleja; un control no medido no suma puntos.
7. Topes: el tope TLS usa exclusivamente el texto de la sección 8.1 y solo se aplica si se cumplen las condiciones de las secciones 8.2 y 8.3. Una redirección a otro dominio no lo activa por sí sola. Varios topes: se aplica el mínimo.
8. HSTS: cada estado de la sección 5.4 produce la penalización indicada; `preload` y `includeSubDomains` no penalizan aparte.
9. Cookies: una bandera ausente penaliza solo en cookies de sesión o identificación; las cookies de preferencias y de la CMP no penalizan. Un identificador antes del consentimiento penaliza solo en privacidad.
10. Un certificado no válido se presenta como hallazgo técnico. Ninguna presentación lo describe como infracción legal, incumplimiento o «sitio inseguro».
11. Ningún campo ni texto del resultado contiene cuantías, importes o palabras de sanción. Una prueba de presentación lo verifica.
12. Accesibilidad y transparencia no entran en la evaluación global.
13. Los informes con la rúbrica anterior se leen igual, sin recálculo, y se etiquetan «Metodología anterior».
14. Pesos: la prueba de consistencia de la sección 13 comprueba la tabla vigente en código y no la aprobada.

## 13. Pesos: vigentes en código y aprobados

Esta sección es la única fuente de la prueba de consistencia `apps/desarrollo-seguro/worker/src/public-audit-score-v3-weights-spec.spec.ts`. Esa prueba lee solo la sección «Vigente en código» y la compara con las constantes de `worker/src/public-audit-v2-score-v3-weights.ts`. La sección «Aprobados» no se compara hasta que se implemente.

### Vigente en código (verificado por test)

Esta tabla describe la rúbrica que el código aplica hoy. No es la rúbrica objetivo.

| Dimensión | Peso base | Peso con rendimiento < 80 |
|---|---:|---:|
| Privacidad | 45 | 40 |
| Cumplimiento legal | 45 | 40 |
| Rendimiento | 10 | 20 |

Umbral de rendimiento bajo (estricto): 80.

### Aprobados, pendientes de implementar

Rúbrica objetivo de esta spec (sección 7.1). No se aplica hasta que se implemente. No hay tabla con rendimiento bajo.

| Dimensión | Peso fijo |
|---|---:|
| Privacidad | 35 |
| Cumplimiento legal | 35 |
| Rendimiento | 10 |
| Seguridad | 20 |

## 14. Troceo

Cada tarea es un cambio revisable por separado. Ninguna se implementa sin que el desarrollador indique cuál abordar (norma 17 de `AGENTS.md`).

1. **Spec (este documento y la de seguridad).** Revisión del abogado sobre la tabla de controles de privacidad y legal. Actualiza el dictamen 31 en el repositorio cuando lo entregue la sesión central.
2. **Tabla cerrada y validador.** Asignación grupo → dimensión, rechazo de grupos sin entrada y lista de controles de privacidad y legal. Con pruebas. No cambia la puntuación.
3. **Cálculo por dimensión y evaluación global.** Módulo puro con crédito parcial, pesos fijos y topes. Pruebas de los criterios 3 a 7.
4. **Penalización por `findingCode` y cálculo de seguridad.** Tarea S1 de la spec de seguridad. Depende de 2.
5. **Integración de rendimiento.** Recibe la puntuación de `scan-performance-v1`. Depende de 3 y de la tarea 7 del laboratorio de rendimiento.
6. **Publicación versionada.** Campos de dimensiones en el informe, etiqueta «Metodología anterior» y parser de dos versiones. Depende de 3.
7. **Alineación de la distribución.** Validador de `scaleBasis` sobre grupos de privacidad. Sin fecha.
8. **Documentación para personas y limpieza.** Actualización de `doc/` tras implementar. Depende de 6.

## 15. Preguntas

### 15.1 Resueltas

Numeración P* de la spec de seguridad (sección 10 de `public-audit-v2-security-dimension.md`), con la distribución añadida al final.

- **P1 (pesos).** Resuelta por el dictamen 31: pesos fijos 35/35/10/20 (sección 7.1).
- **P1b (rendimiento bajo).** Resuelta por el dictamen 31: no hay ajuste por rendimiento bajo. Se retira la decisión 11 del 2026-12-24.
- **P3 (penalización del certificado por causa).** Resuelta por el desarrollador (decisión 3): 40 para todas las causas (sección 5.2).
- **P5 (`HttpOnly`).** Resuelta por el dictamen 31: `HttpOnly` aplica a cookies de sesión o identificación (sección 5.5).
- **P6 (cookie de sesión o identificación).** Resuelta por el dictamen 31: definición de la sección 5.5.
- **P7 (transporte apagado).** Resuelta por el dictamen 31 (crédito parcial, sección 6.4): los controles no medidos salen del cálculo; no hay `null` por control.
- **P11 (revisión de la spec de puntuación).** Resuelta: esta versión sustituye la anterior (tarea S10 de la spec de seguridad).
- **P12 (renormalización con dimensión sin puntuación).** Resuelta por el dictamen 30 (renormalización de las partes medidas, secciones 6.4 y 9.5) y el dictamen 31 (crédito parcial).
- **Distribución latente (`scaleBasis`).** Resuelta por el desarrollador (2026-12-22): fuera de esta versión (tarea 7 del troceo).
- **J13 y J14 (peso de seguridad y de rendimiento).** Resueltas por el dictamen 31 (pesos fijos). No se ha consignado implicación jurídica específica del peso.
- **J3, J-doc-1, J4 (coexistencia) y CSP leve.** Resueltas por los dictámenes 31, 32, 33 y C.bis.
- **J2 (escala de seguridad).** Resuelta: seguridad usa valores fijos propios (sección 5.2), no `penaltyForSeverity`.
- **J6 (cookies).** Resuelta por el dictamen 31 (sección 5.5).
- **J10 (cobertura para el sello).** Resuelta por el dictamen 31: el sello exige todos los controles obligatorios evaluados (sección 10.3).
- **J11.** Dictámenes 21, 22, 23, 25 y 29 no localizados en el repositorio (sección 16). No reconstruidos.

### 15.2 Abiertas

- **P2 (nombre de la rúbrica).** `public-audit-rubric-v3` o `public-audit-rubric-v4`. Bloquea la tarea 3.
- **P4 (agrupación de cookies).** Por `(hostname, bandera)` según la sección 5.5, o por proveedor reconocido. Bloquea la tarea de cookies.
- **P8 (criterio HSTS).** Criterio `max-age > 0` (política V2) o umbral mínimo del booleano V1. La tabla de la sección 5.4 usa el criterio V2 de forma provisional. Bloquea el hallazgo HSTS.
- **P9 (medición de cookies).** ¿Solo antes de elegir o también tras rechazar? Bloquea la regla de cookies.
- **P10 (presentación de dimensiones sin puntuación).** Texto propio sin cifra ni barras (dictamen 15 §15.3; [`public-audit-v2-report-ui.md`](public-audit-v2-report-ui.md)). Spec de vista aparte.
- **J1 (tabla y no doble conteo).** Revisión del abogado sobre la sección 3.2 y la sección 3.3.
- **J-doc-2 (literal de la nota provisional de seguridad).** Sección 10.2.
- **J4 (exposición efectiva en el código).** La condición de exposición del dictamen 26-27-28 §26.5 no está en las siete condiciones de `evaluatePublicAuditTlsTechnicalCapV1`. Tarea 3 y tarea de seguridad S5. La coexistencia con el tope queda resuelta por el dictamen 33.
- **J7 (doble penalización por almacenamiento y bandera).** Los grupos son distintos (sección 3.3 y 5.5). Confirmación del abogado pendiente.
- **J9 (nota provisional).** Resuelta en parte por el dictamen 31 (sección 10.2) para seguridad. Para la evaluación global, pendiente de confirmar que el dictamen 16 §16.3 prevalece sobre el dictamen 24 §7.
- **P2 y P4 y P8 y P9 y P10:** véase 15.2.

## 16. Dictámenes y fuentes

Presentes en el repositorio y usados en esta spec:

- Dictamen 10: `legal-dictamen-no-notice-cookies.md`.
- Dictamen 13: `legal-dictamen-texts-controls-evidence.md`.
- Dictamen 15: `legal-dictamen-15-cierre-reservas-piloto-denominacion-sello.md` (apartados 15.1 a 15.4 de esta spec).
- Dictamen 16: `legal-dictamen-16-etapa-consentimiento-evaluacion-global.md` (secciones 16.1 a 16.7 de esta spec).
- Dictamen 17: `legal-dictamen-17-regimen-sancionador-consolidacion-luna.md`.
- Dictamen 24: `legal-dictamen-24-tls-hsts-storage-logs-t7-t1.md` (secciones 1, 2 y 7).
- Dictamen 26-27-28: `legal-dictamen-26-27-28.md` (secciones 26.3, 26.5 y 27).

Presentes solo como cita de otros documentos y **no localizados en el repositorio**. No se reconstruyen:

- Dictamen 21 (citado en `public-audit-v2-transport-findings.md`).
- Dictamen 22 (origen citado del tope de redirección; pregunta J3).
- Dictamen 23 (citado en varios documentos; el enlace `legal-dictamen-23-provisional-note-hsts-storage-adobe-didomi-2026-12-23` no existe).
- Dictamen 25 (citado como `legal-dictamen-25-logs-hsts-t7-t1.md`; no existe).
- Dictamen 29 (sin referencias localizadas en el repositorio).

Dictamen 31: decidido el 2026-12-24, transmitido por la sesión central de coordinación. **No consta como fichero del repositorio.**

Dictamen 32 (retiro del tope de redirección), dictamen 33 (rúbrica aprobada) y dictamen C.bis (complementa el 33): decididos por el abogado, transmitidos por la sesión central; no constan como ficheros del repositorio.

Dictamen 30: decidido por el abogado, transmitido por la sesión central. **No consta como fichero del repositorio.** Registrado como «decidido por el abogado, sustituye a la decisión previa» (norma 32): «no aplica» deja de contar como evaluada en la cobertura y sale del denominador; la renormalización de las partes medidas queda fijada (sección 9.5). Esta spec lo registra como «decidido por el abogado, sustituye a la decisión previa» (norma 32 de `AGENTS.md`).

## 17. Relación con otras specs

- [`public-audit-v2-security-dimension.md`](public-audit-v2-security-dimension.md): controles, penalizaciones, estados y topes de seguridad. Esta spec es la rúbrica general; la otra es el detalle de la cuarta dimensión.
- [`public-audit-v2-performance-lab.md`](public-audit-v2-performance-lab.md): puntuación de rendimiento.
- [`public-audit-v2-accessibility.md`](public-audit-v2-accessibility.md): accesibilidad, fuera de la evaluación global.
- [`public-audit-v2-report-ui.md`](public-audit-v2-report-ui.md): presentación; sección 11 para dimensiones sin puntuación.
- [`public-audit-v2-mvp-integration.md`](public-audit-v2-mvp-integration.md): integración MVP.

## 18. Checkpoints de aceptación y retirada (dictamen 37 §8, EE1, 2026-12-24)

Decidido por la tabla de pesos vigente; no hay decisión previa que sustituir. Regla del dictamen 37 §8: una parte con peso o control obligatorio no evaluada vuelve provisional la nota; una parte informativa o de peso cero, no.

- Los checkpoints de aceptación y retirada no tienen peso en la tabla de la nota: no están en el catálogo de comprobaciones (`core/src/public-audit-score-v3-check-catalog-v1.ts`, solo `privacy`, `legal`, `performance`, `consent_stage` y `absence_notice_rule`), no están en la tabla grupo → dimensión de esta spec y no son control obligatorio de la nota.
- Resultado: **informativos**. Su captura incompleta se declara en la cobertura (`DS-CAPTURE-01`) y no hace provisional la nota ni cambia su completitud.
- Si en el futuro se asignara peso a un checkpoint, debe añadirse a la tabla de la nota y su estado indeterminado haría la nota provisional (ya lo hace `consent_stage`).
- Pruebas: `worker/src/public-audit-v2-score-v3-adapter.spec.ts` (sin peso: `complete`, `provisional` falso; con etapa con peso indeterminada: `partial`, `provisional` verdadero).

## 17. Solo suma lo observado (corrección del 2026-12-25, dictámenes 40 P3/P9 y 41 §6)

Hallazgo: con 78f87724, heraldo.es y grumphya.com salían «Completo 100» con el consentimiento «No concluyente». Causa: privacidad y cumplimiento legal eran siempre `scored` = 100 menos las penalizaciones; sin grupos de hechos valían 100 aunque nadie hubiera comprobado nada. «No hay hallazgo» no es «comprobado y correcto».

Regla (`worker/src/public-audit-v2-score-v3-source.ts`, `honestDimensions`): una dimensión solo se puntúa si sus controles se evaluaron.
- **Privacidad:** 4 controles (identificador antes de elegir; identificador, identificador acreditado y petición tras el rechazo). Los tres posteriores al rechazo cuentan si la observación posterior al rechazo se obtuvo (`afterRejectObserved`) o si el consentimiento es «no aplica». Hace falta al menos el 50 %.
- **Cumplimiento legal:** consentimiento no observado (no «aplicable» ni «no aplica») ⇒ «No evaluada». Con consentimiento resuelto, 3 controles (almacenamiento antes de elegir, regla de ausencia de aviso, almacenamiento tras el rechazo): mínimo 2 evaluados y 50 % de la dimensión.
- Una penalización acreditada mantiene la dimensión puntuada: el control falló y se observó.
- **Cobertura mínima** (`core/src/public-audit-rubric-v3-score.ts`): por debajo del 50 % del peso base evaluado no hay nota (`no_evaluable_dimensions`, «Sin nota»). El validador del bloque publicado admite entonces dimensiones puntuadas.
- Una parte con peso no evaluada vuelve provisional la nota y parcial la evaluación (dictamen 37 §8; decisión del desarrollador, 2026-12-25). «No aplica» cuenta como evaluada. La nota de Privacidad lleva el texto de alcance DS-4 de la lista del abogado.
- Pendiente: los pesos 35/35/10/20 con Seguridad del dictamen 41 no están implementados.
- Pruebas: `public-audit-v2-score-v3-source.spec.ts`, `public-audit-v2-score-v3-real-reports.spec.ts` (estados de heraldo.es, grumphya.com, casarurallola.com y bigmat.es), `public-audit-rubric-v3-score.spec.ts`.
