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

## Pendiente de consulta (dictamen 19)

| Id | Ubicación | Texto | Motivo |
|---|---|---|---|
| LV6-1 | `web/src/public-audit-v2/copy/luna-vision-copy.ts`, `LUNA_VISION_HEADING`; título dentro del plegable técnico de «Cómo se hizo» | Reconocimiento visual | La spec no da el rótulo del apartado. |
| LV6-2 | `web/src/public-audit-v2/copy/luna-vision-copy.ts`, `LUNA_VISION_METHOD_LABEL`; etiqueta delante de la línea de método | Método: | La spec da la línea pero no la etiqueta que la introduce. |
| RIA-1 | Sin implementar. Candidato para «Cómo se hizo» (descargo del reconocimiento visual, nivel 2) | El Reglamento europeo de Inteligencia Artificial no impone indistintamente una etiqueta visible para cualquier utilización interna de IA. La obligación concreta depende del sistema y del uso efectuado. La transparencia aquí recomendada constituye una garantía metodológica adicional de DesarrolloSeguro. | El ejemplo del dictamen 19 incluye una fecha «27.07.2026» cuyo sentido no está claro. No se publica hasta que el abogado la aclare. |
| T5-5 | Sin implementar. Solo si hay que mostrar la comprobación no ejecutada (cuarto supuesto de T5-4) | Etiqueta «No evaluada». Texto: «No se ha realizado la comprobación específica de la presencia de un mecanismo visible de consentimiento.» | El dictamen 19 lo deja condicionado a que se muestre; hoy no se muestra. |

## Transporte V2: protocolos TLS obsoletos (corte 3b-3, hallazgo A)

Textos del hallazgo `tls_obsolete_protocols_accepted` en `core/src/public-audit-published-copy-v1.ts` (`FINDING_COPY`). Son los literales aprobados en el dictamen n.º 21 (2026-12-23); el marcador «[versiones detectadas]» se rellena con las versiones acreditadas (`acceptedVersions`).

| Id | Ubicación (archivo y constante, y dónde se ve) | Literal (dictamen n.º 21) | Estado |
|---|---|---|---|
| TR-A1 | `core/src/public-audit-published-copy-v1.ts`, `FINDING_COPY.tls_obsolete_protocols_accepted.title`; título del hallazgo en el informe | El servidor acepta versiones obsoletas de TLS | Literal del dictamen n.º 21 (A.1). |
| TR-A2 | `core/src/public-audit-published-copy-v1.ts`, `FINDING_COPY.tls_obsolete_protocols_accepted.description`; descripción del hallazgo | Durante el análisis se comprobó que el servidor acepta conexiones mediante versiones obsoletas de TLS ([versiones detectadas]), que no se recomiendan para proteger las comunicaciones actuales. | Literal del dictamen n.º 21 (A.1). El marcador se sustituye por «TLS 1.0», «TLS 1.1» o «TLS 1.0 y TLS 1.1» según la evidencia acreditada. |

## Descargo de topes técnicos (dictamen n.º 21, D)

Los topes técnicos (certificado caducado y redirección a HTTPS) no usan el descargo de incumplimientos legales. Literal: «La evaluación global está limitada a un máximo de [N] sobre 100 por una deficiencia técnica acreditada, conforme a los criterios de evaluación de DesarrolloSeguro.» Pendiente de aplicar en la presentación del informe: el código del informe aún no tiene un descargo específico para topes técnicos.

## Transporte V2: criterio HSTS a confirmar (hallazgo B, dictamen n.º 22 §1.3)

| Id | Criterio | Literal publicado | Estado |
|---|---|---|---|
| TR-B3 | Cabecera HSTS inválida, recibida solo por HTTP o con `max-age=0`: no se publica «activa» | «No se identificó una cabecera HSTS activa en las respuestas HTTPS examinadas.» | Decidido por el desarrollador (modales, 2026-12-23); pendiente de confirmación del abogado. |

### Consultas HSTS-2 (contrato técnico, conservador hasta dictamen)

**TR-B4. Varias cabeceras `Strict-Transport-Security` en una misma respuesta HTTPS.** Pregunta: ¿se publica la política como no observada (el criterio actual, por ambigüedad), o se toma solo la primera cabecera como indica el RFC 6797 §8.1, que permitiría publicar «activa» con la primera? Motivo: el criterio afecta a qué literal se publica cuando el servidor envía dos cabeceras. Comportamiento mientras tanto: no observada, con el literal «No se identificó una cabecera HSTS activa en las respuestas HTTPS examinadas.»

**TR-B5. Directivas `includeSubDomains` o `preload` con valor (p. ej. `includeSubDomains=1`), o `includeSubDomains` repetida.** Pregunta: ¿la cabecera entera es inválida (y se publica no observada), o se ignora solo la directiva defectuosa y la política sigue activa? Motivo: el RFC 6797 §6.1 no admite valor en estas directivas, pero no fija qué hacer con la cabecera. Comportamiento mientras tanto: cabecera inválida, no observada.
