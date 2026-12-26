# Copias de la BD cifradas, verificadas y programadas

Estado: implementado en el repositorio como scripts y plantillas; **la instalación en el servidor la hace una persona**
(guía en `doc/copias-cifradas-de-la-base-de-datos.md`). Ningún script de este repositorio ejecuta `systemctl` ni toca el
servidor por su cuenta.

## Límites

- Solo la base `desarrollo_seguro` del contenedor de PostgreSQL de DesarrolloSeguro. Sin dependencias nuevas: `openssl`,
  `docker`, `bash` y herramientas GNU del host (Linux).
- La clave es un fichero del host, de root, modo `0400`, fuera del repositorio y de las releases
  (`DS_OPS_BACKUP_KEY_FILE`). Nunca se imprime, registra ni pasa por argumentos (`-pass file:`). La copia externa de la
  clave la guarda la persona responsable.
- Sin clave no hay recuperación. Rotarla exige conservar la anterior mientras existan copias con ella.
- La copia no incluye roles ni privilegios (`--no-owner --no-privileges`); la verificación no certifica permisos. Tras
  restaurar hay que desplegar: el servicio de migración reaplica los permisos y las migraciones que falten.
- El esquema `public` de producción es de `ds_migrator`; `schema_norm` en `db-backup-verify.sh` quita ese bloque de dueño
  porque el destino (con `--no-owner`) no lo tiene. Si el esquema no coincide, `db-<marca>.schema-diff` guarda la diferencia (solo DDL).

## Piezas (`scripts/ops/`)

| Pieza | Función |
|---|---|
| `ds-backup.timer` / `ds-backup.service` | Copia diaria (03:30 UTC, retraso aleatorio hasta 5 min, `Persistent`). `OnFailure=ds-backup-alert.service` |
| `ds-backup-run.sh` | Localiza el contenedor por etiquetas de Compose, ejecuta verificación y purga, quita `ALERT` si la copia es verificada |
| `db-backup-verify.sh` | Comprobación de espacio, volcado cifrado al vuelo, restauración en contenedor efímero sin red, comparación de esquema y recuentos, manifiesto |
| `db-backup-restore.sh` | Restaura una copia en una base **nueva**, sin claro en disco, y compara con el manifiesto |
| `db-backup-purge.sh` | Conserva todas las copias de los últimos 30 días; la última verificada puede superarlos hasta 90 si no hay otra más reciente, con la excepción registrada; caduca también las `pre-purge-*` un día antes del plazo (`public-audit-v2-purge-pre-v4.md`) |
| `db-backup-status.sh` | Código de salida 0 si la última verificada tiene ≤ 36 h |
| `ds-backup-alert.sh` / `ds-backup-alert.service` | Registro `user.crit` en el journal y fichero `ALERT` en el directorio de copias |
| `install-backup.sh` | Instalación idempotente: `--check` dice qué haría sin cambiar nada; `--apply` lo hace; la clave se crea una vez y no se imprime |
| `backup-lab.sh` | Ensayo local con Docker real (ver criterios) |

## Reglas

1. **Cifrado:** `openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt`. Solo persiste `db-AAAAMMDDTHHMMSSZ.dump.enc`.
   El cifrado no autentica: el manifiesto lleva `dump_sha256`, que `db-backup-restore.sh` comprueba antes de restaurar.
2. **Verificación:** la copia solo es `status=verified` si la restauración efímera coincide en esquema y en recuento de filas
   por tabla de usuario. El contenedor efímero se borra con `docker rm --force --volumes` (la imagen declara `VOLUME`:
   sin `--volumes` quedaría la BD restaurada en claro en un volumen). El descifrado intermedio está en `.work.*` (700) y se
   borra siempre, también si falla.
3. **Espacio:** antes de volcar exige el mayor de `DS_OPS_BACKUP_MIN_FREE_BYTES` (1 GiB) y el doble del tamaño de la BD.
   Si no hay, no escribe nada y deja `status=failed reason=low_disk_space`.
