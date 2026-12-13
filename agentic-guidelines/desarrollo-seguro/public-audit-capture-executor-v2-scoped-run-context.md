# Contexto scoped para composición LAB V2

## Objetivo y límites

Permitir que una composición interna encadene los lifecycles LAB después de que
`createLabExecutorV2SupportRunCoordinator` haya emitido el recibo
`support-created`, sin añadir el cliente Docker, direcciones, identidad local o
rutas del certificado al DTO que vuelve al caller. El contexto existe solo
dentro de un callback confiable y la salida pública normal del support-run
permanece igual.

Esto habilita orquestación LAB; no implementa todavía la secuencia completa,
no inicia navegador ni tráfico. No cambia producción, auditoría privada,
Grumphya, históricos, scheduler, sellos o certificación.

## Contrato del callback

1. Añadir un callback opcional `withSupportCreatedContext` al support-run
   composition, que se enruta internamente al coordinator. Sin callback, el
   comportamiento y la forma exacta del resultado actuales no cambian.
2. Invocarlo una sola vez, solo después de construir y verificar el recibo
   `support-created` y el handle run-owned. Nunca invocarlo en preflight ni ante
   fallo parcial.
3. Pasar una proyección frozen, con claves exactas y ligadas al mismo run:
   `{ runId, plan, imageId, imageIds, networkAddresses, fixtureIdentity,
   certificateDirectory, certificatePath, resources, supportRun, dockerClient,
   inspectResource, cleanupOwnedResources }`.
   `certificatePath` es exactamente `<certificateDirectory>/ca.pem`. No
   incluir bytes/clave privada, stderr, metadata raw, ni
   credenciales del host. El cliente debe ser el local validado por origen.
4. `inspectResource` solo lee un network/container por ID Docker completo con
   el mismo cliente y deadline acotado; no lista ni inspecciona recursos fuera
   del run. `cleanupOwnedResources` valida run/plan/IDs y delega al cleanup
   ownership-checked existente; nunca borra por nombre sin inspección/labels.
5. El callback es interno y de vida acotada: su valor de retorno se ignora y no
   se adjunta al resultado serializable. No persistir ni loggear el contexto.
   El callback puede cerrar `supportRun.handle`; su cleanup es idempotente y un
   fallo de cleanup conserva sentinel/retry conforme al contrato actual.
6. Si el callback lanza o aborta, reducir el fallo a código allowlisted, limpiar
   resources del run con el handle más reciente y devolver fallo seguro; no
   devolver excepción, rutas, IDs de terceros ni contexto.

## Aceptación y pruebas

- TDD confirma contexto exacto/frozen/one-run y que callback ocurre solo después
  de la inspección/receipt final.
- El `supportRun` y sus objetos anidados (`receipt`, `resources`, `handle`) también
  son proyecciones profundamente frozen; el callback conserva `handle.close`
  como única operación mutable de sesión.
- Sin callback, contrato de `support-created` conserva forma/handle actuales.
- Callback no corre si Docker/client/certificates/preflight/support receipt
  falla; callback que lanza produce failure allowlisted y cleanup run-owned con
  sentinel/retry, sin propagar texto privado.
- El cliente pasado es la instancia local validada que usa create/cleanup; el
  adapter `inspectResource` rechaza IDs incompletos/ajenos y no admite argv del
  caller; cleanup rechaza run/plan/resource mismatch.
- Contexto no aparece en `JSON.stringify` del resultado público ni en
  diagnósticos. Suite LAB, lint, typecheck y `git diff --check` pasan sin Docker.

## Fuera de alcance

No encadena aún fixture/proxy, executor, duplex bridge o captura. No añade el
contexto al bundle de imagen ni lo ofrece por API. Docker/Chromium real se
validará en un gate posterior cuando esté disponible el daemon.
