# Composición LAB V2 hasta runtime-attached

## Objetivo y límites

Componer los lifecycles verificados existentes desde el support-run hasta el
executor adjunto y validado, para que el siguiente incremento pueda adoptar el
mismo proceso como transporte duplex. Es una composición interna del LAB; no
publica resultados ni modifica el Worker productivo, auditoría privada,
Grumphya, históricos, sello, certificación o scheduler.

No inicia Chromium, no envía bytes de protocolo y no captura el dominio real. El
smoke de Docker/Chromium permanece separado y requiere daemon disponible.

## Secuencia y contrato

1. Abrir `createLabExecutorV2SupportRunComposition` y continuar únicamente con
   `withSupportCreatedContext` después del recibo validado.
2. Con el mismo cliente Docker, run ID, plan, direcciones, imágenes, identidad,
   certificado y manifiesto, ejecutar en orden:
   `startLabExecutorV2FixtureProxyAttachLifecycle` →
   `startLabExecutorV2ProxyReadinessLifecycle` →
   `createLabExecutorV2ExecutorCreateLifecycle` →
   `createLabExecutorV2ExecutorRuntimeAttachLifecycle`.
3. Las lecturas se construyen solo mediante `context.inspectResource` para los
   IDs completos del inventario de ese run. Cada lifecycle recibe los
   `inspect*` acotados que exige su contrato y usa
   `context.cleanupOwnedResources` para reconciliar recursos del mismo run.
   La imagen del executor usa el tag efímero
   `desarrolloseguro-public-audit-executor-v2:<runId>` y el hostname sintético
   fijado por `plan.allowedTunnel.hostname`.
4. Solo el éxito runtime-attached puede producir `{ status, runId, receipt,
   handle }`. El handle permite `takeAttachedProcess()` exactamente una vez y
   `close()` idempotente; no incluye cliente Docker, contexto scoped, salidas
   crudas ni rutas. La recepción del proceso conserva stdin abierto y prueba
   wrapper/session Node exactos con Chromium ausente.
5. Si un lifecycle falla, devolver solo su código allowlisted y estado de
   cleanup; no ejecutar etapas siguientes. Cualquier excepción interna se
   reduce a diagnóstico seguro. Un cierre o fallo posterior limpia el
   manifiesto completo, incluidos executor y sentinel conforme a las
   comprobaciones de ownership existentes.
6. La salida ordinaria de support-run y su DTO no cambian cuando no hay
   callback. Esta composición no expone contexto al resultado serializable.

## Aceptación y pruebas

- Contrato de orden: recibo support → fixture running/proxy conectado → proxy
  listo → executor creado sin start → runtime-attached con el mismo cliente y
  proceso.
- Cada fallo de etapa bloquea las siguientes y conserva código/cleanup seguro;
  error callback no filtra texto ni recursos.
- Lecturas ajenas, IDs incompletos, recursos de otro run o manifests alterados
  fallan cerrados; cleanup delega siempre en la validación ownership-checked.
- `takeAttachedProcess` es one-shot; no se escribe al stdin ni se inicia
  Chromium en esta composición; `close` limpia el run completo.
- Ejecutar contrato LAB focal, suite LAB, lint, typecheck y `git diff --check`.
  No requiere daemon Docker. El smoke real queda pendiente.

## Fuera de alcance

No adopta todavía el proceso con `adoptPublicAuditCaptureDuplexChildV2`, no
llama `bridge.start()`, no ejecuta checkpoints/consentimiento, ni produce
informe. Esas tareas tienen contratos y pruebas propios.
