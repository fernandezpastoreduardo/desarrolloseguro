# Entrypoint del executor Chromium V2

## Alcance

Implementar el proceso hijo que ejecuta una rama indicada en `start.branch`
mediante el protocolo de frames V2. Añade el entrypoint compilado esperado por
`public-audit-capture-container-arguments-v2.ts` y un módulo acotado de lectura
y escritura binaria síncrona sobre stdin/stdout. Conecta el runtime de rechazo
V2 a `start`, `capture_checkpoint`, `budget_reserve/grant`, consentimiento,
`consent_action_result`, `close` y `abort`. La rama `reject` sigue el contrato
de rechazo; la rama `accept_withdraw` implementa su secuencia en
[`public-audit-capture-accept-withdraw-branch-runtime-v2.md`](public-audit-capture-accept-withdraw-branch-runtime-v2.md).

El Worker host conserva la autoridad sobre identidad, URL, proxy, deadline,
presupuesto y decisiones Luna. El entrypoint V2 aún no conecta el opener/session
al recorrido de producción. No cambia el entrypoint V1, API, persistencia,
informe o scoring. No modifica Grumphya, certificación, sello o scheduler y no
añade dependencias.

## Fuentes de contrato

- Wire format, metadata exacta, payloads, identidad, secuencias y límites:
  [`public-audit-capture-executor-protocol-v2.md`](public-audit-capture-executor-protocol-v2.md)
  y [`public-audit-capture-frame-codec-v2.md`](public-audit-capture-frame-codec-v2.md).
- Transiciones host y causa pública allowlisted:
  [`public-audit-capture-executor-host-v2.md`](public-audit-capture-executor-host-v2.md).
- Flujo Chromium de rechazo:
  [`public-audit-capture-reject-branch-runtime-v2.md`](public-audit-capture-reject-branch-runtime-v2.md).
- Flujo Chromium de aceptación y retirada:
  [`public-audit-capture-accept-withdraw-branch-runtime-v2.md`](public-audit-capture-accept-withdraw-branch-runtime-v2.md).
- El entrypoint se ubica en
  `apps/desarrollo-seguro/worker/src/public-audit-capture-session-executor-entrypoint-v2.ts`,
  que compila a la ruta ya fijada por el builder de argumentos Docker. El
  bundle LAB debe incluir exactamente las dependencias transitivas V2 del
  runtime seleccionado, incluidas las políticas de acción de consentimiento.
  El entrypoint/session V1 permanece intacto.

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
   `reject` o `accept_withdraw`, URL canónica/hostname, proxy, perfil y deadline monotónico antes
   de crear Chromium. `deadlineAt` son milisegundos absolutos de
   `Number(process.hrtime.bigint() / 1_000_000n)`, cuyo origen comparte el
   kernel entre padre e hijo. No se compara con `performance.now()` ni
   `Date.now()`. Un `start` inválido no abre BrowserContext ni Page.
2. Abrir el runtime Chromium con TLS normal, contexto vacío y una sola Page/CDP
   session por rama. Emitir `ready` solo cuando el runtime esté listo.
3. En `capture_checkpoint` índice 0, invocar `runInitial()` del runtime de
   rechazo. Emitir los hechos iniciales saneados antes de `consent_prompt`;
   luego emitir el prompt JSON saneado y, si `imageAvailable` es true, su única
   imagen correlacionada. Si no hay evidencia visual, el runtime publica un
   prompt sin imagen; el hijo no invoca Luna.
4. Leer exactamente la `consent_decision` del mismo prompt y atribución. Es una
   decisión del Worker, no evidencia de que el clic haya ocurrido. El executor
   revalida localmente el control actual y nunca acepta selector, coordenadas,
   script o instrucciones del modelo. Al completar `runInitial()`, emitir
   exactamente un `consent_action_result` antes de `checkpoint_complete(0)` con
   metadata exacta `{promptId, requiredIntent, outcome, causeCode}`.
   `promptId` y `requiredIntent` deben ser los retenidos del prompt; la
   atribución debe seguir siendo `reject/before_consent/initial`. `outcome` es
   `applied`, `not_applied` o
   `uncertain`; `causeCode` es null solo para `applied`, y en los otros casos
   debe pertenecer al allowlist de causas de consentimiento del contrato de
   sesión. No se envía un `checkpoint_fact` para source `consent`.
