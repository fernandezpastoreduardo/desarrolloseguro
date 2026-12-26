# Textos a comprobar por el abogado

Lista única de textos provisionales publicados o preparados en la interfaz sin aprobación jurídica previa. Por decisión del usuario (2026-12-22), un texto sin aprobar no bloquea una tarea: se redacta en lenguaje llano (o técnico si va en un desplegable o detalle técnico), se evita el vocabulario prohibido y se anota aquí. Cuando el abogado lo apruebe o lo sustituya, se aplica el texto del dictamen y se retira de esta lista.

## Bloque «Cuánto tarda en cargar» (F1/F1b)

Los textos del dictamen n.º 18 están aplicados. Pendientes los de la medición parcial (PERF3, corte por tiempo).

| Id | Ubicación | Texto | Estado |
|---|---|---|---|
| PERF3-1 | `web/src/public-audit-v2/copy/performance-copy.ts`, `PERFORMANCE_PARTIAL_COPY.cause`; bajo la ficha del perfil | La prueba llegó a su tiempo límite antes de terminar. Estas cifras son lo observado hasta ese momento: donde dice «al menos», el valor real puede ser mayor. Este perfil no recibe puntuación. | Provisional. |
| PERF3-2 | Ídem, `PERFORMANCE_PARTIAL_COPY.atLeast`; delante de LCP, CLS, TBT y peso | al menos | Provisional. |
| PERF3-3 | Ídem, `PERFORMANCE_PARTIAL_COPY.evidenceStatus`; fila de evidencia | medición parcial: se agotó el tiempo | Provisional. |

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
| H6-1 | `core/src/hostname-policy.ts`, `HOSTNAME_RESERVED_SUFFIX_MESSAGE`; mensaje al rechazar un nombre o sufijo reservado en el formulario V2 y en la consulta de `/app/` | Esa dirección no es pública: no se admiten nombres internos ni terminaciones reservadas, como «localhost», «.test» o «.invalid». | Aprobado por el dictamen 29 (2026-12-24). |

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
| DS-4 | Alcance de la nota de Privacidad | «La nota de Privacidad valora la transmisión de identificadores a terceros y las peticiones de seguimiento. No incluye la instalación de cookies o almacenamiento de seguimiento sin consentimiento, que se valora en Cumplimiento legal.» | Explica por qué Privacidad puede ser 100 con cookies de seguimiento antes de elegir: la tabla aprobada pone el almacenamiento en Cumplimiento legal y un hecho no resta dos veces (dictámenes 34 E1 y 37 §1). Provisional, sin comprobar. |

## Informe V2: análisis parado antes de terminar (W5, 2026-12-24)

ERR-1 resuelto por el dictamen n.º 33, decidido por el abogado; sustituye al texto provisional (la frase «No se debe a nada que hayas hecho al pedirlo» no se aprueba). Se ve en la tarjeta de todo trabajo V2 fallido, encima de la causa. Constante `PROGRESS_FAILED_PLAIN_COPY` en `web/src/public-audit-v2/progress/progress-copy.ts`. Especificación: `public-audit-v2-stalled-job.md`.

| Id | Cuándo se ve | Literal (dictamen n.º 33) | Estado |
|---|---|---|---|
| ERR-1 | Debajo se muestra una causa | El análisis se ha parado antes de terminar. La causa indicada aparece a continuación. Puedes pulsar «Reintentar» para empezar uno nuevo. | Resuelto. |
| ERR-1 | Debajo solo se dice que la causa no se pudo determinar | El análisis se ha parado antes de terminar. Puedes pulsar «Reintentar» para empezar uno nuevo. | Resuelto. |

## Informe V2: análisis asistido omitido (EE1, 2026-12-24)

Fuente: `web/src/public-audit-v2/report/public-audit-report-copy.ts`, entrada `assisted_analysis_not_available`. Se ve en la etapa «Análisis asistido» omitida de la cobertura de los informes nuevos. Sin Luna en esta versión: no es «No evaluada» (ese texto es del dictamen n.º 37 y no aplica aquí).

| Id | Cuándo se ve | Literal | Estado |
|---|---|---|---|
| AA-1 | Causa de «Análisis asistido» omitido, sin Luna | El análisis asistido no forma parte de esta versión del informe y no afecta a la nota. | Literal del dictamen 40 B4. |

## Progreso V2: pasos reales y tiempos (V34, 2026-12-24)

Fuente: `web/src/public-audit-v2/progress/progress-copy.ts` y `progress-meta.ts`. Especificación: `public-audit-v2-progress-steps.md`. Las descripciones de «Captura», «Consentimiento» e «Informe» no cambian.

| Id | Cuándo se ve | Literal | Estado |
|---|---|---|---|
| PR-1 | Nombres de los pasos | Conexión · Captura · Consentimiento · Informe | Fijados por el desarrollador. |
| PR-2 | Descripción de «Conexión» | Localizamos la web, la abrimos y medimos la conexión. | Provisional. |
| PR-3 | Panel con «Conexión» en curso | Estamos conectando con la web: comprobamos que el dominio existe, la abrimos y medimos la conexión y las cabeceras. | Provisional. |
| PR-4 | Paso con un fallo publicado | Este paso no se ha podido completar. | Provisional. |
| PR-5 | Cabecera al terminar | Empezó a las HH:MM · terminó a las HH:MM · duró X min YY s | Provisional. |


## Diagnóstico de la rama aceptar y retirar y del control de rechazo ambiguo (CUB2, 2026-12-25)

Provisionales, llanos y sin cifras. Aún no se muestran en la interfaz: se anotan para revisión antes de publicar.

| Id | Cuándo se ve | Literal | Estado |
|---|---|---|---|
| CUB-1 | Rama aceptar y retirar en el informe | No se ha ejecutado en esta versión. No afecta a la nota ni a la integridad del informe. | Provisional. |
| CUB-2 | Rechazo con varios botones posibles | No se ha podido identificar un único botón para rechazar. No se ha pulsado ninguno. | Provisional. |
| CUB-3 | Etapa de rechazo sin resolver | No ha sido posible completar esta comprobación con la información obtenida. Se conserva la lectura inicial. | Provisional. Texto del dictamen 37 con la lectura inicial añadida. |
| CUB-4 | Causa de las fases «aceptada» y «retirada» de la rama aceptar y retirar (observaciones del informe) | No se ha ejecutado en esta versión. | Provisional. Visible en la web desde CUB2 A2; no cambia la nota ni el estado del informe. |

## Entrada de `/app/v2/`: botón y errores del dominio (ENT1, 2026-12-24)

Textos de interfaz sin contenido legal, sin comprobar. Fuente: `apps/desarrollo-seguro/web/src/public-audit-v2/copy/request-view-copy.ts`. Los textos de «%» y de nombres reservados no cambian.

| Id | Dónde se ve | Literal |
|---|---|---|
| ENT-1 | Botón de la entrada | Auditar |
| ENT-2 | Campo vacío | Escribe un dominio. |
| ENT-3 | Entrada con «@» | No escribas correos ni usuarios: solo la dirección de la web. |
| ENT-4 | Entrada con espacios | La dirección no puede llevar espacios. |
| ENT-5 | Dirección IP | Introduce el nombre de la web, no una dirección IP. (dictamen 52) |
| ENT-6 | Nombre sin punto | Al dominio le falta la terminación, lo que va después del punto. |
| ENT-7 | Cualquier otra entrada no válida | Eso no parece la dirección de una web. Revisa que esté bien escrita. |
| ENT-8 | Junto al botón «Auditar» | Al pulsar «Auditar», visitaremos la web como lo haría cualquier persona y prepararemos un informe. |
| ENT-9 | Límite de solicitudes, al pedir o reintentar | Has hecho demasiadas solicitudes. Espera N segundos y vuelve a intentarlo. («1 segundo» en singular) |
| ENT-10 | Casilla de autorización | **Retirada** (sustituido por dictamen 42 + decisión del usuario, 2026-12-25). |

