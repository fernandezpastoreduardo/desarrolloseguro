# Coordinación de la inspección visual inicial

`createPublicAuditLunaConsentUiInspectionV1` coordina una respuesta de Luna,
el broker de captura y el cliente de visión. Solo ejecuta captura cuando la
respuesta validada pide `inspect_consent_ui`. Capturas incompletas no se envían
al modelo; una captura completa produce como máximo una llamada visual. La
salida se vuelve a validar contra los nodos exactos de esa captura y el
coordinador devuelve solo la interpretación estructurada, nunca el PNG.

Cancelaciones antes de captura, entre captura y visión o durante la petición
descartan el resultado. Los fallos devuelven códigos categóricos. Este módulo
no llama a la primera inferencia de auditoría, no itera herramientas, no cambia
hallazgos ni nota y todavía no forma parte de jobs de producción.

La prueba integrada usa una página HTTPS local en Chromium y un `fetch`
simulado para Responses. Verifica el índice real del nodo botón, que la página
permanezca sin clicks y que el PNG no vuelva en el resultado. No usa API key,
no se conecta a OpenAI y no mide coste.
