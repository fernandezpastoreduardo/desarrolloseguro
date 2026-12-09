# Inferencia visual acotada de Luna

El cliente `createPublicAuditLunaConsentUiResponsesClientV1` realiza una única
solicitud stateless a Responses para interpretar una captura de consentimiento
inicial ya autorizada. Envía únicamente el PNG del viewport y la lista
semántica filtrada, con el texto de página tratado como contenido no confiable.
Antes de transmitir, vuelve a sanear los nombres, elimina URLs y consultas
visibles y limita el texto agregado a 16 KiB. El JSON del mensaje incluye el
marcador `outputFormat: "JSON"`, necesario para solicitar un formato JSON en
Responses; no amplía los datos de página recibidos. La salida usa Structured
Outputs con un JSON Schema estricto y versionado para fijar las claves y los
valores permitidos antes de validar y ligar cada control a su nodo.
Fija el endpoint y `gpt-6-luna`, limita el PNG a 512 KiB, el JSON de solicitud a
1 MiB y la salida a 1.024 tokens. Usa `store:false`, sin herramientas, reintento
ni continuación conversacional. Rechaza captura incompleta, fase diferente,
firma PNG incorrecta y errores de protocolo antes de devolver datos al caller.

La respuesta se valida contra la captura exacta con
`parsePublicAuditConsentUiInterpretationV1`. No hay ejecución de clicks, nota,
persistencia ni envío de traffic originals. El cliente no forma todavía parte
de la composición de jobs de producción y las pruebas solo usan `fetch`
simulado; no se ha hecho una llamada real de visión ni medido su coste. Las
referencias de API usadas para el formato de imagen están en la especificación
[`agentic-guidelines/desarrollo-seguro/public-audit-luna-consent-ui-vision-transport-v1.md`](../agentic-guidelines/desarrollo-seguro/public-audit-luna-consent-ui-vision-transport-v1.md).
