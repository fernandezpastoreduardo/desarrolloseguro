# Copias cifradas de la base de datos

Esta guía explica cómo instalar y usar la copia diaria cifrada de la base de datos de DesarrolloSeguro, y cómo recuperar
los datos si hace falta. Está pensada para que la siga una persona, paso a paso. Qué hace cada pieza y sus límites está
en `agentic-guidelines/desarrollo-seguro/ops-backup-cifrado.md`.

## Qué hace

- **Cada día** (03:30 UTC, con hasta 5 minutos de retraso aleatorio) vuelca la base `desarrollo_seguro`, la cifra con
  `openssl` (AES-256, clave en un fichero del servidor) y guarda el resultado en `/var/backups/ds-db`.
- **Comprueba cada copia**: la restaura en un contenedor de prueba sin red, compara el esquema y el número de filas de
  cada tabla con los de la base real y borra el contenedor y sus datos al terminar. La copia solo cuenta como buena si
  esa comprobación pasa («verificada»).
- **Conserva todas las copias de los últimos 30 días** (también varias del mismo día) y, si no hay otra verificada más reciente, deja la última verificada hasta **90 días** como máximo (después se borra también). Mientras eso ocurre lo anota en `RETENTION_EXCEPTION` y el estado y el aviso `ALERT` lo indican con los días que faltan. Si el disco se queda casi lleno avisa y no copia; no borra copias dentro del plazo. Calcula espacio para unas 30 copias. Las copias solo sirven para recuperar el servicio y solo accede el administrador del servidor.
- **Avisa si falla**: deja un registro de prioridad alta en el journal del sistema (`journalctl -t ds-backup`) y crea el
  fichero `/var/backups/ds-db/ALERT`, que se borra solo cuando una copia posterior sale bien. No envía correo: no hay
  correo configurado.
- **No toca la base en uso** al restaurar: la restauración siempre va a una base nueva.

La copia **no incluye los datos** de la tabla `ds_public_audit_visual_evidence` (las imágenes de evidencia visual, que
solo se conservan 90 días; una copia de 30 días no puede arrastrarlas). La estructura de la tabla sí va. Tras restaurar
una copia, esa tabla está vacía. Si la tabla no existe todavía (la migración 105 no está aplicada) no cambia nada. La
verificación y la restauración comparan su recuento como «excluida», y el manifiesto lo deja dicho en
`excluded_data_tables=`.

La copia **no incluye** usuarios ni permisos de PostgreSQL (roles y GRANT): se vuelven a crear al desplegar (ver «Después
de restaurar»).

## Instalación (una vez, con acceso de administrador al servidor)

La instalación la hace `scripts/ops/install-backup.sh`. Es idempotente: cada paso mira el estado y solo cambia lo que
falta, así que se puede repetir sin riesgo. Con `--check` no cambia nada y cuenta qué haría. Ejecútalo desde la raíz de la
release que tengas en el servidor.

1. **Mira qué haría** (no cambia nada; devuelve 1 si hay cambios pendientes):

   ```
   sudo bash scripts/ops/install-backup.sh --check
   ```

   Si la base de datos está en marcha, detecta sola el nombre del proyecto de Compose (el despliegue usa
   `desarrollo-seguro`) y la imagen. Si no, indícalos con `--project desarrollo-seguro --image <imagen de la base>`.
   La lista de pasos es: directorios (`/etc/ds-backup` y `/var/backups/ds-db`, modo 700), clave, fichero de variables,
   copia de los scripts a `/opt/desarrollo-seguro/ops/scripts/ops` (la release cambia en cada despliegue, esa ruta no) y
   unidades de systemd.

2. **Aplícalo**:

   ```
   sudo bash scripts/ops/install-backup.sh --apply
   ```

   Crea la clave de cifrado una sola vez (48 bytes aleatorios, modo 0400) y **no la muestra nunca**. Si ya existe, no la
   toca. Un modo distinto de 0400 es un error que debes corregir tú.

