# Rotación de logs del host: journald, ventana de la BD, guardia y copias

Estado: scripts listos. **Nada de esto se ha aplicado en ningún host.** Se han probado solo con dobles de `docker` y
`systemctl` en directorios temporales propios de cada prueba (`scripts/ops/ops-log-rotation.spec.mjs` y
`scripts/ops/ops-deploy-contract.spec.mjs`).

## Alcance

1. **journald** (`scripts/ops/journald-limits.sh`): límites del journal del host mediante drop-in reversible.
   Qué se pierde y cómo volver atrás: `ops-journald-guia.md`.
2. **Contenedor de la BD** (`scripts/ops/db-log-window.sh`): recreación única en una ventana corta para que el json-file
   de `development-security-database` tome la rotación (`max-size 50m`, `max-file 5`,
   `docker/log-rotation/compose.db-logging.yaml`).
3. **Guardia y despliegue** (`scripts/ops/db-recreate-guard.sh` dentro de `scripts/deploy-development-security-analysis.sh`):
   el despliegue comprueba antes de cualquier `up` que no recrearía la BD, y carga el override solo cuando corresponde.
4. **Copias** (`scripts/ops/db-backup-verify.sh backup` y `scripts/ops/db-backup-purge.sh`): volcado verificado antes
   de recrear, y purga de las copias más antiguas que el plazo.

## Modos y seguridad

- Por defecto no hay efectos (`dry-run` y `plan`).
- Aplicar exige el modo `apply` y una confirmación en variable de entorno: `DS_OPS_CONFIRM=APLICAR-JOURNALD`,
  `REVERTIR-JOURNALD` o `RECREAR-BD-LOGS`.
- La ventana de la BD exige la hora UTC dentro de `DS_OPS_WINDOW_UTC` (formato `inicio-fin`).
- Idempotentes: un segundo `apply` no reinicia journald ni recrea la BD (`unchanged`, `already_applied`).
- Ningún script usa `down`, `-v`, `volume rm`, `system prune` ni `image rm`. La recreación con `--force-recreate`
  conserva el volumen de datos.
- La salida solo muestra claves, rutas y hashes: nunca contraseñas ni contenido de datos.
- Las variables obligatorias no tienen valor por defecto: una configuración incompleta falla.

## Override, marcador y despliegue

El override pone en el servicio de la BD un label `ds.ops.log-rotation=v1`. Ese label es el **marcador**: solo lo tiene
un contenedor recreado por la ventana.

- **Antes de la ventana**: el guardia ve que el contenedor no tiene marcador, calcula el hash con
  `compose.production.yaml` solo, y lo compara con el del contenedor. Coinciden: `db_guard=ok mode=base`. El despliegue
  no añade el override.
- **Después de la ventana**: el contenedor tiene marcador. El guardia calcula el hash con los dos ficheros y coincide:
  `db_guard=ok mode=log-override`. El despliegue añade el override a todas sus órdenes `docker compose`.
- **Deriva**: si la configuración de la BD en el compose cambia sin ventana, el hash no coincide: `db_guard=blocked`,
  rc 1, y el despliegue aborta (rc 4) antes de levantar nada.
- **Marcador desconocido** (cualquier valor distinto de `v1`): rc 2 y el despliegue aborta.

Un despliegue normal **no recrea la BD**: sus órdenes `up` no incluyen el servicio de la BD. La prueba de contrato
`ops-deploy-contract.spec.mjs` ejecuta el bloque `db-gate` y las órdenes `docker compose` reales del despliegue contra un
doble con estado, antes y después de la ventana, y comprueba que no hay recreación ni bloqueo.

Si se hace `rollback`, la BD vuelve a la configuración base sin marcador. El siguiente despliegue vuelve a calcular modo
`base` y pasa.

## Orden de la ventana (`db-log-window.sh apply`)

