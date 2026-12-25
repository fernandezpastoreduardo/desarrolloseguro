# Publicación V2: reintento acotado de la escritura y caída del worker (WB1)

Ámbito: `apps/desarrollo-seguro/worker/src/public-audit-worker-loop-v2.ts` (función `publishResult`) y su spec.
Relacionado: [`public-audit-v2-queue-consumer.md`](public-audit-v2-queue-consumer.md),
[`public-audit-v2-queue-lease-postgres-tests.md`](public-audit-v2-queue-lease-postgres-tests.md).

## 1. Caída del worker a mitad de un análisis (decisión del desarrollador)

Si el worker cae durante un análisis, no se finaliza el trabajo. Su lease caduca y la recuperación
(`ds_recover_expired_public_audits`) lo devuelve a la cola para reintentarlo, como hasta ahora.
Tras 3 intentos agotados, la recuperación lo marca `failed` con `lease_expired`. No se añade código nuevo para esta rama.

## 2. Fallo de la publicación C4: reintentar solo la escritura

Cuando `reportStore.publishV2UnderLease` lanza una excepción, el worker repite **solo esa llamada**; no repite
el análisis, ni el procesador, ni `fail`.

- **Acotado:** como máximo 3 intentos de publicación por reclamación.
- **Pausa:** `publishRetryDelayMs` entre intentos (por defecto 1000 ms; inyectable).
- **Con lease vigente:** no se reintenta si el lease se ha perdido (`public_job_lease_lost`), si el almacén no está
  disponible (`public_store_unavailable`) o si hay parada del worker. Se usan las mismas señales que el latido.
- **Errores deterministas, sin reintento:** si el mensaje de la excepción es uno de estos, se abandona al primer
  intento: `invalid_public_audit_lease_identity`, `public_audit_evidence_publication_invalid`,
  `public_audit_published_report_v2_invalid`, `public_audit_report_aggregate_too_large`, `public_audit_publish_invalid`,
  `public_audit_lease_lost`, `public_audit_publish_replay_conflict`, `public_audit_publish_host_mismatch`,
  `public_audit_publish_report_already_linked`, `public_audit_job_unavailable`, `public_audit_report_write_failed`,
  `public_audit_visual_evidence_invalid`.
- **Idempotencia:** la función SQL `ds_publish_public_audit_report_v2_under_lease` (migración 090) ya responde con el
  mismo `report_id` cuando el trabajo está `complete`/`incomplete` y el agregado es idéntico (rama de réplica).
  Si la primera escritura llegó a confirmarse pero la respuesta se perdió, el reintento devuelve ese mismo id y
  se registra `public_report_published`. No se duplica el informe ni se finaliza el trabajo dos veces.
- **Límite con evidencia visual:** la réplica es idempotente para el informe, no para las imágenes cifradas
  (`ds_store_public_audit_visual_evidence_v1`, migración 105, las inserta otra vez). Si el informe lleva imágenes y la
  primera escritura sí se confirmó, el reintento falla, su transacción se deshace y queda el diagnóstico
  `public_publish_failed` aunque el informe está publicado, como antes de este cambio. No se duplica ni se borra nada.
- **Agotado:** tras 3 intentos fallidos se registra `public_publish_failed` (diagnóstico interno), no se llama a `fail`
  y el lease caduca; se aplica la recuperación de la sección 1.
- **Identificador distinto:** si la publicación responde con otro `reportId` no se reintenta; se registra
  `public_publish_failed`, como hasta ahora.

## Criterios de aceptación

1. Un fallo transitorio seguido de éxito publica dos veces con el mismo lease, sin `fail` y sin `public_publish_failed`.
2. Un fallo transitorio seguido de la réplica con el mismo `reportId` termina con `public_report_published`.
3. Un error determinista (p. ej. `public_audit_lease_lost`) se intenta una sola vez.
4. Tres fallos transitorios seguidos dejan `public_publish_failed` y ninguna llamada a `fail`.
5. El procesador se ejecuta una sola vez en todos los casos anteriores.
