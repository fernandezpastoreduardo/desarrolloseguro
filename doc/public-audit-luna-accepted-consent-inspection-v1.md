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
y el informe. La política y el ejecutor de retirada pertenecen a los siguientes
incrementos.