3. **Copia la clave FUERA del servidor ahora, antes de depender de las copias.** Sin la clave no se puede recuperar
   ninguna copia. No uses `cat` por pantalla: descárgala, por ejemplo con `scp`, a tu gestor de contraseñas o a un disco
   cifrado, y comprueba con `sha256sum` en ambos lados que es idéntica. Guarda más de una copia. Si rotas la clave en el
   futuro, conserva la anterior mientras existan copias cifradas con ella.

   ```
   scp root@SERVIDOR:/etc/ds-backup/backup.key ./ds-backup.key
   ```

4. **Revisa `/etc/ds-backup/ds-backup.env`.** Si lo escribió el instalador, ya lleva el proyecto y la imagen. Si cambias la
   versión de PostgreSQL de la base en producción, actualiza `DS_OPS_DB_IMAGE` (el contenedor de prueba de la verificación
   debe ser de la misma versión). `DS_OPS_DB_OWNER=ds_migrator` es el rol dueño de la base de la aplicación.

5. **Haz una primera copia a mano y comprueba el resultado** antes de activar el temporizador:

   ```
   sudo systemctl start ds-backup.service
   journalctl -u ds-backup.service -n 20 --no-pager
   sudo ls -l /var/backups/ds-db
   sudo env DS_OPS_BACKUP_DIR=/var/backups/ds-db /opt/desarrollo-seguro/ops/scripts/ops/db-backup-status.sh
   ```

   Debe aparecer un `db-….dump.enc` y un `db-….manifest` con `status=verified`, y no debe existir `ALERT`. Si la copia
   falla por `schema_mismatch`, se guarda la diferencia en `db-….schema-diff` (solo DDL).

6. **Activa la copia diaria**:

   ```
   sudo bash scripts/ops/install-backup.sh --apply --enable-timer
   systemctl list-timers ds-backup.timer
   ```

7. **Haz un ensayo de recuperación real** una vez (apartado siguiente), en una base nueva, para saber que tu copia externa
   de la clave funciona.

Tras actualizar los scripts en una release nueva, vuelve a ejecutar `install-backup.sh --check` y `--apply`: solo copia lo
que cambió. Para desinstalar: `sudo systemctl disable --now ds-backup.timer` y borra las tres unidades de
`/etc/systemd/system/`. Las copias y la clave no se borran solas.

## Actualizar una instalación existente

Con una versión ya instalada, se actualiza volviendo a pasar `install-backup.sh --apply` desde la versión nueva del
repositorio (es idempotente: copia los scripts, conserva la clave y la configuración). Las copias anteriores siguen
siendo válidas; solo las nuevas excluyen los datos de las imágenes de evidencia.

## Comprobar que va bien

```
sudo env DS_OPS_BACKUP_DIR=/var/backups/ds-db /opt/desarrollo-seguro/ops/scripts/ops/db-backup-status.sh
```

Devuelve `backup_status=ok` si la última copia verificada tiene 36 horas o menos; `stale` o `none` (con código de salida
1) si no. Es lo que puede mirar un monitor externo además del aviso del propio servicio. Si existe
`/var/backups/ds-db/ALERT`, la última ejecución falló: mira `journalctl -u ds-backup.service -t ds-backup`. Los motivos
(`reason=`) son códigos, por ejemplo `low_disk_space`, `dump_failed`, `schema_mismatch`, `counts_mismatch`.

## Recuperación (restaurar una copia en una base nueva)

Hazlo siempre en una base nueva; así puedes comparar antes de cambiar nada. La base en uso nunca se sobrescribe.

1. **Elige la copia**: normalmente la última con `status=verified` en su `.manifest`.

   ```
   sudo ls -l /var/backups/ds-db
   sudo cat /var/backups/ds-db/db-AAAAMMDDTHHMMSSZ.manifest
   ```

2. **Si recuperas en otro servidor**, necesitas la copia (`.dump.enc` y `.manifest`) y tu copia externa de la clave.
   Colócalas en un directorio y la clave en un fichero con modo `0400`.

