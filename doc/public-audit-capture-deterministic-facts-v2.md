# Hechos deterministas de captura pública v2

Core exporta `parsePublicAuditCaptureDeterministicFactsV2` y sus tipos desde
`@desarrolloseguro/core`. El parser valida y reconstruye una proyección
allowlisted de hechos observados durante dos sesiones públicas: rechazo y
aceptación seguida de retirada. Cada rama conserva su propia visita inicial.

El contrato fija la identidad de análisis, ejecución y solicitud; el hostname
introducido; las fases y checkpoints de cada rama; y hechos HTTP, DNS y TLS con
horas UTC asignadas en el límite de observación. Acepta solo hostnames DNS
canónicos y códigos de causa cerrados. Rechaza propiedades desconocidas,
payloads, URLs, direcciones IP y otros campos ajenos al contrato.

Las secuencias de red y DNS son crecientes y no pueden superar 400 por rama;
TLS limita conexiones a 400 por rama. Las respuestas DNS admiten hasta 32
registros por familia. Una hora de evento debe coincidir con la hora del
checkpoint correlacionado. `captureComplete: true` requiere todas las fuentes y
checkpoints completos; la captura incompleta debe incluir una causa permitida.

Este DTO transporta mediciones. No asigna hallazgos, gravedad, certeza, nota ni
certificación. Aún no se integra con RunV2, ReportV2, persistencia, API o portal;
los parsers V1 siguen siendo independientes y sin cambios.