4. **Restauración:** la base nueva y sus objetos quedan con `DS_OPS_DB_OWNER` (`ds_migrator` en producción: el esquema y los objetos
   de la aplicación son suyos, y sin ello la migración siguiente no podría alterarlos). Destino siempre nuevo (rechaza el existente, la base en uso, `postgres` y plantillas); no genera la
   clave; rechaza clave con modo distinto de `0400`/`0600`; exige SIEMPRE el manifiesto con `dump_sha256` y lo compara con el
   fichero cifrado antes de descifrar y de crear la base (`manifest_missing`, `manifest_sha256_missing`, `sha256_mismatch`, rc 2; ningún
   camino lo salta, tampoco `DS_OPS_RESTORE_ALLOW_UNVERIFIED=1`, que solo admite un manifiesto sin `status=verified`). El hash está junto a la
   copia: detecta daños, no manipulación. Mejora posible, no implementada: un HMAC-SHA256 de la copia con la clave (`openssl dgst -sha256 -hmac`
   con la clave leída de fichero, solo openssl) guardado en el manifiesto, para detectar también la manipulación por quien no tenga la clave;
   quien tenga la clave y escriba el manifiesto sigue pudiendo falsificarlo, así que complementa, no sustituye, la custodia del servidor; ante cualquier fallo borra la base nueva, salvo en `counts_mismatch`, donde se
   conserva para inspeccionarla.
5. **Conservación (dictamen 48 §2.1; plazo de 30 días validado por el abogado):** se conservan TODAS las copias
   (verificadas o no, y varias del mismo día) de los últimos 30 días por la fecha del nombre; se borran las que superan el
   plazo. La última verificada puede superar los 30 días solo si no hay otra verificada más reciente y como máximo hasta
   `OPS_BACKUP_LATEST_VERIFIED_MAX_DAYS` (90, `lib-ops.sh`) desde su fecha; a los 90 se borra también. Mientras esa excepción
   está activa se anota en `RETENTION_EXCEPTION` (copia, inicio, caducidad: solo marcas y fechas) y `db-backup-status.sh` y
   `ALERT` la indican con los días que faltan; la ejecución diaria sirve de revisión periódica. La purga se ejecuta aunque la
   copia del día falle. Las copias solo sirven para recuperar el servicio; acceso solo del administrador del servidor.
   Con unas 30 copias el espacio libre se sigue comprobando antes de cada volcado (`low_disk_space`): un disco casi lleno
   avisa y no copia, pero la purga nunca borra copias dentro del plazo para hacer sitio.
