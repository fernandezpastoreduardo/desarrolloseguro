# Vista y publicación de la dimensión de seguridad (SEC2: I3 e I4)

Spec de vista que exige la sección 13.1 (S7) de [`public-audit-v2-security-dimension.md`](public-audit-v2-security-dimension.md). Decisión del desarrollador (2026-12-24). No define ni cambia la nota global, sus pesos, la rúbrica ni la versión del informe: que Seguridad entre en la global es otra tarea (SEC4).

## Dato publicado

Campo opcional y aditivo del informe V2, validado en `core/src/public-audit-published-security-dimension-v1.ts`:

| Clave | Valores |
|---|---|
| `policyVersion` | `public-audit-security-dimension-v1` |
| `evaluation` | `scored`, `not_evaluated`, `not_applicable` |
| `score` | entero 0-100, o `null` si no se puede publicar cifra (cobertura menor del 50 %, sin medir o no aplica) |
| `measured`, `applicable` | enteros, `measured ≤ applicable ≤ 6` |

No lleva controles, evidencia ni texto. Los informes sin el campo siguen siendo válidos y no se recalculan.

## Productor

- Bandera `DS_PUBLIC_AUDIT_V2_SECURITY_DIMENSION_ENABLED` en el worker. **Apagada por defecto** en código y en `compose.production.yaml`. Un valor no reconocido aborta el arranque.
- Con la bandera encendida: hechos de la run → C1 a C6 → campo. C6 (cookies) queda «no medido», así que la nota es como mucho de 5 de 6 comprobaciones. C3 y C4 solo se miden con `DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED`; sin ella, como mucho 3 de 6.
- Un fallo al calcularla no tumba el análisis: el informe sale sin el campo y el worker escribe en `stderr` el evento cerrado `public_audit_v2_security_dimension_failed`, sin datos del sitio.

## Fila «Seguridad» de «Notas por partes»

| Caso | Qué se ve |
|---|---|
| Sin el campo (bandera apagada o informe anterior) | Como hasta ahora: «Previsto». |
| `score` numérico | **Medida**: anillo «Seguridad: N de 100» y «Medida». Si `measured < applicable`, además «Provisional» y «N de M comprobaciones resueltas.». |
| `evaluation = not_evaluated`, o `score = null` | **No evaluada**, sin cifra. Si hay algo medido (cobertura menor del 50 %), además «Nota provisional no disponible.». |
| `evaluation = not_applicable` | **No aplica**, sin cifra. |

- En informes `public-audit-published-report-v2`, la fila con cifra añade «No cuenta en la nota global todavía». Una versión de informe que sume Seguridad a la global no se incluye en esa lista y no muestra el aviso (`security-dimension-model.ts`). Si la nota global cambiara sin cambiar `policyVersion`, hay que actualizar esa condición.
- Cuando la cifra global está oculta por el aviso provisional de HTTP sin cifrar (T1), la fila queda como sin el campo.
- Con el campo presente, el resumen usa el subtítulo y la frase de «notas publicadas» (DS-1 y DS-2).
- Textos: ver `textos-a-comprobar-por-el-abogado.md` (SEC-1 a SEC-3).

## Orden de despliegue

Los parsers son estrictos: un parser anterior rechaza un informe con la clave nueva.

1. Desplegar API, persistencia, worker y web con este parser, con la bandera apagada. Nada cambia en los informes.
2. Comprobar que la versión desplegada de API y web es esta.
3. Encender la bandera en el worker. Una pestaña abierta con la web anterior no podrá leer informes nuevos hasta recargarla.

Para volver atrás, apagar la bandera. No desplegar después una API o web anterior a este parser si ya hay informes guardados con el campo: no se podrían leer. La futura versión de informe que sume Seguridad a la global tiene que admitir también este campo.

## Criterios de aceptación

1. Bandera apagada: informe y pantalla sin cambios.
2. Bandera encendida: el campo sobrevive a la escritura, a la lectura de la API y al parser de la web.
3. Los cuatro casos de la tabla se ven a 390 y 1440 px, en claro y oscuro, sin desbordes.
4. Un fallo del cálculo no cambia el resultado del análisis.

## Cableado en producción de la nota con Seguridad (2026-12-25, auditorías reales)

