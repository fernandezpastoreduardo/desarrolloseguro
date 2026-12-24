# Textos a comprobar por el abogado

Lista única de textos provisionales publicados o preparados en la interfaz sin aprobación jurídica previa. Por decisión del usuario (2026-12-22), un texto sin aprobar no bloquea una tarea: se redacta en lenguaje llano (o técnico si va en un desplegable o detalle técnico), se evita el vocabulario prohibido y se anota aquí. Cuando el abogado lo apruebe o lo sustituya, se aplica el texto del dictamen y se retira de esta lista.

## Bloque «Cuánto tarda en cargar» (F1/F1b)

Sin textos pendientes: aprobados por el dictamen n.º 18.

## Bloque «Accesibilidad» (F2)

Sin textos pendientes: aprobados por el dictamen n.º 18.

## Ausencia de aviso con cookies no exentas (T5)

Sin textos pendientes: aprobados por el dictamen n.º 19 (Consulta 14). Decidido por el abogado (dictamen 19), sustituye a la decisión previa: los textos T5-1 a T5-4 y el rótulo «Hecho observado» son literales del dictamen. El título, la descripción jurídica y el descargo específico son literales del dictamen n.º 10 y no figuran aquí.

## Luna, visión (LV6)

Sin textos pendientes: aprobados por el dictamen n.º 19 (Consulta 14). Decidido por el abogado (dictamen 19), sustituye a la decisión previa: LV6-1 («Reconocimiento visual asistido por IA»), LV6-2 («Método:») y el descargo breve del reconocimiento visual (nivel 1, siempre visible fuera del plegable) son literales del dictamen. El descargo completo y la línea de método siguen los textos ya aprobados.

## Aprobados por el dictamen 26-27-28 (2026-12-24)

Sin textos pendientes en esta sección. Literales y reglas en `legal-dictamen-26-27-28.md` (§28.4). Decidido por el abogado, sustituye a la decisión previa del dictamen 19 cuando procede.

| Id | Ubicación | Texto | Estado |
|---|---|---|---|
| LV6-1 | `web/src/public-audit-v2/copy/luna-vision-copy.ts`, `LUNA_VISION_HEADING`; título dentro del plegable técnico de «Cómo se hizo» | Reconocimiento visual | Aprobado por el dictamen 26-27-28 (2026-12-24). |
| LV6-2 | `web/src/public-audit-v2/copy/luna-vision-copy.ts`, `LUNA_VISION_METHOD_LABEL`; etiqueta delante de la línea de método | Método: | Aprobado por el dictamen 26-27-28 (2026-12-24). |
| RIA-1 | Candidato para «Cómo se hizo» (descargo del reconocimiento visual, nivel 2). Sin implementar. | El Reglamento europeo de Inteligencia Artificial no impone indistintamente una etiqueta visible para cualquier utilización interna de IA. La obligación concreta depende del sistema y del uso efectuado. La transparencia aquí recomendada constituye una garantía metodológica adicional de DesarrolloSeguro. | Aprobado por el dictamen 26-27-28 (2026-12-24), sin fecha. |
| T5-5 | Sin implementar. Solo si hay que mostrar la comprobación no ejecutada (cuarto supuesto de T5-4) | Etiqueta «No evaluada». Texto: «No se ha realizado la comprobación específica de la presencia de un mecanismo visible de consentimiento.» solo si la comprobación NO se ejecutó; si se ejecutó y no concluye, «No concluyente». | Aprobado por el dictamen 26-27-28 (2026-12-24), con esa condición. |

## Dictamen 29, parte A: literales de fallo (resueltos, aplicados)

Dictamen 29 (2026-12-24), `legal-dictamen-29.md` §A. Resueltos: literales aplicados en `core/src/public-audit-v2-failure-category.ts`, con la frase común una sola vez (en el literal o en la pantalla, nunca ambas).

