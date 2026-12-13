# Attach y gate de runtime del executor V2 del laboratorio

## Objetivo y límites

Partir del recibo `executor-created` y el handle run-owned. Hacer inspección
compuesta fresca antes del attach, abrir el container por ID Docker completo
con `spawnAttached`, mantener el wrapper bloqueado en lectura del protocolo y
verificar por segunda vez el estado de runtime, proceso/configuración y
topología completa antes de permitir al bridge existente enviar el frame `start`.

Este lifecycle no genera ni escribe el frame `start`, no lanza Chromium, no
captura una página, no usa el parser de marker fixture/proxy y no abre destinos
externos. El bridge `createPublicAuditCaptureDockerExecutorBridgeV2` sigue
siendo el único dueño del gate `attach → verifyRuntimeTopology → start`.
Implementación solo con cliente/lecturas simulados; no invocar Docker real.
Sin cambios a auditoría privada, Grumphya, producción, históricos, scheduler,
sellos o certificación.

## Precondiciones y secuencia

1. Validar run/plan canónicos, recursos/identidades, imágenes por digest,
   certificado, recibo `executor-created`, handles vivos y cliente Docker local
   validado. Rechazar snapshots/recibos que no vengan de inspectores.
2. Leer redes y containers frescos; ejecutar el inspector compuesto pre-start
   y correlacionar IDs, labels, digest, IPAM, peers y estado con el recibo
   anterior. El executor debe seguir `created`, sin endpoint conectado; fixture
   y proxy deben estar `running` en su topología exacta.
3. Ejecutar solo el attach interactivo por ID completo con el cliente pinneado,
   usando una opción explícita que mantenga stdin abierto. Validar que el child
   expone streams/eventos válidos. No interpretar texto stdout/stderr como
   readiness ni retener bytes de diagnóstico. Fixture/proxy conservan su
   comportamiento actual con stdin cerrado; solo el executor necesita el canal
   binario abierto hasta el frame `start` o la limpieza terminal.
4. Sin enviar protocolo, leer inspección fresca de runtime y una proyección
   acotada de procesos del executor. Exigir executor `running`, PID de host
   positivo y exactamente dos líneas de proceso: el Node wrapper
   `scripts/public-audit-lab/lab-capture-nss-entrypoint-v2.mjs` y el Node child
   `apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint-v2.js`,
   con PID distintos y argumentos exactos. Chromium u otros procesos no deben
   existir. Validar además identidad/configuración
   exactas, puertos sin publicar, mounts/hardening, fixture/proxy sanos y
   endpoints/aliases/IPs correlacionados con el inventario de redes. El adapter
   de proceso usa `docker top <ID completo> -eo pid,comm,args`, parsea un
   encabezado y dos filas dentro de límite; no conserva ni devuelve command text.
5. Devolver una proyección segura e inmutable de `runtime-attached` y un handle
   limitado sobre el child y recursos. El handle permite transferir el child
   attachado una sola vez mediante `takeAttachedProcess()` para que la futura
   composición lo adapte al transporte duplex; jamás debe abrir otro
   `docker start` sobre el mismo container. El caller pasa esa proyección a
   `verifyRuntimeTopology`; solo su éxito permite al bridge llamar `start()`.
   No retornar bytes, URL, env, mounts raw, stdout/stderr ni errores Docker.
6. Cualquier fallo/abort/deadline/drift o cierre temprano bloquea start y llama
   cleanup ownership-checked del run. Si cleanup no demuestra ausencia y
   sentinel retirado, retiene estado/handle para retry seguro.

## Errores, deadlines y carreras

- Un deadline monotónico acotado cubre preflight, attach, inspección runtime y
  validación del child. Cancelación se observa antes de cada siguiente paso.
- Si attach falla ambiguamente, reconciliar por el ID y labels exactos antes de
  considerar cleanup completo; no hacer `docker start` alternativo.
- Fallo de `docker inspect`, errores de streams, child exit, PID inválido,
  topology drift, proceso Chromium prematuro, timeout o abort no autorizan al
  bridge a escribir el frame.
- No cerrar el child local antes de confirmar cleanup del container y resources;
  el handle ofrece retry si el daemon no confirma la ausencia.
- Códigos allowlisted; ningún texto crudo de Docker/proceso se expone o guarda.

## Aceptación y pruebas

1. TDD cubre orden: fresh pre-start → attach por ID exacto con stdin abierto →
   fresh runtime inspect → recibo. Asegura que no se llama a
   `start()` ni se envía un frame; `takeAttachedProcess()` transfiere el mismo
   child una sola vez y nunca ejecuta un segundo attach.
2. Mutaciones independientes de estado, endpoint, IP, alias, proceso/PID,
   Chromium prematuro, digest, command, env, mount, hardening, puertos y peers
   bloquean el recibo.
3. Cubre abort/timeout, attach inválido, streams/child cerrados, error de
   inspección, cleanup incierto, sentinel y retry; no filtra valores privados.
4. Contrato de integración comprueba que la salida solo habilita la llamada a
   `verifyRuntimeTopology` y que `start()` permanece cerrado si la verificación
   falla. El frame binario no forma parte de este módulo.
5. Contratos LAB, `pnpm --filter @desarrolloseguro/worker test:lab`, lint,
   typecheck y `git diff --check` pasan sin Docker. Smoke Docker/Chromium real
   queda como gate separado y no se afirma validado.

## Fuera de alcance

No agrega el lifecycle al runner productivo ni modifica imagen/allowlists del
runtime. No integra Worker/API, procesador V2, Luna, C4, informe, benchmark,
Lighthouse, CI o deploy. No inicia Chromium ni tráfico web.