5. `applied` solo se informa después de revalidar el control autorizado,
   ejecutar el único clic permitido y obtener la observación posterior
   necesaria. Su `causeCode` es null; el checkpoint inicial puede declarar
   source `consent` completo y el host podrá solicitar índice 1 cuando el
   checkpoint 0 cierre con conteos/cobertura válidos. `not_applied` significa
   que no se ejecutó el clic; `uncertain` significa que empezó la acción pero
   no se pudo establecer su resultado. Ambos requieren causa no nula, dejan
   source `consent` incompleto con esa misma causa, completan checkpoint 0 como
   incompleto y permiten cierre parcial limpio; el host no envía índice 1. Un
   noAction recibido como `consent_decision` también debe terminar en un
   `consent_action_result` `not_applied`, asociado al prompt, antes del terminal
   parcial. Como el schema de `consent_decision` no transporta la causa del
   coordinador Luna, el executor no puede distinguir una respuesta no
   confirmada de un error del modelo; para ese noAction wire usa
   `consent_decision_unconfirmed`. No se infiere `consent_decision_unavailable`
   del contenido ni se añade un campo libre al frame. Si no llegó a existir un
   prompt/decisión ni resultado, cuenta cero para `consent` y su cobertura
   queda incompleta con causa allowlisted; no se inventa un resultado de
   acción.
6. Emitir `checkpoint_complete(0)` solo una vez, después de no dejar grants,
   prompt/decisión ni resultado de acción pendientes. `counts.consent` vale 1
   cuando el host aceptó el único `consent_action_result` (para cualquiera de
   sus tres outcomes); vale 0 cuando no hubo resultado. La cobertura de `consent`
   es completa solo para `applied`; para los demás outcomes conserva la causa
   concreta. Las demás fuentes no implementadas se declaran incompletas como
   dicta el protocolo. No declarar completo el checkpoint global si queda una
   fuente incompleta.
   El entrypoint aún no tiene un DTO de hecho independiente para `headers`;
   mientras la especificación propietaria de ese DTO no se añada, no emite
   filas `headers`, su conteo es 0 y la cobertura queda incompleta aunque el
   productor disponga de cabeceras en una observación `network`.
7. Solo tras recibir el comando índice 1, permitido después de `applied` y de
   completar índice 0, emitir los hechos compuestos `rejected/after_action`.
   No inventar el checkpoint posterior si faltan consentimiento, observación o
   cleanup. A continuación aceptar `close` solo tras los checkpoints permitidos
   de la rama y sin reservas/prompt pendientes. Cerrar CDP, Page,
   BrowserContext y Chromium una sola vez; emitir `closed` solo tras cleanup
   completo y luego terminar en EOF limpio.
8. En `abort`, cancelación, timeout, frame inválido o error fatal, detener
   mensajes y acciones, limpiar en orden y salir sin resultado exitoso. Emitir
   `error` únicamente si el canal sigue íntegro; traducir el fallo a una causa
   allowlisted, sin incluir mensajes de excepción.

## Calendario de aceptación y retirada

Para `start.branch: accept_withdraw`, el host solo puede solicitar los índices
2–6 en orden. Índice 2 captura `before_consent/initial`, autoriza un único
`accept_all` y devuelve su resultado correlacionado. Si se aplica, 3 captura
`accepted/after_action`; 4 recarga una vez y captura `accepted/after_reload`, y
después autoriza una acción `withdraw` correlacionada. Si se aplica, 5 captura
`after_withdrawal/after_action` y 6 recarga y captura
`after_withdrawal/after_reload`. Se conserva la misma Page, contexto, CDP y
proxy durante toda la rama.

Una acción ausente, incierta o no aplicada permite completar únicamente su
checkpoint actual como incompleto y cerrar limpio; el executor no acepta
checkpoints dependientes. Nunca afirma persistencia legal o técnica por el
clic o la recarga. Los resultados de acción solo se admiten en índices 2
(`accept_all`) y 4 (`withdraw`); el host valida prompt, intención, atribución y
resultado. Los detalles de límites y pruebas están en la especificación del
runtime de aceptación/retirada enlazada arriba.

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
- Tests de flujo prueban `start → ready → capture 0 → initial facts →
  prompt/image → decision → consent_action_result → complete 0 → capture 1 →
  after-action facts → complete 1 → close → closed → EOF`. Validan correlación
  de promptId, requiredIntent, identidad y atribución; resultado duplicado,
  prematuro, cruzado o incoherente; `applied/null`, `not_applied/causa` y
  `uncertain/causa` (causas no nulas del allowlist; `consent_decision_unconfirmed`
  para un noAction wire); conteo 1 por resultado aceptado y cero si no hubo
  resultado; cobertura completa solo para applied y causa igual en source
  consent para los resultados parciales. La variante noAction y los outcomes
   `not_applied`/`uncertain` permiten solo terminal parcial y cierre limpio,
   sin aceptar ni publicar índice 1. También prueban cleanup ante cancelación,
   grant denegado y cada error de protocolo.
- Mantener la integración con host Worker mocked; no conectar todavía el
  opener ni declarar el recorrido público desplegable. La integración con LAB
  Chromium real y con `createPublicAuditCaptureSessionV2` es un incremento
  posterior con su propia especificación.
- Completar build, pruebas afectadas, typecheck, lint y `git diff --check`.
  Documentar para personas solo cuando exista un recorrido de uso verificable;
  actualizar `doc/` y limpiar `wanna-bes.md` al conectar una capacidad real.
