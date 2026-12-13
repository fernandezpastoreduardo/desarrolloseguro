# Ensamblador de ejecuciones públicas V2

El Worker construye un RunV2 a partir de un bundle de captura V2 que ya fue validado, los proyectores de navegación y mediciones deterministas, y los metadatos explícitos de la ejecución. El ensamblador no realiza red, no lee archivos ni stores, no genera identificadores y no llama a Luna.

El resultado contiene únicamente campos permitidos por el contrato RunV2. Los hechos detallados de captura se usan como contexto de validación y no se copian al informe. Antes de ensamblar, el Worker vuelve a proyectar los hechos de navegación del mismo bundle con los IDs de navegación recibidos y exige igualdad exacta; el DTO de navegación no lleva `requestId`. Las mediciones sí conservan `requestId` y deben coincidir con el bundle. La ejecución conserva las respuestas HTTP observadas, incluidos los códigos 404 y 5xx.

El destino final se muestra solo si las dos navegaciones baseline, anteriores al consentimiento, terminaron en el mismo host y esquema con respuesta observada. Si falta una respuesta, no se puede resolver el destino o los destinos difieren, el RunV2 queda incompleto, el destino final es nulo y la etapa de navegación registra una causa concreta. La cobertura usa el identificador informativo `DS-NAV-01`, separado de los controles puntuables y sin penalización de nota. El ensamblador valida el resultado con el parser Core antes de devolverlo.

El módulo pertenece al pipeline público V2. No cambia los contratos ni la cola de la auditoría privada.

El Worker también expone `composePublicAuditRunV2`, que toma el bundle V2, la
navegación y los metadatos de Run. Primero valida y proyecta la navegación,
después obtiene las mediciones deterministas y la evidencia pública
correlacionada, y finalmente llama al ensamblador estricto. No permite pasar
mediciones independientes. La composición devuelve `recipientObservationStatus:
unknown` y `dataFlows: []` mientras no haya observaciones de receptores
instrumentadas; por ello no afirma que no existan receptores. Esta función es
pura y está cubierta con pruebas de integración, pero el processor de
producción aún no la invoca. No se ha desplegado este recorrido.

La composición también devuelve `captureFacts` para que el ensamblado del
informe y C4 validen los mismos hechos de esta ejecución. Es un resultado
interno separado y no se copia al Run ni al informe público.
