# Lifecycle de attach y readiness del fixture V2

## Objetivo y límites

Arrancar un fixture sintético V2 previamente creado y validado, reconocer su
marker de readiness sin retener stdout y mantener supervisado el proceso local
de `docker start --attach --interactive`. La implementación es un módulo
streaming separado del cliente Docker de comandos finitos (`execFile`). Esta
unidad resuelve readiness con un handle attach vivo. La inspección runtime, la
conexión secundaria del proxy y el recibo `fixture-running-proxy-connected`
pertenecen a una integración posterior; no iniciar proxy, Chromium ni executor
en esta unidad y no abrir destinos públicos.

## Precondiciones e identidad

- El caller entrega el recibo `support-created`, el manifest completo del run,
  el plan y sus asignaciones de red, fixture/proxy IDs Docker completos,
  imágenes y snapshots actuales de containers/redes.
- El lifecycle valida identidad por IDs completos, nombre canónico, labels de
  run/rol, estado `created`, digest de imagen, configuración y reservas IP con
  la puerta existente `support-created`; no confía en un booleano o recibo
  armado por el caller sin contrastar la inspección actual.
- Solo inicia el fixture por ID completo con argv exacto
  `docker start --attach --interactive <fixtureId>`, `shell:false`, sin TTY.
  El fixture debe estar todavía `created` al iniciar. Nunca usa `docker start`
  por nombre o selector.
- El proceso se crea con `spawn` mediante una interfaz inyectable y el mismo
  resolver de endpoint local/API y environment allowlistado del cliente local
  Docker. No hereda credenciales de aplicación/nube. `stdin` se cierra sin
  enviar bytes; stdout y stderr se consumen desde el spawn. El contrato de
  inyección exige un `ChildProcess` Node con stdin writable, stdout/stderr
  readable y eventos `on`/`once`/`kill`. Si se devuelve un objeto incompleto,
  el cliente conserva una referencia interna al child en el error seguro para
  que lifecycle ejecute cleanup ownership-checked antes de intentar cerrarlo.

## Protocolo streaming

- Enviar cada chunk stdout como `Uint8Array` directamente al parser existente
  `createLabExecutorV2ReadinessMarkerParser({ role: "fixture", runId })`.
  No convertir a texto, acumular, registrar, serializar ni exponer stdout.
- Requerir exactamente `DS_LAB_V2_FIXTURE_READY <runId>\n`. El marker indica
  que el listener sintético hizo bind, pero es provisional hasta que el
  proceso siga vivo y la inspección Docker posterior confirme el estado.
- Mantener stdout observado después del marker y antes de terminar el proceso;
  cualquier byte posterior hace fallar el parser y obliga a cleanup. No llamar
  `finish()` mientras el proceso siga abierto, porque bloquearía los bytes
  posteriores que invalidan el marker.
- Drenar stderr inmediatamente para no bloquear el child, sin guardar bytes ni
  texto. Cualquier byte en stderr es fallo de protocolo. No incluir contenido
  en resultados, excepciones o logs. Un EOF limpio de stderr es admisible;
  cualquier evento `error` del stream falla cerrado.
- Observar `end` y `error` de stdout: EOF antes del marker finaliza el parser y
  falla como marker incompleto; EOF después del marker mientras el child vive
  falla el attach. Escuchar también `error` de stdin cerrado, stderr y el
  child, y observar su `close` terminal; procesar cada transición una sola vez.
- Un `error`, cierre antes del marker, EOF parcial, exit no cero, señal del
  child, stderr no vacío o salida extra falla cerrado. No interpretar la
  terminación del CLI como container detenido sin reinspección.

## Deadlines, cancelación y cleanup

- Usar reloj monotónico/deadline del caller; un único límite de hasta 15
  segundos cubre la inspección `support-created`, creación del child y recepción
  del marker. Timeout y abort son resultados distintos y estables. El handle
  posterior queda abierto durante la sesión y no hereda ese timeout; el caller
  controla su duración con cancelación y cleanup.
