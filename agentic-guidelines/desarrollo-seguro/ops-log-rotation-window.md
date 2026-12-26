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

- **Cómo compara**: resuelve los montajes relativos contra el directorio de proyecto del contenedor (label
  `com.docker.compose.project.working_dir`), porque cada despliegue llega en una release nueva. Sin esto
  `./docker/postgres-pg_hba.conf` cambiaba de ruta y el guardia salía siempre `blocked`. Aparte compara el contenido de
  `pg_hba.conf` entre las dos releases (`reason=pg_hba_changed`). La retención conserva la release que la BD usa.
- **Antes de la ventana**: sin marcador, compara con `compose.production.yaml` solo. Si la BD se creó con un bloque de
  Compose distinto del actual saldrá `db_guard=blocked`; el despliegue no la nombra y continúa. No se ha comprobado con
  cuál se creó la del VPS.
- **Después de la ventana**: el contenedor tiene marcador. El guardia calcula el hash con los dos ficheros y coincide:
  `db_guard=ok mode=log-override`. El despliegue añade el override a todas sus órdenes `docker compose`.
- **Deriva**: si la configuración de la BD en el compose cambia sin ventana, el hash no coincide: `db_guard=blocked`,
  rc 1. El despliegue actual no nombra la BD, así que lo anota (`db_guard_drift_not_targeted`) y continúa; solo abortaría
  (rc 4) si una orden llegara a nombrarla.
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
4. **Precondiciones** (solo lectura; si falla alguna, rc 8 y no se toca nada), con la configuración nueva y con la de
   vuelta atrás:
   - `DEVELOPMENT_SECURITY_SECRETS_DIR` contiene la contraseña de administración y el certificado y la clave TLS de la BD;
   - el volumen montado es `DS_OPS_DB_VOLUME` (`development-security-postgres-pg19`), y el compose montaría ese mismo;
   - `PGDATA` del compose es el del contenedor que corre, y está dentro del volumen;
   - la imagen del compose es la del contenedor que corre (misma etiqueta y mismo identificador);
   - la base responde y tiene tablas.
5. Backup verificado con `db-backup-verify.sh backup`. Si no verifica: rc 3, sin recrear nada.
6. `docker compose -f base -f db-logging.yaml up -d --no-deps --no-build --pull never --force-recreate <bd>`.
7. Salud `healthy` dentro de `DS_OPS_HEALTH_TIMEOUT_S`. Si no: vuelta atrás, rc 5.
8. El LogConfig contiene `max-size 50m` y `max-file 5`, y la base tiene las mismas tablas que antes. Si no: vuelta
   atrás, rc 6.

La vuelta atrás recrea con la configuración base del compose. Si tampoco queda sana, sale con rc 7 para intervención
manual. `rollback` hace solo la vuelta atrás, con las mismas precondiciones. **No restaura datos**: para eso está el
backup verificado. En el host solo hacen falta `bash`, `docker` y `openssl` (no `node`).

## Copia previa a la ventana

La ventana usa el mismo `db-backup-verify.sh` que la copia diaria. Si la copia diaria está instalada en el host, pasa a
la ventana el mismo `DS_OPS_BACKUP_DIR` y la misma clave (`/etc/ds-backup/ds-backup.env`): así la copia previa queda bajo
la purga diaria y no se crea una segunda clave. Para restaurar, `db-backup-restore.sh` (`ops-backup-cifrado.md`).

**La purga diaria borra la copia previa** en cuanto hay otra verificada más reciente (con la copia instalada, la de las
03:30 UTC siguientes). Si se quiere conservar como punto de vuelta, hay que copiar su `.dump.enc` y su `.manifest` fuera
de `DS_OPS_BACKUP_DIR` antes de esa hora, y borrarlos a mano dentro del plazo de conservación.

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

Variables, en la propia sesión del operador (ver «Variables» en `scripts/ops/db-log-window.sh`). Además de las `DS_OPS_*`:

```bash
export DEVELOPMENT_SECURITY_SECRETS_DIR=/opt/desarrollo-seguro/secrets   # sin ella fallan recreación y vuelta atrás
export DS_OPS_DB_VOLUME=development-security-postgres-pg19
```

Sin `DEVELOPMENT_SECURITY_SECRETS_DIR` el compose busca los secretos en `./.secrets` de la release, que no existe.

Clave de las copias: `DS_OPS_BACKUP_KEY_FILE` es obligatoria en `plan`, `apply` y `rollback`. Es una ruta fuera del
repositorio y de las releases. Si el fichero no existe, `apply` la genera: cópiala fuera del host antes de depender de
las copias (`ops-backup-cifrado.md`).

