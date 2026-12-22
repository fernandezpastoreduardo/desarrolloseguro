# Textos a comprobar por el abogado

Lista única de textos provisionales publicados o preparados en la interfaz sin aprobación jurídica previa. Por decisión del usuario (2026-12-22), un texto sin aprobar no bloquea una tarea: se redacta en lenguaje llano (o técnico si va en un desplegable o detalle técnico), se evita el vocabulario prohibido y se anota aquí. Cuando el abogado lo apruebe o lo sustituya, se aplica el texto del dictamen y se retira de esta lista.

## Bloque «Cuánto tarda en cargar» (F1/F1b)

Código: `apps/desarrollo-seguro/web/src/public-audit-v2/copy/performance-copy.ts` (`PERFORMANCE_PROVISIONAL_COPY`). La prueba `performance-copy-register.spec.ts` comprueba que cada Id existe en el código y que el texto de esta tabla coincide literalmente. Consulta 13 B (borrador, aún sin enviar).

| Id | Ubicación (archivo y constante, y dónde se ve) | Texto provisional | Motivo |
|---|---|---|---|
| B1 | `performance-copy.ts` · `PERFORMANCE_PROVISIONAL_COPY.throttlingMobile`. Ficha del perfil móvil (`performance-presenter.ts`, `buildProfile`): línea de limitación. | «Conexión móvil lenta simulada y procesador limitado» | Redacción propia de la Consulta 13 B1; descripción técnica sin valoración. |
| B2 | `performance-copy.ts` · `PERFORMANCE_PROVISIONAL_COPY.throttlingDesktop`. Ficha del perfil de escritorio: línea de limitación. | «Sin limitación de conexión ni de procesador» | Consulta 13 B2. |
| B3 | `performance-copy.ts` · `PERFORMANCE_PROVISIONAL_COPY.causeBudget`. Ficha de un perfil no medido por presupuesto de tiempo. | «No se midió porque el análisis alcanzó el tiempo máximo previsto para esta etapa.» | Consulta 13 B3; explica la ausencia sin culpar al sitio. |
| B4 | `performance-copy.ts` · `PERFORMANCE_PROVISIONAL_COPY.causeFailed`. Ficha de un perfil no medido por fallo de la medición. | «No se pudo completar la medición en esta ocasión.» | Consulta 13 B4. |
| B5 | `performance-copy.ts` · `PERFORMANCE_PROVISIONAL_COPY.ttfb`. Ficha de cada perfil: nombre de la métrica TTFB; comparativa. | «Primera respuesta del servidor» | Nombre llano de TTFB, Consulta 13 B5. |
| B6 | `performance-copy.ts` · `PERFORMANCE_PROVISIONAL_COPY.scoreLabel`. Detalle técnico (cerrado): fila `score` de la tabla. | «Puntuación de la herramienta de medición (0-100)» | Consulta 13 B6; el abogado decidirá si puede confundirse con la «Evaluación global». |
| B7 | `performance-copy.ts` · `PERFORMANCE_PROVISIONAL_COPY.comparisonTitle`. Comparativa de barras (`performance-comparison.tsx`): título; solo con los dos perfiles medidos. | «Móvil y escritorio, lado a lado» | Consulta 13 B7. |
| B8 | `performance-copy.ts` · `PERFORMANCE_PROVISIONAL_COPY.technicalSummary`. Detalle técnico (`performance-technical.tsx`): título del desplegable. | «Detalle técnico: mediciones de rendimiento» | Consulta 13 B8. |
| B9 | `performance-copy.ts` · `PERFORMANCE_PROVISIONAL_COPY.rawValuesTitle`. Detalle técnico: título de la tabla de valores. | «Valores crudos por perfil» | Consulta 13 B9; registro técnico. |
| B10 | `performance-copy.ts` · `PERFORMANCE_PROVISIONAL_COPY.unitsNote`. Detalle técnico: pie bajo la tabla. | «Unidades del contrato: tiempos en ms, cls sin unidad, transferBytes en bytes, score entero 0-100 o null.» | Consulta 13 B10; registro técnico. |
| B11 | `performance-copy.ts` · `PERFORMANCE_PROVISIONAL_COPY.scaleNote`. Bajo la comparativa de barras; solo con barras. | «La longitud de las barras solo sirve para comparar móvil y escritorio dentro de cada medición; no se pueden comparar barras de mediciones distintas.» | Consulta 13 B11; evita comparar barras de mediciones distintas. |