| Id | Categoría | Estado |
|---|---|---|
| F29-A1 | `internal_failure` (sin frase común) | Resuelto: aplicado por el dictamen 29 (2026-12-24). |
| F29-A2 | `timeout_probe` y `timeout_model` | Resuelto: aplicado por el dictamen 29 (2026-12-24). |
| F29-A3 | `network_error` (no DNS; sustituye el literal DNS del dictamen 27.6) | Resuelto: aplicado por el dictamen 29 (2026-12-24). |
| F29-A4 | `unprocessable_format` | Resuelto: aplicado por el dictamen 29 (2026-12-24). |
| F29-A5 | `reproducible_block` (con evidencia acreditada) | Resuelto: aplicado por el dictamen 29 (2026-12-24). |

Pendiente del mismo dictamen: consulta 30 (explicativo de «Notas por partes») en `legal-dictamen-29.md` §E-30. No es un literal de fallo.

## Dominio reservado en el análisis V2 (H6)

| Id | Ubicación | Texto | Estado |
|---|---|---|---|
| H6-1 | `core/src/hostname-policy.ts`, `HOSTNAME_RESERVED_SUFFIX_MESSAGE`; mensaje al rechazar un nombre o sufijo reservado en el formulario V2 y en la consulta de `/app/` | Dominio no válido para una auditoría pública: no se admiten nombres de host ni sufijos reservados, como «localhost» o «.test». | Aprobado por el dictamen 29 (2026-12-24). |

## Transporte V2: protocolos TLS obsoletos (corte 3b-3, hallazgo A)

Textos del hallazgo `tls_obsolete_protocols_accepted` en `core/src/public-audit-published-copy-v1.ts` (`FINDING_COPY`). Son los literales aprobados en el dictamen n.º 21 (2026-12-23); el marcador «[versiones detectadas]» se rellena con las versiones acreditadas (`acceptedVersions`).

| Id | Ubicación (archivo y constante, y dónde se ve) | Literal (dictamen n.º 21) | Estado |
|---|---|---|---|
| TR-A1 | `core/src/public-audit-published-copy-v1.ts`, `FINDING_COPY.tls_obsolete_protocols_accepted.title`; título del hallazgo en el informe | El servidor acepta versiones obsoletas de TLS | Literal del dictamen n.º 21 (A.1). |
| TR-A2 | `core/src/public-audit-published-copy-v1.ts`, `FINDING_COPY.tls_obsolete_protocols_accepted.description`; descripción del hallazgo | Durante el análisis se comprobó que el servidor acepta conexiones mediante versiones obsoletas de TLS ([versiones detectadas]), que no se recomiendan para proteger las comunicaciones actuales. | Literal del dictamen n.º 21 (A.1). El marcador se sustituye por «TLS 1.0», «TLS 1.1» o «TLS 1.0 y TLS 1.1» según la evidencia acreditada. |

## Descargo de topes técnicos (dictamen n.º 21, D)

Los topes técnicos (certificado caducado y redirección a HTTPS) no usan el descargo de incumplimientos legales. Literal: «La evaluación global está limitada a un máximo de [N] sobre 100 por una deficiencia técnica acreditada, conforme a los criterios de evaluación de DesarrolloSeguro.» Pendiente de aplicar en la presentación del informe: el código del informe aún no tiene un descargo específico para topes técnicos.

## Transporte V2: criterio HSTS (hallazgo B, dictámenes n.º 22 §1.3 y n.º 23 B)

Resueltos por el dictamen n.º 23 (2026-12-23), decidido por el abogado, sustituye a la decisión previa del desarrollador: TR-B3 (literal de no observada para cabecera inválida, solo HTTP o ausente, y literal específico para `max-age=0`), TR-B4 (se evalúa solo la primera cabecera, RFC 6797 §8.1) y TR-B5 (`includeSubDomains` con valor o repetida hace no conforme la cabecera; `preload` sin valor se ignora). Ver `public-audit-v2-transport-findings.md`, sección B.

Resueltos por el dictamen n.º 24 (2026-12-24), decidido por el abogado, sustituye a la decisión previa del desarrollador: TR-B3 (literal de cabecera no conforme distinto del de ausente o solo HTTP, y literal de `max-age=0` redactado de nuevo) y **TR-B6** (`preload` con valor: la política sigue activa, `max-age` válido, con el literal «Se observó una política HSTS activa…», sin afirmar inclusión en lista preload; `preload` repetida hace la cabecera no conforme). Ver `legal-dictamen-24-tls-hsts-storage-logs-t7-t1.md` §2 y `public-audit-v2-transport-findings.md`, sección HSTS.

