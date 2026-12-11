# Adaptador de trabajos de auditoría pública

El paquete `@desarrolloseguro/persistence/public-audit-jobs` contiene el
adaptador PostgreSQL dedicado a la cola `public-audit-v1`. Mantiene la cola y
las funciones legacy de escaneo fuera de este contrato.

`PostgresPublicAuditJobStore` expone operaciones de lectura de estado y de
worker: `readJob`, `claimNext`, `renewLease`, `updateProgress`, `recoverExpired`
y `finish`. Las llamadas usan funciones PostgreSQL con permisos limitados; el
adaptador no escribe directamente en tablas. El estado leído omite URL, token
de lease, intentos y evidencia. El progreso solo contiene etapa y código
allowlisted.

Cada proceso debe recibir una conexión con su rol mínimo. El rol API puede
consultar el estado filtrado por hostname e identificador. El rol
`ds_public_worker` puede reclamar y actualizar trabajos de la cola pública; el
worker legacy no obtiene esas funciones. La validación TypeScript de una
respuesta no sustituye los permisos y el fencing aplicados en PostgreSQL.

La operación de admisión aún no forma parte del adaptador: está pendiente de
cerrar la normalización de URLs respecto a query y fragmento. Cuando se decida,
se añadirá conforme al contrato API aprobado.
