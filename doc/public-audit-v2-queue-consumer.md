# Consumidor de la cola V2 (operación)

> **Estado:** implementado y verificado con un procesador **sintético solo de pruebas**.
> En producción **no hay procesador real todavía**, por lo que la bandera del worker V2
> está apagada y, si se enciende, el worker se niega a arrancar. Las mediciones reales
> llegan con la siguiente entrega del motor V2.

Esta pieza hace que un análisis solicitado desde `/app/v2/` (ver
[Solicitar un análisis V2](public-audit-v2-admission.md)) lo recoja un worker, avance por
etapas y termine publicado o fallado de forma atómica y recuperable. No cambia `/app/`,
la auditoría privada ni el worker de análisis existente.

## Qué hace

1. **Reclama** el trabajo más antiguo de la cola con un *lease* (reserva temporal).
2. **Mantiene el lease** con latidos mientras el procesador trabaja y registra el progreso por
   etapas (resolución, navegación, captura, consentimiento, comprobaciones, Luna, ensamblado).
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

Con la bandera en `true` y sin procesador real registrado el worker aborta con
`public_audit_v2_processor_unavailable` antes de abrir ningún recurso. **No actives la bandera
en producción** hasta que exista un procesador real.

## Permisos de base de datos

- `ds_api` solo encola y lee estado e informes; no puede reclamar, fallar ni publicar.
- `ds_worker` solo reclama, renueva, actualiza progreso, recupera caducados, falla y publica
  V2; no puede encolar.

## Cómo se verifica

`node scripts/run-postgres-integration.mjs` (clúster PostgreSQL efímero aislado) ejecuta, con
roles reales, el recorrido completo: `ds_api` encola → el consumidor con `ds_worker` reclama y
publica → `ds_api` lee el informe; además el fallo del procesador, un agregado inválido, la
recuperación de leases caducados y los límites de permisos.