Resueltos por el dictamen n.º 25 (2026-12-24), decidido por el abogado, sustituye a la decisión previa del desarrollador (dictamen 24): espacios alrededor de `=` dentro de una directiva hacen la cabecera no conforme (ya no se toleran); literal de ausente «No se identificó una cabecera HSTS en las respuestas HTTPS examinadas.»; literal de solo HTTP «Se observó una cabecera HSTS únicamente en una respuesta HTTP. Las cabeceras HSTS recibidas por HTTP no establecen una política HSTS válida.»; nota de preload «Se observó una directiva preload, pero esta comprobación no acredita la inclusión del dominio en una lista preload.». Ver `legal-dictamen-25-logs-hsts-t7-t1.md` §2 (en la memoria del desarrollador) y `public-audit-v2-transport-findings.md`, sección «Dictamen 25 §2».

Aprobado por el dictamen 26-27-28 (2026-12-24), §26.1: para `preload` con valor se usan dos piezas, el estado «Se identificó una política HSTS activa en la respuesta HTTPS examinada.» y la nota metodológica «Se observó una directiva preload, pero esta comprobación no acredita la inclusión del dominio en una lista preload.». El literal combinado queda descartado: esta decisión sustituye al dictamen 24 y elimina la consulta pendiente.

## Informe V2: lista «Qué faltó para calcular la nota» (P-5, 2026-12-24)

Aprobados por el dictamen 26-27-28 (2026-12-24), apartado 28.1. Fuente `apps/desarrollo-seguro/web/src/public-audit-v2/copy/blocking-observation-copy.ts` (literales comprobados en `blocking-observation-copy.spec.ts`); rótulos técnicos del plegable en `public-audit-report-copy.ts`.

- Título: «Qué faltó para calcular la nota». Control: «Consentimiento», «Cabeceras de seguridad». Plegable: «Ver el detalle técnico de cada causa». Respaldo: «No se pudo completar esta comprobación.»
- Consentimiento: «No se pudo completar la observación del consentimiento porque la navegación no pudo finalizar.» / «…porque se agotó el tiempo disponible.» / «…debido a un error de red.» / «…debido a otro fallo del navegador.»; genérica: «No se pudo completar la observación del consentimiento.» «La navegación fue bloqueada» solo con categoría de bloqueo acreditada (hoy no existe).
- Cabeceras (dieciséis, como en 28.1): «No se pudo resolver el nombre del servidor al solicitar las cabeceras.»; «No se pudo conectar con el servidor al solicitar las cabeceras.»; «La petición de cabeceras no se completó debido a un fallo de la infraestructura de salida de la auditoría.»; «La petición segura mediante HTTPS no obtuvo una respuesta utilizable.»; «La petición HTTP no obtuvo una respuesta utilizable.»; «La respuesta del servidor no tenía un formato que se pudiera leer.»; «La respuesta era más grande de lo que admite esta comprobación.»; «Se alcanzó el número máximo de redirecciones que sigue esta comprobación.»; «La comprobación no sigue una redirección a otro sitio.»; «La comprobación no sigue una redirección a otra ruta.»; «El certificado no pasó la validación al solicitar las cabeceras.»; «No se pudo establecer la conexión cifrada al solicitar las cabeceras.»; «La conexión no llegó a completar la petición de cabeceras.»; «La respuesta no incluía todas las cabeceras que mide esta comprobación.»; «Las cabeceras recibidas correspondían a una redirección y no podían atribuirse a la página final.»; «No se pudieron obtener las cabeceras de la página.»
- Las frases de redirección valen como limitación de la comprobación, no como valoración del sitio.

## Informe V2: «Notas por partes» con notas publicadas (DS, 2026-12-24)

Provisionales en registro llano. Fuente: `apps/desarrollo-seguro/web/src/public-audit-v2/copy/dimension-summary-copy.ts` (`published`). Se ven solo cuando el informe trae `scoreV3.dimensions` y la cifra global no está oculta.

