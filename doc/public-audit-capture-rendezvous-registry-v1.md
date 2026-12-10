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

La clase es un módulo de lifecycle en memoria. **Todavía no está conectada al
listener bridge, al entrypoint del coordinador ni a la composición de
producción.** No abre sockets, no inicia Chromium y no captura o persiste
evidencia; por sí sola no habilita una auditoría productiva.
