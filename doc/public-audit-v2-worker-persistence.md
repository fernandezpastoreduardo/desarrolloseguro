# Persistencia V2 de auditorías públicas

El Worker V2 accede a los trabajos mediante funciones SQL con lease: reclamar un trabajo, renovar el lease, informar progreso, recuperar leases caducados y registrar fallos públicos permitidos. No cambia el estado de finalización con una operación separada.

Los informes V2 se validan contra `RunV2`, los hechos deterministas y las reglas causales versionadas de Core; el store no acepta validadores suministrados por quien lo llama. El tamaño se comprueba antes de serializar el agregado y se rechazan ciclos, accesores y estructuras JSON no simples. Después se publica mediante `ds_publish_public_audit_report_v2_under_lease`, que persiste el agregado y finaliza el trabajo de forma atómica. La captura bruta no se guarda; el límite del agregado persistido es 16 MiB por análisis.

El rol `ds_worker` recibe ejecución solo para las funciones necesarias. No puede encolar solicitudes públicas, llamar a la finalización directa ni escribir en las tablas de trabajos o informes. La API y la vista `/app/v2/` mantienen sus contratos de lectura independientes.

Esta capa no activa todavía una solicitud pública nueva ni conecta la captura real al entrypoint del Worker.

## Progreso del análisis

La vista de progreso recibe la fase actual del análisis. Las fases, en orden de ejecución, son: localizar la web, visitar la web, hacer mediciones, anotar qué ocurre, probar el aviso de cookies, revisar lo observado y montar el informe. Cada fase pasa por «en curso» y termina con un resultado (completa, parcial, no disponible o fallida). El progreso solo avanza hacia delante. Las fases que no se ejecutan en un análisis, como la revisión asistida mientras está apagada, aparecen como no disponibles. La captura del navegador y el aviso de cookies se muestran en curso mientras el navegador trabaja. Localizar y visitar también se muestran en curso mientras avanza la medición de red: Localizar termina en cuanto la web resuelve (parcial si falla el DNS pero otras comprobaciones responden), y visitar se abre en ese momento y termina al acabar sus comprobaciones.

La fase de consentimiento se cierra con un solo resultado que combina la lectura posterior al rechazo y la etapa de consentimiento: completa si la etapa decide, parcial si no decide (o no se pudo leer la política) y fallida si las cargas de la etapa fallan. El progreso solo usa las fases y códigos del vocabulario cerrado; una salida fuera de él no llega a la vista. Si el worker recibe un progreso inválido, cierra el análisis con un fallo de informe bajo el lease, en vez de dejar que el lease caduque. Un procesador que no confirma su parada también cierra el análisis con un fallo de captura antes de detener el worker. La especificación completa está en `agentic-guidelines/desarrollo-seguro/public-audit-v2-consent-progress-and-job-close.md`.
