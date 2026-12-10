# Transporte de Luna para auditorías públicas

El worker dispone de un cliente aislado para solicitar una interpretación de
una ejecución pública a `gpt-6-luna` mediante la API Responses. Construye la
entrada con `buildPublicAuditLunaInputV1` y valida todo resultado con
`parsePublicAuditLunaResponseV1`, asociado al mismo run y catálogo de fuentes.

El cliente transmite únicamente la proyección saneada definida por el contrato
Core. No transmite la captura original, cuerpos, texto de páginas, valores de
cookies o formularios, credenciales ni rutas internas. La entrada se trata como
evidencia no confiable. El transporte no habilita herramientas y no ejecuta
acciones solicitadas por el modelo.

La llamada usa `https://api.openai.com/v1/responses`, `store: false`, una
respuesta JSON, un máximo de 4.096 tokens de salida, un timeout inicial de 30
segundos y un límite de 256 KiB para la respuesta recibida. No sigue
redirecciones ni reintenta automáticamente. Se puede cancelar desde la tarea
que invoque el cliente. El esfuerzo de razonamiento se configura al crear el
cliente; su valor de producción debe decidirse con el benchmark de fixtures.
El mensaje de entrada contiene `outputFormat: "JSON"`, para declarar el formato
esperado en sus datos. Los consumidores que requieren una forma de salida fija
usan Structured Outputs con JSON Schema estricto.

Los errores distinguen configuración y entrada inválidas, cancelación, timeout,
fallo de transporte, respuesta HTTP no exitosa, respuesta demasiado grande,
respuesta incompleta, rechazo del modelo y respuesta incompatible. No exponen
el cuerpo del proveedor ni la clave. Los errores HTTP solo conservan el código
de estado.

`store: false` desactiva el almacenamiento de estado de Responses, pero no
significa que OpenAI descarte todos los registros de seguridad o abuso. La
auditoría del piloto no persiste el tráfico original: lo procesa en memoria y
lo descarta al terminar. El informe histórico conserva solo proyecciones
saneadas durante 90 días, según
[`public-audit-ephemeral-evidence-v1.md`](../agentic-guidelines/desarrollo-seguro/public-audit-ephemeral-evidence-v1.md).

Este cliente aún no está conectado a `ScanJobProcessor` ni a la composición
productiva del worker. La extracción de fuentes para Luna, los ciclos de
herramientas, sus presupuestos, la persistencia, la API y el informe requieren
incrementos posteriores y sus propias comprobaciones antes de activar llamadas
durante una auditoría.
