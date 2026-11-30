# Contrato del presentador de puntuación global

## Propósito

Separar del portal la representación SVG de la puntuación global, su nombre
accesible, su banda visual y la animación al entrar en viewport. El portal sigue
siendo responsable de proporcionar la puntuación y estado ya calculados.

## Interfaz

`GlobalScoreRing` recibe `score: number | null` y el estado público existente de
`PublicReport["globalAssessment"]["status"]`. No recibe ni calcula criterios,
pesos, cobertura, valoración legal ni veredicto.

## Límites y comportamiento

- Conserva exactamente las clases CSS, estructura SVG, radio, texto visible,
  `data-score-band` y etiquetas accesibles existentes.
- Usa `getScoreBand` para el atributo visual y el hook `useRevealOnView` para
  mostrar la animación; no cambia sus umbrales ni el ciclo del hook.
- Los estados `review` y `not_available`, el valor `null` y la nota numérica
  conservan sus etiquetas y geometría actuales.
- No importa la evaluación legal ni modifica el informe, su puntuación o su estado.
- No introduce dependencias, almacenamiento ni solicitudes de red.

## Aceptación y pruebas

- Pruebas independientes cubren nota nula, 0 y 100, estado en revisión, etiqueta
  accesible, banda y avance SVG visible/no visible.
- La suite de portal conserva las pruebas de integración y resultados previos.
- El diff traslada la implementación visual sin cambiar textos, clases ni reglas.
- Se ejecutan las pruebas del módulo, suite web, E2E y gates locales antes del push.
