# Loop de auditoría pública V2

El Worker incorpora un loop aislado para claims del perfil `public-audit-v1`.
Valida identidad y URL al recibir una claim, mantiene su lease mientras el
processor trabaja y solo acepta las etapas y códigos de progreso definidos por
la cola pública.

Los resultados completos o incompletos se publican como un único agregado
V2 (`run`, `captureFacts` y `report`) mediante la operación atómica C4. El
`reportId` debe coincidir con el generado por el processor. El loop no usa el
publisher V1 ni un finalizador separado. Los errores de publicación pueden ser
ambiguos, por lo que se dejan a la recuperación idempotente de C4 y no se
convierten en un fallo a ciegas.

Los resultados inválidos y errores del processor solo terminan el job como
fallidos después de renovar y confirmar el mismo lease. Si se pierde el lease,
falla el store o se cancela el proceso, no se publica. El processor debe
respetar el deadline de ejecución y confirmar su cleanup dentro del grace
configurado; si no responde, el loop detiene el ciclo con un error cerrado y
requiere que el supervisor reinicie el proceso. Así no se deja un heartbeat
infinito ni se publica un resultado tardío.

Este módulo todavía no está conectado a la composición de producción ni
incluye el processor o la captura. No modifica la auditoría privada, el
scheduler, la certificación ni el sello.
