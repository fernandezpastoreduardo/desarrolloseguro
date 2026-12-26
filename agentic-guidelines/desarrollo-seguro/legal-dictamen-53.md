# Dictamen 53: conservación, enlace y resumen (cerrado el 2026-12-25)

Aquí solo los puntos 1, 2, 3, 11, 19 y 21. Un plazo solo se publica si el código lo cumple.

## Publicados

- **1** (política): «El informe deja de ser el vigente cuando se publica una versión posterior, pero puede conservarse como histórico durante el plazo indicado en esta política. La evidencia técnica detallada se elimina a los 90 días. Después solo se conserva el resumen, la fecha, el resultado y la huella digital, salvo reclamación, investigación o deber legal.»
- **3** (política): «Tras dejar de estar expuesto, conservamos durante un máximo de cinco años un resumen interno del informe, con su identificador, fecha, resultado, versión metodológica y huella digital. No incluye la evidencia técnica detallada.»
- **11** (política): «El informe puede consultarse mediante un enlace no indexado durante el plazo indicado. Las personas que dispongan del enlace podrán acceder a él.»
  En las condiciones de uso, «privado» pasa a «accesible mediante un enlace no indexado».
- **19** (vista de resumen): «El informe describió un hecho relacionado con criterios legales. La evidencia y el detalle metodológico ya no están disponibles en esta vista.»

## Publicados después, con su código (migración 114)

- **2** (política): «Los informes y evidencias incluidos en un registro de custodia se conservan hasta el cierre de la reclamación, investigación o procedimiento y, como regla general, durante un máximo de cinco años desde ese cierre. La conservación se revisa periódicamente y se limita a lo necesario para la finalidad que la justificó.»
  Plazo: `ds_purge_expired_custody_records` borra a los cinco años el registro de una conservación cerrada y, desde su
  anotación, el historial de rectificaciones, nunca mientras exista el informe o su resumen. Revisión: cada conservación
  abierta vuelve a avisarse (`retention_custody_review_due`) al año de abrirse o de su última revisión anotada
  (`ds_record_public_audit_hold_review_v1`). El año es un intervalo operativo, no un plazo del dictamen.
- **21** (política): «Las métricas técnicas internas de análisis que no forman parte de la evidencia publicada se eliminan, con carácter general, a los 30 días desde la última actividad del análisis. La evidencia de auditoría y los informes se conservan conforme a los plazos específicos indicados en esta política.»
  `ds_purge_scan_technical_metrics` borra `ds_scan_metrics` a los 30 días en todos los perfiles. Los diagnósticos de la
  auditoría interna forman parte del informe publicado y siguen su plazo.

## Punto 1: informe sustituido

El enlace de un informe con una versión posterior se sirve marcado «Informe histórico».

## Pendiente de la decisión o de otra rama

