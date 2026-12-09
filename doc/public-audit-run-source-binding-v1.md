# Vínculo de fuentes y hallazgos de una auditoría pública

Core ofrece `parsePublicAuditRunWithSourcesV1` para validar juntos un run
público, sus hallazgos y una instantánea del registro de fuentes. La función
resuelve cada `{sourceRef, version}` del run contra la versión exacta registrada
y devuelve los metadatos de fuente en el orden declarado.

Los hallazgos solo pueden citar fuentes y evidencias declaradas por ese mismo
run. Las bases legales deben estar entre las fuentes citadas por el hallazgo.
Una referencia desconocida, una versión distinta o una evidencia que el run no
observó hace fallar la composición.

El contrato no recupera documentos ni determina si una fuente es aplicable o
vigente. Esta pieza Core aún no está conectada a API, persistencia, Luna ni a
una ejecución de producción; define el límite que esos consumidores deberán
usar cuando se integren.
