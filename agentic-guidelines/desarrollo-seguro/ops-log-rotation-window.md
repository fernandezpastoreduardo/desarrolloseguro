# Rotación de logs del host: journald, ventana de la BD, guardia y copias

Estado en el VPS (dato comunicado por la sesión central el 2026-12-26; no comprobado desde este repositorio):

| Pieza | Estado |
|---|---|
| journald, 21 días | **Aplicado** por la central, con las mismas cifras que `deploy/ops/journald-limits.conf`. |
| syslog, 3 semanas | **Aplicado** por la central. El repositorio no contiene esa configuración. |
| Ventana de la BD | **Sin aplicar.** El log actual del contenedor de la BD tiene datos desde el 21/11: más de 35 días. |
| Guardia en el despliegue | Sin desplegar: llega con esta rama. |

Los scripts se prueban con dobles de `docker` y `systemctl` en directorios temporales propios de cada prueba
(`scripts/ops/ops-log-rotation.spec.mjs` y `scripts/ops/ops-deploy-contract.spec.mjs`); la ventana, además, con Docker y
Compose reales en un laboratorio efímero, con la copia de `db-backup-verify.sh` vigente.

## Alcance

1. **journald** (`scripts/ops/journald-limits.sh`): límites del journal del host mediante drop-in reversible.
   Qué se pierde y cómo volver atrás: `ops-journald-guia.md`.
2. **Contenedor de la BD** (`scripts/ops/db-log-window.sh`): recreación única en una ventana corta para que el json-file
   de `development-security-database` tome la rotación (`max-size 50m`, `max-file 5`,
   `docker/log-rotation/compose.db-logging.yaml`).
3. **Guardia y despliegue** (`scripts/ops/db-recreate-guard.sh` dentro de `scripts/deploy-development-security-analysis.sh`):
   el despliegue comprueba antes de cualquier `up` que no recrearía la BD, y carga el override solo cuando corresponde.
4. **Copia previa** (`scripts/ops/db-backup-verify.sh backup`): volcado cifrado y verificado antes de recrear (clave
   `DS_OPS_BACKUP_KEY_FILE`). Las copias, su plazo y su purga diaria se definen en `ops-backup-cifrado.md`; la ventana no
   añade ninguna programación propia.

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

## Copia previa a la ventana

La ventana usa el mismo `db-backup-verify.sh` que la copia diaria. Si la copia diaria está instalada en el host, pasa a
la ventana el mismo `DS_OPS_BACKUP_DIR` y la misma clave (`/etc/ds-backup/ds-backup.env`): así la copia previa queda bajo
la purga diaria y no se crea una segunda clave. Para restaurar, `db-backup-restore.sh` (`ops-backup-cifrado.md`).

## Prerrequisitos antes de aplicar en un host

- Aprobación del usuario para cada paso pendiente que cambia el host: la ventana de la BD y el despliegue con el nuevo
  guardia.
- Ventana de la BD frente a la decisión de E2 (`nodo/E2`): la BD «nunca se recrea». La ventana que autoriza el usuario
  sustituye esa decisión **solo para esta aplicación**. No cambia la regla general: otra recreación requiere nueva
  autorización.
- Límite de tamaño, no de edad: la rotación por tamaño no acota por sí sola los 30 días del fichero activo. La
  recreación de la ventana elimina el log acumulado (incluido lo anterior al 21/11 y posterior), pero solo esa vez; el
  plazo depende de recrear periódicamente, que este diseño no programa. Con esto **no** queda cumplida la condición de
  «rotación forzada de los ficheros activos» del dictamen 29 E.3, y la política de privacidad publicada no cambia.
- Los hosts que ejecutan el despliegue desde otra copia del repositorio (el workflow de CI llama a `deploy $GITHUB_SHA`
  por SSH al host) deben tener el mismo `scripts/deploy-development-security-analysis.sh`. **No verificado**: el comando
  forzado del host no está en este repositorio.

## Ventana manual: guía paso a paso (OPS2)

