# T12-C4: publicación atómica del resultado público

## Objetivo y límites

Este incremento persiste un informe público válido y termina el trabajo
correspondiente como una sola operación PostgreSQL. Su aplicación no cambia
`ds_scan_jobs`, sus funciones, el worker legacy, datos privados, informes
históricos, certificación ni sello. El resultado se persiste únicamente en
`ds_public_audit_reports` y en la cola nueva `ds_public_audit_jobs`.

El DTO se valida con `parsePublicAuditPublishedReportV1` antes de llamar a SQL.
Solo se publican informes `complete` o `incomplete`. Un trabajo `failed` termina
con causa allowlisted, `report_id IS NULL`, sin fila en historial y sin DTO
fallido persistido. La pérdida de lease cancela la ejecución y no publica un
informe tardío.

## Operación atómica

Crear una función SQL `SECURITY DEFINER`, con `search_path` fijo, que reciba
`job_id`, `lease_token` y el DTO validado. La función devuelve el `report_id`
confirmado o falla con un error cerrado. Debe:

1. Comprobar la forma y campos indexados del DTO y exigir estado `complete` o
   `incomplete`; derivar `reportId`, `runId`, hostname y estado del DTO, sin
   aceptar valores paralelos que puedan discrepar.
2. Bloquear la fila del trabajo `FOR UPDATE`; comprobar que existe, corresponde
   al perfil `public-audit-v1`, está `running`, coincide con el token de lease
   recibido y que `lease_until > clock_timestamp()`.
3. Exigir que `job.hostname = report.hostname`, y que el `runId`, estado y
   `reportId` del resultado se vinculan a ese mismo trabajo. El dominio debe
   existir y no estar excluido, conforme al writer vigente.
4. Insertar el DTO mediante la lógica idempotente de
   `ds_store_public_audit_report(jsonb)` y terminar el trabajo mediante la
   lógica de `ds_finish_public_audit(...)`, preservando sus validaciones y
   fencing actuales. Ambos cambios ocurren en la transacción de una única
   llamada SQL; no se implementa una transacción con varios `Pool.query`.
5. Si la finalización informa lease/token vencido o no actualiza exactamente un
   trabajo, elevar excepción para revertir también la escritura del informe.
   Un UUID reutilizado con contenido distinto, asociación cruzada o cualquier
   error SQL revierte toda la operación.

Un reintento idéntico tras una respuesta de red perdida debe ser idempotente:
si la fila de trabajo ya terminó y conserva exactamente el mismo estado,
hostname, `runId` y `reportId`, y el informe persistido tiene igualdad
estructural/de valor JSONB de PostgreSQL (el orden de claves no afecta la
comparación), devolver el mismo `reportId` sin mutar filas. Si el trabajo sigue
activo, se requiere el lease vigente. Todo reintento con otros datos falla de
forma segura. La comparación no debe omitir campos del DTO.

El runtime no puede ejecutar directamente la función genérica
`ds_finish_public_audit`, porque acepta estados exitosos y permitiría asociar
una fila previamente escrita sin pasar por publicación atómica. Revocar su
EXECUTE de `ds_public_worker`, `ds_worker` y `PUBLIC`. El publisher atómico,
como función `SECURITY DEFINER` propiedad de `ds_migrator`, puede invocarla
internamente para complete/incomplete, dentro de su transacción.

Para fallos, exponer una función `SECURITY DEFINER` restringida, por ejemplo
`ds_fail_public_audit(job_id, lease_token, error_code)`, que internamente llame
al helper terminal con valores fijos `state='failed'`, `run_id=NULL` y
`report_id=NULL`. La función valida lease y causa allowlisted; no llama al
writer de informes. Solo `ds_public_worker` puede ejecutarla. No aceptar estado,
runId o reportId como argumentos de esa interfaz. Las rutas de lectura solo
exponen informes complete/incomplete, y el estado de trabajo `failed` no exige
ni devuelve `reportId`.

## Roles y separación

- Solo `ds_public_worker` puede ejecutar la nueva función atómica, la función
  restringida de fallo y las otras operaciones de trabajo público que ya le
  asigna `public-audit-queue-contract-v1.md`. No ejecuta la función genérica
  `ds_finish_public_audit`.
- Revocar a `ds_public_worker` y `ds_worker` EXECUTE sobre el writer público
  independiente. La función atómica, bajo `ds_migrator`, invoca internamente
  el writer existente. Ningún rol de runtime recibe SELECT/DML directo sobre
  `ds_public_audit_reports` o `ds_public_audit_jobs`.
- `ds_worker` conserva intactos sus grants de cola, ejecución y finalización
  privados. El store público no tiene consumidores en la composición privada;
  el worker privado persiste mediante funciones legacy separadas. Las pruebas
  deben demostrar este aislamiento antes de cambiar ACL.
- `ds_api` conserva solo sus funciones dedicadas de lectura/admisión; `ds_read`
  no accede a las tablas nuevas; `ds_retention` conserva solo los purgados; y
  `ds_migrator` es propietario de las tablas y funciones.
- Revocar EXECUTE a `PUBLIC` en la nueva función y fijar esquema y
  `search_path`. No crear grants heredados que permitan evadir la operación
  atómica.

## Alcance de implementación y aceptación

La implementación usará la siguiente migración aditiva disponible; no editará
085–088 ni las funciones legacy. Ajustará el registro de migraciones, stores,
provisionamiento local/producción y documentación humana correspondiente.
Cambiará primero las especificaciones; no requiere dependencias externas.
La migración impedirá nuevas filas `failed` en el store/historial. No borrará
informes preexistentes: si detecta alguno, se detendrá con un error claro para
revisar los registros sin pérdida histórica antes de aplicar el cambio.

Pruebas PostgreSQL reales en base aislada deben verificar:

1. Lease activo válido persiste el informe y termina el trabajo en la misma
   operación; `complete` e `incomplete` enlazan hostname, runId y reportId.
2. Lease/token vencido o antiguo revierte cualquier fila de informe y deja el
   trabajo intacto; un conflicto de UUID/contenido, host, estado o runId
   tampoco deja filas parciales.
3. Reintento idéntico concurrente o tras resultado de red incierto devuelve el
   mismo reportId; el mismo UUID con contenido diferente se rechaza.
4. `failed` se finaliza solo con error allowlisted y reportId nulo; no crea ni
   aparece en historial como informe.
5. El ACL de base demuestra que `ds_public_worker` no puede ejecutar la función
   genérica `ds_finish_public_audit` ni finalizar `complete`/`incomplete` por
   una ruta alternativa; sí puede usar el publisher atómico y la interfaz
   `ds_fail_public_audit` sin parámetros de estado/run/report. La función
   restringida rechaza causas no allowlisted y cualquier intento de asociar
   informe. Ningún rol runtime puede invocar el writer independiente ni leer/
   escribir tablas directamente. `ds_worker` mantiene todas las operaciones
   privadas previas; el test de regresión privada demuestra que el cambio de
   ACL no altera esas rutas.
6. API/read/retention/PUBLIC conservan exclusivamente sus permisos previos
   declarados para las funciones públicas; roles de runtime sin DML directo.
7. El store TypeScript llama a una única función SQL tras validar DTO/UUID;
   pruebas unitarias cubren payload inválido y respuesta SQL malformada.

Ejecutar pruebas de migración, contrato ACL, informe/job PostgreSQL, suite de
persistencia, typecheck, lint y `git diff --check`. No habilitar tráfico público
ni desplegar desde C4; el recorrido integrado y corte siguen sujetos a C5,
T12-D/E y sus gates.
