# Consumidor de la cola V2 (operación)

> **Estado:** implementado. En producción el worker V2 tiene registrado el procesador de
> red (ver [procesador determinista](public-audit-v2-deterministic-processor.md)), pero la
> bandera `DS_PUBLIC_AUDIT_V2_WORKER_ENABLED` está **activada en producción desde el 2026-12-17** (`true` por defecto en Compose). Apagarla es
> una decisión explícita del desarrollador: fija `false` y redespliega. El procesador con navegador también está registrado en producción desde esa fecha.

Esta pieza hace que un análisis solicitado desde `/app/v2/` (ver
[Solicitar un análisis V2](public-audit-v2-admission.md)) lo recoja un worker, avance por
etapas y termine publicado o fallado de forma atómica y recuperable. No cambia `/app/`,
la auditoría privada ni el worker de análisis existente.

## Qué hace

1. **Reclama** el trabajo más antiguo de la cola con un *lease* (reserva temporal).
2. **Mantiene el lease** con latidos mientras el procesador trabaja y registra el progreso por
   etapas. El procesador de red informa de navegación, comprobaciones deterministas y ensamblado.
3. **Publica** el informe en una sola operación atómica bajo el mismo lease, o **falla** el
   trabajo con un código cerrado (`capture_failed`, `report_validation_failed`, etc.).
4. **Recupera** cada 30 s los trabajos con lease caducado: los devuelve a la cola hasta
   3 intentos y después los termina como `lease_expired`.

Si el lease se pierde, el worker aborta ese trabajo sin publicar ni fallar nada. Los
diagnósticos solo contienen etapa y código cerrados: nunca dominio, URL ni trazas.

## Cuando un análisis falla

Un trabajo fallado conserva la última fase publicada y la API la devuelve en `progress`
(`null` si no hay ninguna válida), para poder decir en qué paso se paró.

Si el procesador lanza un error, agota el plazo o no confirma que ha parado, el código de
cierre sale de esa fase:

| Última fase publicada | Código de cierre |
| --- | --- |
| ninguna, `target_resolution`, `navigation`, `capture` | `capture_failed` |
| `consent` | `consent_incomplete` |
| `deterministic_checks` | `deterministic_check_failed` |
| `luna_analysis` | `luna_unavailable` |
| `assembly` | `report_validation_failed` |

Un fallo que el propio procesador devuelve conserva su código. Un progreso fuera de
vocabulario o un resultado no válido cierran con `report_validation_failed`.

Si la publicación del informe falla, el trabajo se cierra en el acto con `persistence_failed`
y no se repite el análisis: lo pide la persona. Si la publicación sí se confirmó y solo se
perdió la respuesta, el cierre no tiene efecto y el informe se conserva.

Si el worker muere o pierde la base de datos no puede escribir el cierre: actúa la
recuperación de leases y, agotados los 3 intentos, el trabajo termina en `lease_expired`.

## Activación

| Variable | Valor por defecto | Efecto |
| --- | --- | --- |
| `DS_PUBLIC_AUDIT_V2_WORKER_ENABLED` | `false` en código; `true` en Compose de producción desde el 2026-12-17 | `true` activa el consumidor. Cualquier otro valor distinto de `true`/`false` aborta el arranque con `public_audit_v2_worker_flag_invalid`. |
| `DS_PUBLIC_AUDIT_V2_BROWSER_REJECT_ENABLED` | `false` en código; `true` en Compose de producción desde el 2026-12-18; solo tiene efecto con `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED=true` | `true` pide al navegador la observación posterior al rechazo del consentimiento. El coordinador rechaza esas peticiones con `after_reject_disabled` si su propia bandera está apagada. Con `false` el informe vuelve a ser el anterior. Rollback: fijar `false` en el Compose y redesplegar. Cualquier otro valor aborta el arranque. |
| `DS_PUBLIC_AUDIT_V2_BROWSER_COOKIELESS_ENABLED` | `false` en código; `true` en Compose de producción desde el 2026-12-18; solo tiene efecto con `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED=true` | `true` pide a la observación previa a la elección la medición sin cookies (coincidencia de identificadores con valores guardados) y la prueba tras rechazar. Añade hasta ~45 s al análisis (30 s y 15 s, presupuesto aislado). El coordinador la rechaza con `cookieless_disabled` si su propia bandera está apagada. Con `false` el informe no cambia. Apagado en caliente: ver «Rollback de los flags V2» en `doc/ci-cd.md`. Cualquier otro valor aborta el arranque. |
| `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED` | `false` en código; `true` en Compose de producción desde el 2026-12-17 | `true` registra el procesador V2 con navegador en lugar del de red, solo si el consumidor también está activo. Con `false` el procesador es el de red de siempre. Cualquier otro valor aborta el arranque con `public_audit_v2_browser_flag_invalid`. |

Con la bandera en `true` el consumidor arranca con el procesador de red registrado. Si no hubiera
procesador, el worker abortaría con `public_audit_v2_processor_unavailable` antes de abrir ningún
recurso. Está activada en producción desde el 2026-12-17, junto con `DS_PUBLIC_AUDIT_V2_ADMISSION_ENABLED`, por decisión
del desarrollador; con ella apagada, los análisis solicitados quedan en cola.

## Permisos de base de datos

- `ds_api` solo encola y lee estado e informes; no puede reclamar, fallar ni publicar.
- `ds_worker` solo reclama, renueva, actualiza progreso, recupera caducados, falla y publica
  V2; no puede encolar.

## Cómo se verifica

`node scripts/run-postgres-integration.mjs` (clúster PostgreSQL efímero aislado) ejecuta, con
roles reales, el recorrido completo: `ds_api` encola → el consumidor con `ds_worker` reclama y
publica → `ds_api` lee el informe; además el fallo del procesador, un agregado inválido, la
recuperación de leases caducados y los límites de permisos.
