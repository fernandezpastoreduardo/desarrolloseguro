# Consulta de fuentes registradas por Luna

El flujo `createPublicAuditLunaSourceFollowupV1` analiza una ejecución y puede
atender una única solicitud para recuperar una fuente ya registrada y enlazada
al run. Solo después de que el lector confirme la referencia y versión, vuelve
a analizar la ejecución con el extracto incluido como dato JSON no confiable.

El flujo realiza como máximo dos llamadas a Luna y una lectura de fuente. Si la
fuente no está disponible, se cancela la tarea o Luna pide otra herramienta,
no hay una tercera acción. La salida contiene las respuestas validadas y un
estado y causa categóricos allowlisted; nunca devuelve el texto recuperado. El
extracto se usa solo en memoria durante la llamada y no se almacena en logs o
informes.

Este compositor aún no está conectado a jobs, persistencia, API o informe. El
modelo y las fuentes no autorizan conclusiones que excedan la evidencia. Las
reglas de implementación están en
[`public-audit-luna-source-followup-v1.md`](../agentic-guidelines/desarrollo-seguro/public-audit-luna-source-followup-v1.md).
