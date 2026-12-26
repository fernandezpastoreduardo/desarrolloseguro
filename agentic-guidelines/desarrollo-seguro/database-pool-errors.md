# Errores del pool de PostgreSQL

Al recrear la base de datos, `api` y `worker` se cayeron con «Unhandled 'error' event» en el pool de `pg` y los
reinició Docker. Un pool emite `error` cuando falla una conexión en reposo; una conexión prestada (transacción) lo
emite en el propio cliente. Sin oyente, Node termina el proceso.

## Comportamiento

- Todo proceso que crea un pool llama a `observeDatabasePoolErrors` (`persistence/src/database-pool-errors.ts`) justo
  después de crearlo: `api`, `worker`, `visual_evidence_access`, `retention_scheduler`,
  `certification_scheduler`, `provisioner` y `production_provisioner`. Coordinador y auditores no abren conexiones.
- El proceso no termina por el error del pool. `pg` descarta la conexión rota y abre otra en la siguiente consulta; la
  operación que estaba en curso falla y la trata su llamador como hasta ahora.
- Cada fallo escribe en la salida de error una línea JSON: `event` (`ds_database_pool_error`), `process`,
  `connectionState` (`idle` o `in_use`), `cause`, `code`, `errorType` y `observedAt`.
- `cause` es `server_error` (PostgreSQL envió el error; `code` es el SQLSTATE, p. ej. `57P01`), `socket_error`
  (`code` es el errno, p. ej. `ECONNRESET`), `connection_terminated` (corte sin aviso) o `unclassified`.
- Nunca se registra el objeto de error ni su mensaje: `pg` les adjunta el cliente, con sus parámetros de conexión.

## Criterios de aceptación

- Con PostgreSQL 19, terminar la conexión en el servidor (en reposo y prestada) y cortar el socket no derriban el
  proceso, dejan su línea y la consulta siguiente funciona con una conexión nueva.
- Ningún `new Pool(` de producción queda sin observador (prueba de guarda).
- La línea no contiene contraseña, usuario, host, base de datos ni texto SQL.
