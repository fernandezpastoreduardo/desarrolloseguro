# Pruebas PostgreSQL del lease de la cola de auditoría pública V2

Estado: especificación de pruebas (sin cambio de producto ni de migraciones).

## Alcance
Comportamiento real, en PostgreSQL, de las funciones de lease de `public.ds_public_audit_jobs` usadas por el worker V2:
`ds_claim_next_public_audit`, `ds_renew_public_audit_lease`, `ds_update_public_audit_progress`, `ds_fail_public_audit`
(que delega en `ds_finish_public_audit`) y `ds_recover_expired_public_audits`.

Fuera de alcance: migraciones, `PostgresPublicAuditJobStore` (ya cubierto por pruebas unitarias), publicación de informes.

## Comportamiento esperado (criterios de aceptación)
1. Un token de lease obsoleto no renueva, no actualiza progreso y no cierra un trabajo en curso; el trabajo conserva su token.
2. Con el token correcto pero lease vencido (`lease_until <= ahora`), renovar, progresar y cerrar devuelven `false`; el trabajo queda `running` a la espera de recuperación.
3. La recuperación de leases vencidos con menos de 3 intentos devuelve el trabajo a `queued`, anula el token y conserva `attempts`. Una segunda recuperación no encuentra nada (idempotencia). Una nueva reclamación genera otro token y aumenta `attempts`; el token anterior queda rechazado.
4. Con 3 intentos agotados, la recuperación marca `failed` con `public_error_code = 'lease_expired'` y el trabajo no vuelve a reclamarse.
5. Un trabajo `queued` con 3 intentos no se reclama.
6. El límite de lote de recuperación fuera de 1..100 se rechaza con `invalid_public_audit_recovery_limit`.

## Permisos
El rol `ds_worker` no tiene EXECUTE sobre `ds_finish_public_audit`; el cierre lo hace vía `ds_fail_public_audit` o la publicación bajo lease. Las pruebas usan esas funciones.

## Ejecución
- Archivo: `apps/desarrollo-seguro/persistence/src/public-audit-v2-queue-lease.postgres.spec.ts`.
- Registrado en `scripts/run-postgres-integration.mjs` tras la prueba de retención de evidencias.
- Requiere PostgreSQL loopback aislado (`DS_TEST_POSTGRES_ISOLATED=1`, base `development_security_test_*`), como el resto de pruebas `*.postgres.spec.ts`.
