# V2: dimensión de seguridad (conexión, cabeceras, cookies)

Estado: **especificación. Sin implementar.** Ninguna pieza de esta spec se implementa hasta que el desarrollador indique cuál abordar (norma 17 de `AGENTS.md`).

Actualizada el 2026-12-24 con el **dictamen 31 del abogado** y con el **dictamen 30 del abogado** (ambos decididos por el abogado, sustituyen a las decisiones previas; norma 32 de `AGENTS.md`). Los dictámenes 30 y 31 los transmitió la sesión central de coordinación; no constan como ficheros del repositorio. Lo que fijan se marca como tal. Lo que sigue como propuesta se marca como «propuesta». Las cifras de penalización son valores fijados por esta spec antes de publicar; no son dictamen jurídico.

Relación con otras specs:

- Rúbrica general (pesos, crédito parcial, renormalización, provisionalidad, topes y evaluación global): [`public-audit-v2-scoring-dimensions.md`](public-audit-v2-scoring-dimensions.md). Esta spec es el detalle de la cuarta dimensión; aquella es la fuente de pesos y de fórmula.
- Hallazgos de transporte: [`public-audit-v2-transport-findings.md`](public-audit-v2-transport-findings.md).
- Cabeceras: [`public-audit-v2-security-header-findings.md`](public-audit-v2-security-header-findings.md).
- Dictámenes del abogado: [`legal-dictamen-24-tls-hsts-storage-logs-t7-t1.md`](legal-dictamen-24-tls-hsts-storage-logs-t7-t1.md) y [`legal-dictamen-26-27-28.md`](legal-dictamen-26-27-28.md). Dictámenes 30 y 31: sin fichero en el repositorio (sección 9).
- Dictámenes citados y no localizados: sección 9.

## 1. Decisiones

Decisiones del desarrollador y del abogado que esta spec recoge. Las de los dictámenes 30 y 31 prevalecen sobre las previas.

1. **Contenido.** Conexión y cabeceras (TLS, HTTPS y redirección, HSTS, cabeceras de seguridad) y banderas de cookies de sesión o identificación. Quedan fuera el error de servidor 5xx, el 404 y el fallo de resolución DNS (sección 2).
2. **Cálculo.** Parte de 100 y resta por hallazgo, sin doble conteo. Penalizaciones fijadas en la sección 4.
3. **Certificado no válido.** Hallazgo técnico. Resta 40, para todas sus causas (caducado, no verificable, nombre no coincidente, autofirmado). Decisión del desarrollador (decisión 3).
4. **Cabeceras ausentes.** Leves por cabecera, de 3 a 5 puntos, con techo conjunto de 20. Decisión del desarrollador (decisión 4).
5. **Cookies.** Solo cookies de sesión o identificación. Las de preferencias y la herramienta de consentimiento quedan fuera (sección 5).
6. **Pesos fijos (dictamen 31; sustituye a la decisión previa).** Privacidad 35, cumplimiento legal 35, rendimiento 10, seguridad 20. Suma 100. Sin ajuste por rendimiento bajo (sección 8).
7. **Seguridad como dimensión técnica independiente (dictamen 31).** Entra en la evaluación global. Es una valoración técnica. No es certificación jurídica ni declara cumplimiento normativo.
8. **Certificado no válido: tope de 50 solo con exposición efectiva (dictamen 31; sustituye al tope por certificado de la decisión previa).** Dentro de la dimensión no hay tope. El tope global de 50 se aplica solo con las condiciones de la sección 6.2.
9. **HSTS y CSP.** Leves, con techo conjunto (decisión del desarrollador). Estados de HSTS en la sección 4.2.
10. **Seguridad dentro de la evaluación global.** Versión nueva de rúbrica; los informes anteriores no se recalculan.
11. **Retirada (dictamen 31).** La decisión de rendimiento bajo con cuatro dimensiones (peso de rendimiento ×2 bajo 80 y renormalización sobre 110, con pesos 35/35/20/20) **queda sin efecto**. No hay ajuste por rendimiento bajo ni divisor 110. Si en el futuro se quisiera una ponderación adaptativa, su fórmula completa y sus ejemplos deben publicarse antes de usarse.
12. **Crédito parcial por dimensión (dictamen 31).** Una dimensión con controles no medidos entra con su peso proporcional a los controles medidos. Un control no medido no es 0 ni 100 y sale del cálculo. Fórmula en la spec de puntuación, sección 6.4.
13. **Sin penalizar dos veces el mismo hecho (dictamen 31).** Sección 6.4 de la spec de puntuación.
14. **Certificado no válido: hallazgo técnico (dictamen 31).** No se describe como infracción legal, incumplimiento ni «sitio inseguro».
15. **Cookies: definición de identificación y banderas (dictamen 31).** Sección 5.
16. **«No aplica», partes no medidas y renormalización (dictamen 30).** «No aplica» no vuelve provisional y sale del denominador. «No evaluada» produce informe provisional con cobertura y causa. La renormalización de las partes medidas se aplica siempre igual (resuelve P12). Sección 7.2.
17. **Tope de redirección HTTP→HTTPS retirado (dictamen 31 §3, confirmado por el dictamen 32).** Sustituye al tope de 50 de la decisión del desarrollador del 2026-12-23. Una redirección por sí sola no justifica tope.

## 2. Alcance

Dentro de alcance:

- Dimensión `security` en la capa 1 de la rúbrica general, con puntuación de 0 a 100 o sin puntuación, y peso fijo de 20 en la evaluación global.
- Grupos de hechos de: certificado TLS, protocolos TLS obsoletos, redirección HTTP→HTTPS, política HSTS, cabeceras de seguridad ausentes y banderas de cookies de sesión o identificación.
- Una tabla cerrada grupo→dimensión que amplía la de [`public-audit-dimension-table-v3.ts`](../../apps/desarrollo-seguro/core/src/public-audit-dimension-table-v3.ts).

