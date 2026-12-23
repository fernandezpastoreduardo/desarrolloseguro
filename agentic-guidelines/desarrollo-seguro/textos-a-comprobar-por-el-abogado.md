# Textos a comprobar por el abogado

Lista única de textos provisionales publicados o preparados en la interfaz sin aprobación jurídica previa. Por decisión del usuario (2026-12-22), un texto sin aprobar no bloquea una tarea: se redacta en lenguaje llano (o técnico si va en un desplegable o detalle técnico), se evita el vocabulario prohibido y se anota aquí. Cuando el abogado lo apruebe o lo sustituya, se aplica el texto del dictamen y se retira de esta lista.

## Bloque «Cuánto tarda en cargar» (F1/F1b)

Sin textos pendientes: aprobados por el dictamen n.º 18.

## Bloque «Accesibilidad» (F2)

Sin textos pendientes: aprobados por el dictamen n.º 18.

## Ausencia de aviso con cookies no exentas (T5)

Texto de la presentación en el informe del hallazgo `no_notice_unexempt_cookies_before_choice`. El título, la descripción jurídica y el descargo específico son literales del dictamen n.º 10 y no figuran aquí.

| Id | Ubicación (archivo y constante, y dónde se ve) | Texto provisional | Motivo |
|---|---|---|---|
| T5-1 | `web/src/public-audit-v2/copy/no-notice-copy.ts`, `NO_NOTICE_CONDUCT_LABEL`; línea «Conducta» de la tarjeta del hallazgo | Cookies no exentas instaladas antes de cualquier elección, sin un mecanismo visible de consentimiento | La spec no fija la etiqueta de la conducta `unexempt_cookies_without_visible_consent`. |
| T5-2 | `web/src/public-audit-v2/copy/no-notice-copy.ts`, `NO_NOTICE_QUALIFIED_NOTE`; nota bajo la descripción de la tarjeta | Este hecho es una variante de «cookies de seguimiento antes de elegir»: además de la instalación previa, no se identificó ningún mecanismo visible de consentimiento. Las mismas cookies no se cuentan dos veces. | Explica la modalidad cualificada de la regla A y la no duplicación (R7) en lenguaje llano; el dictamen no da una frase para la tarjeta. |
| T5-3 | `web/src/public-audit-v2/copy/no-notice-copy.ts`, `NO_NOTICE_DISCLAIMER_HEADING`; título del descargo específico en la tarjeta | Alcance de este resultado | El dictamen da el descargo pero no su rótulo. |
| T5-4 | `web/src/public-audit-v2/copy/no-notice-copy.ts`, `NO_NOTICE_INCONCLUSIVE_TEXT`; nota «No concluyente» al final del bloque de incumplimientos legales cuando hay cookies de seguimiento antes de elegir y la ausencia de aviso no está acreditada | En esta observación no se ha acreditado la ausencia de un aviso de consentimiento, así que esta comprobación concreta no se valora. | R10 pide un texto propio («no evaluado: no se ha acreditado la ausencia de aviso»); el dictamen n.º 16 fija la etiqueta «No concluyente» pero no una frase para este caso. |

## Luna, visión (LV6)

Presentación en el informe de la línea de método y el descargo del reconocimiento visual. La línea de método «reconocimiento visual asistido por IA, criterios vN» es decisión del desarrollador (spec de Luna, sección 8) y el descargo es el literal del dictamen n.º 10; no figuran aquí. Se pintan solo cuando el informe publicado trae la fila `visualRecognitionMeasurements`.

| Id | Ubicación (archivo y constante, y dónde se ve) | Texto provisional | Motivo |
|---|---|---|---|
| LV6-1 | `web/src/public-audit-v2/copy/luna-vision-copy.ts`, `LUNA_VISION_HEADING`; título dentro del plegable técnico de «Cómo se hizo» | Reconocimiento visual | La spec no da el rótulo del apartado. |
| LV6-2 | `web/src/public-audit-v2/copy/luna-vision-copy.ts`, `LUNA_VISION_METHOD_LABEL`; etiqueta delante de la línea de método | Método: | La spec da la línea pero no la etiqueta que la introduce. |

## Transporte V2: protocolos TLS obsoletos (corte 3b-3, hallazgo A)

Textos del hallazgo `tls_obsolete_protocols_accepted` en `core/src/public-audit-published-copy-v1.ts` (`FINDING_COPY`). Literales aprobados por el dictamen n.º 21 (A.1, 2026-12-23): ya no son provisionales. Pendiente de aplicar en el código: el marcador `[versiones detectadas]` de TR-A2 necesita las versiones acreditadas del hallazgo, y el presentador web solo recibe el código; hasta entonces el código conserva el texto anterior.

| Id | Ubicación (archivo y constante, y dónde se ve) | Literal (dictamen n.º 21) | Estado |
|---|---|---|---|
| TR-A1 | `FINDING_COPY.tls_obsolete_protocols_accepted.title`; título del hallazgo | El servidor acepta versiones obsoletas de TLS | Aprobado, pendiente de aplicar en el código. |
| TR-A2 | `FINDING_COPY.tls_obsolete_protocols_accepted.description`; descripción | Durante el análisis se comprobó que el servidor acepta conexiones mediante versiones obsoletas de TLS ([versiones detectadas]), que no se recomiendan para proteger las comunicaciones actuales. | Aprobado; el marcador solo se rellena con las versiones acreditadas. |

## Descargo de topes técnicos (dictamen n.º 21, D)

Los topes técnicos (certificado caducado y redirección a HTTPS) no usan el descargo de incumplimientos legales. Literal: «La evaluación global está limitada a un máximo de [N] sobre 100 por una deficiencia técnica acreditada, conforme a los criterios de evaluación de DesarrolloSeguro.» Pendiente de aplicar en la presentación del informe: el código del informe aún no tiene un descargo específico para topes técnicos.

## Transporte V2: criterio HSTS a confirmar (hallazgo B, dictamen n.º 22 §1.3)

| Id | Criterio | Literal publicado | Estado |
|---|---|---|---|
| TR-B3 | Cabecera HSTS inválida, recibida solo por HTTP o con `max-age=0`: no se publica «activa» | «No se identificó una cabecera HSTS activa en las respuestas HTTPS examinadas.» | Decidido por el desarrollador (modales, 2026-12-23); pendiente de confirmación del abogado. |

### Consultas HSTS-2 (contrato técnico, conservador hasta dictamen)

**TR-B4. Varias cabeceras `Strict-Transport-Security` en una misma respuesta HTTPS.** Pregunta: ¿se publica la política como no observada (el criterio actual, por ambigüedad), o se toma solo la primera cabecera como indica el RFC 6797 §8.1, que permitiría publicar «activa» con la primera? Motivo: el criterio afecta a qué literal se publica cuando el servidor envía dos cabeceras. Comportamiento mientras tanto: no observada, con el literal «No se identificó una cabecera HSTS activa en las respuestas HTTPS examinadas.»

**TR-B5. Directivas `includeSubDomains` o `preload` con valor (p. ej. `includeSubDomains=1`), o `includeSubDomains` repetida.** Pregunta: ¿la cabecera entera es inválida (y se publica no observada), o se ignora solo la directiva defectuosa y la política sigue activa? Motivo: el RFC 6797 §6.1 no admite valor en estas directivas, pero no fija qué hacer con la cabecera. Comportamiento mientras tanto: cabecera inválida, no observada.