## Sin casilla y condiciones de uso (CASILLA2, 2026-12-25)

Provisional, sin comprobar. La casilla y su aviso se retiran por decisión del usuario, que anula los puntos 1, 3 y 5 del
dictamen 42 y sustituye a los literales aprobados de los dictámenes 37 (punto 5) y 38 (puntos 5 y 8).

| Id | Dónde se ve | Literal |
|---|---|---|
| CU-1 | Junto a cada botón que pide un análisis | Al pulsar «NOMBRE DEL BOTÓN», visitaremos la web como lo haría cualquier persona y prepararemos un informe. + enlace «Condiciones de uso» |
| CU-2 | `/app/`, cuando se responde con un informe ya existente | Este resultado corresponde a un informe ya existente. No se inicia un análisis nuevo con esta consulta. |
| CU-3 | `/app/`, sobre un informe o un fallo anterior | Puedes solicitar un análisis nuevo. / Puedes solicitar una nueva comprobación. / Puedes pedir una comprobación nueva. (se quita «si tienes autorización») |
| CU-4 | `condiciones-de-uso.html`, página completa | Ver el fichero `desarrollo-seguro/condiciones-de-uso.html`: alcance, sin zonas privadas ni elusión, frecuencia y rectificación. |

Pendiente: si se integra el límite de un análisis cada 10 minutos por dominio, añadirlo a la frecuencia de CU-4.

## Textos de informes reales (LOTE4B, 2026-12-25)

Provisional, sin comprobar.

| Id | Dónde se ve | Literal |
|---|---|---|
| L4B-1 | Notas por partes y «Cómo se hizo», cuando constan los dos hallazgos | Son dos hechos distintos: guardar antes de preguntar y seguir guardando después de que digas que no. Cada uno resta por separado. |
| L4B-2 | «Datos y destinatarios», red medida sin peticiones a terceros | No se observaron conexiones a terceros. |
| L4B-3 | «Datos y destinatarios», una fila por servidor de terceros y fase | El navegador hizo una petición a SERVIDOR. |

Sin literal nuevo, reutilizando textos ya publicados: en «Tras aceptar» y «Tras retirar» no ejecutados se muestra el
texto del límite correspondiente, sin el pie «Pulsamos…»/«Retiramos…» ni la frase «Probamos la web en cuatro momentos»;
el análisis asistido omitido pasa de «No medido o incompleto» a los límites; el recuento «0 controles con observaciones
públicas» se omite; el resumen de un informe guardado como incompleto con observaciones esenciales completas usa el de
auditoría completa.

## Informe V2: tarjeta «Seguridad» en «Notas por partes» (SEC2, 2026-12-24)

Solo se ven con `DS_PUBLIC_AUDIT_V2_SECURITY_DIMENSION_ENABLED` encendida. Fuente: `apps/desarrollo-seguro/web/src/public-audit-v2/copy/security-dimension-copy.ts`.

| Id | Dónde se ve | Literal | Estado |
|---|---|---|---|
| SEC-1 | Fila «Seguridad» con cifra, mientras no entre en la nota global | «No cuenta en la nota global todavía» | Provisional (criterio del desarrollador). Pendiente del abogado. |
| SEC-2 | Estado de la fila con cifra | «Medida» | Provisional; mismo literal que ACC-1. |
| SEC-3 | Fila con cifra parcial o sin cifra | «Provisional», «N de M comprobaciones resueltas.», «Nota provisional no disponible.», «No evaluada», «No aplica» | Literales ya aprobados en otros lugares (dictámenes n.º 16 y n.º 31); su uso en esta fila está sin comprobar (ver J-doc-2 y DS-3). |

## Topes y provisionalidad de la nota V3 (SEC4W-7, 2026-12-24)

Decisiones del abogado ya aplicadas (no están abiertas): dictamen 37 punto 8 (dimensión con peso no medida ⇒ evaluación parcial, provisional y sin sello; sustituye a la decisión 8) y dictamen 10 §3 con dictamen 39 §5 (39 solo con ausencia verificada y reproducible; 50 con mecanismo visible o indeterminado; «política no localizada» sin tope). Fuente de la regla: `public-audit-v2-scoring-dimensions.md` §6.3, §8.6; `public-audit-v3-security-weights.md`.

Abiertas, con el valor que el código aplica hoy:

| Id | Rama | Qué aplica el código | Pregunta al abogado |
|---|---|---|---|
| TOP-1 | Tope 50 por «incumplimiento informativo acreditado» (dictamen 12 §2.b; spec §8.6) | No se aplica a ningún hallazgo. El valor 50 existe en la tabla `SCORE_CAP_VALUES`, pero ninguna regla produce ese motivo. | ¿Qué hallazgo o regla es un incumplimiento informativo acreditado? Sin esa correspondencia no se cablea. |
| TOP-2 | Etapa de consentimiento «indeterminada» con cualquier motivo | Sin tope (regla cerrada del desarrollador, 2026-12-25: una comprobación indeterminada nunca activa un tope; solo topa un hallazgo acreditado). El hallazgo cuenta en la dimensión y la nota queda provisional. | Informativo: sustituye la lectura anterior del dictamen 10 §3 (tope 50 por «resultado visual indeterminado»). ¿Lo confirma? |
| TOP-3 | Sin etapa de consentimiento publicada (no hay motivo que comprobar) | Sin tope; el hallazgo cuenta en la dimensión. Dictamen 37 punto 1: «candidato o no concluyente». | ¿Confirma que sin etapa no hay tope, en lugar de 50? |
| TOP-4 | Mecanismo visible | Solo el motivo `consent_control_located` cuenta como mecanismo visible (tope 50). Los demás controles ambiguos caen en «indeterminada» (TOP-2). | ¿Es suficiente con ese motivo? |
| TOP-5 | Reproducibilidad del 39 | Sin dos cargas concordantes con cookies no exentas no hay 39 ni 50 (sin tope). | ¿Confirma que una ausencia sin reproducibilidad es «sin tope» y no 50? |
>

## Sin control de rechazo (INC56, integrado en LOTE4B, 2026-12-25)

Provisional, sin comprobar. Aparecen en «Tras rechazar» y en los límites.

| Id | Cuándo | Literal |
|---|---|---|
| INC56-1 | No se encontró aviso | No se encontró aviso de consentimiento. Este resultado no acredita que el sitio carezca de él. |
| INC56-2 | Hay aviso sin opción de rechazo | No se encontró opción de rechazo en el aviso. |
| INC56-3 | No se sabe si hay aviso | No se localizó ningún control de rechazo en la primera capa. Este resultado no acredita que el sitio carezca de aviso de consentimiento. |
| INC56-4 | Pie de la fase en los tres casos | Buscamos un control para rechazar. |

## Informe: fallo al cargar la parte inferior (LHREP, 2026-12-25)

Provisional, sin comprobar. Solo aparece si el navegador no puede descargar el paquete de los bloques.

| Id | Dónde se ve | Literal |
|---|---|---|
| LHREP-1 | Debajo del veredicto del informe V2 | No se pudo cargar el resto del informe. |
| LHREP-2 | Enlace bajo LHREP-1 | Volver a cargar el informe |