Fuera de alcance:

- Error de servidor 5xx (`http_server_error_v1`), 404 (`requested_url_unavailable_404_v1`) y fallo de resolución DNS (`dns_no_public_address_v1`). Quedan en `outside_initial` y no penalizan (sección 6.5).
- Almacenamiento de rastreadores (`tracker_storage_*`): cumplimiento legal.
- Identificadores de rastreo: privacidad.
- Transparencia y accesibilidad: fuera de la evaluación global.
- Presentación visual de la dimensión (spec de vista aparte).
- Cuantías, importes o multas.
- Informes publicados, `/app/` (V1) y la auditoría privada.

## 3. Tabla cerrada grupo → dimensión

Clave: `causalRuleRef`. Un grupo sin entrada se rechaza con error de validación. Un grupo pertenece a una sola dimensión. El mismo proveedor puede tener grupos en dimensiones distintas (decisión 9 de la spec de puntuación).

| `causalRuleRef` | Hallazgos (`findingCode`) | Dimensión | Estado en el repositorio hoy |
|---|---|---|---|
| `tracker_storage_before_choice_v1` | `tracking_storage_before_choice` | Cumplimiento legal | Tabla V3 |
| `tracker_storage_after_reject_v1` | `tracking_storage_appears_after_reject`, `tracking_storage_persists_after_reject` | Cumplimiento legal | Tabla V3 |
| `no_notice_unexempt_cookies_before_choice_v1` | Ausencia de aviso (regla A) | Cumplimiento legal | En el código, no en la tabla de la spec (C5) |
| `tracker_identifier_*` y `tracker_request_after_reject_v1` | varios | Privacidad | Tabla V3 |
| `tls_certificate_failure_v1` | `tls_certificate_expired`, `tls_certificate_not_verifiable`, `tls_certificate_hostname_mismatch`, `tls_certificate_self_signed` | **Seguridad (nueva)** | Código: `outside_initial` |
| `tls_obsolete_protocols_v1` | `tls_obsolete_protocols_accepted` | **Seguridad (nueva)** | Código: `outside_initial` |
| `https_redirect_missing_v1` | `https_redirect_missing` | **Seguridad (nueva)** | Código: `outside_initial` |
| `hsts_policy_v1` | `transport_hsts_policy` (estados de la sección 4.2) | **Seguridad (nueva)** | Sin hallazgo hoy (HSTS-3 pendiente) |
| `security_header_absent_v1` | `security_header_hsts_absent`, `security_header_csp_absent`, `security_header_nosniff_absent`, `security_header_frame_protection_absent`, `security_header_referrer_policy_absent` | **Seguridad (nueva)** | Código: `outside_initial` |
| `cookie_security_flag_v1` | `cookie_secure_absent`, `cookie_httponly_absent`, `cookie_samesite_absent` | **Seguridad (nueva)** | Sin regla ni hallazgo hoy |
| `tracker_identifier_candidate_before_choice_v1` | `tracking_identifier_candidate_repeated` | Ninguna (candidato) | Tabla V3 |
| `http_server_error_v1`, `requested_url_unavailable_404_v1`, `dns_no_public_address_v1` | — | Fuera de dimensiones | Código: `outside_initial` |

Reglas:

- Un grupo de seguridad sin entrada se rechaza con error de validación.
- **La penalización se asigna por `findingCode`, no por `causalRuleRef`.** La regla de cabeceras agrupa cinco cabeceras; cada una tiene su penalización.
- Las cabeceras se agrupan una a una.
- Las cookies se agrupan por par `(hostname del dominio de la cookie, bandera)` (pregunta P4).
- Cookie con bandera ausente (seguridad) e identificador de rastreo (privacidad) del mismo proveedor: dos grupos, cada uno en su dimensión, sin doble conteo del mismo hecho (sección 6.5).

## 4. Penalizaciones y estados por hallazgo

### 4.1 Penalizaciones (valores fijados por esta spec)

La dimensión parte de 100 y resta la suma de las penalizaciones de sus grupos acreditados y confirmados. Es `max(0, 100 − suma)`. No hay topes dentro de la dimensión.

| Hallazgo | Gravedad | Penalización | Nota |
|---|---|---:|---|
| Certificado TLS no válido (caducado, no verificable, nombre no coincidente, autofirmado) | grave | 40 | Decisiones 3 y 14. Escala propia de seguridad: no se usa `penaltyForSeverity` (grave = 50), que es la escala de privacidad y legal. |
| Protocolos TLS obsoletos aceptados (TLS 1.0 o 1.1) | moderada | 8 | Valor de la escala moderada. |
| Sin redirección a HTTPS (variante: respuesta 2xx por HTTP) | grave | 40 | Sin tope: retirado por el dictamen 31 §3, confirmado por el dictamen 32 (sección 6.1). |
| Cabecera HSTS ausente o defectuosa | leve | 5 | Estados de la sección 4.2. |
| Cabecera CSP ausente | leve | 5 | Decisión 9. Hoy el código la clasifica como moderada (C4). |
| Cabecera X-Content-Type-Options ausente | leve | 3 | Decisión 4. |
| Protección de marcos ausente | leve | 3 | Decisión 4. |
| Referrer-Policy ausente | leve | 3 | Decisión 4. |
| Techo conjunto de cabeceras | — | 20 | Con las cinco ausentes la suma es 19. |
| Cookie de sesión o identificación sin `Secure` | leve | 5 | Sección 5.2. |
| Cookie de sesión o identificación sin `HttpOnly` | leve | 3 | Sección 5.2. |
| Cookie de sesión o identificación sin `SameSite` (o `None` sin `Secure`) | leve | 3 | Sección 5.2. |
| Techo de cookies | — | 15 | Evita que un sitio con muchas cookies agote la dimensión por banderas. |

