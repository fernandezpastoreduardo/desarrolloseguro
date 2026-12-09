# Propuesta de inspección de interfaz de consentimiento por Luna

La respuesta restringida de Luna reconoce ahora la petición
`{"kind":"inspect_consent_ui"}`. No admite argumentos: el modelo no puede
elegir dominio, fase, URL, selector, script ni acción. Si algún día se ejecuta,
se referirá a la pantalla de la primera visita del run actualmente procesado.

Este cambio solo añade la validación del contrato. El broker de herramientas
actual todavía responde `unsupported_request` y no obtiene ni envía capturas.
La inspección visual solo podrá activarse después de validar la captura de
viewport redactada, el árbol accesible filtrado, sus límites, protección de
secretos, cancelación y ausencia de persistencia. El resultado visual se tratará
como contenido público no confiable; no autorizará acciones del navegador.