3. **Restaura en una base nueva** (sustituye el nombre de la copia; el de la base nueva puede ser el que quieras):

   ```
   sudo bash -c 'set -a; . /etc/ds-backup/ds-backup.env; set +a
     export DS_OPS_DB_CID=$(docker ps -q --filter label=com.docker.compose.service=development-security-database)
     /opt/desarrollo-seguro/ops/scripts/ops/db-backup-restore.sh \
       /var/backups/ds-db/db-AAAAMMDDTHHMMSSZ.dump.enc desarrollo_seguro_restaurada'
   ```

   El resultado correcto es `backup_restore=ok db=… compared_with_manifest=yes`: el recuento de filas de cada tabla
   coincide con el de la copia. El volcado se descifra al vuelo y no se escribe en claro en el disco. La base nueva queda
   con `ds_migrator` como dueño, igual que la de la aplicación.

4. **Comprueba los datos** con las consultas que necesites (por ejemplo, el recuento de informes y la fecha del último)
   en la base `desarrollo_seguro_restaurada`:

   ```
   docker exec $(docker ps -q --filter label=com.docker.compose.service=development-security-database) \
     psql -U ds_bootstrap -d desarrollo_seguro_restaurada -c 'select count(*), max(completed_at) from public.ds_public_audit_reports'
   ```

5. **Si de verdad hay que sustituir la base en uso** (decisión de una persona):

   ```
   DB=$(docker ps -q --filter label=com.docker.compose.service=development-security-database)
   # a) para todo menos la base de datos
   docker ps -q --filter label=com.docker.compose.project=desarrollo-seguro | grep -v "^${DB:0:12}" | xargs -r docker stop
   # b) cierra las conexiones que queden y cambia los nombres
   docker exec $DB psql -U ds_bootstrap -d postgres -c "select pg_terminate_backend(pid) from pg_stat_activity where datname='desarrollo_seguro'"
   docker exec $DB psql -U ds_bootstrap -d postgres -c "alter database desarrollo_seguro rename to desarrollo_seguro_anterior"
   docker exec $DB psql -U ds_bootstrap -d postgres -c "alter database desarrollo_seguro_restaurada rename to desarrollo_seguro"
   ```

   Después, **lanza un despliegue normal** de la release actual (el mismo flujo de siempre). Al arrancar, el servicio de
   migración reaplica los permisos y aplica las migraciones que falten. No borres `desarrollo_seguro_anterior` hasta
   confirmar que todo funciona.

### Supresiones: lo borrado no reaparece

Una copia puede traer datos que ya se borraron de la base en uso. Las purgas por fecha (informes de más de 90 días, etc.) se
rehacen solas cuando el servicio arranca. Lo borrado a petición (un informe, una retirada de evidencia, una exclusión de dominio)
no, así que se anota en el **registro de supresiones** (`/etc/ds-backup/suppressions.tsv`, fuera de la base y de las copias; lo
crea `install-backup.sh`). Solo guarda el tipo, un identificador interno y la fecha, nunca el dato.

    sudo DS_OPS_SUPPRESSION_REGISTRY=/etc/ds-backup/suppressions.tsv /opt/desarrollo-seguro/ops/scripts/ops/suppression-registry.sh add scan_run_deleted <uuid>

Tipos: `evidence_withdrawn` (`<uuid run>:<uuid evidencia>`), `scan_run_deleted`, `public_report_deleted` (uuid) `domain_opted_out`
(hostname), `badge_revoked` (huella del token de un sello) y `domain_badges_revoked` (hostname). Al restaurar, `db-backup-restore.sh` vuelve a aplicarlas todas antes de dar la base por lista; si falta el registro, tiene
una entrada rara o falla, la restauración no vale (se borra la base nueva) y no se debe abrir el servicio. La copia restaurada solo sirve
para recuperar el servicio. Cada entrada se conserva hasta que caduque la última copia que pueda contener el dato; `suppression-registry.sh prune`
retira las vencidas.

### Sellos revocados: no reaparecen

Usan el mismo registro.

