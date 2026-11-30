# Tarjeta de evaluación por categoría

## Propósito

Extraer de `ReportSummary` la representación de cada tarjeta de Legalidad,
Privacidad, Seguridad y Rendimiento para que pueda probarse de forma directa y
revisarse separada de la composición del informe.

## Alcance y límites

- Crear un componente de presentación común para las tarjetas de categorías.
- Pasarle un modelo ya preparado: identidad y título, puntuación y etiqueta,
  cobertura, progreso, filas de evidencia, perfiles móvil/escritorio cuando
  correspondan e incumplimientos legales acreditados cuando correspondan.
- El componente representa estados accesibles, spinner, anillo de puntuación,
  detalle expandible y lista de evidencias recibidos.
- `ReportSummary` conserva la selección de criterios, agregación de notas,
  etiquetado jurídico, cálculo de progreso y decisión de cuándo aparece cada
  dato. No se cambia texto, nota, criterio, puntuación, orden ni conclusión.
- No cambia el contrato público del informe ni añade dependencias.

## Aceptación

1. Pruebas directas cubren las cuatro categorías, nota ausente y presente,
   progreso pendiente/en curso/completo, filas de evidencia y perfiles de
   rendimiento.
2. La tarjeta mantiene las etiquetas accesibles, `data-status`, `aria-busy`, el
   botón de detalle, `data-category-id` y la presentación de incumplimientos
   legales acreditados.
3. La prueba de `ReportSummary` comprueba que las mismas categorías y datos
   visibles siguen presentándose y que el detalle sigue abriéndose/cerrándose.
4. La suite web, Playwright y LAB-04 confirman el resultado integrado visible.
5. No se modifica ni recalcula la evaluación de dominios; la salida del modelo
   se compara con las salidas previas usando los mismos fixtures.

## Verificación y entrega

Ejecutar primero pruebas directas y web; después `pnpm ci:verify quality`, los
gates locales vigentes y LAB-04 completo. Actualizar `doc/development.md` y el
registro P4. No desplegar durante P4.
