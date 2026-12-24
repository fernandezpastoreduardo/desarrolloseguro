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

## Transporte V2: criterio HSTS (hallazgo B, dictámenes n.º 22 §1.3 y n.º 23 B)

Resueltos por el dictamen n.º 23 (2026-12-23), decidido por el abogado, sustituye a la decisión previa del desarrollador: TR-B3 (literal de no observada para cabecera inválida, solo HTTP o ausente, y literal específico para `max-age=0`), TR-B4 (se evalúa solo la primera cabecera, RFC 6797 §8.1) y TR-B5 (`includeSubDomains` con valor o repetida hace no conforme la cabecera; `preload` sin valor se ignora). Ver `public-audit-v2-transport-findings.md`, sección B.

Resueltos por el dictamen n.º 24 (2026-12-24), decidido por el abogado, sustituye a la decisión previa del desarrollador: TR-B3 (literal de cabecera no conforme distinto del de ausente o solo HTTP, y literal de `max-age=0` redactado de nuevo) y **TR-B6** (`preload` con valor: la política sigue activa, `max-age` válido, con el literal «Se observó una política HSTS activa…», sin afirmar inclusión en lista preload; `preload` repetida hace la cabecera no conforme). Ver `legal-dictamen-24-tls-hsts-storage-logs-t7-t1.md` §2 y `public-audit-v2-transport-findings.md`, sección HSTS.

Resueltos por el dictamen n.º 25 (2026-12-24), decidido por el abogado, sustituye a la decisión previa del desarrollador (dictamen 24): espacios alrededor de `=` dentro de una directiva hacen la cabecera no conforme (ya no se toleran); literal de ausente «No se identificó una cabecera HSTS en las respuestas HTTPS examinadas.»; literal de solo HTTP «Se observó una cabecera HSTS únicamente en una respuesta HTTP. Las cabeceras HSTS recibidas por HTTP no establecen una política HSTS válida.»; nota de preload «Se observó una directiva preload, pero esta comprobación no acredita la inclusión del dominio en una lista preload.». Ver `legal-dictamen-25-logs-hsts-t7-t1.md` §2 (en la memoria del desarrollador) y `public-audit-v2-transport-findings.md`, sección «Dictamen 25 §2».

### Consultas pendientes HSTS

- **Pendiente de confirmar (dictamen 25 frente a 24):** para `preload` con valor, ¿el texto publicado es un literal único combinado («Se observó una política HSTS activa. La cabecera incluía una directiva preload con un formato no reconocido…») o dos frases (literal de activa «Se identificó una política HSTS activa…» más la nota de preload del dictamen 25)? Implementado: dos frases. Mientras no se confirme, no se publica el literal combinado.
- Queda abierta solo la presentación de las notas de preload y de método en el informe (HSTS-3), que no altera el criterio jurídico. Queda abierta solo la presentación de las notas de preload y de método en el informe (HSTS-3), que no altera el criterio jurídico.

## Informe V2: lista «Qué faltó para calcular la nota» (P-5, 2026-12-24)

Provisionales, texto llano; fuente `apps/desarrollo-seguro/web/src/public-audit-v2/copy/blocking-observation-copy.ts` y rótulos técnicos en `public-audit-report-copy.ts`.

- Título: «Qué faltó para calcular la nota». Control: «Consentimiento», «Cabeceras de seguridad». Plegable: «Ver el detalle técnico de cada causa». Respaldo: «No se pudo completar esta comprobación.»
- Consentimiento: «El navegador de la auditoría no pudo cargar la página porque la navegación fue bloqueada / se agotó el tiempo disponible / por un fallo de red / por otro fallo del navegador.»; legacy: «No se pudo completar la observación del consentimiento.»
- Cabeceras: «No se encontró el servidor al pedir las cabeceras.»; «No se pudo conectar con el servidor al pedir las cabeceras.»; «La petición de cabeceras no se completó por un fallo de la infraestructura de salida de la auditoría.»; «La petición segura (HTTPS) no obtuvo una respuesta utilizable.»; «La petición HTTP no obtuvo una respuesta utilizable.»; «La respuesta del servidor no tenía un formato que se pudiera leer.»; «La respuesta era más grande de lo que admite esta comprobación.»; «Había más redirecciones seguidas de las que esta comprobación sigue.»; «La página redirige a otro sitio / a otra ruta que esta comprobación no sigue.»; «El certificado no pasó la validación al pedir las cabeceras.»; «No se pudo establecer la conexión cifrada al pedir las cabeceras.»; «La conexión no llegó a completar la petición de cabeceras.»; «La respuesta no incluía todas las cabeceras que se miden.»; «Las cabeceras recibidas eran de una redirección y no se pueden atribuir a la página final.»; legacy: «No se pudieron obtener las cabeceras de la página.»