Reglas:

- Dentro de un mismo grupo (`findingCode` y proveedor, cuando aplique) vale la penalización de mayor gravedad.
- Un hallazgo se acredita solo desde hechos medidos en la fase antes de elegir (`before_consent`, checkpoint `initial`). Un hecho manipulado no acredita.

### 4.2 HSTS: estados

Se evalúa la **primera** cabecera HSTS de la respuesta HTTPS examinada (RFC 6797 §8.1).

| Estado | Penalización | Nota |
|---|---:|---|
| Activa válida | 0 | Criterio de validez: pregunta P8. |
| Ausente | 5 | Hallazgo leve. |
| Solo HTTP | 0 adicional | El host no sirve HTTPS: la penalización corresponde a la redirección. Sin doble conteo. |
| `max-age=0` | 5 | Desactiva la política para el host: equivale a ausente. |
| No conforme | 5 | Sintaxis no aplicable, `includeSubDomains=1` o directiva repetida: la cabecera completa no es activa (dictamen 24 §2). |
| Directiva desconocida ignorada | 0 | Por ejemplo `preload` con formato no reconocido, si `max-age` y el resto son conformes. |

Reglas HSTS:

- `preload` e `includeSubDomains` **no se penalizan aparte** si ya se penalizó la cabecera defectuosa.
- No se afirma nunca la inclusión en una lista preload (literal en la sección 6.6).
- Con el criterio de validez pendiente (P8), la tabla usa el criterio V2 (`max-age > 0`) como lectura provisional.

## 5. Cookies: banderas

### 5.1 Alcance

Solo cookies de **sesión o identificación** observadas antes de elegir.

### 5.2 Definiciones y banderas (dictamen 31)

- **Identificación:** valor que sirve para reconocer un navegador o un visitante, correlacionar peticiones o mantener una identidad seudónima.
- **Sesión** e **identificación** no son excluyentes: una cookie puede ser ambas.
- Banderas evaluadas:
  - `Secure`: aplica a cookies establecidas por HTTPS. En un host que solo sirve HTTP no hay bandera que evaluar.
  - `HttpOnly`: aplica a cookies de sesión o identificación.
  - `SameSite`: según el flujo en el que se establece o se envía la cookie.
- **No se aplica** a técnicas de almacenamiento que no son cookies, a cookies de preferencias ni a la herramienta de consentimiento (CMP). No penalizan en seguridad.

### 5.3 Hallazgos distintos, sin duplicación

- **Identificador antes del consentimiento** (privacidad, `tracking_identifier_before_choice`) y **falta de bandera** (seguridad, `cookie_secure_absent`, `cookie_httponly_absent`, `cookie_samesite_absent`) son hallazgos distintos con identificadores independientes.
- Regla de no duplicación: la existencia del identificador se penaliza solo en privacidad; la falta de una bandera se penaliza solo en seguridad. Un mismo hecho no penaliza dos veces en la misma dimensión.

### 5.4 Medición

- Se mide en la fase antes de elegir. Si se mide también tras rechazar, es pregunta P9.

## 6. Topes

Los topes se aplican sobre la evaluación global, después de la media (spec de puntuación, sección 8; dictamen 15 §15.2). **Dentro de la dimensión de seguridad no hay ningún tope.** El certificado resta 40 y nada más dentro de la dimensión.

### 6.1 Topes sobre la evaluación global

| Hallazgo | Tope | Condición |
|---|---:|---|
| Certificado TLS no válido | 50 | Solo con las condiciones de la sección 6.2 y la exposición efectiva de la sección 6.3. |
| Certificado no verificable, autofirmado o nombre no coincidente, sin condiciones | Sin tope | Hallazgo técnico sin tope aprobado para esas categorías (dictamen 24 §1). |
| Sin redirección a HTTPS | Sin tope | Tope retirado por el dictamen 31 §3 (confirmado por el dictamen 32): una redirección por sí sola no justifica el tope de 50 de la decisión del desarrollador del 2026-12-23. La penalización de 40 aplica dentro de la dimensión. |
| Protocolos TLS obsoletos, cabeceras, HSTS y cookies | Sin tope | — |

### 6.2 Condiciones del tope de certificado (dictamen 24 §1; dictamen 26-27-28 §26.5)

El tope de 50 solo se aplica si se cumplen **todas** estas condiciones:

1. Categoría de certificado: caducado, no verificable, nombre no coincidente o autofirmado.
2. Fallo **reproducible** con evidencia suficiente (host, fecha y hora, certificado recibido, cadena, autoridad de confianza, nombre observado y error de validación). Un fallo aislado no reproducible es no concluyente y no limita la nota.
3. Exposición efectiva (sección 6.3).
4. No existe un host equivalente correctamente configurado en la ruta de navegación observada. Se consideran el host exacto, su variante con o sin `www` si ambas son del servicio, y el host final de la redirección si es el destino efectivo. No se consideran subdominios arbitrarios ni otros servicios.

No activan el tope: un fallo solo en ruta secundaria, un error de una validación auxiliar que los navegadores no usan, o un certificado válido para la navegación realmente ofrecida. Un fallo de handshake del host examinado acredita el hecho técnico, pero no basta para el tope si hay una redirección o variante que pueda cambiar el resultado.