- Distintivo del informe completo con nota provisional: «Observación completa; nota provisional» (dictamen 52; antes «Completo, nota provisional», y antes «Completo», que contradecía el distintivo «Provisional» de la nota). Provisional, mac/informe.

| ENT-10 | Casilla obligatoria, en la entrada y junto a «Reintentar» | Confirmo que soy titular del sitio o que tengo autorización para solicitar este análisis y acepto que DesarrolloSeguro realice una observación automatizada del dominio indicado. (**aprobado**, dictamen 37, punto 5; literal fijo, no requiere comprobación) |

## Informe V2: tarjeta «Accesibilidad» en «Notas por partes» (ACC1, 2026-12-24)

| Id | Dónde se ve | Literal provisional | Estado |
|---|---|---|---|
| ACC-1 | Estado de la fila «Accesibilidad» cuando las dos mediciones están completas | «Medida» | Provisional, registro llano; sin cifra. Pendiente del abogado. «No evaluada» y «No aplica» son los de DS-3. |

## Claves con nombre de preferencia (CLAVES, 2026-12-25)

PROVISIONALES, sin dictamen. En la etapa de consentimiento, tras el texto del motivo:

- «Al menos una clave con nombre de preferencia sigue sin reconocerse: su valor no se limita a una preferencia conocida.»
- «Al menos una clave con nombre de preferencia sigue sin reconocerse: no está asociada al dominio del propio sitio.»
- «Al menos una clave con nombre de preferencia sigue sin reconocerse: se observó enviada en una petición o no se pudo descartar.»
- «Al menos una clave con nombre de preferencia sigue sin reconocerse: no se pudo relacionar su valor con nada visible en la página.»
- «Al menos una clave con nombre de preferencia sigue sin reconocerse: cambió entre las dos cargas o no se pudo comparar.»
- «Al menos una clave es una preferencia de la web, según lo observado: valor de una lista cerrada de preferencias, sin identificador, visible en la página e igual en las dos cargas.»
- «Esa preferencia está en el almacenamiento del navegador y no se observó en ninguna petición.»
- «Esa preferencia es una cookie: se envía al dominio que la instaló; no se observó que se enviara a terceros.» (dictamen 52)
- «Esa preferencia se guarda en el almacenamiento local, sin caducidad.»
- «Esa preferencia se conserva mientras dura la sesión del navegador.»
- «Esa preferencia se guarda en una cookie que caduca en un año o antes.»
- «Esa preferencia se guarda en una cookie que tarda más de un año en caducar.»

- (dictamen 12, 1.a, literal) «El titular del sitio web declara que esta tecnología tiene una finalidad técnica o necesaria. […]»
- (dictamen 12, 1.b con «preferencias») «Según la información publicada por el titular del sitio web, esta tecnología tiene una finalidad de preferencias. […]»
- (adaptado de 1.c, sin la categoría; PROVISIONAL) «El titular del sitio web clasifica como técnica o necesaria una tecnología cuya identificación coincide con una tecnología asociada en el catálogo de referencia de DesarrolloSeguro a una finalidad no exenta. Esta diferencia constituye una discrepancia […]»

Del dictamen 43 (literales recibidos de la central, sin cambios):

- «Solo se observó una preferencia de interfaz de la web. En las observaciones realizadas no se identificó un valor que identifique al usuario ni su envío a terceros.»
- «Durante las dos cargas independientes realizadas no se identificaron tecnologías sujetas a consentimiento. La web muestra un aviso informativo, sin opciones para elegir. Esta comprobación no resulta aplicable dentro del alcance del análisis realizado.»
- «Tecnología reconocida; no se ha podido determinar su exención con la información observada.»

Provisionales:

- «Se detectaron indicios de un aviso; no se localizaron opciones para elegir.» (aprobada como provisional), seguida de «No se han identificado tecnologías sujetas a consentimiento. Esta comprobación no resulta aplicable dentro del alcance del análisis realizado.»
- «Observamos una preferencia de la web; no se observó que identificara directamente al usuario ni que se enviara a terceros.» (dictamen 52) (preferencia junto a otras claves)
- «Se detectaron claves que atribuimos a reCAPTCHA, de Google, un servicio que, según la documentación del proveedor, se utiliza para prevenir abusos.» (dictamen 52)

Preguntas: ¿está reCAPTCHA exenta? ¿Vale seguir el enlace de privacidad como información sobre cookies si solo menciona «cookies»?


- Ronda 2 de mac/informe, textos provisionales: bloque «Lo más importante» y sus puntos (`web/src/public-audit-v2/copy/key-points-copy.ts`); valoraciones «Buena / Mejorable / Mala», su nota sobre los umbrales de web.dev y Lighthouse y frases de significado (`copy/performance-rating-copy.ts`); línea «Las fases «Tras aceptar» y «Tras retirar el consentimiento» no forman parte de esta versión del informe y no afectan a la nota.»; «Ninguna fase quedó a medias: todas se completaron.»
## Cabeceras que existen pero no protegen (2026-12-25, provisional)

- HSTS existente pero corto, desactivado o no válido. Título: «La cabecera HSTS existe pero no protege lo suficiente». Texto: «La respuesta del sitio por HTTPS incluye Strict-Transport-Security, pero su valor es corto, está desactivado o no es válido, así que no impide con fiabilidad que el navegador vuelva a conectar sin cifrar.»
- Referrer-Policy existente pero laxa. Título: «La política de referencia existe pero no limita lo suficiente». Texto: «La respuesta del sitio incluye Referrer-Policy, pero su valor no limita lo bastante la información de origen que el navegador envía a otros sitios.»
- CSP que existe pero no es aplicable (tras el literal aprobado): «Sí existe una cabecera Content-Security-Policy, pero solo define: ...» seguido, si solo hay frame-ancestors, de «solo limita desde qué páginas puede incrustarse este sitio en un marco (frame-ancestors); no restringe de dónde se cargan scripts ni otros recursos.»

- Encabezado de la lista de cookies de sesión con carencias bajo la nota de Seguridad: «Protecciones de cookies de sesión o autenticación» (dictamen 52).

## Aviso de consentimiento visible al entrar (medición; provisional)

Aparecen en el bloque «Qué pasó antes y después de elegir». Solo describen lo medido; no califican.

| Id | Cuándo | Literal |
|---|---|---|
| CN-1 | Aviso visible con opciones | Al entrar se veía un aviso con las opciones aceptar, rechazar y configurar. Apareció a los 1,2 segundos y se veía sin desplazarse. |
| CN-2 | Aviso visible sin opciones reconocibles | Al entrar se veía un aviso de cookies, sin opciones que pudiéramos reconocer. … |
| CN-3 | Aviso que exige desplazarse | … y hacía falta desplazarse para verlo. |
| CN-4 | No se vio aviso | No se observó ningún aviso durante los primeros N segundos de esta carga. (dictamen 52) |
| CN-5 | No determinado | No pudimos determinar si había un aviso al entrar. |
| CN-6 | No determinado por cargas discordantes | No pudimos determinar si había un aviso al entrar: las dos cargas no coincidieron. |
| CN-7 | Orden: cookies después / antes del aviso | Las cookies de seguimiento aparecieron después (antes) de que el aviso fuera visible. |
| CN-8 | Cookies de seguimiento y ningún aviso / sin cookies | Se instalaron cookies de seguimiento y no vimos ningún aviso. / No vimos cookies de seguimiento al entrar. |

## Nota única «Metodología V3» (NOTA1, 2026-12-25, provisional)

