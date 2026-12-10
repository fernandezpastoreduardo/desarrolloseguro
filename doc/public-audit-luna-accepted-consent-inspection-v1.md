# Inspección visual del consentimiento tras aceptar

El Worker puede pedir a Luna una interpretación de solo lectura del estado
visible después de aceptar y recargar la misma página. Solo admite el snapshot
`accepted` de turno 3 ligado al análisis y exige navegación, timeline, captura
de pantalla y árbol semántico completos.

Luna recibe el PNG con campos e iframes enmascarados, el viewport y los nodos
accesibles saneados. Las instrucciones para esta fase le piden identificar
controles visibles de retirada o gestión de preferencias. El texto y los
elementos de la página se tratan como datos no confiables.

La respuesta se valida contra el árbol capturado: cada control debe coincidir
por índice, rol y etiqueta. Un resultado `inspected` solo significa que Luna
ha clasificado esa UI. No pulsa controles, no prueba que las preferencias se
guardaran y no concluye que el tracking cesara.

Esta capacidad sigue aislada del job público, la cola, la persistencia, la API
y el informe.

## Retirada explícita

Después de esta interpretación, la sesión puede autorizar una sola acción si
Luna confirma exactamente un control visible `withdraw` o `reject_all` en una
captura completa. La política rechaza `manage_preferences`, propuestas
ambiguas, controles no confirmados o cualquier fase distinta de `accepted`.
Antes de hacer clic, Chromium vuelve a capturar la UI y verifica de nuevo el
nodo, rol, etiqueta, visibilidad, estado habilitado y coincidencia única del
control accesible.

El clic queda ligado al snapshot aceptado de turno 3. Un clic aplicado abre la
captura `after_withdrawal` de turno 4, en el mismo contexto y cronología. El
runtime puede solicitar una única recarga ligada a esa captura; Chromium
devuelve entonces `after_withdrawal_reload` de turno 5 en la misma página,
contexto, sesión CDP y proxy. La cronología no inventa eventos cuando no hubo
peticiones nuevas.

El resultado del clic solo acredita que terminó sin error observable, y la
captura posterior a la recarga solo prueba que se observó de nuevo la página.
Ninguno de los dos resultados demuestra que el consentimiento persistiese
retirado o que cesase el tracking. Si falla la observación esencial, el
resultado es incierto. La comprobación de toggles identificables, la cola, la
persistencia, la API y el informe siguen pendientes.
