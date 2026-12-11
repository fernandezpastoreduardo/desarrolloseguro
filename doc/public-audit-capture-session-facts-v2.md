# Captura pública agregada V2

Worker convierte las dos ramas aisladas de captura V1 (`reject` y
`accept_withdraw`) al contrato Core FactsV2 mediante
`aggregatePublicAuditCaptureSessionBranchResultsV2`. La función valida cada
rama y usa el agregador V1 como frontera de compatibilidad para comprobar la
identidad compartida, el orden, la cuota DNS y el estado terminal. La
proyección conserva las secuencias originales dentro de cada rama y solo
incluye sus fases observadas permitidas.

Los eventos de red, las observaciones DNS y las conexiones TLS reciben la hora
del checkpoint que los respalda. Si falta esa hora, el adaptador rechaza la
entrada. El timestamp de finalización de la navegación no se usa como sustituto.
La captura sigue incompleta cuando las fuentes o checkpoints V1 indican
cobertura incompleta; en particular, la ausencia de conexiones TLS no se
presenta como TLS completo.

La salida se valida de nuevo con el parser estricto de Core FactsV2. Este
adaptador es una frontera interna de Worker; no cambia el protocolo V1 ni
publica una nueva ruta o API.