| Id | Dónde se ve | Literal provisional | Estado |
|---|---|---|---|
| DS-1 | Subtítulo de «Notas por partes» con notas | Resultado de las partes que ya medimos. Las demás se incorporarán en futuras versiones de la evaluación. | Provisional; sustituye, solo con notas, al subtítulo aprobado «Dimensiones previstas para futuras versiones de la evaluación.», que deja de ser exacto. |
| DS-2 | Frase bajo el subtítulo, con notas | Cada parte se calcula por separado. Una parte sin cifra no se mide en este informe y no suma ni resta en la evaluación global. | Provisional; sustituye, solo con notas, a «Todavía no calculamos puntuaciones independientes por dimensión…». |
| DS-3 | Estado de una parte medida sin cifra | «No aplica» (la parte no corresponde a este sitio) y «No evaluada» (no se pudo medir en este informe) | Reutiliza etiquetas aprobadas en otros bloques (dictámenes n.º 16 y n.º 18); su uso como estado de una dimensión está sin comprobar. |

## Informe V2: marca de rectificación (W4, 2026-12-24)

RE-1 (rótulo) y RE-2 (cuerpo) **resueltos por el dictamen 33**, decidido por el abogado, sustituye a la decisión previa (textos provisionales). Literales en `public-audit-finding-rectification-procedure.md` y `web/src/public-audit-v2/copy/rectification-copy.ts`. El aviso sigue tras `DS_PUBLIC_AUDIT_V2_RECTIFICATION_NOTICE_ENABLED`, apagada.

El literal del cambio posterior del sitio («El sitio fue observado posteriormente con un comportamiento diferente.») es del [dictamen 34, C2](legal-dictamen-34.md), que lo excluye de la rectificación: se muestra en un aviso aparte, sin rótulo ni fecha.

El hueco [elemento] del dictamen se rellena con los tres huecos aprobados por el dictamen 37, punto 7 (2026-12-24), con el título ya publicado del hallazgo entre comillas curvas:

| Id | Dónde se ve | Literal | Estado |
|---|---|---|---|
| RE-3 | Frase «La rectificación afecta…» | «La rectificación afecta al hallazgo “[título]”» (hecho o presencia); «…a la clasificación del hallazgo “[título]”» (categoría, gravedad o estado); «…a la nota» (cálculo) | Aprobado por el dictamen 37, punto 7. Sustituye la composición anterior con «» (decidido por el abogado, sustituye a la decisión previa). |


## Informe V2: análisis parado antes de terminar (W5, 2026-12-24)

ERR-1 resuelto por el dictamen n.º 33, decidido por el abogado; sustituye al texto provisional (la frase «No se debe a nada que hayas hecho al pedirlo» no se aprueba). Se ve en la tarjeta de todo trabajo V2 fallido, encima de la causa. Constante `PROGRESS_FAILED_PLAIN_COPY` en `web/src/public-audit-v2/progress/progress-copy.ts`. Especificación: `public-audit-v2-stalled-job.md`.

| Id | Cuándo se ve | Literal (dictamen n.º 33) | Estado |
|---|---|---|---|
| ERR-1 | Debajo se muestra una causa | El análisis se ha parado antes de terminar. La causa indicada aparece a continuación. Puedes pulsar «Reintentar» para empezar uno nuevo. | Resuelto. |
| ERR-1 | Debajo solo se dice que la causa no se pudo determinar | El análisis se ha parado antes de terminar. Puedes pulsar «Reintentar» para empezar uno nuevo. | Resuelto. |

## Progreso V2: pasos reales y tiempos (V34, 2026-12-24)

Fuente: `web/src/public-audit-v2/progress/progress-copy.ts` y `progress-meta.ts`. Especificación: `public-audit-v2-progress-steps.md`. Las descripciones de «Captura», «Consentimiento» e «Informe» no cambian.