Mientras falten hechos de estas condiciones, el tope no se aplica.

### 6.3 Exposición efectiva

Se cumplen **todas** estas condiciones:

- El host solicitado falla de forma reproducible.
- El usuario no puede establecer una conexión HTTPS autenticada con el host examinado.
- No existe ruta equivalente correcta en el flujo analizado.

Y se da **una** de estas circunstancias en el flujo analizado:

- El host inicial sirve contenido o una conexión no válida.
- El destino final de la navegación es HTTP.
- El flujo deja al usuario expuesto a la conexión no válida.

**Una redirección a otro dominio no justifica el tope por sí sola.**

### 6.4 Tope y penalización del mismo hecho

El tope de certificado limita la evaluación global. No es una penalización adicional. Cuando el mismo certificado resta 40 en seguridad y activa el tope, el informe documenta ambos efectos una sola vez cada uno (spec de puntuación, sección 6.5). Pregunta J4 para confirmar la coexistencia.

### 6.5 Fuera de la puntuación

- Error de servidor 5xx, 404 y fallo de resolución DNS: no penalizan ni limitan (spec de puntuación, sección 9.3).
- Fallo de resolución DNS: literal del dictamen 31 en la spec de puntuación. No se usa «el sitio no existe».

### 6.6 Literales

- Activa: «Se identificó una política HSTS activa en la respuesta HTTPS examinada.»
- Preload: «Se observó una directiva preload, pero esta comprobación no acredita la inclusión del dominio en una lista preload.»
- No conforme: «No se identificó una política HSTS activa en la respuesta HTTPS examinada porque la cabecera observada no cumplía la sintaxis aplicable.»
- `max-age=0`: «La respuesta HTTPS observada indicaba max-age=0, valor que desactiva la política HSTS para el host.»
- Varias cabeceras: «Se observaron varias cabeceras HSTS. La evaluación se realizó sobre la primera, conforme al RFC 6797 §8.1.»
- Certificado: título «El certificado TLS del sitio no es válido para la conexión observada». No se usa «infracción», «incumplimiento» ni «sitio inseguro» (dictamen 24 §1).

## 7. Estados, dimensión y cobertura

### 7.1 Estados

Los estados de cada control son los de la spec de puntuación (sección 6.1). Resumen para seguridad:

| Estado | Penaliza | Cuenta en la dimensión |
|---|---|---|
| Acreditado y confirmado | Sí | Medido |
| Candidato | No | Medido, sin penalización |
| Medido sin hallazgo (cabecera presente y válida, redirección correcta) | No | Medido |
| No aplica (por ejemplo, cookies que el sitio no fija) | No | Sale del denominador y no vuelve provisional (dictamen 30) |
| No concluyente (tiempo agotado, límite de peticiones, respuesta no procesable, bloqueo no reproducible) | No | No medido |
| No medido por presupuesto o por fallo propio | No | No medido |

Una cabecera no observada por fallo de la sonda no es «ausente» y no genera hallazgo.

### 7.2 Dimensión y renormalización

- Seis controles obligatorios (C1 a C6, sección 7.3). `n_S` = controles obligatorios no «no aplica». Número de seis controles: propuesta pendiente del abogado (aprobada en principio; el abogado revisará control a control, anexo A).
- Crédito parcial (instrucción del dictamen 31; fórmula propuesta pendiente del abogado, aprobada en principio; spec de puntuación, sección 6.4): la dimensión se calcula sobre sus controles medidos. Entra en la evaluación global con peso `20 × m_S / n_S`.
- Renormalización (dictamen 30; se aplica siempre igual): si falta una parte evaluable, su peso se excluye y los pesos de las partes medidas se renormalizan. Un control no medido no es ausente ni 100: sale del cálculo y hace provisional la evaluación global.
- La dimensión sin ningún control medido no tiene puntuación («no evaluada»: provisional, con cobertura y causa).
- P7 (transporte apagado) y P12 (renormalización) quedan resueltas por estos dictámenes.

### 7.3 Controles obligatorios

| Control | Qué se mide |
|---|---|
| C1 Certificado TLS | Resultado de la conexión TLS al host examinado. |
| C2 Protocolos TLS | Protocolos aceptados (perfil `transport-v1`). |
| C3 Redirección HTTP→HTTPS | Respuesta HTTP sin cifrar y, si procede, redirección. |
| C4 HSTS | Política HSTS de la respuesta HTTPS examinada. |
| C5 Cabeceras | Cinco cabeceras de la respuesta HTTPS final. |
| C6 Cookies | Banderas de las cookies de sesión o identificación observadas antes de elegir. |

Cada control es binario. «No aplica» sale del denominador (dictamen 30).

### 7.4 Cobertura y provisionalidad

- Cobertura ponderada de seguridad: `m_S / n_S`, sobre controles que no son «no aplica».
- **Nota provisional de seguridad (dictamen 31):**
  - Cobertura ponderada menor del 50 %: no se publica cifra. Texto: «Nota provisional no disponible.»
  - Cobertura del 50 % o más y fórmula de crédito parcial aprobada (propuesta pendiente del abogado, sección 7.2): se publica una nota parcial provisional calculada solo con los controles medidos.
  - Fuera de rankings y de comparativas.
  - El literal que acompaña a la cifra parcial de seguridad no está fijado: pregunta J-doc-2.
- **Provisionalidad global (dictamen 30):** cualquier parte obligatoria no medida hace provisional la evaluación global, con su cobertura y su causa. Un control «no aplica» no la hace provisional.
- **Sello:** exige todos los controles obligatorios evaluados y ningún hallazgo grave o crítico sin resolver. Una nota provisional no concede ni mantiene el sello.

