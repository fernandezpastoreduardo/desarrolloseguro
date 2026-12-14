# Presentador del encabezado de evaluación del informe

## Alcance

Extraer del portal el bloque de presentación que resume la valoración global,
la valoración de Ética y los niveles beta. El portal calcula y proporciona las
notas, el estado, el texto de conclusión, los conteos y los criterios ya
evaluados; el nuevo módulo presenta esos valores.

## Comportamiento que debe conservarse

- Mantener el orden, los títulos, los textos, los elementos semánticos, las
  clases CSS, las etiquetas accesibles y la composición de los componentes
  `GlobalScoreRing` y `BetaEvaluationCharts`.
- Mostrar el mismo texto de Ética con o sin puntuación, y los mismos conteos de
  estados ya calculados por el portal.
- El portal mantiene la selección de datos y `getReportTakeaway`; el presentador
  no calcula notas, conclusiones, estados ni aplicabilidad.

## Exclusiones

No cambiar criterios, reglas legales, pesos, conclusiones, textos, estados,
puntuaciones, animaciones, ni los datos del informe. No añadir dependencias ni
modificar CSS.

## Criterios de aceptación

1. Pruebas directas verifican los valores recibidos, ambos formatos de nota de
   Ética, conteos, accesibilidad y componentes integrados.
2. La suite del portal conserva la salida visible y los valores actuales.
3. Pasan gates locales aplicables, LAB-04, Sonar y CI del PR; deploy omitido
   durante P4.
