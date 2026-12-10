# Reinterpretación de Luna tras un recheck

`createPublicAuditLunaRecheckFollowupV1` coordina un análisis inicial y atiende
como máximo una solicitud `recheck_control`. Solo si la comprobación devuelve
evidencia válida se solicita una segunda interpretación, que recibe el
resultado filtrado como dato efímero y separado del run original.

Una respuesta sin solicitud termina tras una llamada. Solicitudes de otra clase,
cancelación y errores o mediciones no concluyentes no causan una segunda
llamada. La respuesta final es terminal, aunque proponga otra herramienta. El
límite es dos llamadas a Luna y una reobservación por ejecución.

El flujo no guarda el resultado, no extiende las referencias de evidencia, no
calcula la nota ni está conectado todavía a jobs, API o informes. Contrato:
[`public-audit-luna-recheck-followup-v1.md`](../agentic-guidelines/desarrollo-seguro/public-audit-luna-recheck-followup-v1.md).
