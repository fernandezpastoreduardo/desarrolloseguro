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

Cada hecho de red conserva un método HTTP normalizado del enum cerrado del
informe (`GET`, `HEAD`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS`, `OTHER`).
Un verbo de extensión válido pasa a `OTHER`; un método ausente o malformado
deja incompleta la cobertura de red. CDP descarta el método crudo antes de
crear el hecho. El adaptador de compatibilidad V1 omite eventos antiguos que
no contienen método y los marca incompletos; puede conservar hechos DNS/TLS
parciales cuando su hora de observación es conocida.

Las secuencias de red y DNS son crecientes y no pueden superar 400 por rama;
TLS limita conexiones a 400 por rama. Las respuestas DNS admiten hasta 32
registros por familia. Una hora de evento debe coincidir con la hora del
checkpoint correlacionado. `captureComplete: true` requiere todas las fuentes y
checkpoints completos; la captura incompleta debe incluir una causa permitida.

Este DTO transporta mediciones. No asigna hallazgos, gravedad, certeza, nota ni
certificación. Helpers puros del Worker proyectan su evidencia determinista y
pueden componer un RunV2 validado en pruebas; el processor público aún no activa
ese camino. ReportV2, persistencia, API y portal no están integrados. Los
parsers V1 siguen siendo independientes y sin cambios.