El sello no caduca, así que una copia anterior a una revocación lo traería de vuelta. Las revocaciones se anotan en un
registro **fuera de la base y de las copias** (`/etc/ds-backup/suppressions.tsv`; solo fecha, tipo y huella del token o
dominio). La copia diaria lo completa sola y `db-backup-restore.sh` lo vuelve a aplicar en la base restaurada antes de darla
por lista: espera a ver `backup_restore=ok ... suppressions_applied=N`. Si falta el registro, tiene una entrada rara o no se
puede aplicar, la restauración no vale y no se debe abrir el servicio.

**Pasos manuales en un servidor con la copia ya instalada** (una vez, como administrador; nada de esto es automático):

1. Añade a `/etc/ds-backup/ds-backup.env` la línea `DS_OPS_SUPPRESSION_REGISTRY=/etc/ds-backup/suppressions.tsv`.
2. Desde el checkout de la release nueva, ejecuta `sudo bash scripts/ops/install-backup.sh --apply`: crea el registro vacío y
   actualiza los scripts instalados.
3. Lanza una copia (`sudo systemctl start ds-backup.service`) y comprueba en el journal `suppression_registry=synced`.
4. Guarda una copia del registro fuera del servidor junto con las copias: si el servidor se pierde, se pierde con él.

Para restaurar, `DS_OPS_SUPPRESSION_REGISTRY` debe estar definida (la carga `ds-backup.env`). Si la base en uso ya no existe,
las revocaciones hechas después de la última copia diaria no están en el registro: vuelve a revocar el dominio, o anótalo a
mano antes de restaurar (una línea por cada dominio, también el alias `www.`):

    sudo DS_OPS_SUPPRESSION_REGISTRY=/etc/ds-backup/suppressions.tsv /opt/desarrollo-seguro/ops/scripts/ops/suppression-registry.sh add domain_badges_revoked grumphya.com

### Después de restaurar

- La copia no lleva roles ni permisos (`--no-privileges`): los roles de la aplicación los crea el despliegue y los permisos
  los reaplica el servicio de migración al desplegar. Por eso el despliegue del paso 5 no es opcional.
- **Servidor nuevo y vacío**: haz primero un despliegue normal (crea los roles y un esquema vacío), restaura en una base
  nueva, cambia los nombres como en el paso 5 y vuelve a desplegar.
- **Copia con esquema anterior** (de antes de las últimas migraciones): el despliegue de la release actual aplica solo las
  migraciones que faltan. Está ensayado con una copia hecha 11 migraciones antes: los datos se conservan.
- Comprueba por último: lee un informe desde la web y pide un análisis nuevo; mira que el servicio y el worker no
  registren errores de permisos (`docker logs`).

### Qué hacer si algo falla

| Síntoma | Qué significa | Qué hacer |
|---|---|---|
| `reason=key_missing_or_empty` / `key_mode_…` | La clave no está o sus permisos son demasiado abiertos | Coloca la clave original; `chmod 0400` |
| `reason=decrypt_failed` | Clave equivocada o fichero alterado | Usa la clave correcta; prueba con otra copia; la base nueva queda borrada |
| `reason=sha256_mismatch` | La copia no coincide con su manifiesto (alterada o corrupta) | No la uses; toma otra copia |
| `reason=copy_not_verified` | La copia no se verificó | Usa otra; solo con `DS_OPS_RESTORE_ALLOW_UNVERIFIED=1` si no hay otra y entiendes el riesgo |
| `reason=manifest_missing` / `manifest_sha256_missing` / `sha256_mismatch` | Falta el manifiesto o su hash, o el fichero cifrado no coincide con él (dañado o truncado) | Usa otra copia: la restauración se niega siempre, también con `DS_OPS_RESTORE_ALLOW_UNVERIFIED=1` |
| `reason=suppression_registry_unavailable` / `suppression_entry_invalid` | Falta el registro de revocaciones, sus permisos son abiertos o tiene una línea rara | Recupera el registro; no restaures sin él |
| `reason=suppressions_not_applied` | No se pudieron reaplicar las revocaciones; la base nueva queda borrada | No abras el servicio; avisa a quien mantiene el código |
| `reason=restore_failed` | El volcado no se pudo cargar | Prueba con otra copia; revisa que la versión de PostgreSQL sea la misma |
| `reason=target_exists` | Ya hay una base con ese nombre | Elige otro nombre; el script nunca sobrescribe |
| `reason=schema_mismatch` (en la copia diaria) | El esquema restaurado no coincide con el original | Mira `db-….schema-diff` (solo DDL) y avisa a quien mantiene el código |
| `reason=low_disk_space` (en la copia diaria) | El disco no tiene hueco para la copia (necesita el doble del tamaño de la BD y 1 GiB) | Libera espacio; la copia diaria siguiente lo reintenta |

