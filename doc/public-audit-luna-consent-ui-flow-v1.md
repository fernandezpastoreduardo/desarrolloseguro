# Composición del análisis de Luna con inspección de consentimiento

`createPublicAuditLunaConsentUiFlowV1` realiza un análisis inicial y entrega su
respuesta validada al inspector de consentimiento. Si Luna solicita
`inspect_consent_ui`, el inspector puede tomar una captura inicial de viewport y
hacer una sola inferencia visual. El resultado visual se entrega en `consentUi`,
separado de la respuesta y de sus hallazgos.

El flujo tiene un máximo de dos llamadas de IA por ejecución. No repite una
petición, no ejecuta controles del navegador, y para otras solicitudes de
herramienta informa `unsupported_request` en esta fase. La imagen y el árbol
accesible permanecen en memoria y no se devuelven. La función aún no está
integrada con jobs, persistencia, API o informe; esa conexión sigue en T12.

La capacidad solo se anuncia en las instrucciones fijas de Luna. La respuesta
de la página se considera contenido no confiable. Los detalles de límites están
en [`public-audit-luna-consent-ui-flow-v1.md`](../agentic-guidelines/desarrollo-seguro/public-audit-luna-consent-ui-flow-v1.md).
