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

Textos del hallazgo `tls_obsolete_protocols_accepted` en `core/src/public-audit-published-copy-v1.ts` (`FINDING_COPY`). Son los literales aprobados en el dictamen n.º 21 (2026-12-23); el marcador «[versiones detectadas]» se rellena con las versiones acreditadas (`acceptedVersions`).

| Id | Ubicación (archivo y constante, y dónde se ve) | Texto provisional | Motivo |
|---|---|---|---|
| TR-A1 | `core/src/public-audit-published-copy-v1.ts`, `FINDING_COPY.tls_obsolete_protocols_accepted.title`; título del hallazgo en el informe | El servidor acepta versiones obsoletas de TLS | Literal del dictamen n.º 21 (A.1). |
| TR-A2 | `core/src/public-audit-published-copy-v1.ts`, `FINDING_COPY.tls_obsolete_protocols_accepted.description`; descripción del hallazgo | Durante el análisis se comprobó que el servidor acepta conexiones mediante versiones obsoletas de TLS ([versiones detectadas]), que no se recomiendan para proteger las comunicaciones actuales. | Literal del dictamen n.º 21 (A.1). El marcador se sustituye por «TLS 1.0», «TLS 1.1» o «TLS 1.0 y TLS 1.1» según la evidencia acreditada. |

## Transporte V2: redirección a HTTPS ausente (corte 3b-3, hallazgo B)

Pendiente de la implementación del hallazgo B; sus textos se añadirán aquí en el mismo commit.
