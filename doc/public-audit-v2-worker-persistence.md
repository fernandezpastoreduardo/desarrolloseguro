# Persistencia V2 de auditorías públicas

El Worker V2 accede a los trabajos mediante funciones SQL con lease: reclamar un trabajo, renovar el lease, informar progreso, recuperar leases caducados y registrar fallos públicos permitidos. No cambia el estado de finalización con una operación separada.

Los informes V2 se validan contra `RunV2`, los hechos deterministas y las reglas causales versionadas de Core; el store no acepta validadores suministrados por quien lo llama. El tamaño se comprueba antes de serializar el agregado y se rechazan ciclos, accesores y estructuras JSON no simples. Después se publica mediante `ds_publish_public_audit_report_v2_under_lease`, que persiste el agregado y finaliza el trabajo de forma atómica. La captura bruta no se guarda; el límite del agregado persistido es 16 MiB por análisis.

El rol `ds_worker` recibe ejecución solo para las funciones necesarias. No puede encolar solicitudes públicas, llamar a la finalización directa ni escribir en las tablas de trabajos o informes. La API y la vista `/app/v2/` mantienen sus contratos de lectura independientes.

Esta capa no activa todavía una solicitud pública nueva ni conecta la captura real al entrypoint del Worker.