| Id | Cuándo se ve | Literal | Estado |
|---|---|---|---|
| PR-1 | Nombres de los pasos | Conexión · Captura · Consentimiento · Informe | Fijados por el desarrollador. |
| PR-2 | Descripción de «Conexión» | Localizamos la web, la abrimos y medimos la conexión. | Provisional. |
| PR-3 | Panel con «Conexión» en curso | Estamos conectando con la web: comprobamos que el dominio existe, la abrimos y medimos la conexión y las cabeceras. | Provisional. |
| PR-4 | Paso con un fallo publicado | Este paso no se ha podido completar. | Provisional. |
| PR-5 | Cabecera al terminar | Empezó a las HH:MM · terminó a las HH:MM · duró X min YY s | Provisional. |

## Retención de informes públicos (dictámenes 34 A1, 35 punto 1 y LH1 6.b; R1)

La frase de conservación de la política (`desarrollo-seguro/politica-de-privacidad.html`) es el **literal aprobado** del dictamen 35 (1); sustituye a la antigua RET-1. Lo siguiente **no está aprobado literalmente**.

| Id | Dónde se ve | Literal provisional | Estado |
|---|---|---|---|
| RET-2 | Política, tras el literal | «La huella digital (hash) se conserva únicamente como referencia de integridad y no permite reconstruir la evidencia eliminada.» | Redacción mínima de la aclaración que exige el dictamen 35 (1). |
| RET-3 | Política, a continuación | «La eliminación se ejecuta en un ciclo diario, por lo que puede completarse algo después de cumplirse el plazo.» | Hecho del código (purga diaria). |
| RES-1 | Vista de resumen, antetítulo y título | «Informe de más de 90 días» · «Resumen del informe de {dominio}» | Provisional. |
| RES-2 | Vista de resumen, entradilla | «La evidencia técnica detallada de este informe se elimina a los 90 días. Queda este resumen.» | Provisional. |
| RES-3 | Vista de resumen, rótulos | «Fecha del informe», «Resultado», «Estado del análisis», «Explicación resumida», «Huella digital del informe (SHA-256)» | Provisional. |
| RES-4 | Vista de resumen, huella | «La huella digital (hash) se conserva únicamente como referencia de integridad y no permite reconstruir la evidencia eliminada.» | Igual que RET-2. |
| RES-5 | Explicación resumida | «Algunas observaciones esenciales no pudieron completarse.» y las de `audit_complete` y `audit_failed` | Frases aprobadas del catálogo; la primera, recortada (se quita «Consulta la etapa y la causa indicadas.»). |
| RES-6 | Explicación resumida | «El informe recogió hechos acreditados durante el análisis.» y «El informe acreditó una conducta vinculada a preceptos legales.» | Provisional: las frases del catálogo remiten a evidencia y preceptos que ya no se muestran. **Preguntar** si la segunda puede ir junto a la nota (dictamen 16, D3). |

**Antes de publicar la política:** el literal dice «hasta que sean sustituidos por una versión posterior», pero el informe anterior sigue legible hasta sus 90 días (ver la spec de retención, «Sin decidir»).

## Dudas abiertas de retención (R1, 2026-12-24, migración 110)

- **RET-D1. Conservación interna del resumen (plazo provisional, decisión confirmada).** Tras 12 meses el resumen sale de la API pública y queda en tabla interna **5 años** más; se borra al cumplirse (6 años desde la publicación), salvo hold activo. El dictamen 36 (6.b) no fija plazo para esa información mínima. Pregunta: ¿es correcto el plazo de 5 años y su cómputo desde el fin de los 12 meses (y no desde la publicación)? Constante única: `ds_internal_summary_retention()` en la migración 110.
- **RET-D2. Informe sustituido antes de 90 días.** Hoy sale de la API pública al ser sustituido; la evidencia se borra a los 90 días. Pregunta: ¿se debe retirar antes el informe sustituido?
- **RET-D3. Purga de inactividad de 30 días (dominios on_demand).** Borra ejecuciones, métricas, checks y trabajos a los 30 días. No borra informes ni resúmenes. Pregunta: ¿la norma aplicable fija 30 días para esa evidencia o debe alinearse con los 90 días del informe?
- **RET-D4. Resumen de informes sin código de resultado.** `summary_code` queda NULL. Pregunta: ¿qué se muestra al público en ese caso?

