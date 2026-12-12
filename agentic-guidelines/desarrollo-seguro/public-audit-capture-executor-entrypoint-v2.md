# Entrypoint del executor Chromium V2

## Alcance

Implementar el proceso hijo que ejecuta una rama `reject` mediante el protocolo
de frames V2. Añade el entrypoint compilado esperado por
`public-audit-capture-container-arguments-v2.ts` y un módulo acotado de lectura
y escritura binaria síncrona sobre stdin/stdout. Conecta el runtime de rechazo
V2 a `start`, `capture_checkpoint`, `budget_reserve/grant`, consentimiento,
`close` y `abort`.

El Worker host conserva la autoridad sobre identidad, URL, proxy, deadline,
presupuesto y decisiones Luna. Este incremento no conecta el opener/session al
recorrido de producción, no cambia el entrypoint V1 y no implementa
`accept_withdraw`, aceptación, retirada, API, persistencia, informe ni scoring.
No modifica Grumphya, certificación, sello o scheduler y no añade dependencias.

## Fuentes de contrato

- Wire format, metadata exacta, payloads, identidad, secuencias y límites:
  [`public-audit-capture-executor-protocol-v2.md`](public-audit-capture-executor-protocol-v2.md)
  y [`public-audit-capture-frame-codec-v2.md`](public-audit-capture-frame-codec-v2.md).
- Transiciones host y causa pública allowlisted:
  [`public-audit-capture-executor-host-v2.md`](public-audit-capture-executor-host-v2.md).
- Flujo Chromium de rechazo:
  [`public-audit-capture-reject-branch-runtime-v2.md`](public-audit-capture-reject-branch-runtime-v2.md).
- El entrypoint se ubica en
  `apps/desarrollo-seguro/worker/src/public-audit-capture-session-executor-entrypoint-v2.ts`,
  que compila a la ruta ya fijada por el builder de argumentos Docker. El
  entrypoint/session V1 permanece intacto.

## Transporte hijo y reserva bloqueante

- El único lector/escritor de stdin/stdout del proceso V2 es el reader/writer
  síncrono de frames. No registrar `data`, `readable`, `for await` ni otro
  consumidor en `process.stdin`; no escribir texto, logs o diagnósticos en
  stdout. stderr solo admite los códigos cerrados del protocolo.
- Leer cada frame por prefijo, cabecera y payload con longitudes acotadas antes
  de asignar/copiar. Manejar escrituras y lecturas parciales; rechazar EOF
  truncado, secuencias inválidas, frame inesperado, bytes sobrantes y cualquier
  cabecera/payload fuera de los límites del codec V2. Procesar un frame cada
  vez, sin concatenar un buffer completo ni consumir remainder adelantado.
- El puerto sync `reserve(byteLength)` emite un único `budget_reserve` con la
  identidad, secuencia y atribución vigentes; bloquea la operación de captura
  hasta leer el `budget_grant` concordante. Solo regresa con grant aceptado.
  Grant rechazado, duplicado, cruzado, tardío, con secuencia/tamaño implícito o
  atribución distinta falla cerrado antes de retener los bytes.
- El handshake de grant usa las mismas pipes duplex V2 y schemas existentes;
  no usa socket adicional, dependencia, shell, API de red ni canal de logging.
  El padre tiene el deadline y debe terminar el proceso ante timeout o
  cancelación, ya que el event loop hijo puede estar bloqueado en una reserva.
  La validación de pipe bloqueante se realiza en una prueba de proceso real.
- El callback sync puede ejecutarse desde el listener síncrono de CDP. La
  implementación no debe retener el objeto protegido antes del grant ni
  ocultar falta de cuota con truncamiento/defaults. Si el host niega cuota, se
  detiene evidencia posterior y se limpia el runtime con una causa estable.

## Estados y flujo permitido

1. Leer exactamente un `start`. Validar versión, claves, UUID distintos, rama
   `reject`, URL canónica/hostname, proxy, perfil y deadline monotónico antes
   de crear Chromium. `deadlineAt` son milisegundos absolutos de
   `Number(process.hrtime.bigint() / 1_000_000n)`, cuyo origen comparte el
   kernel entre padre e hijo. No se compara con `performance.now()` ni
   `Date.now()`. Un `start` inválido no abre BrowserContext ni Page.
2. Abrir el runtime Chromium con TLS normal, contexto vacío y una sola Page/CDP
   session por rama. Emitir `ready` solo cuando el runtime esté listo.
