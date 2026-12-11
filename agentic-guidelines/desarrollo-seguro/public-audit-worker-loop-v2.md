# Worker loop público V2

## Alcance

Define el loop y publisher aislados para procesar claims `public-audit-v1` y
publicar exclusivamente el agregado V2 mediante C4. Este incremento añade
`createPublicAuditWorkerLoopV2` y sus puertos, pruebas y documentación. No
conecta aún el capturador, el processor ni la composición/entrypoint de
producción. No modifica ni llama al loop/publisher V1, al worker privado, sus
rutas, datos, credenciales, dependencias o pruebas; tampoco cambia scheduler,
sello o certificación.

## Claim y resultado V2

- La claim debe ser un objeto exacto con `jobId`, `hostname`,
  `profileVersion: "public-audit-v1"`, `targetUrl` y `leaseToken`. UUIDs,
  hostname canónico y URL HTTP(S) se validan en el límite del loop; el host de
  `targetUrl` debe coincidir con `hostname`. Un perfil desconocido se rechaza
  antes de crear processor, actualizar el job, fallar o publicar; se emite un
  diagnóstico cerrado y se deja el claim para recuperación/fencing de cola.
- El processor recibe `analysisId = jobId`, la claim validada y un `AbortSignal`.
  Su resultado terminal es una de estas dos formas cerradas:

```ts
type PublicAuditProcessorSuccessV2 = {
  outcome: "ready_for_persistence" | "incomplete";
  analysisId: string;
  runId: string;
  requestId: string;
  reportId: string;
  run: PublicAuditRunV2;
  captureFacts: PublicAuditCaptureDeterministicFactsV2;
  report: PublicAuditPublishedReportV2;
};

type PublicAuditProcessorFailureV2 = {
  outcome: "failed";
  analysisId: string;
  failureCode: PublicAuditFailureCodeV1;
  stage: "admission" | "capture" | "deterministic_checks" | "luna" | "assembly" | "cleanup";
};
```

- En resultados `ready_for_persistence`/`incomplete`, IDs deben ser UUIDs
  minúsculos y distintos entre sí y de `analysisId`. Todo resultado terminal
  incluye `analysisId` igual al job reclamado.
  El loop valida estructura y correlación de identidad, hostname, perfil,
  estado, `runId`, tiempos y `reportId`. C4 es el único parser Core V2 completo
  y gate causal previo a persistencia; el loop nunca publica si ese publisher
  rechaza el agregado. `ready_for_persistence` corresponde a `complete`;
  `incomplete` corresponde a `incomplete`.
- No se aceptan formas V1, estados `failed` dentro de Run/Report, claves
  adicionales ni versiones desconocidas. Si un resultado de éxito no valida,
  no se llama a ningún publisher; el loop registra `report_validation_failed`
  solo después de renovar y confirmar la lease original.

## Lease, progreso y cancelación

- Después de cada claim válido, el loop inicia heartbeat serial con
  `renewLease(jobId, leaseToken, leaseDurationMs)` mientras el processor esté
  activo. Solo hay una renovación simultánea. Una renovación falsa o una
  excepción de store aborta el signal del processor, marca lease perdido/no
  disponible y prohíbe `fail` y publicación.
- Shutdown aborta el processor y el heartbeat; no se publica ni se finaliza
  como `failed`. El processor debe resolver al cancelar después de confirmar
  cleanup; el loop espera su resultado terminal antes de liberar la claim.
  El port impone el deadline C2 de `RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS`
  y dispone del grace C2 restante hasta
  `RUNTIME_COORDINATOR_CLIENT_TIMEOUT_MS` para confirmar cleanup. Si el port no
  resuelve dentro de ese grace, el loop rechaza `run()` con un error cerrado,
  no toma otra claim y requiere reinicio del proceso supervisor; no deja un
  heartbeat infinito ni publica el resultado tardío.
- `onProgress` acepta únicamente etapas/códigos de la allowlist pública actual
  de la cola. Las escrituras se serializan. Resultado falso, excepción o forma
  inválida aborta el processor y prohíbe `fail`/publicación con lease incierto.
- Las excepciones del store, processor, parser, publisher y callbacks no se
  registran directamente. `onDiagnostic` solo recibe `stage` y `code` de
  catálogos cerrados, sin host, URL, payload, mensaje externo ni stack.

## Publicación y fallo

- `ready_for_persistence` e `incomplete` llaman una sola vez a
  `publishV2UnderLease(jobId, leaseToken, { run, captureFacts, report },
  causalValidation)`. El publisher es el único finalizador exitoso; el loop
  comprueba que devuelve exactamente el `reportId` ya generado por el
  processor. Nunca invoca `publishUnderLease` V1 ni un finalizador aparte.
- La pérdida de lease o cancelación en cualquier etapa prohíbe publicar.
  C4 vuelve a comprobar lease/atomicidad. Si la llamada de publicación falla o
  su respuesta es incierta, el loop emite diagnóstico seguro y no intenta una
  publicación V1 ni una finalización por separado.
- Para un resultado `failed` válido, el loop detiene y espera el heartbeat,
  renueva el mismo lease y solo si devuelve `true` invoca `fail` con el código
  allowlisted. Si la renovación devuelve falso/falla, no falla el job. Un fallo
  de cleanup se representa por `stage: "cleanup"` y un `failureCode` de captura
  permitido; nunca se publica un agregado.
- Si crear el processor lanza una excepción, o `execute` rechaza tras cumplir
  el contrato de cleanup, el loop registra solo `public_processor_failed` y
  termina el job como `capture_failed` únicamente tras renovar/confirmar el
  mismo lease. Si la ejecución vence el deadline pero cleanup sí termina
  dentro del grace, se descarta cualquier éxito tardío y se finaliza como
  `capture_failed` bajo lease vigente.
- Fallos al reclamar esperan `errorDelayMs`; cola vacía espera
  `idleDelayMs`. Cancelar la espera termina el loop sin error.

## Aceptación TDD

1. Claim válido crea un solo processor; hostname/URL inconsistentes, identidad
   malformada, perfil V1 desconocido o claves extra no llegan al processor ni
   al publisher/fail.
2. Resultados complete e incomplete publican un agregado V2 idéntico bajo el
   mismo lease y verifican `reportId`. No hay importación/llamada a
   `publishUnderLease`.
3. DTO inválido, correlación cruzada, estado discordante o IDs repetidos no se
   presentan como éxito ni se publican; el job solo se marca
   `report_validation_failed` bajo la lease confirmada. Una excepción de
   publicación o un ID de respuesta distinto deja el manejo a C4/recuperación;
   no se intenta fallback.
4. Heartbeat renueva secuencialmente; una renovación falsa o fallida aborta la
   señal y bloquea la publicación aunque el processor ignore cancelación y
   devuelva un agregado válido.
5. Las escrituras de progreso aceptan solo la allowlist, mantienen orden y
   ante rechazo/error abortan sin publicar/fallar el job.
6. Resultado `failed` renueva y confirma lease antes de invocar `fail`; lease
   perdido, shutdown y cleanup incompleto no publican. No se registran valores
   externos ni texto libre.
7. El deadline aborta el processor; si cleanup se confirma dentro del grace se
   descarta el resultado tardío, y si no se confirma `run()` termina de forma
   fatal sin otra claim ni publicación. Excepciones de factory/processor
   finalizan solo bajo lease confirmado.
8. Typecheck, lint y pruebas del módulo Worker pasan; el loop continúa sin
   conectar producción hasta que el processor V2 y la captura estén listos.