## Borrar los informes anteriores a la Metodología V4

Borra los informes públicos calculados con reglas anteriores: los V1 y los V2 con rúbrica `v2`, `v3` o `v4`, con sus
trabajos. Conserva los de V4 (`rubric-v5`), los que tienen custodia de evidencia y los rectificados. **No toca los
resúmenes** de informes de más de 90 días (cuenta cuántos hay). Detalle y límites:
`agentic-guidelines/desarrollo-seguro/public-audit-v2-purge-pre-v4.md`.

Antes de empezar: INT5C y V4 desplegados, `DS_OPS_SUPPRESSION_REGISTRY` en `ds-backup.env` y
`install-backup.sh --apply` ejecutado desde la release nueva (pasos de «Sellos revocados» de este documento).

1. **Cuenta** (no cambia nada). Anota el valor de `deletable=` y revisa las demás cifras:

   ```
   sudo bash -c 'set -a; . /etc/ds-backup/ds-backup.env; set +a
     /opt/desarrollo-seguro/ops/scripts/ops/purge-public-reports-pre-v4.sh'
   ```

2. **Borra**, con ese número en lugar de `N`:

   ```
   sudo bash -c 'set -a; . /etc/ds-backup/ds-backup.env; set +a
     /opt/desarrollo-seguro/ops/scripts/ops/purge-public-reports-pre-v4.sh --delete N'
   ```

   Antes de borrar hace una copia cifrada y verificada (`pre-purge-….dump.enc`) y la lista de lo borrado
   (`pre-purge-….ids`); la copia diaria las retira antes de 30 días. Cada borrado queda en el registro de supresiones,
   así que restaurar una copia no devuelve esos informes. Si el recuento ha cambiado o la copia falla, no borra nada.

3. Si termina con `reason=registry_failed` (o se corta después de borrar), anota la lista con
   `purge-public-reports-pre-v4.sh --register /var/backups/ds-db/pre-purge-….ids`.

**Deshacer**, mientras exista la copia previa: restaura en una base nueva con un registro sin esas entradas.

```
sudo bash -c 'set -a; . /etc/ds-backup/ds-backup.env; set +a; umask 077
  grep -vFf /var/backups/ds-db/pre-purge-MARCA.ids "$DS_OPS_SUPPRESSION_REGISTRY" > /root/registro-deshacer.tsv
  export DS_OPS_SUPPRESSION_REGISTRY=/root/registro-deshacer.tsv
  export DS_OPS_DB_CID=$(docker ps -q --filter label=com.docker.compose.project=$DS_OPS_COMPOSE_PROJECT \
    --filter label=com.docker.compose.service=development-security-database)
  /opt/desarrollo-seguro/ops/scripts/ops/db-backup-restore.sh /var/backups/ds-db/pre-purge-MARCA.dump.enc base_recuperada'
```

Si pones en servicio esa base, quita también esas entradas del registro real.

## Ensayo local

`bash scripts/ops/backup-lab.sh` reproduce todo esto con Docker en un equipo de desarrollo, con datos de prueba y sin
tocar nada real: copia, verificación, restauración en otra base con comparación fila a fila, clave equivocada, copia
corrupta, disco casi lleno y purga. Borra todo lo que crea.

## Pendiente de decidir

- El aviso por correo no existe todavía; hoy es el journal y el fichero `ALERT`.
