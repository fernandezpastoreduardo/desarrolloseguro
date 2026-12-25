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
- **Conserva 30 días** de copias y **nunca borra la última verificada**, aunque sea más antigua.
- **Avisa si falla**: deja un registro de prioridad alta en el journal del sistema (`journalctl -t ds-backup`) y crea el
  fichero `/var/backups/ds-db/ALERT`, que se borra solo cuando una copia posterior sale bien. No envía correo: no hay
  correo configurado.
- **No toca la base en uso** al restaurar: la restauración siempre va a una base nueva.

La copia **no incluye** usuarios ni permisos de PostgreSQL (roles y GRANT): se vuelven a crear al desplegar (ver «Después
de restaurar»).

## Instalación (una vez, con acceso de administrador al servidor)

Antes de empezar, localiza el nombre del proyecto de Compose (el despliegue usa `desarrollo-seguro`) y la imagen que usa
la base en marcha:

```
docker ps --filter label=com.docker.compose.service=development-security-database \
  --format '{{.Label "com.docker.compose.project"}} {{.Image}}'
```

1. **Crea los directorios.** La clave y el directorio de copias son solo de root.

   ```
   sudo install -d -m 700 /etc/ds-backup /var/backups/ds-db
   ```

2. **Genera la clave y guárdala fuera del servidor ANTES de depender de las copias.** Sin la clave no se puede
   recuperar ninguna copia. La clave no se muestra nunca por pantalla ni en los registros.

   ```
   sudo sh -c 'umask 077; head -c 48 /dev/urandom | base64 -w0 > /etc/ds-backup/backup.key; chmod 0400 /etc/ds-backup/backup.key'
   ```

   Descarga el fichero a tu almacén de secretos (por ejemplo, con `scp` desde tu equipo; no uses `cat` por pantalla):

   ```
   scp root@SERVIDOR:/etc/ds-backup/backup.key ./ds-backup.key   # y guárdalo en el gestor de contraseñas o en un disco cifrado
   ```

   Comprueba que la copia local es idéntica (`sha256sum` en ambos lados) y que tienes más de una copia de la clave.
   Si rotas la clave en el futuro, conserva la anterior mientras existan copias cifradas con ella.

3. **Crea el fichero de variables** a partir de la plantilla y edítalo:

   ```
   sudo cp scripts/ops/ds-backup.env.example /etc/ds-backup/ds-backup.env
   sudo chmod 600 /etc/ds-backup/ds-backup.env
   sudo nano /etc/ds-backup/ds-backup.env
   ```

   Rellena `DS_OPS_COMPOSE_PROJECT` (nombre del proyecto Compose) y `DS_OPS_DB_IMAGE` (la misma imagen que la base en
   marcha; el contenedor de prueba debe ser de la misma versión de PostgreSQL). El resto de valores de la plantilla son
   los de producción.

4. **Copia los scripts a una ruta estable e instala las unidades de systemd.** La release cambia en cada despliegue,
   así que los scripts se copian a `/opt/desarrollo-seguro/ops` (y se vuelven a copiar si cambian). Ejecuta esto desde la
   raíz de la release:

   ```
   sudo mkdir -p /opt/desarrollo-seguro/ops/scripts
   sudo rm -rf /opt/desarrollo-seguro/ops/scripts/ops && sudo cp -a scripts/ops /opt/desarrollo-seguro/ops/scripts/ops
   for u in ds-backup.service ds-backup-alert.service ds-backup.timer; do
     sudo sed 's#@DS_REPO@#/opt/desarrollo-seguro/ops#g' scripts/ops/$u | sudo tee /etc/systemd/system/$u >/dev/null
   done
   sudo systemctl daemon-reload
   ```

5. **Haz una primera copia a mano y comprueba el resultado** antes de activar el temporizador:

   ```
   sudo systemctl start ds-backup.service
   journalctl -u ds-backup.service -n 20 --no-pager
   sudo ls -l /var/backups/ds-db
   sudo /opt/desarrollo-seguro/ops/scripts/ops/db-backup-status.sh   # con DS_OPS_BACKUP_DIR=/var/backups/ds-db
   ```

   Debe aparecer un `db-….dump.enc` y un `db-….manifest` con `status=verified`. No debe existir `ALERT`.