## 8. Pesos y fórmula

### 8.1 Pesos fijos (dictamen 31)

| Dimensión | Peso |
|---|---:|
| Privacidad | 35 |
| Cumplimiento legal | 35 |
| Rendimiento | 10 |
| Seguridad | 20 |
| **Suma** | **100** |

- Pesos fijados antes de publicar. No se modifican por informe.
- **No hay ajuste por rendimiento bajo.** No hay umbral de 80 para pesos ni divisor 110. La decisión 11 del 2026-12-24 queda retirada.
- La tabla vigente en código sigue con 45/45/10 y 40/40/20 (spec de puntuación, sección 13). Esa diferencia es el trabajo pendiente de implementación.

### 8.2 Fórmula

`N = Σ_d w'_d × S_d / Σ_d w'_d`, con `w'_d = w_d × m_d / n_d` (spec de puntuación, sección 6.4; renormalización del dictamen 30). Fórmula: propuesta pendiente del abogado (aprobada en principio). Con todas las dimensiones medidas: `N = (35·P + 35·L + 10·R + 20·S) / 100`.

Redondeo: una sola vez, al final, mitad hacia arriba (`⌊N + 1/2⌋`). Sin redondeos intermedios.

Ejemplos (ilustrativos, no son casos medidos):

- Rendimiento 90, privacidad 50, legal 100, seguridad 80: `(35·50 + 35·100 + 10·90 + 20·80) / 100 = 7750/100 = 77,5` → **78**.
- Rendimiento 70, privacidad 50, legal 100, seguridad 80: `(35·50 + 35·100 + 10·70 + 20·80) / 100 = 7550/100 = 75,5` → **76**.
- Seguridad con 3 de 6 controles medidos (`S` calculada sobre ellos), resto completo: `w'_S = 20 × 3/6 = 10` en el denominador. La evaluación queda provisional (dictamen 30).

### 8.3 Versionado

- Nueva versión de rúbrica: nombre pendiente (P2).
- Nueva versión de tabla: `public-audit-dimension-table-v2` (la actual es `public-audit-dimension-table-v1`).
- Los informes ya publicados conservan nota, versión y dimensiones. No se recalculan.
- Informes con la rúbrica anterior: etiqueta «Metodología anterior» (dictamen 16 §16.6).
- Los textos de hallazgos ya publicados no cambian de texto ni de código; solo cambia su dimensión en la nota nueva.

## 9. Dictámenes citados y no localizados

Verificado en el repositorio:

- **Dictamen 24**: `legal-dictamen-24-tls-hsts-storage-logs-t7-t1.md`. La sección 1 trata el certificado; no tiene subapartado «1.3». El tope técnico de 50 de la sección 1 requiere aprobación expresa de la matriz (pregunta J4).
- **Dictamen 26-27-28**: `legal-dictamen-26-27-28.md`. Secciones 26.3, 26.5 y 27 usadas.
- **Dictamen 15 y dictamen 16**: presentes (`legal-dictamen-15-cierre-reservas-piloto-denominacion-sello.md`, `legal-dictamen-16-etapa-consentimiento-evaluacion-global.md`).

Transmitidos por la sesión central y **sin fichero en el repositorio**. No se reconstruyen; esta spec los registra como «decidido por el abogado, sustituye a la decisión previa» (norma 32 de `AGENTS.md`):

- **Dictamen 31**: pesos fijos, seguridad como dimensión técnica, tope TLS con exposición efectiva, crédito parcial, cookies, DNS, nota provisional de seguridad.
- **Dictamen 30**: «no aplica», «no evaluada», renormalización de las partes medidas, rendimiento con dos mediciones.

No localizados (no reconstruidos):

- **Dictamen 21**: citado en `public-audit-v2-transport-findings.md` (A.1 y D).
- **Dictamen 22**: origen citado del tope de redirección (pregunta J3).
- **Dictamen 23**: citado en varios documentos; el enlace `legal-dictamen-23-provisional-note-hsts-storage-adobe-didomi-2026-12-23` no existe.
- **Dictamen 25**: citado como `legal-dictamen-25-logs-hsts-t7-t1.md`; no existe.
- **Dictamen 29**: sin referencias localizadas en el repositorio.

Consecuencia: cualquier cifra o literal atribuido a 21, 22, 23, 25 o 29 procede de citas en otros documentos, no de su texto.

**Diferencia de texto (DNS).** El literal DNS del dictamen 31 («…desde otra red») prevalece sobre el del dictamen 26-27-28 §27.6 («…para otros usuarios o desde otra red»), por la norma 32; el dictamen 31 es posterior.

## 10. Preguntas

### 10.1 Resueltas

- **P1 (pesos).** Dictamen 31: 35/35/10/20 fijos (sección 8.1).
- **P1b (rendimiento bajo).** Dictamen 31: no hay ajuste. Decisión 11 retirada.
- **P3 (penalización del certificado por causa).** 40 para todas las causas (decisión 3; sección 4.1).
- **P5 (`HttpOnly`).** Dictamen 31: aplica a cookies de sesión o identificación (sección 5.2).
- **P6 (cookie de sesión o identificación).** Dictamen 31: definición de la sección 5.2.
- **P7 (transporte apagado).** Dictamen 31 y dictamen 30: crédito parcial y renormalización (sección 7.2).
- **P11 (revisión de la spec de puntuación).** Hecha: la spec de puntuación se reescribió en esta tarea (S10).
- **P12 (renormalización con dimensión sin puntuación).** Dictamen 30: renormalización de las partes medidas, aplicada siempre igual (sección 7.2).
- **C1, C2, C3 (contradicciones de pesos, exclusión y penalización grave).** Resueltas por las decisiones 6, 7 y 3; la escala de seguridad es propia (sección 4.1).
- **C7 (texto del tope TLS).** Dictamen 31: texto único de la spec de puntuación, sección 8.1. El literal del código debe cambiar en la implementación.
- **C9 (tres criterios de cifra).** Resuelto: cobertura visible (dictamen 16 §16.1), umbral del 50 % para la nota provisional de seguridad (dictamen 31 y dictamen 26-27-28 §26.3) y sello por controles obligatorios (dictamen 31).
- **C13 («no aplica» en cookies).** Dictamen 30: sale del denominador.
- **J2 (escala de seguridad).** Resuelta: valores fijos propios.
- **J10 (cobertura para el sello).** Resuelta: sello por controles obligatorios.
- **J13 y J14 (pesos).** Resueltas por el dictamen 31.

