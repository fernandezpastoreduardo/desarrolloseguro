# Recuperación solicitada de fuentes registradas

El broker vuelve a validar la respuesta de Luna contra el run y el catálogo.
Cuando contiene `retrieve_registered_source`, invoca una sola vez el lector
existente con la referencia y versión exactas. El propio lector resuelve URL y
destino desde el catálogo; el broker no acepta datos de red aportados por el
modelo.

Las solicitudes `recheck_control` quedan sin ejecutar en este incremento y
devuelven `unsupported_request`. También se distinguen la ausencia de solicitud,
una fuente recuperada, un fallo seguro de recuperación y la cancelación. El
texto se entrega al llamador solo en memoria; el broker no registra ni persiste
su contenido.

El compositor T10-I1 puede atender la recuperación y realizar una sola
revaloración de Luna con el extracto validado. No ejecuta la posible solicitud
de herramienta de esa respuesta final y no se llama aún desde jobs. La auditoría
privada permanece separada.