- Comprobar el reloj monotónico directamente en cada chunk stdout previo al
  marker; no depender solo del callback de timer, que puede ejecutarse tarde.
- El plazo de 15 segundos no se reinicia entre llamadas del preflight y el
  marker. El cleanup ownership-checked se ejecuta después de ese deadline y
  usa sus propios límites por operación de Docker (15 segundos según el
  contrato del coordinador); no se aborta cleanup al vencer el plazo de
  startup.
- Carreras en que abort/timeout coincide con que Docker aplicó `start` se
  resuelven reinspeccionando por ID completo y ownership antes de mutar. Nunca
  usar `docker kill` ni terminar el child local para detener el container.
- Ante cualquier fallo luego de iniciar, invocar el coordinador de cleanup
  existente con manifest/sentinel ownership-checked. Este detiene con gracia,
  reinspecciona estado terminal, elimina por ID no-force y verifica inventario;
  el sentinel se conserva ante cualquier incertidumbre.
- Tras confirmar que el container está detenido/ausente por Docker, esperar
  cierre del child attach. Si el CLI local sigue colgado, solo entonces se
  permite terminar ese proceso local con señal y grace period acotados; esto
  no sustituye ni antecede la parada confirmada del container.
- Nunca devolver readiness como éxito si cleanup requerido queda incompleto.
  Reducir errores a códigos allowlisted sin raw stdout/stderr, ID, ruta o
  mensaje de sistema operativo.
- El handle no acepta un booleano/DTO de cleanup provisto por quien lo llama
  como prueba de parada. Su método terminal debe invocar el callback de cleanup
  ownership-checked y cerrar el child local solo si ese callback devuelve el
  recibo completo con inventario vacío y sentinel retirado. Las llamadas
  concurrentes reutilizan un solo cleanup/terminación; si el child local no
  cierra en el grace period, el handle permite reintentar después de repetir o
  confirmar cleanup. El snapshot `health` no cambia tras resolverse; el estado
  de cierre tardío se observa mediante `closed`.

## Salida correcta y siguiente integración

El resultado ready contiene solo `runId` e identidad de fixture allowlisted y
un handle supervisable con `health` (snapshot inmutable de la primera condición
terminal observada) y `closed` (promesa separada que resuelve cuando el child
local realmente emite `close`, incluso si ocurre después del grace period).
No declara que la inspección post-start haya pasado, no
conecta proxy y no produce el recibo `fixture-running-proxy-connected`. El
caller de integración posterior deberá inspeccionar que fixture sigue
`running`, conectar el proxy creado a su red secundaria planificada y validar
con `verifyLabExecutorV2FixtureRuntimeInspection` ambas redes, endpoints,
peers/aliases/IPs y configuración. Esa integración no prueba TLS ni CONNECT y
no habilita por sí sola el start de Chromium.

## Contratos de aceptación

- Pruebas deterministas con `spawn`, reloj, inspección y cleanup inyectados. No
  requieren Docker ni sockets.
- Cubrir chunks fragmentados y vacíos, cada frontera del marker, byte extra en
  el mismo/siguiente chunk, EOF parcial, stderr, child `error`, cierre temprano,
  exit no cero/señal, timeout y abort antes/durante/después de readiness, así
  como carreras donde `start` ocurrió pese a error local.
- Afirmar orden: inspección real `support-created` → attach → marker → entrega
  de handle vivo. Proxy permanece `created`; no se conecta proxy ni se inicia
  proxy o navegador en este incremento.
- Ante fallo, afirmar stop verificado antes de terminar el child local, cleanup
  por IDs exactos, sentinel al final y preservado ante incertidumbre. Mutaciones
  de identidad deben impedir start/stop/remove del recurso discrepante.
- Verificar que errores/resultados no exponen bytes de streams, output,
  secretos, URLs, rutas locales ni mensajes crudos.
- Ejecutar contratos focales, Worker y suite LAB; lint, typecheck y
  `git diff --check`. La prueba Docker real de creación/start/gate/cleanup se
  hará en un incremento posterior con UUID exclusivo e inventario inicial y
  final vacío. No incluye egress externo.
