# Presentador del indicador de puntuación por categoría

## Alcance

Extraer el marcado visual del indicador circular de categoría a un componente
independiente en `web/src/public-scan-portal/`. El portal seguirá calculando y
pasando `label`, `score`, `assessedCriteria`, `totalCriteria` y la banda visual.
El presentador no recibe criterios ni informe y no calcula puntuaciones, cobertura,
estados legales ni categorías.

La animación de entrada depende del hook compartido `useRevealOnView`. Se extraerá
ese hook sin cambiar su umbral, su desconexión tras la primera intersección ni el
comportamiento cuando `IntersectionObserver` no está disponible.

## Comportamiento que debe conservarse

- Mantener las clases CSS `ds-portal__category-score-ring`,
  `ds-portal__category-score-ring-svg`, `ds-portal__category-score-ring-track`,
  `ds-portal__category-score-ring-progress`,
  `ds-portal__category-score-ring-value` y
  `ds-portal__category-score-ring-unit`.
- Mantener `data-visible`, `data-score-state` (`unknown` o `scored`) y
  `data-score-band` (`excellent`, `good`, `low` o `unknown`) con los mismos valores
  previos.
- Mantener SVG `viewBox="0 0 84 84"`, radio 30, geometría, animación y texto `/100`.
- Mantener el valor `—` para puntuación nula y el número recibido cuando exista.
- Mantener en el `div` y el SVG el mismo nombre accesible:
  `«{label}: sin puntuación; {assessedCriteria} de {totalCriteria} aspectos evaluados»`
  o `«{label}: {score} de 100 puntos; {assessedCriteria} de {totalCriteria} aspectos evaluados»`.
- La banda de color se calcula con la regla existente `getScoreBand`; la extracción
  mueve la función pura a un módulo de presentación compartido para que el indicador
  global y el de categoría sigan usando el mismo umbral, sin alterarlo.
- El hook conserva el `IntersectionObserver` con `threshold: 0.25`, se activa una
  vez y se desconecta; si la API no existe, muestra el indicador directamente.

## Exclusiones

No cambiar notas, redondeos, umbrales, reglas legales, estados, textos del informe,
contenido de categorías, CSS, criterios, ni animaciones. No añadir dependencias.

## Criterios de aceptación

1. Pruebas directas cubren puntuación nula y numérica, bandas, cobertura parcial y
   completa, nombre accesible, estructura y atributos de datos.
2. Pruebas del hook cubren activación, desconexión, limpieza y ausencia de
   `IntersectionObserver`.
3. Las pruebas integradas del portal confirman que las puntuaciones globales y por
   categoría, conteos, atributos y valores accesibles son idénticos antes y después.
4. Pasan los gates locales de calidad y navegador aplicables; ninguna puntuación o
   conclusión del informe cambia.
