# Volcado persistente de logs de evidencias: guía operativa

Documento para personas. La especificación para agentes y las decisiones están en
`agentic-guidelines/desarrollo-seguro/persistent-logs-dump.md`.

## Qué se conserva

Solo las líneas de los servicios `development-security-worker`,
`development-security-retention-scheduler`, `development-security-certification-scheduler`
y `development-security-api` que cumplen la lista cerrada del código. Sin nginx, sin
PostgreSQL, sin cabeceras, cookies, IP de visitantes ni query strings. Plazo por
defecto: 30 días desde el día UTC, salvo legal hold. Los ficheros cifrados están en
`DS_LOG_DUMP_DIR`; el watermark, el manifiesto y los holds en `DS_LOG_DUMP_STATE_DIR`.

## Piezas

| Fichero | Función |
|---|---|
| `scripts/log-dump/dump.sh` | Volcado cifrado (fail-closed). |
| `scripts/log-dump/verify.sh` | Verifica hashes y la cadena del manifiesto. Sin clave privada. |
| `scripts/log-dump/rotate.sh` | Borra por antigüedad y respeta holds. |
| `scripts/log-dump/purge-json-logs.sh` | Purga por antigüedad de logs json-file rotados (ver la especificación §18). |
| `scripts/log-dump/hold.sh` | Coloca y levanta legal holds. |
| `scripts/log-dump/run.sh` | Orden: verify → dump → rotate → purge. |
| `deploy/systemd/*.service`, `*.timer` | Volcado cada hora (`:15` UTC) y recreación diaria del host. No están instaladas. |

## Verificar

```
DS_LOG_DUMP_DIR=... DS_LOG_DUMP_STATE_DIR=... scripts/log-dump/verify.sh
```

Devuelve `verify=ok lines=N` o falla indicando la línea. Si falla, el volcado y el
borrado se detienen. No se borra nada para «arreglarlo»: se investiga primero.

## Descifrar (solo fuera del VPS)

El VPS solo tiene el certificado público. La clave privada está en el equipo del
desarrollador y nunca se copia al servidor.

```
openssl cms -decrypt -binary -inform DER \
  -in events-AAAA-MM-DD-<runId>.jsonl.cms \
  -recip cert.pem -inkey clave-privada.pem \
  -out /ruta/en/tmpfs/events.jsonl
```

Antes de usar el contenido, compruebe el SHA-256 del fichero cifrado contra la columna
`sha256` del manifiesto. Cada descifrado debe quedar anotado (fecha, persona, ficheros,
motivo) en el registro de accesos (pendiente de formato, D8). El texto descifrado no
debe guardarse en disco fuera de un tmpfs.

## Legal hold

Solo el desarrollador coloca y levanta holds.

```
scripts/log-dump/hold.sh place <holdId> <caseRef> <servicios,separados,por,comas> \
  <desde AAAA-MM-DD> <hasta AAAA-MM-DD> <incidencia|reclamacion|investigacion|deber_legal> \
  <colocadoPor> <revisión AAAA-MM-DD>
scripts/log-dump/hold.sh lift <holdId> <levantadoPor>
```

Reglas: la fecha de revisión es obligatoria (se fija a 90 días), el `holdId` no se
reutiliza y cada colocación y levantamiento queda en `holds.tsv` con fecha y persona.
Un hold activo suspende también la purga json-file de todos los contenedores. El
abogado aún no ha fijado una duración máxima (P-d).

## Instalar el temporizador (operación del desarrollador, no hecha aquí)

1. Crear el usuario de despliegue del VPS y los directorios con modo `0700`.
2. Crear `/etc/desarrollo-seguro/log-dump.env` (modo `0600`) con `DS_LOG_DUMP_DIR`,
   `DS_LOG_DUMP_STATE_DIR`, `DS_LOG_DUMP_SPOOL_DIR` (tmpfs), `DS_LOG_DUMP_CERT_FILE`,
   `DS_LOG_DUMP_COMPOSE_FILE`, `DS_LOG_DUMP_API_IMAGE`, `DS_LOG_DUMP_ENTRY`,
   `DS_LOG_DUMP_DOCKER_LOG_DIR`.
3. Copiar las unidades de `deploy/systemd/` a `/etc/systemd/system/`, ajustar `User=`,
   `systemctl daemon-reload`, `systemctl enable --now development-security-log-dump.timer`.
4. Recreación periódica (§20): añadir a `/etc/desarrollo-seguro/log-dump.env` `DS_LOG_NGINX_ERROR_DIR`,
   `DS_LOG_DUMP_PROJECT`, `DS_LOG_RECREATE_COMPOSE_FILE`, `DS_LOG_RECREATE_GATE` (`scripts/log-dump/verify-dump.sh`),
   `DS_LOG_RECREATE_SERVICES` (orden de §20.1, sin la base de datos), `DS_LOG_RECREATE_NGINX_SERVICE`,
  `DS_LOG_RECREATE_HEALTH_TIMEOUT_S`, `DS_LOG_RECREATE_STABLE_S`, `DS_LOG_HOLD_DIR` (copias de legal hold, modo 700) y
   `DS_LOG_RECREATE_WINDOW_UTC_HOURS=3-4`. Después, `systemctl enable --now development-security-log-recreate.timer`.
   Antes, la primera recreación debe hacerse con el desarrollador delante (§20.2).
5. Journald (§20, condición 3): no se aplica desde el repositorio. Solo lo aplica el desarrollador con
   `DS_JOURNALD_CONFIRM=APLICAR-JOURNALD-VPS deploy/journald/apply-journald.sh --apply` tras revisar los servicios de terceros.

## Riesgos conocidos

- **Recreación de contenedores (H3).** Un `docker compose up` que recrea un contenedor
  descarta su `json-file`. El despliegue debe volcar antes (pendiente de integrar en
  `deploy-development-security-analysis.sh`).
- **Reescritura de ficheros rotados (J1).** La purga reescribe en su sitio solo los
  ficheros rotados, que dockerd ya no escribe. No se ha demostrado con un contenedor
  real en este lote.
- **Ventana de 30 días no garantizada.** El fichero actual de un contenedor vivo puede
  conservar entradas más antiguas hasta que rote o se recree. Lo mismo para
  journald. El `error_log` de nginx pasa por un filtro de IP (`error-filter`) que
  escribe `error.log` con permisos 0640; su fichero activo rota al recrear el servicio.
- **IP en el `error_log` de nginx.** El filtro trunca IPv4 (último octeto a 0) e IPv6
  (/48) antes de escribir a disco. Si el filtro cae, las líneas de esa ventana se
  descartan (nunca se escriben sin filtrar). Los logs de PostgreSQL no pasan por el
  filtro. El cifrado en reposo del fichero activo no está implementado.
- **Vigilancia del json-file.** `scripts/log-dump/json-log-watch-all.sh` mide el tamaño
  y la tasa de cada contenedor y alerta cerca del límite de 50 MB. Está pensado para
  ejecutarse cada hora por `development-security-log-watch.timer` (:05 UTC). Las alertas salen
  al journal del host; `check-retention.sh` falla si el json-file activo supera `DS_LOG_JSON_FAIL_BYTES`.
- **Root del VPS.** Con cifrado asimétrico el VPS no puede leer lo ya volcado, pero
  root puede reescribir el manifiesto completo (H9).