1. Confirmación y ventana. Si no, rc 2 o 4 sin efectos.
2. Un único contenedor de la BD en el proyecto. Si no, rc 2.
3. Si el límite ya está aplicado: `already_applied`, rc 0, sin backup ni recreación.
4. Backup verificado con `db-backup-verify.sh backup`. Si no verifica: rc 3, sin recrear nada.
5. `docker compose -f base -f db-logging.yaml up -d --no-deps --force-recreate <bd>`.
6. Salud `healthy` dentro de `DS_OPS_HEALTH_TIMEOUT_S`. Si no: vuelta atrás, rc 5.
7. Comprobaciones: el LogConfig del contenedor contiene `max-size 50m` y `max-file 5` (si no, vuelta atrás, rc 6), y
   `DS_OPS_MIGRATION_CHECK_CMD` sale con 0 (si no, vuelta atrás, rc 6).

La vuelta atrás recrea con la configuración base del compose. Si tampoco queda sana, sale con rc 7 para intervención
manual. `rollback` hace solo la vuelta atrás. **No restaura datos**: para eso está el backup verificado.

## Comprobación de migraciones (`DS_OPS_MIGRATION_CHECK_CMD`)

Valor previsto: `scripts/ops/migrations-check.sh`, que ejecuta el mismo comando que `pnpm run migrations:check`
(`node scripts/check-migration-registry.mjs`). **Es estática**: compara el registro de migraciones con los `.sql`. No mira
la BD viva. La aplicación real de migraciones en cada despliegue la hace el servicio `development-security-migrate`.

## Copias de la BD: plazo y purga

- Plazo: `OPS_BACKUP_RETENTION_DAYS=30` en `scripts/ops/lib-ops.sh`, única definición. **Provisional**: pendiente de
  aprobación jurídica (`textos-a-comprobar-por-el-abogado.md`).
- `db-backup-purge.sh` borra volcados y manifiestos más antiguos que el plazo, según la fecha del nombre
  `db-AAAAMMDDTHHMMSSZ`. Solo toca esos ficheros.
- **Excepción**: conserva siempre la copia verificada más reciente, aunque supere el plazo. La salida indica cuál con
  `kept_latest_verified=`.
- La purga **no está programada**. Ejecutarla o programarla es decisión del operador.

## Prerrequisitos antes de aplicar en un host

- Aprobación del usuario para cada paso que cambia el host: journald, la ventana de la BD y el despliegue con el nuevo
  guardia.
- Ventana de la BD frente a la decisión de E2 (`nodo/E2`): la BD «nunca se recrea». La ventana que autoriza el usuario
  sustituye esa decisión **solo para esta aplicación**. No cambia la regla general: otra recreación requiere nueva
  autorización.
- Límite de tamaño, no de edad: la rotación por tamaño no acota por sí sola los 30 días del fichero activo. Ese plazo
  depende de recrear en ventana periódica, que este diseño no programa.
- Los hosts que ejecutan el despliegue desde otra copia del repositorio (el workflow de CI llama a `deploy $GITHUB_SHA`
  por SSH al host) deben tener el mismo `scripts/deploy-development-security-analysis.sh`. **No verificado**: el comando
  forzado del host no está en este repositorio.

## No verificado

- No se ha ejecutado contra docker, journald ni systemd reales, ni contra ningún servidor.
- No se ha comprobado que la imagen de la BD arranque con `POSTGRES_HOST_AUTH_METHOD=trust` en un contenedor sin red, ni
  que `pg_dump` y `psql` por socket (`/run/postgresql`) funcionen con el `pg_hba` del proyecto.
- El efecto real de los límites en journald (`systemd-analyze cat-config`) no se ha comprobado.
- No se ha probado el despliegue entero (`scripts/deploy-development-security-analysis.sh`): necesita root, `/opt` y
  el resto del host. La prueba de contrato ejecuta su bloque `db-gate` y sus órdenes `docker compose`, no el resto.
- El lab de auditoría (`scripts/run-development-security-public-audit-lab-04.sh`) usa su propio proyecto Compose
  (`ds-public-audit-lab-<id>`) y su propia BD efímera. No carga el override: no es el despliegue de producción.