### 10.2 Abiertas

- **P2 (nombre de la rúbrica).** `public-audit-rubric-v3` o `public-audit-rubric-v4`. Bloquea la tarea de tabla y de cálculo.
- **P4 (agrupación de cookies).** Por `(hostname, bandera)` (sección 3) o por proveedor. Bloquea la regla de cookies.
- **P8 (criterio HSTS).** `max-age > 0` (política V2) o umbral mínimo del booleano V1 (C8). Bloquea el hallazgo HSTS.
- **P9 (medición de cookies).** ¿Solo antes de elegir o también tras rechazar? Bloquea la regla de cookies.
- **P10 (presentación sin puntuación).** Texto propio sin cifra ni barras (dictamen 15 §15.3). Spec de vista aparte.
- **J1 (tabla y no doble conteo).** Revisión del abogado sobre la sección 3 y la sección 6.4 de la spec de puntuación.
- **J3 (tope de redirección HTTP→HTTPS).** Resuelta: tope retirado por el dictamen 31 §3, confirmado por el dictamen 32 (sección 6.1).
- **J4 (exposición efectiva en el código).** La condición de exposición del dictamen 26-27-28 §26.5 no está entre las siete condiciones de `evaluatePublicAuditTlsTechnicalCapV1`. Hasta que se añada, el código no aplica el criterio. Confirmar la coexistencia de penalización y tope (sección 6.4).
- **J5 (literal del tope).** Resuelto para TLS por el dictamen 31 (spec de puntuación, sección 8.1). Pendiente: el código usa `buildPublicAuditTechnicalCapNoteV1` y debe cambiar.
- **J7 (almacenamiento y bandera de la misma cookie).** Grupos distintos (sección 3); confirmación del abogado pendiente.
- **J8 (criterio HSTS).** Igual que P8.
- **J9 (nota provisional global).** Parcialmente resuelta por el dictamen 30 (sección 7.4). Pendiente: la prevalencia del dictamen 16 §16.3 frente al dictamen 24 §7 cuando la cifra es posible (spec de puntuación, sección 9.4).
- **J-doc-1 (composición del tope TLS).** «…porque el certificado…» sin duplicar la preposición (spec de puntuación, sección 8.1). Si el abogado prefiere otra composición, debe aprobarse el literal.
- **J-doc-2 (literal de la nota provisional de seguridad).** Sección 7.4.
- **J11 (dictámenes no localizados).** Sección 9.

## 11. Contradicciones

- **C4. Severidad de cabeceras.** El código clasifica HSTS y CSP como moderadas; la decisión 9 las pasa a leves. Cambio pendiente de implementar.
- **C5. Tabla de dimensiones.** La tabla de la spec de puntuación no recoge `no_notice_unexempt_cookies_before_choice_v1`, que sí está en el código. `tls_obsolete_protocols_v1` y `https_redirect_missing_v1` aparecen como `outside_initial` en el código sin fila equivalente. Pendiente de la tarea de tabla.
- **C6. Tope de certificado.** Sin resolver en el código (J4).
- **C8. Criterio de HSTS.** Sin resolver (P8).
- **C10. Topes en el MVP.** El código aplica el tope de 50 a redirección; retirado por el dictamen 31 §3 y confirmado por el dictamen 32 (J3). Pendiente de quitarlo en el código.
- **C11. Nota provisional global.** Sin resolver del todo (J9). Para seguridad, la regla del dictamen 31 está en la sección 7.4.
- **C12. Origen del tope de redirección.** Resuelto por el dictamen 31 §3 y el dictamen 32 (J3): no hay tope.

## 12. Estado actual del código (hechos verificados)

Qué existe hoy, por dimensión propuesta. «Medido» significa que el hecho se produce; «acreditado» que hay hallazgo publicado.

| Control | Hecho medido hoy | Hallazgo hoy | Dónde |
|---|---|---|---|
| Certificado TLS no válido | Sí, por la sonda TLS (`DS-TLS-01`) | Sí: `tls_certificate_failure_v1`, gravedad grave, técnico | `core/src/public-audit-tls-certificate-v1.ts`; llamado desde `worker/src/public-audit-baseline-aggregate-v2.ts` |
| Protocolos TLS obsoletos | Sí (`tls10Accepted`, `tls11Accepted`) | Sí: `tls_obsolete_protocols_v1`, moderada | `core/src/public-audit-tls-obsolete-protocols-v1.ts` |
| Redirección HTTP→HTTPS | Sí, con el flag `DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED` | Sí, variante A, grave; tope 50 en el cableado (retirado por el dictamen 31 §3; pendiente de quitarlo en código) | `core/src/public-audit-transport-http-homepage-v2.ts`; `worker/src/public-audit-v2-score-v3-source.ts` |
| Política HSTS (V2) | Sí, con flag | No: sin hallazgo ni literal público | `core/src/public-audit-hsts-policy-v2.ts`; `core/src/public-audit-transport-hsts-policy-v2.ts` |
| Cabeceras ausentes | Sí, DS-HDR-01, en `before_consent` `initial`, sin flag | Sí: una por cabecera | `core/src/public-audit-security-headers-v1.ts`; `core/src/security-header-evidence.ts` |
| Cookies: banderas | Sí, antes de elegir | **No.** Ninguna regla evalúa las banderas | `core/src/public-audit-browser-before-choice-facts-v2.ts` |
| Error de servidor 5xx, 404, DNS | Sí | Sí (fuera de alcance) | `core/src/public-audit-http-server-error-v1.ts`; `public-audit-requested-url-404-v1.ts`; `public-audit-dns-non-public-v1.ts` |