Pasos (con `R` = directorio de la release):

1. `cd R`
2. Plan, sin efectos (ya comprueba las precondiciones; debe salir `preflight=ok`): `DS_OPS_PROJECT=desarrollo-seguro DS_OPS_COMPOSE_FILE=$R/compose.production.yaml
   DS_OPS_LOG_OVERRIDE_FILE=$R/docker/log-rotation/compose.db-logging.yaml DS_OPS_DB_SERVICE=development-security-database`
   más el resto de `DS_OPS_*` de producción → `bash scripts/ops/db-log-window.sh plan`. Debe salir `state=pending` o `already_applied`.
3. Aplicar, solo dentro de `DS_OPS_WINDOW_UTC`: `DS_OPS_CONFIRM=RECREAR-BD-LOGS` → `bash scripts/ops/db-log-window.sh apply`.
   Hace copia verificada, recrea con el override, comprueba salud y tablas. Si algo falla, revierte o no toca la BD.
4. Comprobación: el contenedor lleva `ds.ops.log-rotation=v1` y los despliegues siguientes muestran `db_guard=ok mode=log-override`.
5. Vuelta atrás, si hace falta: `bash scripts/ops/db-log-window.sh rollback` (no restaura datos: para eso está la copia verificada).

Espacio libre: el despliegue aborta antes de construir si hay menos de 10 GB libres (`scripts/ops/disk-free-guard.sh`).

## Rotación forzada por antigüedad (dictamen 29 E.3): propuesta, sin aplicar

El límite de Compose es de tamaño (`50m` × 5 = 250 MB por contenedor; 10 contenedores, 2,5 GB). Un servicio que escriba
poco no llega a rotar, así que la edad no tiene tope. Para no pasar de 30 días hay tres vías:

| Vía | Edad máxima | Coste y riesgo |
|---|---|---|
| A. Recrear los contenedores cada P días | P, más el retraso si una pasada falla. Con P = 21 quedan 9 días de margen. | Corte en cada pasada, también de la BD (ventana con copia). Hay que programarla y vigilarla. |
| B. `logrotate` diario sobre los `*-json.log`, con k = 20 copias | (k + 1) × 1 día = 21 días. | Sin cortes, pero Docker desaconseja que otra herramienta toque esos ficheros. |
| C. Driver `journald` en los servicios | `MaxRetentionSec` + `MaxFileSec` = 21 + 1 = 22 días, ya aplicado en el VPS. | Un cambio de compose y, para la BD, una ventana. Comparte el tope de 1 GiB del host. |

**Propuesta: C.** Reutiliza un límite de edad que ya existe y no necesita tareas periódicas. Con 1 GiB para 22 días caben
unos 46 MiB al día entre todo el host; por encima, journald borra antes (nunca después). Antes de aplicarla hay que medir
en el VPS el volumen diario (`journalctl --disk-usage`), y comprobar qué copia a syslog y con qué rotación: con 3 semanas
de copias rotadas cada semana, una entrada vive como mucho 28 días, pero con rotación por otra cadencia hay que rehacer
la cuenta. Si se decide antes de ejecutar la ventana de la BD, conviene hacer las dos cosas en la misma recreación.

## No verificado

- Ensayo con Docker real del servicio de BD de `compose.production.yaml`, con releases en directorios distintos y sin
  `node` en el PATH: abortos por secretos, volumen, `PGDATA` e imagen sin recrear; ventana, vuelta atrás y guardia.
- Docker y Compose reales: probados en un laboratorio efímero (proyecto único, recursos etiquetados, limpieza por nombre).
  El laboratorio incluye la copia cifrada, su restauración y el borrado del volumen de la restauración. No se ha probado
  journald ni systemd reales, ni ningún servidor. La BD del lab usa la imagen declarada en el repo y
  las aplicaciones son stand-ins: el despliegue completo no se ha ejecutado.
- El efecto real de los límites en journald (`systemd-analyze cat-config`) no se ha comprobado.
- No se ha probado el despliegue entero (`scripts/deploy-development-security-analysis.sh`): necesita root, `/opt` y
  el resto del host. La prueba de contrato ejecuta su bloque `db-gate` y sus órdenes `docker compose`, no el resto.
- El lab de auditoría (`scripts/run-development-security-public-audit-lab-04.sh`) usa su propio proyecto Compose
  (`ds-public-audit-lab-<id>`) y su propia BD efímera. No carga el override: no es el despliegue de producción.
