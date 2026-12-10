# Broker efímero de inspección visual

El broker `createPublicAuditLunaConsentUiBrokerV1` vuelve a validar la
respuesta estructurada de Luna contra el run y catálogo de fuentes. Solo para
`{"kind":"inspect_consent_ui"}` pide una captura a un callback que el caller
debe asociar a la página aislada del mismo `runId`. La fase siempre es
`before_consent`; el modelo no proporciona destino ni parámetros.

El resultado capturado permanece en memoria y conserva sus estados de
cobertura. Un fallo de captura se convierte en `capture_unavailable`, la
cancelación descarta el resultado y las peticiones de otros tipos devuelven
`unsupported_request` desde este broker. No hay segunda inferencia, envío de
imagen a OpenAI, logging ni persistencia. El broker todavía no está conectado
a jobs ni al flujo de producción. El caller mantiene la responsabilidad de
ligar correctamente cada callback a su run y de aplicar los límites de
aislamiento y egress.
