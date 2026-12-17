# Consumidor de la cola V2 (entrega V2-2)

> **Estado actual:** implementado. El worker registra el procesador de red de V2-3
> (`public-audit-v2-processor-registry.ts`), así que la advertencia «sin procesador real no hay
> producción» de este documento ya no describe la composición actual. La bandera
> `DS_PUBLIC_AUDIT_V2_WORKER_ENABLED` está activada en Compose de producción desde el 2026-12-17 (valor por defecto `true`), y el procesador con navegador también.

## Objetivo

Que un trabajo encolado desde `/app/v2/` (entrega V2-1) lo reclame un worker V2,
avance por etapas con lease renovado, y termine publicado o fallado de forma
atómica y recuperable. Esta entrega construye y verifica la **tubería**, no las
mediciones: un procesador real (captura, mediciones, consentimiento, Luna) llega
en las entregas V2-3 en adelante. Aquí solo se prueba con un procesador
sintético que existe únicamente en tests.

## Límites

- Solo V2: no se modifica `ScanJobProcessor`, el worker público V1, `/app/`, la
  auditoría privada (`internal-audit-*`, `processor-auditor-*`) ni scheduler,
  sello o certificación.
- El loop V2 se compone detrás de `DS_PUBLIC_AUDIT_V2_WORKER_ENABLED`
  (`true`/`false`; por defecto `false` en el código si la variable falta y `true` en Compose de producción desde el 2026-12-17; otro valor aborta el arranque con
  `public_audit_v2_worker_flag_invalid`).
- **Sin procesador real no hay producción.** Con la bandera en `true` y sin
  procesador de producción registrado, el worker aborta el arranque con
  `public_audit_v2_processor_unavailable`. Nunca se enchufa el procesador
  sintético en producción: no se publican informes fabricados.
- Sin dependencias nuevas. Sin tráfico bruto persistido. Sin egress nuevo.
- La integración procede de dos ramas de trabajo previas
  (`delivery/public-audit-v2-worker-slice` y el backup local). Solo se traen
  piezas acotadas, adaptadas y con pruebas propias; no se fusiona ninguna rama.
  Quedan fuera las sondas de red del worker (V2-3).

## Tramo A · persistencia, permisos y validación causal

- `PostgresPublicAuditJobStore`: reclamar, renovar lease, actualizar progreso,
  fallar y recuperar caducados, solo mediante las funciones SQL protegidas por
  lease. Valida cada fila y rechaza formas inesperadas.
- `PostgresPublicAuditV2ReportStore`: publica el agregado `{run, captureFacts,
  report}` mediante `ds_publish_public_audit_report_v2_under_lease`. Valida con
  los parsers de Core, acota tamaño (16 MiB), profundidad y nodos, y exige que
  la función devuelva el `reportId` esperado.
- Core: validación causal versionada (`public-audit-causal-validation-v1`) y
  evidencia 404 de la URL pedida (`public-audit-requested-url-404-v1`), de las
  que depende el parser del informe para acreditar un hallazgo 404.
- `ds_worker` recibe `EXECUTE` solo sobre: reclamar, renovar, progreso, recuperar,
  fallar y publicar V2. No recibe encolar ni leer estado. `ds_api` sigue sin
  poder reclamar, fallar ni publicar.
- Exports de paquete `persistence` para ambos stores.

## Tramo B · loop y composición del worker

- `createPublicAuditWorkerLoopV2`: reclama una claim a la vez; valida claim
  (UUID, hostname canónico, perfil `public-audit-v1`, URL del mismo host);
  renueva el lease por heartbeat serial mientras el procesador corre; escribe
  progreso solo con etapas y códigos de la lista cerrada; al terminar publica
  una sola vez bajo el mismo lease o falla con código cerrado tras reconfirmar
  el lease. Si el lease se pierde, se aborta y no se publica ni falla. El
  shutdown aborta sin publicar. Los diagnósticos llevan solo etapa y código
  cerrados, nunca host, URL, mensajes ni trazas.
- Recuperación: un temporizador del worker invoca `recoverExpired` para devolver
  a la cola o terminar los trabajos con lease caducado.
- Composición: `createPublicAuditWorkerCompositionV2` crea el loop con los stores
  sobre el pool del rol `ds_worker`, solo si la bandera está activa y hay un
  procesador. Se engancha al arranque del worker sin alterar los loops
  existentes.

## Criterios de aceptación

1. Con la bandera apagada no se crea ni ejecuta el loop V2, y los loops existentes
   arrancan y cierran como antes. Bandera inválida y bandera activa sin
   procesador abortan el arranque con los códigos indicados.
2. Pruebas unitarias del loop: claim válida e inválida, heartbeat y pérdida de
   lease, progreso, publicación única, fallo con reconfirmación, deadline y
   cleanup, shutdown, diagnósticos cerrados.
3. PostgreSQL real con roles reales: `ds_api` encola; el loop con `ds_worker`
   reclama, avanza por etapas, publica un informe sintético válido y la API de
   lectura lo devuelve; el estado del trabajo pasa por `queued`, `running` y
   `complete` con el `reportId`.
4. PostgreSQL real, camino de fallo: el procesador falla y el trabajo termina
   `failed` con su código cerrado, sin informe publicado; un lease caducado se
   recupera y se reintenta hasta el máximo de intentos.
5. Un agregado inválido o con `reportId` discordante no se publica y el trabajo
   falla con `report_validation_failed`.
6. Permisos: `ds_worker` no puede encolar; `ds_api` no puede reclamar, fallar
   ni publicar.
7. `/app/`, la auditoría privada y el resto de suites existentes no cambian de
   resultado. Typecheck, lint, build, Vitest, `pnpm test:postgres`, Playwright,
   Lighthouse y Sonar local pasan.
8. Documentación humana en `doc/` con la operación y los límites.

## Fuera de alcance

Captura y mediciones reales, consentimiento, Luna, sondas de red del worker,
activación en producción, formulario o cambios de UI.
