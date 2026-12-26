# Guía: límites del journal de systemd (journald) en el VPS

Estado: **aplicado en el VPS por la central** con las mismas cifras (dato comunicado el 2026-12-26; no comprobado desde
este repositorio). No es un paso pendiente. Esta guía queda para reaplicar o volver atrás; volver a ejecutar `apply` en el
VPS requiere comprobar antes qué drop-in dejó la central, porque puede no llamarse igual que el de este script.

## Qué cambia

Un drop-in en `/etc/systemd/journald.conf.d/90-desarrollo-seguro-ops.conf`, copia exacta de
`deploy/ops/journald-limits.conf`:

```
[Journal]
SystemMaxUse=1G
MaxRetentionSec=21d
MaxFileSec=1d
```

- `SystemMaxUse=1G`: el journal guardado no ocupa más de 1 GiB.
- `MaxRetentionSec=21d` y `MaxFileSec=1d`: una entrada dura como mucho unos 22 días.

**Afecta a todo el journal del host**, no solo a DesarrolloSeguro. Otros servicios del VPS escriben en él y también
pierden su historial antiguo.

## Qué se pierde

| Acción | Qué se pierde | Se recupera |
|---|---|---|
| Aplicar (`apply`), que reinicia `systemd-journald` | Mensajes que journald tiene en memoria o en cola y aún no ha escrito a disco. El journal ya guardado se conserva (comportamiento habitual de systemd; **no verificado aquí**). | No |
| El propio límite, al vaciar (`journalctl --vacuum-size`, `--vacuum-time`, o el límite automático) | Los ficheros de journal más antiguos que 1 GiB o 21 días, de todos los servicios. | No |
| Volver atrás (`rollback`), que reinicia `systemd-journald` | Lo mismo que al aplicar, en el mismo sentido. | No |

Lo ya vaciado **no vuelve con el rollback**. Volver atrás solo restablece los límites anteriores.

Los contenedores de Compose de DesarrolloSeguro escriben en journald (`ops-compose-log-limits.md`; la BD, tras su
ventana), así que estos límites son también su plazo de conservación. Con `ForwardToSyslog=yes` sus líneas van además a
syslog, con su propia rotación. Los contenedores que el coordinador crea con `docker run` no cambian de driver.

## Cómo se usa

Todo sin efectos salvo que se den las dos cosas: el modo `apply` o `rollback` y su variable de confirmación.

```
# 1. Vista previa (sin efectos)
DS_OPS_JOURNALD_DIR=/etc/systemd/journald.conf.d DS_OPS_STATE_DIR=<dir-estado> \
  bash scripts/ops/journald-limits.sh

# 2. Aplicar (solo con aprobación del usuario)
DS_OPS_CONFIRM=APLICAR-JOURNALD DS_OPS_JOURNALD_DIR=/etc/systemd/journald.conf.d DS_OPS_STATE_DIR=<dir-estado> \
  bash scripts/ops/journald-limits.sh apply

# 3. Volver atrás (restaura el drop-in previo si existía; si no, retira el propio)
DS_OPS_CONFIRM=REVERTIR-JOURNALD DS_OPS_JOURNALD_DIR=/etc/systemd/journald.conf.d DS_OPS_STATE_DIR=<dir-estado> \
  bash scripts/ops/journald-limits.sh rollback
```

- `apply` repetido no reinicia nada (`ops_journald=unchanged`).
- `rollback` sin aplicación previa no hace nada (`nothing_to_roll_back`).
- `DS_OPS_STATE_DIR` guarda el drop-in previo y la marca. No se borra solo.

Para comprobar los límites efectivos: `journalctl --disk-usage` y `systemd-analyze cat-config systemd/journald.conf`
(**no verificado en este equipo**).

## Riesgos que no cubre el script

- El límite de tamaño y de edad se aplica al vaciar. No hay ninguna tarea programada que lo haga: lo decide el
  operador.
- Un reinicio de journald durante una ráfaga de logs puede perder líneas en vuelo. Conviene aplicarlo en un momento
  sin tráfico.