6. **Supresiones tras restaurar (dictamen 48 §2.2):** una copia puede contener datos que ya se suprimieron de la base activa.
   - *Qué se rehace solo:* las purgas por fecha (`ds_purge_expired_reports`, `ds_purge_inactive_public_reports`,
     `ds_purge_failed_job_categories`, `ds_purge_stale_domains`, invocadas a diario por `retention-scheduler.ts`) vuelven a
     borrar lo vencido en cuanto el servicio arranca con la base restaurada. No necesitan registro.
   - *Qué NO se rehace solo:* lo suprimido o retirado por una decisión puntual: retirada de evidencia
     (`ds_withdraw_public_audit_evidence_v1`, migración 095; hoy sin llamador en producción), borrado de un informe o de un
     análisis a petición, alta de un dominio en la lista de exclusión (`ds_domains.opted_out_at`; hoy se hace a mano, no hay código que lo fije).
   - *Registro:* `scripts/ops/suppression-registry.sh` (`init`, `add`, `sync-badges`, `list`, `prune`) mantiene `DS_OPS_SUPPRESSION_REGISTRY`
     (`/etc/ds-backup/suppressions.tsv`, 0600, fuera de la base y de las copias; lo crea `install-backup.sh`). Una línea por
     entrada: `instante_UTC<TAB>tipo<TAB>id`. Tipos cerrados y forma del id validada (`lib-suppressions.sh`): `evidence_withdrawn`
     (`<uuid run>:<uuid evidencia>`), `scan_run_deleted` (uuid), `public_report_deleted` (uuid), `domain_opted_out` (hostname),
     `badge_revoked` (sha256 del token del sello), `domain_badges_revoked` (hostname).
     Nada de texto libre ni del dato original: solo el identificador interno, el tipo y la fecha. Quien suprima algo a
     petición o retire una evidencia **añade la entrada en el mismo acto** (procedimiento manual hoy, salvo el borrado de informes anteriores a V4, que lo anota solo; automatizarlo con
     migración queda pendiente y su número lo decide quien coordina las migraciones).
   - *Informe publicado suprimido (`public_report_deleted`):* borra el informe (`ds_public_audit_reports`) **y su resumen**
     (`ds_public_audit_report_summaries`, migración 107, sin clave ajena): con solo lo primero el enlace volvería a publicar el
     resumen. Los informes y resúmenes son inmutables salvo para el dueño de sus tablas, así que el borrado se hace con ese rol
     (`set local role`) dentro de la misma transacción. Una copia anterior a la 107 no tiene la tabla de resúmenes y no falla por
     ello. Quien suprima un informe en la base activa borra ambas cosas. No se tocan el expediente de conservación
     (`ds_public_audit_report_hold_files`) ni el historial de rectificaciones: no se publican sin el informe y tienen su propio
     régimen de conservación.
   - *Revocaciones de sellos (`badge_revoked`, `domain_badges_revoked`):* un sello no caduca, así que una copia anterior a su
     revocación lo devolvería como válido. Al reaplicar se marca `revoked_at` con el instante de la entrada; por dominio solo
     se alcanzan los sellos emitidos hasta ese instante. Las revocaciones hechas por la API las anota
     `suppression-registry.sh sync-badges` (desde `ds_report_badges`), que ejecutan la copia diaria antes de copiar y la
     restauración antes de aplicar, si la base activa responde. **Límite:** si la base activa se pierde, una revocación
     posterior a la última copia diaria no está en el registro; tras restaurar en ese caso se revoca de nuevo por dominio
     (revocación por dominio de `report-badge-validity.md`) o se anota la entrada a mano.
   - *Ejecuciones (`scan_run_deleted`):* se borran con el rol dueño de las tablas; los disparadores de inmutabilidad no admiten otro.
   - *Copia anterior a la 106:* las claves ajenas de `jobs.report_id` (086) y del registro y los eventos de custodia (095) no
     tienen `ON DELETE` e impedirían el borrado, perdiendo la copia restaurada. La supresión deja el trabajo sin referencia (lo
     que hace la 106) y retira las dos claves de custodia (lo que hace la 107): los eventos son inmutables y se conservan tal
     cual. El migrador aplica después la 106 y la 107 sin cambios.
   - *Conservación de cada entrada:* hasta que caduque la última copia que pueda contener el dato = fecha de la entrada +
     `OPS_BACKUP_RETENTION_DAYS` (30) + el límite máximo documentado de la última copia verificada
     (`OPS_BACKUP_LATEST_VERIFIED_MAX_DAYS`=90, `lib-ops.sh`: no hay variable que configurar en el servidor). `suppression-registry.sh prune`
     borra las más viejas (30 + 90 = 120 días).
   - *Restauración:* `db-backup-restore.sh` exige el registro antes de crear nada (rc 2 si falta, tiene modo inseguro o una
     entrada no se reconoce). Tras comparar con el manifiesto aplica TODAS las entradas en una transacción (idempotentes:
     lo ya suprimido no cambia) y solo entonces imprime `backup_restore=ok … suppressions_applied=N`. Si falla la aplicación,
     borra la base nueva (`reason=suppressions_not_applied`, rc 3). La base nueva no se abre al servicio sin ese `ok`.
   - *Uso de la copia restaurada:* solo para recuperar el servicio; no se consulta para operativa ordinaria.
7. **Aviso:** fallo del servicio → `ds-backup-alert.sh`. Solo códigos (`reason=`), nunca claves ni datos. No hay correo.

## Criterios de aceptación

- `bash scripts/ops/backup-lab.sh` termina con `fallos=0`: copia verificada, sin claro en disco ni volúmenes huérfanos,
  restauración en otra base con datos idénticos fila a fila, clave errónea (`decrypt_failed`), clave abierta rechazada,
  copia corrupta (`sha256_mismatch` / `decrypt_failed`), disco casi lleno (`low_disk_space`), aviso, estado y purga que
  conserva todas las copias de 30 días, borra las más antiguas, la excepción de la última verificada (31, 89 y 91 días), el
  registro y el estado, y que la purga se ejecuta aunque la copia falle.
- El laboratorio también comprueba, con PostgreSQL 19 y 17: lo suprimido tras la copia (informe y mediciones, informe publicado,
  exclusión de dominio, evidencia retirada) no reaparece al restaurarla, lo demás queda idéntico, el registro sin datos
  personales, la restauración rechazada sin registro o con entrada no reconocida, el fallo al aplicar (rc 3, base borrada) y `prune`.
- Ensayo de recuperación completa con la imagen de producción (PostgreSQL 19) y la pila Compose real (migrador, API, worker):
  análisis real, copia, base destruida, despliegue vacío, restauración siguiendo `doc/` al pie de la letra, redespliegue,
  informe legible por la API, análisis nuevo con el worker, y copia con esquema anterior (hasta la migración 094) migrada por
  el despliegue actual. Resultado de la última ejecución: sin fallos (ver el informe de la tarea).
- `systemd-analyze verify` sin errores sobre las tres unidades (Debian trixie, systemd 257).
- `node --test scripts/ops/*.spec.mjs` pasa (dobles de `docker`/`openssl` en directorios `mktemp` propios).
