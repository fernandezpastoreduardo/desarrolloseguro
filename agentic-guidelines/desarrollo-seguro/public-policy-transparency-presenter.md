# Presentador de transparencia de servicios externos

## Alcance

Extraer del portal público el bloque fallback «Servicios externos detectados» y la
correspondencia entre `PublicPolicyTransparencyAssessment.reasonCode` y su resumen.
El portal conserva la condición que lo muestra: existe una evaluación de política
pública y no existe una comparación de servicios.

## Límites

- No cambia evaluación, contrato, persistencia, criterios, puntuaciones ni evidencia.
- No cambia textos, encabezados, orden, enlaces, clases CSS ni ubicación del bloque.
- Si también existe `publicServiceComparison`, esa comparación conserva prioridad.
- Si falta la evaluación, no se presenta el bloque.
- El componente recibe únicamente `assessment`; el portal decide si renderizarlo.

## Criterios de aceptación

1. Los ocho `reasonCode` conservan exactamente su texto actual.
2. El bloque mantiene `section`, clase `ds-portal__public-policy`, el encabezado
   accesible «Servicios externos detectados» y la nota existente.
3. Las pruebas del presentador verifican cada correspondencia y el encabezado.
4. Las pruebas integradas verifican presencia, ausencia, precedencia respecto a la
   comparación y ubicación frente a procesadores y hallazgos.
5. Se ejecuta la validación local completa aplicable antes del CI remoto.
