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

Este módulo valida el agregado en memoria. El worker incluye
`PublicAuditCaptureBudgetLedgerV2` y un árbitro V2 que asigna una secuencia
global a cada grant. Un reintento idéntico mientras el grant sigue pendiente
recibe el mismo grant; un chunk exacto repetido recibe su ack anterior sin
volver a retener ni cargar bytes. El serializer mide el JSON canónico con una
pasada sin crear el payload, solicita crédito antes de asignar cada buffer de
hasta 512 KiB y espera el ack antes de continuar. El catálogo de valores
permite ASCII seguro, incluido `_`, sin comillas, barras invertidas ni
caracteres de control.

El ledger comparte 16 MiB entre hechos deterministas, navegación, ramas,
checkpoints y reintentos que vuelvan a materializar bytes. El límite exacto se
acepta y el byte adicional falla con `capture_budget_exceeded`; no hay
operaciones para liberar o reiniciar cuota. El agregador, árbitro y serializer
son módulos probados, pero el bridge de captura V2 aún no está conectado a la
ejecución productiva. No cambian el transporte ni el processor V1; ese flujo
sigue atendiendo las solicitudes actuales hasta un corte posterior validado.