| Id | Cuándo | Literal |
|---|---|---|
| NOTA-1 | Informe nuevo con un indicio en un control de apoyo de Privacidad (bajo la nota) | Privacidad: indicio observado, no resta. |
| NOTA-2 | Tecnologías antes de elegir con el aviso ya visible (dictamen 44, B; literal del dictamen) | Hallazgo jurídico acreditado: tecnologías sujetas a consentimiento instaladas antes de una elección pese a existir un aviso visible. Se observaron tecnologías sujetas a consentimiento antes de que se realizara una elección, aunque el aviso de consentimiento ya era visible. La presencia del aviso no acredita por sí sola que se hubiera obtenido consentimiento válido antes de la instalación. Este resultado se refiere al comportamiento observado y no determina por sí solo la existencia de una infracción administrativa. |
| NOTA-3 | Tecnologías antes de mostrarse el aviso, en las dos cargas (dictamen 45; literal) | Instalación antes de mostrar el aviso de consentimiento. Se observaron tecnologías sujetas a consentimiento antes de que se mostrara el aviso de consentimiento y antes de que se realizara una elección. El resultado describe el comportamiento observado y no determina por sí solo la existencia de una infracción administrativa. |
| NOTA-4 | Orden distinto entre cargas (dictamen 45; literal) | El orden de aparición del aviso y de las tecnologías varió entre las cargas. En una de las cargas se observaron tecnologías sujetas a consentimiento antes de mostrarse el aviso, pero el orden observado no fue concordante entre las cargas realizadas. No se aplica la penalización. |
| L4-1 | Sin rechazo equivalente en la primera capa (dictamen 47; literal) | Hallazgo jurídico acreditado: ausencia de opción equivalente de rechazo en la primera capa. |
| L4-2 | Sustituto elegido en dos cargas y sigue el rastreo (dictamen 48; literal aprobado) | El aviso ofrecía aceptar todas las cookies y, en lugar de «Rechazar», la opción «{botón}», sin explicar claramente qué finalidades excluía. Después de seleccionarla en dos cargas independientes, se siguieron observando tecnologías de seguimiento o publicidad. Este resultado describe el comportamiento observado y no determina por sí solo la existencia de una infracción administrativa. |
| L4-3 | Sustituto sin probar, solo con «No evaluada» (dictamen 48; literal aprobado) | El aviso ofrecía «{botón}» en lugar de «Rechazar». En este análisis no se ha comprobado si esa opción detiene el seguimiento y la publicidad. |

## Botón sustituto de «Rechazar» (REJ2, 2026-12-25; literales de la central, dictámenes 44 a 47)

| Id | Cuándo | Literal |
|---|---|---|
| REJ2-1 | Botón sustituto seleccionado y tecnologías observadas después; «…» es el rótulo real del botón | El aviso no ofrecía una opción denominada «Rechazar». Después de seleccionar «Solo cookies técnicas», se observaron tecnologías de seguimiento o publicidad que continuaron instalándose o transmitiéndose. Este resultado describe el comportamiento observado y no determina por sí solo la existencia de una infracción administrativa. |
| REJ2-2 | Se añade a REJ2-1 cuando el botón es de «solo funcionales» | No se ha podido determinar qué categorías quedaban excluidas por la opción seleccionada. |
| REJ2-3 | Criterio interno por confirmar (central, 2026-12-25): no es un texto publicado | «Solo/Únicamente … necesarias/esenciales/imprescindibles» (y sus traducciones) se trata como un rechazo válido: cumple el control de rechazo equivalente y, si se pulsa, cuenta como rechazo. Si el aviso dice que esas cookies incluyen analítica u opcionales, el resultado es «No concluyente». |


## Oferta del primer paso del aviso (hecho observado; provisional)

Aparecen junto a las frases CN-1 a CN-8. Solo describen lo visto en el primer paso; no califican, no restan ni topan. No dicen si es legal o está permitido: eso no lo decide DesarrolloSeguro.

| Id | Cuándo | Literal |
|---|---|---|
| OF-1 | Se leyeron botones del primer paso | Los botones del primer paso decían: «Pagar y rechazar», «Aceptar todas», «Configurar». |
| OF-2 | El aviso declara un número de socios | El aviso declaraba 889 socios. |
| OF-3 | El primer paso ofrece pagar y no rechazar | El aviso mostraba una alternativa de pago para rechazar en el primer paso. (dictamen 52) |
| OF-4 | Solo si se vio que Configurar permite rechazar por finalidad | Se puede rechazar finalidad por finalidad dentro de Configurar. |

## Imagen recortada de la primera capa (VISUAL, 2026-12-25)

El primer párrafo añadido a la política de privacidad es el literal del dictamen 45. El siguiente es redacción propia.

| Id | Cuándo | Literal |
|---|---|---|
| VIS-1 | Política de privacidad, tras el literal del dictamen 45 | La base jurídica de esta conservación es el interés legítimo, conforme al artículo 6.1.f del RGPD, en poder acreditar y defender los resultados publicados. Puedes oponerte a ella escribiendo a contacto@desarrolloseguro.org. |

## Nota única «Metodología V3» (NOTA1, 2026-12-25, provisional)

| Id | Cuándo | Literal |
|---|---|---|
| NOTA-1 | Informe nuevo con un indicio en un control de apoyo de Privacidad (bajo la nota) | Privacidad: indicio observado, no resta. |

## Plazo de conservación de las copias de la base de datos (OPS2)

Texto técnico, no visible para el usuario final: plazo de conservación de los volcados cifrados de la base de datos de
DesarrolloSeguro, que contienen datos personales. Fijado de forma provisional en 30 días (`OPS_BACKUP_RETENTION_DAYS` en
`scripts/ops/lib-ops.sh`). Lo aplica `scripts/ops/db-backup-purge.sh`, que `ds-backup-run.sh` ejecuta tras cada copia diaria.

Duda para el abogado:

- ¿Es 30 días el plazo adecuado para estas copias, o debe fijarlo otro?
- Decisión confirmada por el desarrollador: la purga conserva siempre la última copia verificada, aunque supere el plazo,
  para no quedarse sin copia verificada. Queda registrada aquí para que el abogado la revise.

Estado: plazo provisional de 30 días pendiente de aprobación jurídica; la excepción de la última copia verificada está
confirmada por el desarrollador.

## Lote 11: «Lo más importante» con partes sin evaluar (PROVISIONAL)

- `copy/key-points-copy.ts`, `nothing.pending`: «No hemos acreditado ningún problema en lo que se pudo comprobar, pero hay partes sin evaluar, así que este resultado está incompleto. Mira «Notas por partes» más abajo.» Se muestra con observación completa y nota provisional, no evaluable o con una dimensión ponderada (privacidad, legal, rendimiento, seguridad) sin evaluar. Transparencia y accesibilidad (peso cero) no la activan. Pendiente de revisión del abogado; el literal de «Sin hallazgos acreditados» es el del dictamen 43 §12.

## «Lo más importante» según lo observado sobre el aviso (provisional)

| ID | Caso | Texto |
|---|---|---|
| SA-1 | Sin aviso en ninguna carga | Qué pasa: «Al entrar, la web ya guardaba en tu navegador herramientas de seguimiento (analítica o publicidad) y no mostraba ningún aviso para elegir.» Qué hacer: «No cargar nada de seguimiento hasta tener el consentimiento, y pedirlo con un aviso que permita aceptar y rechazar.» |
| SA-2 | Sin saber si había aviso (o informe sin medición del aviso) | Qué pasa: «Al entrar, antes de que hicieras ninguna elección, la web ya guardaba en tu navegador herramientas de seguimiento (analítica o publicidad).» Qué hacer: «No cargar nada de seguimiento hasta tener el consentimiento de la persona que visita la web.» |
| SA-3 | Con aviso visible | El texto anterior (menciona el aviso). |
| SA-4 | «Condiciones de medición» sin aviso visible | La frase aprobada sin su última oración: «Observación pasiva en un navegador de perfil limpio, sin historial ni cookies previas.» |
| SA-5 | Tras rechazar | Título «Las cookies de seguimiento siguen después de rechazar». Qué pasa: «Tras pulsar «Rechazar», las cookies de seguimiento seguían en tu navegador.» (lo observado: cookies presentes; no se afirma nueva transmisión) |

