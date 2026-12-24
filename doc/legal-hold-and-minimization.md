# Minimización del registro y legal hold (dictamen LH1, 8.a–8.c)

Fuente literal: `agentic-guidelines/desarrollo-seguro/legal-dictamen-lh1.md`. Este documento dice qué hace el repositorio y
qué queda pendiente. No sustituye la decisión del abogado.

## 8.a Minimización de campos

Base jurídica ordinaria: interés legítimo (art. 6.1.f RGPD) para seguridad, diagnóstico, prevención de abusos, disponibilidad
y defensa frente a reclamaciones, con ponderación documentada, minimización y plazo limitado.

Estado actual por componente:

- **nginx:** `access_log off`. No se registran accesos, así que no quedan URI, referer ni user-agent de peticiones normales.
  Los errores pasan por el filtro, que trunca la IP antes de escribir en disco.
  **Residual:** las líneas de error de nginx pueden incluir la URI con su query string, el host y el referer (son parte
  de la línea de error). El filtro solo trunca la IP; no elimina la query ni el referer. Pendiente de decisión.
- **Caddy:** el registro de accesos se apaga (`doc/caddy-access-log.md`). Los errores de runtime no se pueden minimizar
  desde la plantilla.
  **Residual:** los errores de runtime de Caddy pueden incluir la IP del cliente.
- **Si hiciera falta registro de accesos en Caddy** (no es la recomendación), los campos mínimos serían: IP truncada
  (`ip_mask`), URI sin query string, referer reducido al origen o eliminado, user-agent eliminado tras el plazo técnico.
  **Residual:** esa configuración no se ha validado con el binario de Caddy (no hay imagen local ni el repo la declara).
- **Histórico:** el plazo de 30 días de los registros existentes aplica igual (ver `doc/persistent-logs-dump.md`).

## 8.b Legal hold limitado a los registros relevantes

Texto operativo del dictamen: «El legal hold se limita a los registros, fechas y categorías necesarios para la incidencia
identificada. La conservación del intervalo completo solo se autoriza cuando resulte necesaria para preservar el contexto o
no sea técnicamente posible separar los registros relevantes.»

Estado actual (`scripts/log-dump/hold-copy.sh`):

- La copia es por servicio, categoría (`json` o `error_nginx`) e intervalo de fechas del hold. Incluye las líneas sin fecha
  reconocible (criterio conservador: no se pierde nada que pudiera pertenecer al caso).
- **No se aísla por línea relevante.** Los registros no contienen un identificador de caso, así que el sistema no puede
  separar las líneas del incidente. No hay margen temporal propio: el intervalo es el del hold.
- **Justificación del intervalo completo (excepción de 8.b):** no es técnicamente viable separar las líneas relevantes sin
  un identificador de caso en los registros, y el contexto temporal es necesario para verificar la integridad del incidente.
  La decisión queda registrada en el hold (motivo, autorizante, fecha de revisión).
- Al levantar el hold se eliminan las copias (`hold.sh lift`): las líneas no pertinentes dejan de conservarse cuando ya no
  hace falta.
- **Residual:** las líneas sin fecha se copian enteras, y no se puede clasificarlas sin una regla del caso.

## 8.c Conservación preventiva interna frente a deber legal

- Motivo `conservacion_preventiva`: decisión interna (interés legítimo o defensa de reclamaciones). Debe llamarse así, no
  «deber legal». `hold.sh place` exige autorizante, categorías, caso y fecha de revisión.
- Motivo `deber_legal`: solo con una norma aplicable, un requerimiento de autoridad, una orden judicial, una investigación
  formal o una obligación concreta de conservación, documentados fuera del sistema. Una instrucción interna no es deber legal.
  **Residual:** `hold.sh` acepta `deber_legal` sin comprobar la referencia documental; esa verificación es manual.
- Ningún log ordinario se convierte en excepción indefinida: el hold tiene fecha de revisión y condición de cierre
  (`liftedAt`), y los datos fuera del hold siguen su purga ordinaria.

## Residuales (resumen)

- Errores de nginx: URI, query string y referer no minimizados (pendiente).
- Errores de runtime de Caddy: IP posible; registro de accesos minimizado no validado.
- Hold: copia del intervalo completo por servicio y categoría; sin aislamiento por línea; líneas sin fecha completas.
- Motivo `deber_legal`: sin verificación automática de la base documental.