- Con `DS_PUBLIC_AUDIT_V3_SECURITY_SCORE_ENABLED` el compositor escribe el informe con `rubricVersion: public-audit-rubric-v3` (rúbrica y `score` calculados con la V3) y, con `publishDimensions`, publica `scoreV3.dimensions` (privacidad, legal y rendimiento). Sin esa bandera la rúbrica sigue siendo la V2 y la salida no cambia.
- El lector decide con `rubricVersion` si Seguridad cuenta en la nota global: con V3 no muestra «No cuenta en la nota global todavía» ni el aviso «Rúbrica anterior».
- Con M = 4, `areValidDimensions` admite más dimensiones puntuadas que `resolvedChecks` (una dimensión puntuada con controles sin medir no cuenta como resuelta).
- Seguridad solo se mide con `DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED=true` (hechos de transporte); ahora figura en `compose.production.yaml`, apagada por defecto.

## Cobertura de controles medidos (2026-12-25, auditorías reales)

Controles que quedaban sin medir aunque la sonda los tenía, y su conexión:

- **C2 (protocolos TLS obsoletos).** La sonda de versiones ya corría en `transport-v1`, pero el contrato de ingestión (`scan-profile-contract-policy.ts`) descartaba `tls10Accepted` y `tls11Accepted` de `DS-TLS-01`. Ahora los conserva y C2 se mide. Medir C2 acredita lo que existe: bigmat.es acepta TLS 1.0 y 1.1 (resta 8).
- **C3 (redirección HTTP a HTTPS).** Solo existía fila `transport_http_homepage` cuando la portada se servía por http. Ahora, si `http://` redirige a https, se publica la primera respuesta (3xx) con `redirectsToHttps: true` y C3 se mide sin hallazgo. La fila nunca prueba contenido servido por http (el hallazgo sigue exigiendo 2xx). La etiqueta del bloque de evidencia pasa a «Respuesta de la portada por HTTP».
- **C6 (cookies).** Sin ninguna cookie antes de elegir y con la fase observada completa, C6 no aplica y sale del denominador (spec, anexo, fila C6). Con cookies sigue sin medir (`rule_pending_decision`): falta decidir cómo se clasifica una cookie como de sesión, autenticación o identificación.
- **P3 (privacidad).** Con la etapa de consentimiento «no aplica» no hay rechazo cuyo identificador medir: P3 sale del total (dictamen 37 §8, parte no aplicable no afecta a la completitud). El peso de la dimensión (35) no cambia.
- **Texto de CSP.** El hallazgo `security_header_csp_absent` usa el literal del dictamen C.bis: «Deficiencia técnica leve: no se observó una política CSP aplicable en la respuesta examinada.» Mostrar que existe una CSP que solo limita marcos exige un hecho de cabecera nuevo (cspPresent) en unos 20 archivos; pendiente de aprobación.

## C6: solo cookies de sesión reconocidas (decisión del desarrollador, 2026-12-25)

C6 evalúa únicamente las cookies de sesión o autenticación reconocidas en el catálogo técnico
`core/src/public-audit-recognized-session-cookies-v1.ts` (PHPSESSID, ASP.NET_SessionId, JSESSIONID, laravel_session,
connect.sid, sessionid de Django, WordPress/WooCommerce, Drupal, etc.), cada una con la cita de su documentación oficial.
Una cookie no reconocida no se evalúa ni penaliza. Sin ninguna reconocida, C6 sale del denominador y la nota puede ser
definitiva. Las restas no cambian (Secure 5, HttpOnly 3, SameSite 3, techo 15). El texto por atributo ausente está en
`SESSION_COOKIE_ADVICE_V1`. Pendiente: hallazgos publicados por cookie (aún no existen) y CSP/HSTS/Referrer en tres estados,
mismo sitio con dominio registrable y host/estado en las cabeceras.

## Cookies de sesión en la explicación de la nota (2026-12-25)

Bajo la fila «Seguridad» el informe lista las cookies de sesión reconocidas (catálogo de C6) a las que les falta algún atributo: qué cookie (nombre y tecnología), qué atributo falta y qué hacer, con el literal de `SESSION_COOKIE_ADVICE_V1`. Se calcula en el cliente con `adviseSessionCookiesV1` (core), a partir de las cookies publicadas antes de elegir y con el mismo criterio que C6; no cambia la nota ni el contrato publicado. Sin carencias no se pinta nada. Encabezado provisional: «Cookies de sesión que mejorar en la nota de Seguridad».