**Resuelto por el dictamen 52** (sustituye SA-1, SA-2 y SA-5 por sus literales; en SA-5 se dice «tecnologías» si no todo lo observado son cookies). El hallazgo y la puntuación no cambian.

## Transparencia: política de privacidad no localizada (TR-A1, 2026-12-25)

| Id | Dónde | Texto | Estado |
| --- | --- | --- | --- |
| TRA1-1 | `web/src/public-audit-v2/copy/transparency-copy.ts`, título de la señal | Política de privacidad no localizada | Provisional. |
| TRA1-2 | Ídem, sin ningún enlace legal ni de cookies en la portada | No hemos encontrado en la portada un enlace a la política de privacidad. | Provisional (texto de la central). |
| TRA1-3 | Ídem, con textos legales leídos sin apartado de privacidad | Los textos legales enlazados en la portada no incluyen un apartado de privacidad que hayamos podido reconocer. | Provisional (texto de la central). |
## nodo/AUTO1 (2026-12-25): coherencia entre bloques, sin texto nuevo

| Ref. | Dónde | Texto | Duda |
| --- | --- | --- | --- |
| AUTO1-1 | Veredicto | «4 de 4 comprobaciones resueltas.» (dictamen 16, D1; sin cambios) | Cuenta solo las partes que puntúan: Accesibilidad y Transparencia quedan fuera y el texto no lo dice. ¿Qué redacción procede? |
| AUTO1-2 | Aviso visible sin opciones reconocidas, etapa «no aplica» sin nota de aviso | Ahora: «Se detectaron indicios de un aviso; no se localizaron opciones para elegir.» y las dos frases comunes, en lugar de A1. | El aviso se ha visto: ¿vale «indicios» o procede el literal del dictamen 43 §14 (aviso informativo) aunque el motor no lo haya clasificado como informativo? |

## nodo/AUTO1, segunda tanda (2026-12-25): incoherencias entre webs que piden redacción. No se ha cambiado nada

Vistas en informes públicos de producción. No se propone literal.

| Id | Texto actual | Dónde está | Problema que hay que resolver |
|---|---|---|---|
| AUTO1-3 (H3) | «Esta dimensión valora el envío de identificadores a terceros y las peticiones de seguimiento observadas.» (dictamen 43 §4) | `web/src/public-audit-v2/copy/dimension-summary-copy.ts` | Antes de elegir solo puntúa el identificador (P1), no las peticiones: cubbe.es tiene Privacidad 100 con peticiones de seguimiento previas. |
| AUTO1-4 (H4) | L2 dice «con una finalidad de seguimiento no exenta» y la misma tarjeta, «El informe no evalúa la finalidad de la cookie ni las exenciones del artículo 22.2 de la LSSI». | `core/src/public-audit-published-copy-v1.ts` (descripciones L2 frente al aviso común) | La tarjeta se contradice. |
| AUTO1-5 (H5) | «Privacidad» 100 con un identificador enviado antes de elegir a `www.google.de`, no reconocido por el catálogo. | catálogo `worker/src/privacy-tracker-curated-v1.ts` y texto de AUTO1-3 | El lector ve «envío de identificadores a terceros» y un 100. Ampliar el catálogo cambiaría notas. |
| AUTO1-6 (M3) | «determinadas tecnologías se instalaron o transmitieron antes de la elección y continuaron instalándose o transmitiéndose…» | `web/src/public-audit-v2/copy/report-notes-copy.ts` | Se muestra igual cuando solo se midió almacenamiento y ninguna transmisión. |
| AUTO1-7 (M4) | «Se detectaron claves que atribuimos a reCAPTCHA…» frente a «no figuran en nuestro catálogo… sin atribuirles finalidad». | `web/src/public-audit-v2/copy/consent-stage-copy.ts` y `report/blocks/browser-state-unrecognized.tsx` | El aviso usa el catálogo técnico del worker y la tabla el de rastreadores: el mismo informe atribuye y no atribuye las mismas claves. |
| AUTO1-8 (M6) | Veredicto «no determina por sí solo la existencia de una infracción administrativa» encima de «Hallazgo jurídico acreditado» (AEPD, «Grave»). | veredicto y tarjetas de hallazgos | Conciliar ambos (norma 19 de `AGENTS.md`). |
| AUTO1-9 | Cuando se conoce el número de socios pero no la lista, no se muestra ninguna frase sobre la lista (antes: «No hemos podido leer la declaración de socios de este sitio.»). | `web/src/public-audit-v2/report/blocks/transparency-presenter.ts` | Valorar si conviene una frase aprobada que diga que la lista no se pudo leer. |

| TRA1-2 | Ídem, sin ningún enlace legal ni de cookies en la portada | No hemos encontrado en la portada un enlace a una política de privacidad durante la observación. | Literal del dictamen 52. |
| TRA1-3 | Ídem, con textos legales leídos sin apartado de privacidad | Los textos legales enlazados desde la portada no incluyen un apartado de privacidad que hayamos podido reconocer durante el análisis. | Literal del dictamen 52. |

## Accesibilidad: causa «un aviso cubría la página»

Texto provisional que ve el lector en una comprobación de accesibilidad «No evaluada» cuando un aviso o ventana modal
limitó la lectura: «No se pudo evaluar porque un aviso o ventana emergente cubría la página y limitó la lectura de sus
elementos.» Solo describe lo observado; no afecta a la nota (accesibilidad pesa cero). Pendiente de aprobación jurídica.

## Por qué una parte consta «No evaluada» y detalle técnico en llano (provisional)

| ID | Dónde | Texto |
|---|---|---|
| DM-1 | Resumen «Notas por partes», parte «No evaluada» | «<Parte>: No se pudo comprobar <qué comprobación>.» (una por comprobación sin hacer) |
| DM-2 | Igual, cuando rechazar exige pagar | «<Parte>: Para rechazar en el primer paso hay que pagar, y no compramos nada para comprobarlo: no se pudo comprobar <qué comprobación>.» No afirma que el pago sea lícito ni ilícito. |
| NI-1 | «Entrada», aviso sin botones y sin cookies no exentas | «Al entrar se veía un aviso informativo sobre cookies, sin botones para elegir. <cuándo>» |
| TD-1 | Detalle técnico de conexión y de la etapa de consentimiento | Se muestra el nombre de la comprobación y «medido» o «no se pudo medir»; sin códigos internos ni inglés. |

## Lote 12: pago y socios en «Lo más importante» (provisional)

| ID | Dónde | Texto |
|---|---|---|
| RP-1 | Fase «Tras rechazar» y «Qué pudimos comprobar y qué no», cuando el primer paso ofrece pagar y no rechazar | «En el primer paso, rechazar exige pagar, y no compramos nada para comprobarlo: por eso no se probó el rechazo.» |
| LP-1 | «Lo más importante», encabezado de las notas | «Sobre transparencia (información, no cambia la nota)» |
| LP-2 | Título de la nota de socios | «Muchos socios declarados» |
| LP-4 | Título de la nota de pago | «Rechazar en el primer paso es de pago» |
| LP-3 | Nombre del control L4 en «No se pudo comprobar» | «la forma de rechazar en el primer paso» |