Pendiente de implementar: la regla de cookies; la regla y los literales de HSTS; el cálculo por `findingCode`; la condición de exposición del tope; el cambio de severidad de HSTS y CSP; la categoría DNS propia; la renormalización y la provisionalidad del dictamen 30; los textos de la nota provisional de seguridad.

## 13. Troceo

Cada tarea es un cambio revisable por separado. Ninguna se implementa sin que el desarrollador indique cuál abordar.

- **S0. Aprobación.** Esta spec y la de puntuación. Depende del desarrollador y del abogado (J4, J-doc-2; J3 resuelta).
- **S1. Tabla y penalización por hallazgo (core).** Tabla v2, penalización por `findingCode`, validador que rechaza grupos sin entrada. Sin cambio de nota. Depende de S0.
- **S2. Dimensión de seguridad con crédito parcial y renormalización (core).** Cálculo de los seis controles, penalizaciones de la sección 4.1, peso fijo 20 y renormalización de los dictámenes 30 y 31. Depende de S1 y de P2.
- **S3. Productor de hechos de cookies y regla (core y worker).** `cookie_security_flag_v1` sobre los hechos `before-choice`. Depende de P4, P9.
- **S4. HSTS (core y worker).** Estados de la sección 4.2, literales de la sección 6.6. Depende de P8.
- **S5. Adaptador del worker.** Grupos de seguridad y topes con la condición de exposición. Depende de S2 y de J4.
- **S6. API y publicación.** Campos de dimensión de seguridad, etiqueta «Metodología anterior», parser de dos versiones. Depende de S2 y de P2.
- **S7. Interfaz.** Presentación de la dimensión sin cifra cuando no hay nota provisional (dictamen 15 §15.3). Spec aparte. Depende de S6 y de P10.
- **S8. Revisión del abogado y activación.** Dictamen sobre tabla, penalizaciones, topes y literales. La activación es un flag separado; no se activa sin dictamen. Depende de S0.
- **S9. Documentación.** `doc/` tras implementar. Depende de S6.
- **S10. Spec de puntuación.** Hecha: la spec de puntuación se reescribió para cuatro dimensiones en la tarea H8.

## 14. Criterios de aceptación

1. La dimensión `security` existe y cada grupo de seguridad pertenece a una sola dimensión según la tabla. Un grupo sin entrada produce error de validación.
2. Con un control no medido, la dimensión de seguridad no vale 100 ni 0. Su crédito es proporcional a los controles medidos y la evaluación global queda provisional.
3. Un control «no aplica» sale del denominador y no hace provisional la nota.
4. Un hallazgo de cabecera ausente penaliza solo con su valor propio; cinco cabeceras ausentes suman 19 y no superan el techo de 20.
5. Un certificado caducado resta 40 en seguridad, sin tope dentro de la dimensión. Su tope global de 50 solo se aplica si se cumplen las condiciones de la sección 6.2 **y** la exposición efectiva de la sección 6.3. La prueba comprueba ambos casos.
6. El tope no altera la dimensión de seguridad; solo la evaluación global.
7. Una cookie sin bandera solo penaliza si es de sesión o identificación. Una cookie de preferencias o de la CMP no penaliza. Hay prueba para cada caso.
8. Un identificador antes del consentimiento penaliza solo en privacidad; la bandera ausente, solo en seguridad. Un mismo hecho no penaliza dos veces (sección 5.3).
9. Pesos fijos 35/35/10/20, suma 100. Los ejemplos de la sección 8.2 dan 78 y 76. No se usa divisor 110 ni peso ×2 de rendimiento.
10. Informes con la rúbrica anterior se leen igual, sin recálculo, y se etiquetan «Metodología anterior».
11. Ningún texto del resultado contiene cuantías, importes ni palabras de sanción.
12. Accesibilidad y transparencia siguen fuera de la evaluación global.
13. No se publica «sitio inseguro», «incumplimiento» ni «infracción» por un hallazgo técnico de seguridad (dictamen 24 §1 y §4).
14. El fallo de resolución DNS no penaliza, no limita y usa el literal del dictamen 31.
15. La nota provisional de seguridad sigue la regla de la sección 7.4: sin cifra por debajo del 50 % de cobertura ponderada.

## 15. Cambios en otros documentos

- [`public-audit-v2-scoring-dimensions.md`](public-audit-v2-scoring-dimensions.md): reescrito en la tarea H8 para cuatro dimensiones, con pesos fijos 35/35/10/20, sin ajuste por rendimiento bajo, renormalización y provisionalidad del dictamen 30, y con la tabla «vigente en código» (45/45/10) comprobada por una prueba de consistencia. La anotación de la versión anterior queda sustituida.
- Prueba de consistencia: `apps/desarrollo-seguro/worker/src/public-audit-score-v3-weights-spec.spec.ts`. Compara la sección «Vigente en código» de la spec de puntuación con `worker/src/public-audit-v2-score-v3-weights.ts`.
- Ningún otro documento cambia por esta spec.

