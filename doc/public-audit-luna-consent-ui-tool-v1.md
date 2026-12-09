# Propuesta de inspección de interfaz de consentimiento por Luna

La respuesta restringida de Luna reconoce la petición exacta
`{"kind":"inspect_consent_ui"}`. No admite argumentos: el modelo no puede
elegir dominio, fase, URL, selector, script ni acción. Su significado queda
fijado a la primera visita del run actualmente procesado.

El broker actual todavía responde `unsupported_request` y no obtiene ni envía
capturas. Ya existe un productor aislado de viewport y árbol accesible con
máscaras y cuotas; véase
[`public-audit-consent-ui-capture-v1.md`](public-audit-consent-ui-capture-v1.md).
La captura aún no está asociada a un run ni se entrega al modelo. El resultado
visual se tratará como contenido público no confiable y no autorizará acciones
del navegador.