6. **Activa la copia diaria.**

   ```
   sudo systemctl enable --now ds-backup.timer
   systemctl list-timers ds-backup.timer
   ```

7. **Haz un ensayo de recuperación real** una vez (siguiente apartado), en una base nueva, para saber que tu clave
   externa funciona.

Para desinstalar: `sudo systemctl disable --now ds-backup.timer` y borra las tres unidades de `/etc/systemd/system/`.
Las copias y la clave no se borran solas.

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

3. **Restaura en una base nueva** (sustituye el nombre de la copia y el de la base nueva):

   ```
   export DS_OPS_DB_CID=$(docker ps -q --filter label=com.docker.compose.service=development-security-database)
   export DS_OPS_DB_USER=ds_bootstrap DS_OPS_DB_NAME=desarrollo_seguro DS_OPS_BACKUP_KEY_FILE=/etc/ds-backup/backup.key
   sudo -E /opt/desarrollo-seguro/ops/scripts/ops/db-backup-restore.sh \
     /var/backups/ds-db/db-AAAAMMDDTHHMMSSZ.dump.enc desarrollo_seguro_restaurada
   ```

   El resultado correcto es `backup_restore=ok db=… compared_with_manifest=yes`: el recuento de filas de cada tabla
   coincide con el de la copia. El volcado se descifra al vuelo y no se escribe en claro en el disco.

4. **Comprueba los datos** con las consultas que necesites (por ejemplo, el recuento de informes y la fecha del último)
   en la base `desarrollo_seguro_restaurada`.

5. **Si de verdad hay que sustituir la base en uso** (decisión de una persona, con el servicio parado): para la API y el
   worker, renombra la base en uso (`ALTER DATABASE desarrollo_seguro RENAME TO desarrollo_seguro_anterior`) y la
   restaurada a `desarrollo_seguro`, y arranca de nuevo. No borres la anterior hasta confirmar que todo funciona.

### Después de restaurar

La copia no lleva roles ni permisos. Con los roles de la aplicación ya creados (existen en el servidor mientras no
reconstruyas el volumen), lanza un despliegue normal: el aprovisionamiento reaplica los permisos. En un servidor nuevo y
vacío, el despliegue crea los roles antes de restaurar; restaura después de ese primer despliegue y vuelve a desplegar.

### Qué hacer si algo falla

| Síntoma | Qué significa | Qué hacer |
|---|---|---|
| `reason=key_missing_or_empty` / `key_mode_…` | La clave no está o sus permisos son demasiado abiertos | Coloca la clave original; `chmod 0400` |
| `reason=decrypt_failed` | Clave equivocada o fichero alterado | Usa la clave correcta; prueba con otra copia; la base nueva queda borrada |
| `reason=sha256_mismatch` | La copia no coincide con su manifiesto (alterada o corrupta) | No la uses; toma otra copia |
| `reason=copy_not_verified` / `manifest_missing` | La copia no se verificó | Usa otra; solo con `DS_OPS_RESTORE_ALLOW_UNVERIFIED=1` si no hay otra y entiendes el riesgo |
| `reason=restore_failed` | El volcado no se pudo cargar | Prueba con otra copia; revisa que la versión de PostgreSQL sea la misma |
| `reason=target_exists` | Ya hay una base con ese nombre | Elige otro nombre; el script nunca sobrescribe |
| `reason=low_disk_space` (en la copia diaria) | El disco no tiene hueco para la copia (necesita el doble del tamaño de la BD y 1 GiB) | Libera espacio; la copia diaria siguiente lo reintenta |

## Ensayo local

`bash scripts/ops/backup-lab.sh` reproduce todo esto con Docker en un equipo de desarrollo, con datos de prueba y sin
tocar nada real: copia, verificación, restauración en otra base con comparación fila a fila, clave equivocada, copia
corrupta, disco casi lleno y purga. Borra todo lo que crea.

## Pendiente de decidir

- El plazo de 30 días es provisional hasta que el abogado lo apruebe (ver
  `agentic-guidelines/desarrollo-seguro/textos-a-comprobar-por-el-abogado.md`).
- El aviso por correo no existe todavía; hoy es el journal y el fichero `ALERT`.
