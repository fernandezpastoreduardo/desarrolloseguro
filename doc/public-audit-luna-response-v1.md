# Respuestas restringidas de Luna

La respuesta estructurada de Luna puede incluir hallazgos y, opcionalmente,
una solicitud de comprobación adicional. Las referencias de evidencia y
fuentes se validan contra la misma ejecución; una referencia de otro informe
no sirve.

Las únicas acciones aceptadas son repetir DNS, TLS, HTTP o cabeceras para un
hostname observado en la cadena de redirección, o recuperar una fuente
registrada con la versión exacta declarada en el run. Luna no puede proponer
URLs, hosts nuevos, comandos ni texto libre para que el worker lo ejecute. El
worker debe aplicar de nuevo las comprobaciones de aislamiento al realizar la
acción.

Este parser no llama a ningún modelo ni ejecuta herramientas. El proveedor de
producción, la preparación de entradas saneadas y los límites operativos del
orquestador se documentarán al completar esos incrementos. No se almacenan
respuestas en informes ni se altera la auditoría privada.
