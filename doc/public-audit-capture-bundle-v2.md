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
producirá todavía no está conectado a la ejecución productiva. El worker ya
incluye `PublicAuditCaptureBudgetLedgerV2`: una instancia monotónica por
análisis comparte 16 MiB entre hechos deterministas, navegación, ramas,
checkpoints y reintentos que vuelvan a materializar bytes. Se reserva antes de
añadir bytes a un buffer; el límite exacto se acepta y el byte adicional falla
con `capture_budget_exceeded`. No hay operaciones para liberar o reiniciar
cuota. El futuro bridge debe serializar por chunks y reservar cada chunk antes
de retenerlo; el ledger aún no está conectado a ese port. El processor V1
sigue atendiendo el flujo actual hasta un corte posterior validado.
