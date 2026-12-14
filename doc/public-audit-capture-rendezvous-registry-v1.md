# Registro temporal del rendezvous de captura pública v1

`PublicAuditCaptureRendezvousRegistryV1` mantiene una solicitud de captura
pública en memoria para correlacionar el job genérico del Worker con sus
conexiones bridge secuenciales. Valida UUID canónicos, hostname normalizado,
deadline futuro y señal de cancelación. Solo acepta una solicitud activa y
solo admite conexiones bridge del mismo análisis y hostname.

Una sesión bridge ocupa el registro mientras está activa. Su operación
`complete()` ejecuta el cleanup asociado una sola vez; una conexión posterior
puede seguir usando el mismo rendezvous hasta marcar terminal la secuencia del
bridge. El registro se elimina al completar ambos lados (request genérica y
bridge), al abortar o expirar. Cancelar o expirar propaga una señal de aborto y
espera el cleanup de una sesión activa antes de liberar el cupo. Un error de
cleanup también aborta la solicitud y no permite reutilizarla.

El registro ya se usa en los contratos de `listenRuntimeCoordinator` y
`listenPublicAuditCaptureBridgeServerV1`: el coordinador marca el lado genérico
terminal o aborta, y el listener bridge valida el par exacto antes de autorizar
el destino o crear una sesión. Las pruebas ejercitan ambas conexiones y sus
órdenes de cierre.

**El entrypoint de producción todavía no compone estos listeners con una misma
instancia del registro.** La configuración opcional del socket no se consume
allí, y `createSession` aún no está conectado a Chromium aislado en Docker. Este
incremento no habilita captura productiva ni persiste evidencia.
