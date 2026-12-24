# Rotación de logs del host: journald y ventana de la BD

Estado: implementado como scripts listos para que los ejecute la sesión central con autorización del usuario.
Nada de esto se ha aplicado en ningún host. Los scripts se han probado solo con dobles de `docker` y `systemctl`
en un directorio temporal propio de cada prueba.

## Alcance

1. **journald** (`scripts/ops/journald-limits.sh`): límites del journal del host mediante un drop-in reversible.
   Plantilla: `deploy/ops/journald-limits.conf` (`SystemMaxUse=1G`, `MaxRetentionSec=21d`, `MaxFileSec=1d`;
   edad máxima ≈ 22 días).
2. **Contenedor de la BD** (`scripts/ops/db-log-window.sh`): recreación en una ventana corta para que el json-file de
   `development-security-database` tome el límite de rotación (`max-size 50m`, `max-file 5`,
   `docker/log-rotation/compose.db-logging.yaml`). Antes de recrear, `scripts/ops/db-backup-verify.sh` hace un volcado
   y lo restaura en un contenedor temporal propio para comprobar esquema y recuento de filas por tabla.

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

## Orden de la ventana (`db-log-window.sh apply`)

1. Confirmación y ventana. Si no, rc 2 o 4 sin efectos.
2. Un único contenedor de la BD en el proyecto. Si no, rc 2.
3. Si el límite ya está aplicado: `already_applied`, rc 0, sin backup ni recreación.
4. Backup verificado con `db-backup-verify.sh backup`. Si no verifica: rc 3, sin recrear nada.
5. `docker compose -f base -f db-logging.yaml up -d --no-deps --force-recreate <bd>`.
6. Salud `healthy` dentro de `DS_OPS_HEALTH_TIMEOUT_S`. Si no: vuelta atrás, rc 5.
7. Comprobaciones: el LogConfig del contenedor contiene `max-size 50m` y `max-file 5` (si no, vuelta atrás, rc 6),
   y `DS_OPS_MIGRATION_CHECK_CMD` sale con 0 (si no, vuelta atrás, rc 6).

La vuelta atrás recrea con la configuración base del compose. Si tampoco queda sana, sale con rc 7 para intervención manual.
`rollback` hace solo la vuelta atrás. **No restaura datos**: para eso está el backup verificado.

## Prerrequisitos antes de aplicar (decisiones que tomar)

- **Override y despliegue (riesgo 1).** Cualquier cambio de configuración de la BD hace que Compose la recree en el
  siguiente despliegue, esté o no el override. Por eso el override no va en `compose.production.yaml`. Lo que hay:
  `scripts/ops/db-recreate-guard.sh` compara el hash de configuración del contenedor en marcha
  (`com.docker.compose.config-hash`) con el que produce `docker compose config --hash` para los ficheros del despliegue.
  Si difieren, sale con rc 1 y `db_guard=blocked`. Probado solo con dobles.
  **Sin resolver todavía**: el guardia no está conectado al despliegue. Hay que decidir (a) que el despliegue cargue
  `compose.db-logging.yaml` además de `compose.production.yaml` y (b) llamar al guardia antes de cualquier `up`,
  para que el despliegue falle en vez de recrear la BD. Ambos cambian el despliegue de producción y no se han hecho.
  Hasta entonces, no aplicar la ventana.
- **Ventana frente a la decisión de E2 (riesgo 2).** La rama `nodo/E2` dejó la decisión del desarrollador de que la BD
  no se recree nunca. La ventana que autoriza el usuario sustituye a esa decisión **solo para esta vez** (una aplicación
  de `db-log-window.sh`). No cambia la regla general: la recreación posterior requiere nueva autorización.
- **Límite de tamaño, no de edad.** La rotación por tamaño no acota por sí sola los 30 días del fichero activo.
  Ese plazo depende de recrear en ventana periódica, que este script no programa.
- **journald es del host.** `SystemMaxUse` y `MaxRetentionSec` afectan a los logs de todos los servicios del VPS.
- **Backups con datos personales.** Los volcados de la BD se guardan en `DS_OPS_BACKUP_DIR` (modo 600). Su plazo de
  conservación no está fijado.
- **Comprobación de migraciones.** `DS_OPS_MIGRATION_CHECK_CMD` debe proporcionarla el proyecto; no existe ninguna en el repo.

## No verificado

- No se ha ejecutado contra docker, journald ni systemd reales, ni contra ningún servidor.
- No se ha comprobado que la imagen de la BD arranque con `POSTGRES_HOST_AUTH_METHOD=trust` en un contenedo
  sin red, ni que `pg_dump`/`psql` por socket (`/run/postgresql`) funcionen con el `pg_hba` del proyecto.
- Los nombres de las variables de entorno y los códigos de salida se han verificado solo con las pruebas de
  `scripts/ops/ops-log-rotation.spec.mjs`.
