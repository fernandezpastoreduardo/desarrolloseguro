# Presentador de comparación de servicios externos

## Objetivo

Separar del portal la presentación de la comparación entre servicios externos
observados, declaraciones del sitio y documentación oficial catalogada.

## Alcance

- Extraer `PublicServiceComparisonSection` a un módulo independiente que reciba
  la comparación ya evaluada, los dominios observados, la versión del catálogo y
  si se muestra dentro de otro bloque.
- Conservar las etiquetas de cada observación, propósitos declarados, dominios,
  documentación oficial, estados de fuente y resumen de la comparación.
- Conservar la presentación de contradicciones confirmadas, incluyendo hechos,
  preceptos, autoridad, escala sancionadora y fuentes jurídicas entregadas por
  el evaluador.
- Mantener separados los dominios observados que no tienen atribución catalogada.
- Mantener idénticos los textos, orden, estructura, enlaces y clases CSS actuales.

## Fuera de alcance

- Cambiar evidencia, catálogo, clasificación de proveedores, evaluación de
  contradicciones legales, criterios, puntuación o textos del informe.
- Cambiar la búsqueda o descarga de documentos, API, persistencia o dependencias.
- Convertir una fuente ausente/no disponible en contradicción o cumplimiento.

## Criterios de aceptación

1. La sección se puede renderizar y probar sin montar `PublicScanPortal`.
2. Pruebas independientes cubren resúmenes por estado, observado/declarado,
   servicios sin atribución, estados de documentación del proveedor y
   contradicción legal con sanción y fuentes.
3. La variante incrustada conserva la omisión actual de encabezado y resumen,
   manteniendo la evidencia expandible.
4. Las pruebas del portal mantienen la cobertura integrada.
5. El diff no cambia el contrato, evidencia, decisiones, puntuaciones ni texto
   visible existente.