Quién la ejecuta: el operador, a mano, en el host. El despliegue normal (`deploy-development-security-analysis.sh`)
no la ejecuta ni levanta la BD: todas sus órdenes compose son `--no-deps` y ninguna nombra la BD. Por eso una BD
creada con una configuración antigua no bloquea un despliegue normal; el guardia lo informa (`db_guard=blocked`) y el
despliegue continúa (`db_guard_drift_not_targeted`). Si una orden llegara a nombrar la BD, `DEPLOY_TARGETS_DB=1` hace
que el drift aborte antes de cualquier `up`.

Desde qué directorio: desde el directorio de la **release que quedará activa** (`/opt/desarrollo-seguro/releases/<release>`).
Su `compose.production.yaml` y su `docker/log-rotation/compose.db-logging.yaml` son los que la BD queda usando.
Nombre de proyecto de Compose: `desarrollo-seguro`. La ventana recrea la BD con esa configuración, no con la de la
release que se estaba ejecutando.

Variables: las `DS_OPS_*` se pasan en la propia sesión del operador (ver «Variables» en `scripts/ops/db-log-window.sh`).
El despliegue no necesita ninguna variable nueva: solo `AUDIT_ALLOWED_NETWORKS` y `DS_HOST_PUBLIC_IPV4`.

Clave de las copias: `DS_OPS_BACKUP_KEY_FILE` es obligatoria en `plan`, `apply` y `rollback`. Es una ruta fuera del
repositorio y de las releases. Si el fichero no existe, `apply` la genera: cópiala fuera del host antes de depender de
las copias (`ops-backup-cifrado.md`).

Pasos (con `R` = directorio de la release):

1. `cd R`
2. Plan, sin efectos: `DS_OPS_PROJECT=desarrollo-seguro DS_OPS_COMPOSE_FILE=$R/compose.production.yaml
   DS_OPS_LOG_OVERRIDE_FILE=$R/docker/log-rotation/compose.db-logging.yaml DS_OPS_DB_SERVICE=development-security-database`
   más el resto de `DS_OPS_*` de producción → `bash scripts/ops/db-log-window.sh plan`. Debe salir `state=pending` o `already_applied`.
3. Aplicar, solo dentro de `DS_OPS_WINDOW_UTC`: `DS_OPS_CONFIRM=RECREAR-BD-LOGS` → `bash scripts/ops/db-log-window.sh apply`.
   Hace copia verificada, recrea con el override, comprueba salud y migraciones. Si algo falla, revierte o no toca la BD.
4. Comprobación: el contenedor lleva `ds.ops.log-rotation=v1` y los despliegues siguientes muestran `db_guard=ok mode=log-override`.
5. Vuelta atrás, si hace falta: `bash scripts/ops/db-log-window.sh rollback` (no restaura datos: para eso está la copia verificada).

Espacio libre: el despliegue aborta antes de construir si hay menos de 10 GB libres (`scripts/ops/disk-free-guard.sh`).

## No verificado

- Docker y Compose reales: probados en un laboratorio efímero (proyecto único, recursos etiquetados, limpieza por nombre).
  El laboratorio incluye la copia cifrada, su restauración y el borrado del volumen de la restauración. No se ha probado
  journald ni systemd reales, ni ningún servidor. La BD del lab usa la imagen declarada en el repo y
  las aplicaciones son stand-ins: el despliegue completo no se ha ejecutado.
- El efecto real de los límites en journald (`systemd-analyze cat-config`) no se ha comprobado.
- No se ha probado el despliegue entero (`scripts/deploy-development-security-analysis.sh`): necesita root, `/opt` y
  el resto del host. La prueba de contrato ejecuta su bloque `db-gate` y sus órdenes `docker compose`, no el resto.
- El lab de auditoría (`scripts/run-development-security-public-audit-lab-04.sh`) usa su propio proyecto Compose
  (`ds-public-audit-lab-<id>`) y su propia BD efímera. No carga el override: no es el despliegue de producción.
