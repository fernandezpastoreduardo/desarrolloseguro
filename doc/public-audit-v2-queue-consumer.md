# Consumidor de la cola V2 (operación)

> **Estado:** implementado. En producción el worker V2 tiene registrado el procesador de
> red (ver [procesador determinista](public-audit-v2-deterministic-processor.md)), pero la
> bandera `DS_PUBLIC_AUDIT_V2_WORKER_ENABLED` viene **apagada por defecto**. Encenderla es
> una decisión explícita del desarrollador. El procesador con navegador no está registrado.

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

## Activación

| Variable | Valor por defecto | Efecto |
| --- | --- | --- |
| `DS_PUBLIC_AUDIT_V2_WORKER_ENABLED` | `false` | `true` activa el consumidor. Cualquier otro valor distinto de `true`/`false` aborta el arranque con `public_audit_v2_worker_flag_invalid`. |
| `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED` | `false` | `true` registra el procesador V2 con navegador en lugar del de red, solo si el consumidor también está activo. Con `false` el procesador es el de red de siempre. Cualquier otro valor aborta el arranque con `public_audit_v2_browser_flag_invalid`. Está en preparación: no se activa hasta que W6 (recorrido completo) y W7 (revisión de seguridad) estén cerrados. |

Con la bandera en `true` el consumidor arranca con el procesador de red registrado. Si no hubiera
procesador, el worker abortaría con `public_audit_v2_processor_unavailable` antes de abrir ningún
recurso. Activarla en producción, junto con `DS_PUBLIC_AUDIT_V2_ADMISSION_ENABLED`, es una decisión
del desarrollador: hasta entonces los análisis solicitados quedan en cola.

## Permisos de base de datos

- `ds_api` solo encola y lee estado e informes; no puede reclamar, fallar ni publicar.
- `ds_worker` solo reclama, renueva, actualiza progreso, recupera caducados, falla y publica
  V2; no puede encolar.

## Cómo se verifica

`node scripts/run-postgres-integration.mjs` (clúster PostgreSQL efímero aislado) ejecuta, con
roles reales, el recorrido completo: `ds_api` encola → el consumidor con `ds_worker` reclama y
publica → `ds_api` lee el informe; además el fallo del procesador, un agregado inválido, la
recuperación de leases caducados y los límites de permisos.