El texto de cada nota son los literales del dictamen 43 §3 (pago, sin la frase sobre «Configurar») y §8 (socios).

## Dictamen 52: lo no aplicado (2026-12-25, por confirmar)

- **«Partes»** («Cada parte se calcula por separado. Una parte «No evaluada» … se muestra como provisional cuando falta una parte que corresponde al sitio.»): no aplicado. Accesibilidad y Transparencia pesan 0 y, «No evaluadas», no vuelven provisional la nota (`core/src/public-audit-single-score-v1.ts`). Propuesta: «…cuando falta una parte que puntúa».
- **Cabeceras HSTS y Referrer-Policy** («…no alcanza el criterio aplicado en este análisis»): no aplicados. La anotación «(criterio público)» no se cumple: no se localizó el criterio publicado en la metodología ni en el informe. Se mantienen los textos anteriores.
- **Título «La web no es accesible desde internet»**: se mantiene; afirma más que el literal del dictamen que va debajo y el dictamen no da un título (repetir el literal lo duplicaría).

## Dirección medida en «Seguridad de la conexión» (2026-12-26)

| Id | Dónde | Texto | Estado |
| --- | --- | --- | --- |
| DIR-1 | `web/src/public-audit-v2/copy/connection-security-copy.ts`, bajo las cuatro comprobaciones | «Dirección medida (DNS y certificado): {dirección}.» / «Direcciones medidas (DNS y certificado): {dirección} y {dirección}.» | Provisional. |
| DIR-2 | Ídem, cuando no coinciden las de DNS y certificado | «Dirección medida (DNS): {dirección}.» / «Dirección medida (certificado): {dirección}.» (y sus plurales) | Provisional. |
| DIR-3 | Ídem, cuando no se pudo conectar con un nombre examinado | «No se pudo comprobar el DNS en {dirección}.» / «No se pudo comprobar el certificado en {dirección}.» | Provisional. |

## Dictamen 53: literales aplicados (2026-12-25)

Sustituyen a DM-2, RP-1, LP-2, LP-3 y LP-4 por los literales de los puntos 12 y 20 de `legal-dictamen-53-2026-12-25.md`; y a los textos de las cabeceras presentes que no bastan (punto 15), al título de DNS (16), a la frase de «Notas por partes» (17) y a la cobertura de la nota global (18).

Sin literal del abogado, redacción propia pendiente de confirmar: la introducción y la tabla de `metodologia.html#valores-aceptados-de-cabeceras`, y el cierre «No se pudo comprobar <qué>» que sigue al literal del punto 12 en «Notas por partes».

## Retención: diferencias entre lo publicado y lo que hace el sistema (RET1, 2026-12-25)

No se ha cambiado ningún literal publicado.

- **Custodia de evidencias.** Un informe citado por el registro de custodia o por sus eventos se conserva sin plazo. La política de privacidad no lo dice: afirma que los informes se eliminan tras superar 90 días. Pregunta: ¿qué plazo debe tener esa conservación y cómo se informa de ella?
- **Copias de la base de datos.** Las copias cifradas se conservan 30 días y la política de privacidad no las menciona. Pregunta: ¿debe mencionarlas, junto con su plazo?
- **Enlace «privado» o «público».** Las condiciones de uso (`desarrollo-seguro/condiciones-de-uso.html`) dicen «un enlace privado»; la política de privacidad (`desarrollo-seguro/politica-de-privacidad.html`) dice «el enlace público» y que los informes son públicos. Pregunta: ¿cuál es el literal correcto?

## Microsoft Clarity antes de elegir (dictámenes 49 y 52, control P5)

- Literal del intento (dictamen 52): «Antes de cualquier interacción, la página generó una petición dirigida a Microsoft Clarity que contenía {datos}. El análisis bloqueó la comunicación antes de su entrega. Este resultado acredita un intento de transmisión, pero no confirma la recepción efectiva por el tercero en esta observación.»
- Redacción propia, por revisar, cuando el cuerpo del envío no se pudo leer: `{datos}` = «datos que el análisis no pudo determinar».
- El literal de reserva del dictamen 49 («se observó una comunicación») queda solo para peticiones completadas.
- **Falta documentar la ponderación** del interés legítimo para conservar los registros técnicos de las comunicaciones (dictamen 52).
- El nombre «Metodología V4».

## Comunicaciones anteriores a la elección (controles P6 y P7; provisional, 2026-12-25)

Literales del abogado: intento bloqueado (dictamen 52) y envío completado y hecho no concluyente (dictamen 51). El texto
de reCAPTCHA es el de la corrección del usuario. Todos viven en
`web/src/public-audit-v2/copy/before-choice-connections-copy.ts`.

| Id | Dónde | Texto | Estado |
| --- | --- | --- | --- |
| CONN-1 | Envío fallido o sin respuesta | «…la página intentó enviar a {tercero} {datos}.» | Provisional. |
| CONN-2 | Medición propia | «…la página envió / intentó enviar al propio sitio un identificador de medición.» | Provisional. |
| CONN-3 | Identificador guardado (P7) | «…quedó guardado en el navegador un identificador persistente de {proveedor} con finalidad de {analítica o publicidad}.» | Provisional. |
| CONN-4 | reCAPTCHA con algo que proteger o vista sin leer entera | Ver `RECAPTCHA_PROTECTED` y `RECAPTCHA_UNKNOWN`. | Provisional. |
| CONN-5 | Hechos observados plegados | Ver `OBSERVED` y siguientes. | Provisional. |
| CONN-6 | Preceptos | «Preceptos potencialmente aplicables: artículo 22.2 de la LSSI y artículo 6 del RGPD. Autoridad: AEPD.» | Fórmula del dictamen 52; artículos a confirmar. |

### Comunicaciones anteriores a la elección (2026-12-26)

- Dictamen 53, punto 5 (reCAPTCHA que resta): se dice solo lo observado: «Antes de cualquier interacción, se cargó
  reCAPTCHA y se observó una cookie persistente. En la vista analizada no había ningún formulario ni campo de entrada
  que requiriera esa protección.» (sin «y se observó una cookie persistente» cuando no la hubo).
- reCAPTCHA sin resta: «Antes de cualquier interacción, se cargó reCAPTCHA. El análisis no pudo determinar si la vista
  tenía un formulario que requiriera esa protección.» y «… No se observó que guardara ni enviara un identificador.»
- «comunicación de reCAPTCHA con un identificador; se valora en la regla de reCAPTCHA.»
- Variante sin datos de navegación del envío completado y del hecho no concluyente: igual que su literal, sin «y datos de
  navegación o del dispositivo».
- Dictamen 53, punto 8 («Preceptos potencialmente aplicables»): no aplicado, choca con la norma 19.

## Pendientes de la integración V4 (2026-12-26; sin cambios en los textos)

| Id | Dónde | Texto | Estado |
| --- | --- | --- | --- |
| CONN-7 | `web/src/public-audit-v2/copy/before-choice-connections-copy.ts`, hecho observado `antifraud_service` | «comunicación de reCAPTCHA con un identificador; se valora en la regla de reCAPTCHA.» | Literal nuevo, provisional. |

## Comunicaciones anteriores a la elección, segunda revisión (2026-12-26, provisionales)

Constantes en `before-choice-connections-copy.ts`: `RECAPTCHA_NOT_CONFIRMED`; `OBSERVED.purpose_undetermined_identified` (y sin datos: el literal del tercero sin las palabras «no identificado por nuestro catálogo»); `OBSERVED.unvarying_identifier`.

