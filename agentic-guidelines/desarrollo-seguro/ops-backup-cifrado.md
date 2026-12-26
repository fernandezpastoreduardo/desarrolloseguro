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
| `db-backup-purge.sh` | Plazo de 30 días (provisional); conserva siempre la última verificada |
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
   clave; rechaza clave con modo distinto de `0400`/`0600`; rechaza copia sin manifiesto o no verificada salvo
   `DS_OPS_RESTORE_ALLOW_UNVERIFIED=1`; ante cualquier fallo borra la base nueva, salvo en `counts_mismatch`, donde se
   conserva para inspeccionarla.
5. **Conservación:** 30 días por la fecha del nombre; una verificada sustituida por otra más reciente se retira; la última
   verificada no se borra nunca, aunque supere el plazo. El plazo es provisional (ver `textos-a-comprobar-por-el-abogado.md`).
6. **Aviso:** fallo del servicio → `ds-backup-alert.sh`. Solo códigos (`reason=`), nunca claves ni datos. No hay correo.
7. **Revocaciones de sellos tras restaurar:** un sello no caduca, así que una copia anterior a su revocación lo devolvería como
   válido. `suppression-registry.sh` (`init`, `add`, `sync-badges`, `list`) mantiene `DS_OPS_SUPPRESSION_REGISTRY`
   (`/etc/ds-backup/suppressions.tsv`, 0600, fuera de la base y de las copias; lo crea `install-backup.sh`). Una línea por
   entrada: `instante_UTC<TAB>tipo<TAB>id`, con tipos cerrados y forma validada (`lib-suppressions.sh`): `badge_revoked`
   (sha256 del token) y `domain_badges_revoked` (hostname). Sin datos personales. No se purga.
   - `sync-badges` anota las revocaciones que constan en `ds_report_badges` (las hechas por la API); la ejecutan la copia
     diaria antes de copiar y la restauración antes de aplicar, si la base activa responde.
   - La restauración exige el registro legible y reaplica todas las entradas en una transacción sobre la base nueva, marcando
     `revoked_at` con el instante de la entrada; por dominio solo alcanza los sellos emitidos hasta ese instante. Con
     registro ausente o inválido se rechaza (rc=2); si falla la aplicación, borra la base nueva (rc=3).
   - **Límites:** si la base activa se pierde, una revocación posterior a la última copia diaria no está en el registro; se
     revoca de nuevo por dominio o se anota a mano. El registro está en el mismo servidor: guardarlo fuera es tarea del
     operador. Este registro solo cubre sellos, no otras supresiones de datos.

## Criterios de aceptación

- `scripts/ops/suppression-registry.spec.mjs` y `suppression-restore.postgres.spec.ts`: una revocación posterior a la copia
  sigue revocada tras restaurar; sin registro o si no se puede aplicar, la restauración no se da por buena.
- `bash scripts/ops/backup-lab.sh` termina con `fallos=0`: copia verificada, sin claro en disco ni volúmenes huérfanos,
  restauración en otra base con datos idénticos fila a fila, clave errónea (`decrypt_failed`), clave abierta rechazada,
  copia corrupta (`sha256_mismatch` / `decrypt_failed`), disco casi lleno (`low_disk_space`), aviso, estado y purga que
  conserva la última verificada.
- Ensayo de recuperación completa con la imagen de producción (PostgreSQL 19) y la pila Compose real (migrador, API, worker):
  análisis real, copia, base destruida, despliegue vacío, restauración siguiendo `doc/` al pie de la letra, redespliegue,
  informe legible por la API, análisis nuevo con el worker, y copia con esquema anterior (hasta la migración 094) migrada por
  el despliegue actual. Resultado de la última ejecución: sin fallos (ver el informe de la tarea).
- `systemd-analyze verify` sin errores sobre las tres unidades (Debian trixie, systemd 257).
- `node --test scripts/ops/*.spec.mjs` pasa (dobles de `docker`/`openssl` en directorios `mktemp` propios).
