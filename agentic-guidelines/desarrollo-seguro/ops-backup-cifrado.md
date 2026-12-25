# Copias de la BD cifradas y purga programada

Estado: documentación. La purga programada **no se instala desde el repositorio**; hay que hacerlo a mano en el host,
con la revisión del responsable de operaciones.

## Cifrado

- `scripts/ops/db-backup-verify.sh` escribe `db-AAAAMMDDTHHMMSSZ.dump.enc`, cifrado con `openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt`.
  No queda ningún volcado en claro en el directorio de copias.
- La verificación descifra el volcado en un directorio temporal propio (`.work.*`, modo 700), lo restaura en un
  contenedor de prueba sin red y lo borra al terminar. Si la verificación falla, el claro también se borra.
- El contenedor de prueba se borra con `docker rm --force --volumes`: la imagen de PostgreSQL declara `VOLUME` y sin
  `--volumes` quedaba en disco un volumen anónimo con la BD restaurada en claro. Si el proceso muere con `SIGKILL` o se
  apaga el host durante la verificación, pueden quedar el contenedor (`docker ps -a --filter label=ds-ops=restore-test`),
  su volumen y el directorio `.work.*`: hay que borrarlos a mano por nombre.
- La verificación no certifica permisos (`GRANT`/`REVOKE`): se restaura y se compara con `--no-privileges`. El cifrado
  no autentica: antes de restaurar a mano, compara el SHA-256 del fichero con `dump_sha256` de su manifiesto.
- Solo persiste el cifrado. Una copia sin verificar queda con `status=failed` en su manifiesto y se purga con el plazo.

## Clave (`DS_OPS_BACKUP_KEY_FILE`)

- Fichero del host, propiedad de root, modo `0400`, fuera del repositorio y de las releases.
- Si no existe, `lib-ops.sh` (`ops_backup_key_ensure`) la genera una sola vez con 48 bytes aleatorios y avisa en
  stderr de que hay que copiarla fuera del host. **La clave nunca se imprime, nunca se registra y nunca se pasa por argv**
  (openssl la lee con `-pass file:`).
- Si el modo no es `0400` o `0600`, o el fichero está vacío, la copia se rechaza (rc 2) sin hacer nada.
- **Sin la clave no se puede restaurar ninguna copia.** Copiarla a un almacén de secretos del responsable antes de
  depender de las copias. Rotar la clave exige conservar la anterior mientras existan copias cifradas con ella.

Restaurar a mano una copia (con la clave en el host):

```
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass file:"$DS_OPS_BACKUP_KEY_FILE" \
  -in db-AAAAMMDDTHHMMSSZ.dump.enc -out /ruta/segura/restore.dump
```

## Purga programada (plantillas, no instaladas)

Plantillas: `scripts/ops/ds-backup-purge.service` y `scripts/ops/ds-backup-purge.timer`. Ejecutan
`scripts/ops/db-backup-purge.sh`, que aplica `OPS_BACKUP_RETENTION_DAYS` (lib-ops.sh) y conserva siempre la
verificada más reciente.

Instalación manual (solo tras revisión, sustituyendo los marcadores `@DS_REPO@` y `@DS_OPS_BACKUP_DIR@`):

```
sudo cp scripts/ops/ds-backup-purge.service scripts/ops/ds-backup-purge.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now ds-backup-purge.timer
systemctl list-timers ds-backup-purge.timer
```

Desinstalación: `sudo systemctl disable --now ds-backup-purge.timer` y borrar las dos unidades.

No se instala desde el repositorio: no se ejecuta `systemctl` en el host ni en el VPS desde estos scripts.
