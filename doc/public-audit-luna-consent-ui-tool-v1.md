# Propuesta de inspección de interfaz de consentimiento por Luna

La respuesta restringida de Luna reconoce la petición exacta
`{"kind":"inspect_consent_ui"}`. No admite argumentos: el modelo no puede
elegir dominio, fase, URL, selector, script ni acción. Su significado queda
fijado a la primera visita del run actualmente procesado.

Ya existen un productor aislado de viewport/árbol con máscaras y cuotas, y un
broker en memoria que puede solicitar esa captura. El cliente visual de Luna
puede enviarla en una llamada Responses acotada; véanse
[`public-audit-consent-ui-capture-v1.md`](public-audit-consent-ui-capture-v1.md).
[`public-audit-luna-consent-ui-broker-v1.md`](public-audit-luna-consent-ui-broker-v1.md)
y [`public-audit-luna-consent-ui-responses-client-v1.md`](public-audit-luna-consent-ui-responses-client-v1.md).
El compositor T10-H6 liga una respuesta inicial con esa inspección en memoria y
limita el flujo a un análisis más una inferencia visual opcional. Aún no se
conecta a jobs de producción: la interpretación visual es contenido público no
confiable, se devuelve aparte y no autoriza acciones del navegador ni se
incorpora a hallazgos, evidencia, nota o informe.