3. En `capture_checkpoint` índice 0, invocar el runtime de rechazo. Emitir los
   hechos iniciales saneados antes de `consent_prompt`; usar una imagen
   correlacionada si está disponible. Si no hay evidencia visual, emitir el
   prompt sin imagen que conduce a noAction, sin invocar Luna desde el hijo.
4. Leer exactamente la respuesta estructurada `consent_decision` para el
   prompt pendiente. El executor revalida el control localmente y nunca acepta
   selector, coordenadas, script o instrucciones del modelo. Emitir
   `checkpoint_complete` del índice 0 solo después de resolver el intercambio.
5. Si el rechazo se aplicó, esperar el comando índice 1 y emitir entonces los
   hechos compuestos `rejected/after_action`; no emitirlos antes ni inventar
   ese checkpoint cuando falten consentimiento, observación o cleanup. Un
   `noAction` explícito del Worker permite completar índice 0 como incompleto y
   cerrar sin índice 1. Si el executor ya recibió una decisión confirmada pero
   no logra aplicar/observar el clic, emite el error/abort allowlisted y no un
   `checkpoint_complete` exitoso: el Worker no solicita índice 1 y la sesión no
   puede producir un informe puntuable.
6. Aceptar `close` solo tras los checkpoints permitidos de la rama y sin
   reservas/prompt pendientes. Cerrar CDP, Page, BrowserContext y Chromium una
   sola vez; emitir `closed` solo tras cleanup completo y luego terminar en EOF
   limpio.
7. En `abort`, cancelación, timeout, frame inválido o error fatal, detener
   mensajes y acciones, limpiar en orden y salir sin resultado exitoso. Emitir
   `error` únicamente si el canal sigue íntegro; traducir el fallo a una causa
   allowlisted, sin incluir mensajes de excepción.

Las decisiones, datos del prompt, frames y navegaciones son hostiles. La imagen
ya debe estar saneada en el runtime. Los bytes del sitio no se persisten, no se
imprimen y no se envían a terceros salvo la evidencia saneada que el Worker
entrega a Luna según su contrato.

## Seams de prueba

Inyectar únicamente interfaces de proceso/stdio, reloj monotónico, launcher
Chromium y runtime de rechazo. Los dobles no deben permitir saltarse validación
de frames ni la reserva; el contrato binario también debe ejercitarse con un
proceso Node hijo real. No se agrega paquete para las pruebas.

## Tareas ordenadas

1. Implementar primero el reader/writer síncrono de fd y su handshake de
   presupuesto como módulo aislado, con pruebas unitarias y de proceso. No crear
   aún el entrypoint ni abrir Chromium.
2. Sobre ese contrato probado, conectar los comandos V2 al runtime de rechazo y
   crear el entrypoint compilado, con pruebas de flujo y cleanup. Mantener el
   opener/session fuera del alcance de este cambio.

## Aceptación y pruebas TDD

- Tests de contrato para frames divididos en cada límite, EOF parcial, payload
  sobredimensionado, metadatos/identidad/atribución/secuencia inválidos,
  secuencia creciente por emisor, una sola reserva pendiente y grants
  aceptados/rechazados/cruzados/duplicados/tardíos.
- Pruebas de proceso verifican que el hijo emite `budget_reserve`, queda
  bloqueado y no retiene/publica el dato hasta recibir el grant retrasado; el
  padre procesa el frame y devuelve el grant sin deadlock. Otro caso divide
  prefijo y cabecera entre escrituras. Un kill/timeout del padre mientras el
  hijo espera grant termina el hijo y permite el cleanup de contenedor del
  dueño host.
- Prueba de proceso afirma que el entrypoint no instala lectores asíncronos
  competidores en `process.stdin` ni mezcla `process.stdin` async con
  `fs.readSync`. stdout contiene solo frames decodificables; stderr y error
  final solo contienen códigos allowlisted.
- Tests de flujo prueban `start → ready → capture 0 → prompt/image → decision →
  complete 0 → capture 1 → complete 1 → close → closed → EOF`; la variante
  noAction no acepta ni publica índice 1. También prueban cleanup ante
  cancelación, grant denegado y cada error de protocolo.
- Mantener la integración con host Worker mocked; no conectar todavía el
  opener ni declarar el recorrido público desplegable. La integración con LAB
  Chromium real y con `createPublicAuditCaptureSessionV2` es un incremento
  posterior con su propia especificación.
- Completar build, pruebas afectadas, typecheck, lint y `git diff --check`.
  Documentar para personas solo cuando exista un recorrido de uso verificable;
  actualizar `doc/` y limpiar `wanna-bes.md` al conectar una capacidad real.
