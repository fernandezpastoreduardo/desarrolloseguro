# Adaptador de trabajos públicos de auditoría v1

## Alcance

Definir la capa TypeScript para las funciones PostgreSQL aditivas de
`public-audit-queue-contract-v1.md`. `PostgresPublicAuditJobStore` opera
exclusivamente sobre `ds_public_audit_jobs` y sus funciones dedicadas. No
implementa ni envuelve `PostgresScanStore`, `PostgresScanJobLeaseStore`,
`ds_scan_jobs` o las rutas HTTP. La composición API podrá usar admisión/lectura;
un proceso público podrá usar lease/progreso/finalización con su propio rol.

## Métodos y datos

- **Admisión/enqueue queda aplazada** hasta que el desarrollador confirme la
  normalización de URL respecto a query y fragmento. No fijar ni cambiar esa
  política aquí. La API puede validar URLs conforme al contrato que se acuerde;
  el adaptador no implementa por ahora `enqueue`.
- `readJob(hostname, jobId)` valida hostname y UUID antes de consultar
  `ds_read_public_audit_job(text,uuid)`. Devuelve `null` si no existe/no está
  visible; si hay fila, comprueba los campos indexados, el perfil fijo, estados,
  timestamps, progreso allowlisted y referencia terminal antes de proyectar un
  snapshot seguro. En `queued`, `startedAt` es null antes del primer claim y
  conserva la hora del primer claim después de un retry; `finishedAt` es null
  mientras espera. No devuelve URL, lease token, número de intentos ni evidencia.
- `claimNext(leaseDurationMs)` valida el rango 30 000–600 000 y llama solo a
  `ds_claim_next_public_audit(integer)`. Convierte la fila a
  `ClaimedPublicAuditJobV1` (`jobId`, `hostname`, perfil fijo, `targetUrl`,
  `leaseToken`). La fecha límite de lease se administra en SQL y no se devuelve
  por la función contractual actual.
- `renewLease(jobId, leaseToken, leaseDurationMs)` devuelve el booleano de la
  función dedicada y rechaza argumentos mal formados antes de SQL.
- `updateProgress(jobId, leaseToken, progress)` admite solo las etapas y códigos
  cerrados de `public-audit-queue-contract-v1.md`; serializa el objeto exacto
  `{ stage, code }` y nunca acepta texto, URLs ni propiedades extra.
- `recoverExpired(limit)` valida 1–100 y devuelve el número entero de trabajos
  recuperados por `ds_recover_expired_public_audits(integer)`.
- `finish(jobId, leaseToken, state, errorCode, runId, reportId)` valida la
  combinación terminal y llama solo a `ds_finish_public_audit(...)`; devuelve
  `false` cuando ya no posee el lease. No escribe el informe: este debe haberse
  persistido y validado antes.

## Aislamiento

- El módulo se exporta como subruta
  `@desarrolloseguro/persistence/public-audit-jobs`; la raíz actual de
  `@desarrolloseguro/persistence` sigue exportando únicamente el store legacy.
- El adaptador solo emite las seis sentencias `SELECT public.ds_*_public_audit*`
  documentadas arriba. Nunca usa SQL dinámico, tablas directas, funciones
  `ds_*_scan`, informes legacy ni datos de auditoría privada.
- La autorización se aplica en PostgreSQL, no por una bandera TypeScript:
  `ds_api` puede ejecutar la lectura de estado; su permiso de admisión por
  `ds_enqueue_public_audit` se usará desde otro adaptador después de resolver la
  normalización de URL. `ds_public_worker` puede ejecutar
  claim/renew/progress/recovery/finish; los roles legacy no pueden invocar las
  funciones públicas y ningún runtime tiene DML directo a la tabla. El mismo
  adaptador puede compartirse como código, pero cada proceso recibe un pool con
  el rol mínimo correspondiente.
- Las respuestas de SQL se consideran entradas no confiables y se validan
  antes de devolverlas al consumidor. Errores SQL no se convierten en estados
  de éxito ni se oculta la pérdida de lease.

## Pruebas y aceptación

1. Pruebas unitarias fijan la función y parámetros exactos de los seis métodos
   de worker/lectura, las validaciones previas, el mapeo estricto de filas y el
   rechazo de perfiles, estados, fechas, UUID o progreso divergentes; queued
   tras retry conserva `startedAt` y `finishedAt` permanece nulo.
2. Ningún test/mock demuestra por sí solo ACL. El test PostgreSQL opt-in aplica
   la migración 086 mediante la provisión en base temporal y ejercita lectura
   con `ds_api` y las cinco operaciones worker con `ds_public_worker`, además
   de denegaciones cruzadas y fencing con token vencido. Enqueue se añade
   cuando se cierre la decisión de normalización de URL.
3. La matriz de roles y la prueba de que `ds_worker` no reclama trabajos
   públicos pertenece a los contratos PostgreSQL de provisión/cola; conservar
   y ejecutar esos tests existentes.
4. No añadir dependencias. Ejecutar módulo de persistencia, typecheck, lint y
   pruebas PostgreSQL opt-in disponibles localmente. Documentar la API interna
   para desarrolladores en `doc/` una vez terminado.