## «Pagar o aceptar»: Privacidad con nota (V4, 2026-12-26; uso provisional de un literal aprobado)

| Id | Dónde | Texto | Estado |
| --- | --- | --- | --- |
| PAGO-1 | Bajo «Notas por partes», cuando Privacidad tiene nota y P2 a P4 no se probaron porque rechazar exigía pagar | «Privacidad: En el primer paso, el aviso mostraba una alternativa de pago para rechazar. No se realizó ningún pago y no se pudo comprobar el comportamiento posterior.» | Literal del dictamen 53, punto 12; su colocación junto a una nota es provisional. La cifra solo recoge lo observado antes de elegir. |

## Identificador enviado después de rechazar, en llano (V4, 2026-12-26; provisionales)

| Id | Dónde | Texto | Estado |
| --- | --- | --- | --- |
| GA-1 | `web/src/public-audit-v2/copy/key-points-copy.ts`, hallazgo `tracking_identifier_after_reject` | «Se sigue enviando un identificador después de rechazar» / «La web intenta seguir enviando un identificador después de rechazar» (bloqueado) | Provisional. |
| GA-2 | Ídem, petición completada | «Después de seleccionar «Rechazar», se acreditó la transmisión a {proveedor o «un proveedor de seguimiento»} de un identificador ya guardado en el navegador.» | Provisional. |
| GA-3 | Ídem, envío bloqueado | «Después de seleccionar «Rechazar», la página intentó transmitir a {proveedor} un identificador ya guardado en el navegador. El análisis bloqueó el envío antes de su entrega.» | Provisional. |

## Intento bloqueado tras rechazar: texto publicado (V4, 2026-12-26; provisionales)

| Id | Dónde | Texto |
| --- | --- | --- |
| INT-1 | `core/src/public-audit-published-copy-v1.ts`, `tracking_identifier_after_reject` bloqueado | «… se acreditó el acceso a información del equipo terminal y que la web intentó transmitir un identificador a un proveedor … El análisis bloqueó el envío antes de su entrega.» |
| INT-2 | Ídem, `tracking_identifier_request_after_reject` bloqueado | «…, la web intentó transmitir a proveedores … peticiones con parámetros …; el análisis bloqueó los envíos antes de su entrega. …» |
| INT-3 | Conducta del hallazgo jurídico | «Acceso a información del equipo terminal e intento de transmisión de un identificador de seguimiento tras rechazar el consentimiento» |
| INT-4 | Tipo de evidencia | «Identificador que la web intentó transmitir a un proveedor (envío bloqueado)» |
| PAGO-2 | «Pagar o aceptar» sin nada que restar | «Privacidad: Sin nota. En el primer paso, el aviso mostraba una alternativa de pago para rechazar. No se realizó ningún pago y no se pudo probar el rechazo.» |

- GA-1 a GA-3 se pintan en la tarjeta jurídica del hallazgo, antes del detalle INT-1 (decisión de la central, 2026-12-26). El consejo «Revisar que el rechazo detenga esos envíos.» ya no se publica (R12, decisión del usuario).
- **Por confirmar:** el hallazgo jurídico con solo intento conserva título («acceso a identificadores»), cita y bloque de consecuencias del completado.

- **Por confirmar (intentos bloqueados tras rechazar):** `tracking_identifier_request_after_reject` («se observaron peticiones … que incluían parámetros…») y `tracking_request_attempt_after_reject` pueden apoyarse solo en intentos que el análisis bloqueó. El literal del dictamen 52 para el intento dice «Antes de cualquier interacción…»; no hay variante para después de rechazar y no se ha inventado.

## Envío antes de elegir: sin cookies e identificador no persistente (V4, 2026-12-26; provisional)

| Id | Dónde | Texto | Estado |
| --- | --- | --- | --- |
| P6-1 | Bloque «Comunicaciones anteriores a tu elección», tras el intento o envío del mismo destinatario | «{proveedor}: en las dos cargas analizadas, el envío se {intentó\|hizo} sin cookies del proveedor y con un identificador no persistente (distinto en cada carga y no encontrado guardado en el navegador).» Cada parte aparece solo si se comprobó. | Provisional. La resta de P6 se mantiene (decisión del usuario). |

## nodo/AUTO1: cabeceras que existen pero no protegen (H2, 2026-12-26). Textos PROVISIONALES

En «Lo más importante» (`web/src/public-audit-v2/copy/key-points-copy.ts`):

- «Una protección de seguridad de la web no es suficiente» / «N protecciones de seguridad de la web no son suficientes».
- «Quien administre el servidor revisa esas líneas en su configuración (nginx, Apache o el panel del hosting). No hace falta rehacer la web.»
- «Hay N protecciones de seguridad que revisar en la web».
- «Quien administre el servidor añade las que faltan y corrige las que no bastan en su configuración (nginx, Apache o el panel del hosting). No hace falta rehacer la web.»

## Alcance junto a la nota (2026-12-26, provisional)

| ID | Dónde | Texto |
|---|---|---|
| SP-1 | Veredicto del informe, bajo el título de la nota (informes nuevos y antiguos, con y sin cifra; no sale si la portada no se observó) | «Solo se ha analizado la página de inicio.» |

Por confirmar: el análisis abre además el documento enlazado de la política de privacidad y, si está activada, una única página de política de cookies para leerla. Pregunta: ¿la frase debe mencionarlo? También sale en informes sin nota porque no se pudo observar la portada: ¿conviene otra frase ahí?

- **Enlace «privado» o «público» (resuelto de forma provisional, 2026-12-26).** El usuario ha decidido que el enlace de un informe es público. Las condiciones de uso dicen «un enlace no indexado» (literal del dictamen 53 §11) y añaden, sin aprobación del abogado: «El informe es público: cualquier persona que tenga el enlace puede consultarlo y aparece en el historial de informes de su dominio.» El historial muestra los doce informes más recientes del dominio y ninguno de un dominio excluido. Preguntas: ¿se aprueba la frase?; ¿debe mencionar esos límites?; ¿debe la política de privacidad mencionar también el historial? La versión publicada de las condiciones pasa del 25 al 26 de diciembre de 2026 por decisión del usuario.

## Informes reales (INFORME6, 2026-12-26)

Provisionales, sin comprobar.

| Id | Cuándo | Literal |
|---|---|---|
| INF6-1 | Tope 50 cuando tras rechazar solo consta presencia (adapta el dictamen 44, 2) | La evaluación global está limitada a un máximo de 50 sobre 100 por un hallazgo jurídico acreditado: después de seleccionar «Rechazar», se observaron tecnologías de seguimiento que seguían presentes en el navegador. El límite se refiere al resultado de esta evaluación y no constituye una resolución sancionadora. |
| INF6-2 | Dos hechos cuando tras rechazar solo consta presencia (adapta el dictamen 44, 1) | Se han observado dos hechos diferenciados: determinadas tecnologías se instalaron o transmitieron antes de la elección y seguían presentes en el navegador después de seleccionar «Rechazar». La metodología evalúa ambos hechos por separado. |
| INF6-3 | Fuentes, «Revisión» y «Licencia» (`web/src/public-audit-v2/copy/sources-copy.ts`) | DOUE L 119, 4 de mayo de 2016 · Texto consolidado; consolidación de carácter informativo · Texto consolidado; última actualización publicada el 23 de enero de 2025; consolidación de carácter informativo · Guía actualizada en mayo de 2024 · El editor no la indica |

- INF6-4: en los literales de los dictámenes 39, 44 y 52 que dicen «Rechazar», el informe escribe entre las comillas el
  texto del botón que se pulsó (por ejemplo «Rechazar no esenciales»). ¿Se aprueba esa sustitución?

