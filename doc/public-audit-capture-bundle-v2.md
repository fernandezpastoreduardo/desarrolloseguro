# Bundle de captura pública V2

El worker agrupa los hechos deterministas y de navegación de una misma sesión
de auditoría pública en un `PublicAuditCaptureBundleV2`. Antes de entregarlo,
valida cada DTO con su parser estricto y comprueba que coincidan el análisis,
la ejecución, la solicitud, el hostname y las siete atribuciones de rama, fase
y checkpoint.

El bundle conserva las causas y coberturas incompletas. Si las dos partes no
describen la misma ejecución o checkpoint, se rechaza; no intenta completar ni
inferir observaciones. La validación no abre Chromium, no realiza conexiones y
no persiste datos.

Este módulo valida el agregado en memoria. El bridge de captura V2 que lo
producirá y su ledger de cuota global de 16 MiB todavía no están conectados a
la ejecución productiva. La cuota corresponde a toda la captura por análisis,
incluidos hechos deterministas y de navegación; nunca se duplica por DTO o
rama. El processor V1 sigue atendiendo el flujo actual hasta un corte posterior
validado.
