# Adopción duplex y arranque protocol-ready del executor V2

## Objetivo y límites

Componer el runtime LAB V2 validado con el puente duplex de captura, adoptando
el mismo proceso Docker child y revalidando su topología inmediatamente antes
de `bridge.start()`. Es una prueba de integración interna y solo usa la fixture
sintética del LAB; no abre una URL de usuario ni publica resultados.

El proxy LAB solo permite el host fixture fijado en `plan.allowedTunnel.hostname`.
El inicio del protocolo puede lanzar Chromium, pero esta tarea no envía ningún
checkpoint, no navega, no ejecuta acciones de consentimiento y no utiliza egress
externo. No modifica la API/Worker productivos, auditoría privada, Grumphya,
históricos, sello, certificación o scheduler.

## Contrato de composición

1. Añadir a `createLabExecutorV2RuntimeComposition` el callback opcional e
   interno `withRuntimeAttachedContext`, ejecutado una vez solo después del
   recibo runtime-attached válido. La vista frozen contiene claves exactas
   `{ runId, plan, imageId, imageIds, networkAddresses, fixtureIdentity,
   certificateDirectory, resources, dockerClient, inspectResource,
   cleanupOwnedResources, runtimeHandle, verifyRuntimeTopology }`; incluye el
   executor en `resources`, no expone salida raw ni se adjunta al DTO.
2. `verifyRuntimeTopology()` relee con el mismo cliente las dos redes y los
   tres containers por IDs completos del run; vuelve a validar identidades,
   redes/membresías, estado running del executor y `docker top` (wrapper y
   session Node exactos, sin Chromium). Solo devuelve éxito cuando la
   inspección completa pasa. Diagnósticos Docker raw nunca salen del callback.
3. La composición duplex toma el proceso una sola vez con
   `runtimeHandle.takeAttachedProcess()` y crea el transporte mediante
   `adoptPublicAuditCaptureDuplexChildV2(child, ...)`. No inicia otro `docker
   exec`, spawn, attach o container. Tras `bridge.attach()`, llama en orden
   `await bridge.verifyRuntimeTopology(() => verifyRuntimeTopology())` y llama
   inmediatamente a `await bridge.start()` al resolverse el gate, sin inspección
   ni otra operación interpuesta; el puente rechaza start sin gate verificado.
4. El destino LAB es exactamente `https://<plan.allowedTunnel.hostname>/`, el
   hostname solicitado es el mismo valor, el proxy URL es la alias interna fija
   `http://public-capture-proxy:3128`, y el perfil es `public-audit-v1`. Las
   identidades de analysis/run/request son UUID distintas y `identity.runId`
   coincide con el run. El branch es `reject` en este primer recorrido.
5. Resultado interno de éxito: `protocol-ready` con runId y handle limitado a
   `captureCheckpoint`, `receiveNext`, `decideConsent`, `checkpointOutcomes`,
   `close` y `abort`. El handle no expone child, cliente Docker, filesystem ni
   contexto scoped. `close` cierra protocolo y luego exige cleanup del executor
   run-owned; `abort` termina el bridge y limpia el mismo run.
6. Fallo de callback, inspección, adopción, bridge attach, verify o start impide
   cualquier etapa posterior, reduce el error a código seguro y limpia child y
   recursos. Si cleanup no se confirma, devuelve un handle de retry y conserva
   el sentinel según el contrato existente.

## Aceptación y pruebas

- Contrato de orden: runtime-attached → mismo child adoptado → bridge attach →
  fresh runtime inspect/top → `start` → evento ready; no se escribe un frame
  antes del gate.
- Mutar la topología entre attach y verify bloquea start. No llamar verify,
  verify false, inspección vencida, ID ajeno o identidad cruzada también bloquean
  start y entran en cleanup.
- El fake bridge prueba el contrato del orquestador; los tests del puente real
  conservan su gate propio. El contrato LAB no necesita ni invoca Docker.
- Fallos en cada etapa no filtran excepciones, raws, rutas o credenciales y
  permiten cleanup/retry comprobable. Contexto frozen y resultado serializable
  no contiene cliente ni capacidades de bajo nivel.
- Ejecutar contratos focales, suite LAB, lint, typecheck y `git diff --check`.
  El Docker/Chromium real se valida en gate separado cuando el daemon esté
  accesible.

## Fuera de alcance

No envía `captureCheckpoint`, no mide redirecciones de URL real ni estados de
consentimiento, no llama a Luna y no crea/persiste un informe. La navegación a
sitios reales requiere la topología productiva con egress restringido, que aún
no forma parte de este runner sintético.