## Informe V2: tarjetas que no puntúan en «Notas por partes» (NOPUNTUA, 2026-12-26)

| Id | Dónde se ve | Literal provisional | Estado |
|---|---|---|---|
| NP-1 | Estado de las filas «Accesibilidad» y «Transparencia» cuando el informe las midió | «No puntúa en esta versión» | Provisional; sustituye a «Medida» (ACC-1) y, en estas dos filas, a «No evaluada». |
| NP-2 | Accesibilidad, con incidencias confirmadas | «Incidencias en {K} de {N} comprobaciones» (singular: «Incidencia en la única comprobación hecha») | Provisional. |
| NP-3 | Accesibilidad, sin incidencias publicadas | «Sin incidencias publicadas en {N} comprobaciones» (singular: «… en 1 comprobación») | Provisional. |
| NP-4 | Accesibilidad, debajo de NP-2 o NP-3 si quedó algo sin evaluar | «Alguna comprobación quedó sin hacer» | Provisional. |
| NP-5 | Accesibilidad, ninguna comprobación evaluada | «No se pudo comprobar» | Provisional. |
| NP-6 | Fila sin nada que comprobar | «No aplica» | Reutiliza DS-3. |
| NP-7 | Transparencia con nota en su apartado | «Detalle en su apartado» | Provisional. |
| NP-8 | Transparencia sin nota por falta de medición | «No se pudo comprobar lo suficiente» | Provisional. |

- NP-7 con la sección «Incompleto» (alguna señal sin medir) va seguido del literal de NP-4.

## Rediseño del informe (2026-12-26, provisional, sin publicar)

Textos RS-1 a RS-15 en [`public-audit-v2-report-redesign.md`](public-audit-v2-report-redesign.md) §6, y preguntas jurídicas P1, P2, P4, P7, P8 y P12 en su §8. Ninguno está publicado: cada uno se copia aquí al implementar su unidad.

| Id | Dónde | Literal | Estado |
|---|---|---|---|
| RS-1 | Encima del dominio, si se observó la portada; sustituye a SP-1 | «Analizamos solo la portada de esta web, el {fecha} a las {hora} UTC.» | Publicable tras revisión (RD-1). |
| RS-2 | Bajo la nota, cuando una parte falta solo porque no se pudo probar el rechazo (sin alternativa de pago como motivo) | «Falta la parte de {Parte}: no pudimos comprobar qué ocurre después de rechazar.» | Publicable tras revisión (RD-1). |
| RD-3a | Encabezado del bloque de hallazgos jurídicos, con un solo hallazgo | «1 hallazgo jurídico acreditado» (el plural «N hallazgos jurídicos acreditados» ya estaba en el recuento) | Publicable tras revisión (RD-3). |
| RS-3 | Encabezado del bloque de hechos del resumen; sustituye a «Lo más importante» | «Lo que debes saber» | Publicable tras revisión (RD-2). |
| RS-5 | Peticiones a terceros antes de elegir (variante «intentó hacer» si alguna no se completó; «1 petición») | «Antes de elegir, el navegador de prueba hizo {n} peticiones a terceros.» | Publicable tras revisión (RD-2). |
| RS-6 | Proveedores de catálogo de esas peticiones (la segunda frase solo si quedan otras) | «Identificamos el proveedor de {k}: {nombres} ({categorías}). Del resto no indicamos proveedor ni finalidad.» | Publicable tras revisión (RD-2). |
| RS-7 | Contenido principal en móvil, solo con valoración «Mala» (pregunta P8) | «En un móvil de prueba, lo principal de la página tardó {x} segundos en verse.» | Publicable tras revisión (RD-2). |
| RS-8 | «Notas por partes», encabezado del grupo de filas que no mueven la nota | «Aún no puntúan: no cambian la nota» | Publicable tras revisión (RD-4). |
| RS-9 | Encabezado del consejo a quien visita | «Qué puedes hacer» | Publicable tras revisión (RD-7). |
| RS-10 | Aviso con aceptar, pagar y «Configurar», sin hallazgo acreditado | «Además de aceptar o pagar, el aviso tenía la opción «Configurar». No comprobamos qué ocurre al usarla.» | Publicable tras revisión (RD-7). |
| RS-16 | Plegable del listado de datos declarados | «Ver todo ({n})» | Publicable tras revisión (RD-15). |
| RS-17 | Encabezado del listado de datos declarados (rótulo «Transparencia»). Confirmar «si aceptas» y «puede recoger» | «Si aceptas, esta web declara que puede recoger:» | Sin publicar: el dato está apagado (RD-15). |
| RS-18 | Alguna fuente sin leer por tiempo o error | «Puede faltar algo: no pudimos leer parte de lo que declara esta web.» | Sin publicar (RD-15). |
| RS-19 | Nombres de cada dato declarado | «Datos personales (sin detallar cuáles)», «Tu dirección IP», «Identificadores guardados en cookies», «Identificadores únicos», «Un código que identifica tu dispositivo», «Características de tu dispositivo», «Tu ubicación precisa», «Tu ubicación», «Tu navegación por la web (lo que visitas)», «Datos de tu perfil de usuario», «Tu correo electrónico», «Tu teléfono», «Tu nombre y apellidos», «Tus datos de registro», «Lo que haces en la página», «Los dispositivos que usas» | Sin publicar (RD-15). |
| RS-11 | Lista de vistas del resumen y título de cada vista (hasta ahora, solo estos) | «Ver con detalle», «Cookies y aviso» | Publicable tras revisión (RD-5). |
| RS-12 | Pasos del recorrido en «Cookies y aviso» (el tercero usa la etiqueta vigente «Tras rechazar») | «Al entrar, sin tocar nada», «A los {s} segundos apareció el aviso» | Publicable tras revisión (RD-5). |
| RS-20 | «Con quién se conecta»: título de vista, total, grupos y plegable | «Con quién se conecta», «El navegador se conectó con {n} dominios de terceros.», «Dominios por servicio reconocido», «Servicio no identificado en nuestro catálogo», «{n} dominios», «Dominio a dominio ({n})» | Publicable tras revisión (RD-6). |
| RS-21 | Frase de entrada de cada vista de tema | «Aquí ves, paso a paso, qué se guardó en un navegador limpio al entrar en esta web, qué encontramos sobre su aviso de cookies y qué observamos tras rechazar, cuando pudimos probarlo. Nunca publicamos los valores de las cookies.», «Aquí ves con qué dominios de terceros se conectó el navegador al visitar esta web y cuáles corresponden a un servicio que reconocemos. No sabemos qué hizo cada empresa con esas conexiones ni deducimos quién es por el nombre.» | Publicable tras revisión (RD-5, RD-6). |
| RS-15 | Hallazgo jurídico acreditado de seguimiento antes de elegir o tras rechazar; enlace a `https://sedeaepd.gob.es/` | «Puedes reclamar ante la Agencia Española de Protección de Datos (AEPD).» | Publicable tras revisión (RD-7, R13). |

Con RD-2 (R12) ya no se publican los «Qué hacer» dirigidos al titular ni las frases «Qué pasa» de hallazgos sin literal del dictamen 43 §12 (cabeceras, TLS, DNS, HTTP, SA-1 y SA-2, salvo las frases del dictamen 52 sobre HSTS, certificado no verificable y DNS, que siguen publicándose literales en «Seguridad de la conexión»): de esos hallazgos queda el título llano arriba y el detalle en «Otros hechos acreditados». Las filas anteriores de esta lista que los citan quedan sin uso.
