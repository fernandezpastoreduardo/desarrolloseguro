# Ciclo attach/inspect/start del bridge Docker V2

## Objetivo y límites

Separar el attach del proceso Docker V2 del primer frame del protocolo. El runner LAB debe poder iniciar `docker start --attach --interactive`, dejar bloqueado el wrapper NSS, inspeccionar los endpoints efectivos y autorizar explícitamente el envío del frame binario `start` solo después de comprobar la topología runtime.

Este cambio se limita al ciclo del bridge host. No crea redes/containers, no inspecciona Docker por sí mismo, no inicia Chromium, no implementa runner ni cambia los contratos de captura. El caller es responsable de ejecutar la inspección runtime entre `attach()` y `start()`.

## Contrato

- `attach()` abre una única instancia del proceso duplex y no escribe ningún frame. Rechaza llamadas repetidas, estado terminal, abort o deadline agotado.
- `verifyRuntimeTopology(verify)` requiere un proceso adjunto y ejecuta el callback de inspección del caller. Solo si devuelve `true` sin abort ni deadline vencido, el bridge registra internamente la autorización runtime. Un rechazo/throw termina el proceso y falla cerrado.
- `start()` requiere proceso adjunto y autorización runtime registrada por `verifyRuntimeTopology`; escribe el frame `start`, lee y valida `ready`, y no abre el proceso por sí mismo. No permite checkpoints antes de `ready`.
- La secuencia exigida al caller es `await attach()` → `await verifyRuntimeTopology(inspectarYValidarEndpointsEfectivos)` → `await start()` → checkpoints.
- El host-flow de rechazo recibe una función obligatoria `inspectRuntimeTopology` y la pasa al bridge; el propio bridge registra el éxito antes de permitir `start()`.
- El callback es la autoridad de confianza: debe consultar `docker inspect` de container y redes, normalizar ambos recibos y validar igualdad exacta con las direcciones estáticas esperadas. El bridge impide omitir la invocación exitosa, pero no inspecciona el Engine ni puede demostrar que un callback trivial (`true`) leyó la fuente correcta. El runner debe conectar únicamente el inspector contractual V2 como callback.
- El proceso no recibe instrucciones de navegación ni puede iniciar Chromium antes de `start`; el wrapper bloqueado solo consume el protocolo tras recibir ese frame.
- Cualquier error de attach, inspección comunicada como rechazo por el caller, start, abort o deadline termina el proceso con la política vigente y deja cleanup Docker al dueño del runtime.
- No se conserva un método combinado que omita el gate entre attach y start.

## Aceptación y pruebas TDD

1. `attach()` abre el proceso exactamente una vez y no escribe ni lee frames.
2. `start()` antes de attach falla cerrado sin abrir proceso.
3. `start()` tras attach, pero sin `verifyRuntimeTopology()` exitoso, falla sin bytes; `verifyRuntimeTopology()` exitoso habilita start.
4. `start()` valida `ready` antes de marcar la sesión lista; repetición falla.
5. Checkpoint, decisión y cierre antes de start fallan; abort tras attach termina el proceso sin enviar navegación.
6. Fallos durante attach/start, abort y deadline conservan códigos estables allowlisted y no filtran errores/bytes.
7. Los flujos existentes actualizan la secuencia explícitamente a attach, gate caller y start; no hay compatibilidad que vuelva a combinar operaciones.

Ejecutar pruebas focales del bridge y host state machine, typecheck, lint y `git diff --check`. No ejecutar Docker en esta entrega. El LAB real del runner es un gate posterior.
