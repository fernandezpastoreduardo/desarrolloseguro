# Dictamen #53 (2026-12-25): puntos decididos por el usuario

Cerrado; transmitido por la central el 2026-12-25. Se transcribe el texto recibido.

## Norma del usuario sobre prevalencia (2026-12-25)

1. Manda la evidencia observada.
2. Si hay duda, la opción del abogado más penalizadora para la nota.
3. Después, lo que diga el usuario.

Las respuestas del abogado se contrastan con lo que el motor observa: si la premisa no encaja con lo observado, manda la evidencia, sin afirmar nada no acreditado.

## Texto recibido

Norma: si el dictamen se contradice, vale lo más penalizador para la nota, siempre sobre hechos acreditados (dos cargas y evidencia). Literales entre «» exactos.

1. «El informe deja de ser el vigente cuando se publica una versión posterior, pero puede conservarse como histórico durante el plazo indicado en esta política. La evidencia técnica detallada se elimina a los 90 días. Después solo se conserva el resumen, la fecha, el resultado y la huella digital, salvo reclamación, investigación o deber legal.» Histórico claramente marcado, sin usarse para sello ni nota actual.
2. «Los informes y evidencias incluidos en un registro de custodia se conservan hasta el cierre de la reclamación, investigación o procedimiento y, como regla general, durante un máximo de cinco años desde ese cierre. La conservación se revisa periódicamente y se limita a lo necesario para la finalidad que la justificó.»
3. «Tras dejar de estar expuesto, conservamos durante un máximo de cinco años un resumen interno del informe, con su identificador, fecha, resultado, versión metodológica y huella digital. No incluye la evidencia técnica detallada.»
4. (PRIV1) Puede decir «Hay aspectos a mejorar» sin enumerarlos + «Resultado aportado por la empresa analizada. No constituye una verificación externa ni modifica la nota de este informe.» Un incumplimiento propio se muestra aparte.
5. reCAPTCHA (lo más penalizador): resta si carga pasiva + almacena o envía identificador + sin acción que proteger en la vista + 2 cargas. En la variante que resta NO usar «No se ha podido determinar si la cookie era estrictamente necesaria»; decir solo lo observado y añadir el literal a la lista del abogado.
6-7. Intento bloqueado resta. Clarity bloqueado: los dos literales del punto 6 de este dictamen, adaptando la última frase para no decir que no resta. (AVISO: el texto de esos dos literales NO se ha transmitido; no inventarlo: pedirlo.)
8. La decisión sobre «Preceptos potencialmente aplicables» NO se aplica (choca con la norma 19; anotarlo).
9. «Se observó una medición propia sin identificadores en la petición, sin almacenamiento en el navegador asociado a ella ni envío a terceros. El análisis no puede comprobar cómo trata el servidor esos datos.» Solo con esas 4 condiciones acreditadas.
11. «accesible mediante un enlace no indexado» en lugar de «privado»; política: «El informe puede consultarse mediante un enlace no indexado durante el plazo indicado. Las personas que dispongan del enlace podrán acceder a él.»
12. «En el primer paso, el aviso mostraba una alternativa de pago para rechazar. No se realizó ningún pago y no se pudo comprobar el comportamiento posterior.» Título «Alternativa de pago para rechazar en el primer paso» (sustituye «exige pagar»/«hay que pagar»).
13. Tercero sin respuesta = «No concluyente», nombrando el dominio (mac/tercero; rama posterior).
14. Encabezado «Datos que el sitio declara compartir al pulsar «Aceptar»»; descargo «Es una declaración del propio sitio. No hemos pulsado «Aceptar» ni comprobado que esos datos se compartan efectivamente.»
15. «La respuesta HTTPS incluye Strict-Transport-Security, pero su valor no alcanza el criterio publicado de este análisis.» y lo mismo para Referrer-Policy; publicar antes la tabla de valores aceptados.
16. Título «No se pudo confirmar la accesibilidad pública de la web».
17. «Cada parte se calcula por separado. Una parte «No evaluada» no se ha podido medir en este informe; la evaluación global se calcula solo con las partes disponibles y se muestra como provisional cuando falta una parte que puntúa.»
18. «{N} de {M} comprobaciones que puntúan resueltas.»
19. «El informe describió un hecho relacionado con criterios legales. La evidencia y el detalle metodológico ya no están disponibles en esta vista.»
20. «Número elevado de socios declarados»; «Cómo rechazar en el primer paso»; el aviso informativo indica momento o fase; «No se localizó un aviso…» mantiene la reserva de la observación.
21. «Las métricas técnicas internas de análisis que no forman parte de la evidencia publicada se eliminan, con carácter general, a los 30 días desde la última actividad del análisis. La evidencia de auditoría y los informes se conservan conforme a los plazos específicos indicados en esta política.»

Reglas: textos = no cambian nota (salvo 5-7). No prometer en la política un plazo que el código de la rama no cumpla: si no lo cumple, anotarlo y avisar a "main".

## Literales del punto 6 (Clarity bloqueado; SÍ resta por decisión del usuario)
- Con datos: «Antes de cualquier interacción con la web o con su aviso de consentimiento, la página intentó enviar a Microsoft Clarity {datos observados}. El análisis bloqueó el envío antes de que llegara al destinatario. Este hecho no acredita que Microsoft recibiera esos datos.»
- Sin contenido legible: «Antes de cualquier interacción, la página intentó enviar una petición a Microsoft Clarity. El análisis bloqueó el envío y no pudo determinar su contenido. Este hecho no acredita que Microsoft recibiera datos.»

## Punto 8: nota

La decisión sobre «Preceptos potencialmente aplicables» **no se aplica**: choca con la norma 19.

## Aplicado en `nodo/INT12b`

| Punto | Estado |
|---|---|
| 12 | Título y literal en la nota de «Lo más importante», «Entrada», limitación, «No evaluada» y Transparencia. |
| 14 | Encabezado y descargo. El apartado está apagado (`PUBLIC_AUDIT_V2_DECLARED_DATA_ENABLED`): solo se vería en un informe que ya trajera los datos. |
| 15 | Los dos literales y, en `desarrollo-seguro/metodologia.html`, la tabla de valores aceptados, que se publica a la vez. |
| 16, 17 | Título y frase. |
| 18 | En la cobertura de la nota global. La tarjeta de Seguridad no puntúa y conserva «N de M comprobaciones resueltas.». |
| 20 | «Número elevado de socios declarados» (nota y `TR-C1`) y «cómo rechazar en el primer paso» (nombre de `L4`, en mitad de frase). El aviso informativo ya indica el momento (NI-1) y «No se localizó un aviso…» ya conserva la reserva: sin cambios. |
| 1–7, 9, 11, 13, 19, 21 | No encargados en este cambio. |

Ningún punto aplicado aquí cambia notas.
