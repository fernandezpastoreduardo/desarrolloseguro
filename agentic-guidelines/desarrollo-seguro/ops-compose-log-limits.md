# Registros de los contenedores de Compose en journald (LOGLIM, opción C)

## Decisión

Decisión del usuario, comunicada por la sesión central el 2026-12-26: **opción C**. Todos los servicios de
`compose.production.yaml`, BD incluida, escriben en **journald**, y la BD se recrea una sola vez. Sustituye al límite de
tamaño `json-file` (50m × 5) que proponía la primera versión, nunca desplegado.

Con esto la edad de los registros la limita el host: `MaxRetentionSec=21d` más `MaxFileSec=1d`, como mucho **22 días**
(`deploy/ops/journald-limits.conf`, aplicado en el VPS según la central). `journald` no admite `max-size` ni `max-file`.

## Cómo se configura

- El driver se define una sola vez (`x-ds-logging`) y cada servicio lo referencia.
- **La BD (`development-security-database`) no lo referencia a propósito.** Cambiar su bloque de Compose cambia su hash de
  configuración, y una orden `up` que la nombrara la recrearía sin copia previa ni ventana. La pasa a journald la ventana
  manual con `docker/log-rotation/compose.db-logging.yaml` (`ops-log-rotation-window.md`).
- `DEVELOPMENT_SECURITY_LOG_DRIVER` cambia el driver solo para laboratorios sin journald (Docker Desktop no lo tiene).
  El despliegue la fija a `journald`; el lab de auditoría pública y el control previo
  (`predeploy-compose-stack.md`), a `json-file`.

## Comprobación antes de recrear servicios

El despliegue, después de construir las imágenes y antes de la primera orden `docker compose run` o `up`, arranca un
contenedor de usar y tirar con `--log-driver journald` (imagen del intermediario de salida, sin red). Si no arranca, el
despliegue termina con código 3 sin haber migrado ni recreado nada. La lista de plugins de `docker info` no basta: Docker
incluye `journald` aunque el host no lo tenga en marcha.

## Efecto al desplegar

Docker fija el driver al crear el contenedor. Los servicios que el despliegue recrea pasan entonces a journald, y el log
`json-file` del contenedor anterior se borra con él. **Un contenedor que el despliegue no recrea conserva su driver y su
log**: la BD hasta la ventana, y `development-security-internal-audit` (perfil `internal-audit`) si estuviera creado.
Comprobación en el host (todas las líneas deben decir `journald`):

```bash
docker ps -a --filter label=com.docker.compose.project=desarrollo-seguro --format '{{.Names}}' \
  | xargs -r docker inspect --format '{{.Name}} {{.HostConfig.LogConfig.Type}}'
```

`docker logs` y `docker compose logs` siguen funcionando con journald (probado con Docker real).

## Margen de espacio: justo

Medidas en el VPS comunicadas por la central el 2026-12-26 (no comprobadas desde este repositorio):

| Origen | MB al día |
|---|---|
| worker | ≈ 10 |
| coordinator | ≈ 4,5 |
| web | ≈ 3 |
| BD | ≈ 0,1 |
| journal actual | ≈ 14 |
| **total** | **≈ 32** |

El tope `SystemMaxUse=1G` repartido en 22 días da unos **46 MB al día**: queda cerca de un 30 % de margen. Al superarlo,
journald borra lo más antiguo antes de tiempo (nunca lo conserva de más). Sin medir, y capaz de comerse el margen:

- journald guarda metadatos con cada línea: el espacio en disco puede ser mayor que los bytes de log.
- Los contenedores comparten el límite de ritmo del journal (`RateLimitIntervalSec`/`RateLimitBurst`): una ráfaga puede
  descartar mensajes.
- Los servicios sin medida arriba (API, planificadores, auditor de tratamiento) suman a ese total.

## syslog

El VPS tiene `ForwardToSyslog=yes` (dato de la central): cada línea de los contenedores va **también** a
`/var/log/syslog`, con rotación de 3 copias semanales, así que vive como mucho **28 días**. Esa configuración de syslog
no está en el repositorio. Los registros de la BD y de las aplicaciones quedan, por tanto, en dos sitios del host, con
los permisos de lectura de cada uno, y ocupan disco dos veces.

## Comprobación de edad

`scripts/ops/log-age-check.sh`, como root en el host, solo lectura:

```bash
DS_OPS_LOG_SINCE=<fecha ISO del primer despliegue con journald> DS_OPS_SYSLOG_FILE=/var/log/syslog \
  bash scripts/ops/log-age-check.sh
```

| Resultado | Significado |
|---|---|
| `log_age=ok` (rc 0) | El journal llega hasta `DS_OPS_LOG_SINCE` (o al menos 20 días) y ni él ni syslog pasan de 30 días. |
| `journal_trimmed_early` (rc 1) | El tope de 1 GiB está borrando antes que el de edad. |
| `journal_over_30_days`, `syslog_over_30_days` (rc 1) | Se incumple el plazo. |
| `log_age_warning=journal_margin_low` | La proyección a 22 días supera el 90 % del tope. |
| rc 2 o 3 | Sin root, sin variables, o algo que no se ha podido leer: no se da por bueno. |

El repositorio **no la programa**: hay que ejecutarla a mano o añadirla a una tarea del host. El ritmo que calcula es una
media desde la entrada más antigua; con un journal joven no es representativo.

## Fuera de alcance

Los contenedores que el coordinador crea con `docker run` no son servicios de Compose y no cambian: el proxy de captura
usa `--log-driver local` y la captura `none`; el resto usa el driver por defecto del daemon y el coordinador los borra al
terminar (no se han revisado los huérfanos). Tampoco cambian el proxy público del VPS ni otros proyectos del host.

La política de privacidad publicada **no cambia** hasta que todo esté aplicado y comprobado (dictamen 29 E.3).

## Criterios de aceptación

- `node scripts/test-development-security-compose-policy.mjs`: cada servicio salvo la BD referencia el driver, incluido
  cualquiera que se añada después; la BD no declara `logging` en el compose base y el override la pone en journald; con
  Docker disponible, la configuración resuelta da `journald`; el despliegue fija la variable.
- `scripts/ops/db-window-safety.spec.mjs`: la ventana aborta sin tocar la BD si el daemon no admite journald o si el
  override no la deja en journald.
- `scripts/ops/log-age-check.spec.mjs`: la comprobación de edad.
