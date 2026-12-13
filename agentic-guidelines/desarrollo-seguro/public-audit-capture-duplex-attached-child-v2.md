# Adaptador duplex V2 para child ya attachado

## Objetivo y límites

Permitir al protocolo binario V2 reutilizar el mismo `ChildProcess` transferido
por `takeAttachedProcess()` después de que el executor haya pasado sus gates de
pre-start y runtime. El adaptador escucha streams, decodifica frames y ofrece
`sendFrame`/`receiveFrame`/`close`/`terminate`; nunca ejecuta `spawn`, `docker
start`, ni envía el frame `start` por cuenta propia.

El bridge V2 sigue autorizando headers y secuencia, y conserva la única
responsabilidad de escribir el frame `start` tras `verifyRuntimeTopology`. El
caller controla el cleanup Docker ownership-checked; terminar el proceso CLI
no equivale a eliminar el container. Sin cambios a producción, composición,
private audit, Grumphya, scheduler, sellos o certificación.

## Contrato

1. Separar las opciones comunes de decoder/timeout/abort de las opciones usadas
   solo para crear una conexión Docker. Mantener sin cambios el contrato
   `openPublicAuditCaptureDuplexProcessV2` para callers existentes.
2. Añadir un constructor explícito que recibe el child ya attachado y las
   opciones comunes: `deadlineAt`, `authorizeHeader`, `signal?`, `now?`,
   `turnTimeoutMs?`, `killGraceMs?`.
3. Antes de instalar listeners, validar streams/eventos/kill y que stdin siga
   writable (`writableEnded === false`). Ante input inválido, fallar con código
   allowlisted sin llamar a `spawn` ni cerrar/terminar un proceso no aceptado.
4. Reutilizar el decoder binario y deadlines actuales. El wrapper limita stderr,
   nunca lo expone, y transfiere bytes de stdout al decoder sin acumular el
   stream completo.
5. `sendFrame` escribe sobre el stdin ya abierto. `close` termina stdin después
   del frame `close` y exige EOF limpio/exit 0; `terminate` termina el CLI local.
   Ninguno elimina recursos Docker.
6. La API de creación Docker continúa iniciando su propio child y conserva su
   argv/socket/validaciones actuales.

## Aceptación y pruebas

- TDD prueba que el constructor desde child no llama a Docker spawn, conserva la
  misma identidad del child, permite send/receive de frames y usa las mismas
  validaciones/deadlines/abort que el constructor existente.
- Prueba stdin cerrado, streams inválidos, header o frame inválido, EOF
  truncado, stderr largo, abort, timeout, close limpio y terminación; sin datos
  raw en resultados/errores.
- Prueba de integración con bridge usa el mismo fake child transferido, verifica
  orden attach → runtime gate → frame `start`, y que gate fallido no envía bytes.
- Pasa pruebas Worker focales, suite completa aplicable, lint, typecheck y
  `git diff --check`. No invocar Docker real; eso queda para el gate de LAB.

## Fuera de alcance

No compone create/attach/bridge como runner único ni lanza Chromium. No captura
tráfico, no conecta Worker/API, no produce informes ni despliegues. No prueba el
formato real de `docker top` o la sesión Engine.