## Anexo A. Controles de la dimensión de seguridad

Estado: **propuesta pendiente del abogado.** El dictamen 32 confirma el retiro del tope de redirección. El crédito parcial y el número de controles obligatorios están aprobados **solo en principio**; el abogado revisará control a control. Lo que esta spec no determina se marca «sin decidir» y no se rellena por inferencia.

Peso de crédito por control: `20 / 6 ≈ 3,33` sobre el peso fijo de seguridad, en el crédito parcial de la sección 7.2 (propuesta pendiente del abogado). Las penalizaciones son las de la sección 4.1 y no cambian por esta tabla.

| Control | Nombre | Evidencia mínima | Resultados posibles | Peso o penalización | Obligatorio para el sello | Puede producir tope | No duplicación con otras dimensiones |
|---|---|---|---|---|---|---|---|
| C1 | Certificado TLS | Resultado de la conexión TLS al host examinado (`DS-TLS-01`): categoría de fallo, host, fecha y hora, certificado y cadena recibidos, autoridad de confianza, nombre observado y error de validación; fallo reproducible (sección 6.2). | Medido sin hallazgo. Acreditado y confirmado (caducado, no verificable, nombre no coincidente, autofirmado). Candidato (sin penalización). No concluyente. No medido. | 40 (grave, todas las causas). Crédito 20/6. | Sí (sección 10.3: todos los controles obligatorios evaluados). | Sí, tope 50 solo con las condiciones de la sección 6.2 y la exposición efectiva de la sección 6.3. Sin tope fuera de esas condiciones. | Solo seguridad. El tope es global, no una penalización adicional (sección 6.4). Coexistencia de la penalización de 40 y del tope: pendiente de confirmar por el abogado (J4). |
| C2 | Protocolos TLS | Protocolos aceptados por el host examinado (perfil `transport-v1`: `tls10Accepted`, `tls11Accepted`). | Medido sin hallazgo. Acreditado (TLS 1.0 o 1.1 aceptado). No concluyente. No medido. | 8 (moderada). Crédito 20/6. | Sí. | No. | Sin decidir: la spec no fija otra dimensión que mida protocolos TLS. |
| C3 | Redirección HTTP→HTTPS | Respuesta HTTP sin cifrar y, si procede, redirección; variante: respuesta 2xx por HTTP. | Medido sin hallazgo (redirección correcta). Acreditado (sin redirección, o 2xx por HTTP). No concluyente. No medido. | 40 (grave). Crédito 20/6. | Sí. | No. El tope de redirección está retirado (dictamen 31 §3; dictamen 32). Una redirección a otro dominio no justifica tope. | En C4, el estado «solo HTTP» de HSTS no penaliza, para no duplicar con C3. Sin decidir: si una redirección a otro dominio es un hallazgo distinto. |
| C4 | HSTS | Primera cabecera HSTS de la respuesta HTTPS examinada (RFC 6797 §8.1). | Activa válida (0). Ausente (5). Solo HTTP (0 adicional). `max-age=0` (5). No conforme (5). Directiva desconocida ignorada (0). Criterio de «activa válida»: P8, sin decidir (lectura provisional `max-age > 0`). | Según estado: 5 o 0 (sección 4.2). Crédito 20/6. | Sí. | No. | `preload` e `includeSubDomains` no penalizan aparte. Sin decidir: si la cabecera HSTS ausente se penaliza también en C5 (ver C5). |
| C5 | Cabeceras de seguridad | Cinco cabeceras de la respuesta HTTPS final, una a una: HSTS, CSP, X-Content-Type-Options, protección de marcos y Referrer-Policy. Una cabecera no observada por fallo de la sonda no es ausente. | Presente y válida (sin hallazgo). Ausente (acreditada). Defectuosa (HSTS: estados de C4). No observada por fallo de sonda (no medida, sin hallazgo). | HSTS ausente o defectuosa 5; CSP 5; X-Content-Type-Options 3; protección de marcos 3; Referrer-Policy 3; techo conjunto 20 dentro de la dimensión. Crédito 20/6. | Sí. | No. | Sin decidir: HSTS ausente aparece en C4 (estado «ausente», 5) y en C5 (`security_header_hsts_absent`, 5); posible doble conteo, no resuelto. Sin decidir: severidad de CSP (5 leve según la decisión 9; el código la clasifica como moderada). Sin decidir: si C4 y C5 miden la misma respuesta cuando la examinada y la final difieren. |
| C6 | Cookies de sesión o identificación | Banderas `Secure`, `HttpOnly` y `SameSite` de las cookies de sesión o identificación observadas antes de elegir (sección 5.2). No entran técnicas que no son cookies, cookies de preferencias ni la CMP. | Sin hallazgo. Acreditada por bandera ausente. No aplica (sin cookies de sesión o identificación; sale del denominador). No concluyente. No medido. | `Secure` 5; `HttpOnly` 3; `SameSite` 3 (o `None` sin `Secure`); techo de cookies 15. Crédito 20/6. | Sí, cuando aplica. «No aplica» no cuenta como control evaluado. | No. | Identificador antes del consentimiento: solo privacidad (`tracking_identifier_before_choice`). Bandera ausente: solo seguridad. Un mismo hecho no penaliza dos veces (sección 5.3). Sin decidir: medición tras rechazar (P9); agrupación final (P4); almacenamiento y bandera de la misma cookie (J7, pendiente del abogado). |
