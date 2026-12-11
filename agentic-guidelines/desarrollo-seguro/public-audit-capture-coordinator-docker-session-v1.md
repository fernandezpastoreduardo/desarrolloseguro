# Sesión Chromium duplex en el coordinador público v1

## Reconciliación y alcance

Este incremento concreta el adaptador `createSession` del bridge para que
Chromium se ejecute en un contenedor efímero controlado por el coordinador con
autoridad Docker. El worker sigue siendo el único componente con la clave de
Luna y el bridge conserva sus contratos de frames, acciones consentidas,
correlación y escenarios.

Los documentos
[`public-audit-capture-coordinator-worker-bridge-v1.md`](public-audit-capture-coordinator-worker-bridge-v1.md)
y
[`public-audit-capture-bridge-production-rendezvous-v1.md`](public-audit-capture-bridge-production-rendezvous-v1.md)
definen la frontera entre worker, coordinador y bridge. La especificación
[`public-audit-capture-session-worker-runtime-v1.md`](public-audit-capture-session-worker-runtime-v1.md)
describe un runtime host-side parecido, pero no fija que el host sea el
coordinador que ya posee Docker ni lo adapta al `createSession` del bridge.
[`public-audit-capture-runtime-network-v1.md`](public-audit-capture-runtime-network-v1.md)
contiene reglas de red reutilizables; su afirmación de runtime separado del
coordinador legacy no autoriza cambiar la topología ya aprobada. Esta hoja
define únicamente el enlace productivo de la sesión a Chromium. No duplica el
protocolo entre worker y coordinador.

El usuario aprobó **16 MiB por análisis para captura efímera en RAM**. Esa
decisión sustituye el máximo de 2 MiB de los contratos anteriores del bridge.
El límite de 16 MiB es compartido entre las ramas `reject` y
`accept_withdraw`; ninguna conexión, proceso o reintento puede reiniciarlo.
Los originales no se escriben a disco, volúmenes, base de datos, cola, informe
o logs. El original en RAM se descarta al completar, cancelar o fallar.

Fuera de alcance: composition de jobs, llamada a Luna, agregación de
hallazgos, puntuación, persistencia/API, informe, certificación y despliegue.
Este incremento no debe anunciar `ready` desde producción hasta que su
listener y el registry compartido se conecten y se verifiquen en otro
incremento integrado.

## Archivos y contratos previstos

- `worker/src/docker-public-audit-capture-session-driver-opener-v1.ts` crea y
  limpia los recursos Docker de la sesión desde el coordinador. Resuelve las
  referencias configuradas a IDs de imagen inmutables antes de crear recursos,
  aplica un deadline derivado del plazo compartido y liquida la reserva del
  proxy al cerrar.
- `worker/src/public-audit-capture-session-driver-host-v1.ts` implementa
  `PublicAuditCaptureSessionDriverV1` sobre el protocolo de sesión existente,
  valida correlación y traduce respuestas al contrato local.
- `worker/src/public-audit-capture-duplex-process-v1.ts` ejecuta
  `docker run --interactive`, limita stdin/stdout, cancellation, deadline y
  cierre. Su hook `onOutputBytes(chunkBytes)` carga stdout al presupuesto antes
  de que el lector copie o retenga el chunk. No modifica `runDockerProcess` ni
  el transporte privado.
- `worker/src/public-audit-capture-container-arguments-v1.ts` reutiliza
  `publicAuditCaptureSessionContainerArgumentsV1` para seleccionar el
  `public-audit-capture-session-executor-entrypoint.js` ya empaquetado. No se
  crea un entrypoint hijo ni un módulo de argumentos nuevo.
- `worker/src/public-audit-capture-session-executor-entrypoint.ts`,
  `worker/src/public-audit-capture-session-entrypoint-v1.ts`, el runner de
  sesión existente y `worker/src/public-audit-capture-session-browser-v1.ts`
  implementan el lado Chromium mediante el protocolo de sesión ya disponible.
- `worker/src/public-audit-capture-bridge-server-v1.ts` adapta su factory
  `createSession` a esta apertura y le entrega la identidad y el presupuesto
  compartido del rendezvous.
- `worker/src/runtime-coordinator-entrypoint.ts` conecta el opener al bridge
  solo si su listener y registry están íntegros; primero abre el listener del
  bridge y solo después expone el socket genérico con readiness pública. Un
  setup fallido deja el socket genérico disponible para solicitudes legacy y
  rechaza las públicas sin anunciar readiness.
- `worker/src/public-audit-capture-bridge-frame-v1.ts` mantiene el presupuesto
  compartido de análisis y sus reservas exclusivas de egress.

Se reutilizan sin librerías nuevas la imagen configurada
`DS_RUNTIME_PRIVACY_BROWSER_IMAGE` (Playwright ya instalado),
`openPublicAuditCaptureSessionBrowserV1`, el protocolo y entrypoint de sesión,
`publicAuditCaptureSessionContainerArgumentsV1` y el adaptador existente de
consentimiento. La clave de OpenAI no se pasa a Docker. La imagen configurada
debe incluir el entrypoint de sesión que ya se usa; esta tarea no incorpora un
child ni instala dependencias.

La factory recibe solo datos ya validados del rendezvous:

```ts
type PublicAuditCaptureSessionOpenInputV1 = {
  analysisId: string;
  hostname: string; // host canónico; nunca URL libre
  runId: string;
  requestId: string;
  deadlineAt: number; // plazo vigente común, limitado por rendezvous y sesión
  signal: AbortSignal;
  byteBudget: PublicAuditCaptureBridgeByteBudgetV1; // mismo objeto mutable en ambas ramas
};
```

El contexto anterior es el argumento de `createSession`; todos sus campos se
derivan del inicio validado y del rendezvous reclamado. `byteBudget` es la
instancia de `PublicAuditCaptureBridgeByteBudgetV1` que carga el servidor al
decodificar/emitir frames. No se crea otra instancia por sesión ni por rama:
el gasto del proxy y del canal duplex se cobra a ese mismo objeto. El plazo
`deadlineAt` de ambas ramas nunca excede el del rendezvous y tampoco excede el
límite de sesión configurado por el servidor.

El entrypoint crea exactamente una instancia de
`PublicAuditCaptureRendezvousRegistryV1` por proceso coordinador. La comparte
con el listener del bridge y el listener genérico mediante su callback de
registro. Solo la configuración `publicAuditCaptureBridge.status ===
"configured"` inicia el bridge. `disabled` o `invalid` mantiene la composición
legacy/privada y no registra readiness pública. Si el listener del bridge no
arranca, el coordinador sigue sirviendo el socket genérico sin callback de
registro público. Si falla el arranque del socket genérico después de abrir el
bridge, cierra el bridge antes de devolver el error. El cierre normal deja de
aceptar trabajo genérico, espera su cleanup y luego cierra el bridge; el cierre
de ambos listeners es idempotente.

La factory convierte el contexto validado a las opciones del opener Docker:
usa `privacyBrowserImage` como imagen Chromium, `privacyEgressImage` como imagen
del proxy, `egressNetwork`, Docker binary/socket, todos los IDs, plazo, señal y
el mismo `byteBudget` como `captureBudget`. Envuelve el driver con el adaptador
existente del bridge. Antes de abrir recursos, `authorizeHostname` usa
`resolvePinnedPublicIpv4` de `privacy-egress-policy.ts`; la sesión del proxy
mantiene además su autorización efectiva de cada conexión. Esta comprobación
no sustituye la política del proxy ni crea una política SSRF paralela.

Debe devolver la sesión existente de `PublicAuditCaptureBridgeSessionV1` con
`captureSnapshot`, `apply` y `close`. El host acepta una sola operación duplex
pendiente. Cada mensaje contiene `protocolVersion`, `requestId`, `commandId` y
un `kind`/`operation` enumerado; claves desconocidas, operación fuera de
secuencia, IDs discordantes y respuestas duplicadas fallan cerrados. No admite
selector, URL, JavaScript, HTML ni texto libre del modelo. Los payloads de
captura se validan con el esquema de sesión existente antes de transformarlos
en snapshots del bridge.

Cada línea enviada al child tiene un máximo de 4 KiB; cada línea recibida,
1 MiB; stdout total y frames se limitan por el presupuesto compartido de 16
MiB. El lector maneja líneas fragmentadas sin acumular bytes fuera de ese
presupuesto. Solo un `receive` puede esperar a la vez. No se registra stdout ni
contenido de stderr; stderr se descarta con límite duro. Una línea final
truncada, exceso, error/exit prematuro, backpressure fallida, timeout,
desconexión o respuesta inválida aborta la sesión con código categórico.

El `stdin` del entrypoint de sesión acepta como máximo seis líneas de comando:
`start`, `accept`, `reload-after-accept`, `withdraw`,
`reload-after-withdrawal` y `close`. Cada línea conserva su límite de 4 KiB;
el límite agregado es seis veces el máximo de línea más dos delimitadores por
línea para cubrir LF/CRLF: **24 588 bytes** en total. Un séptimo mensaje o el
exceso agregado falla cerrado. Este límite de entrada no altera las cuotas de
captura ni el límite de salida del proceso duplex.

## Red y egress

- El coordinador continúa con `network_mode: none` y es el único que monta el
  socket Docker. La ejecución usa la red de egress configurada por operaciones,
  nunca una red o imagen elegida por el análisis.
- Para cada sesión se crea una red Docker interna, única y etiquetada con el
  análisis/ejecución. Se inicia el proxy de egress con límites en la red de
  egress aprobada, sin puertos de host; después se conecta a la red interna con
  el alias fijo `public-capture-proxy`. Chromium solo se conecta a esa red
  interna y usa exclusivamente `http://public-capture-proxy:3128`.
- El contenedor Chromium usa imagen fijada, usuario no privilegiado,
  `read_only`, `cap_drop: ALL`, `no-new-privileges`, límites de CPU/memoria/PIDs
  y `/tmp` tmpfs acotado. No recibe socket Docker, montajes del host/workspace,
  volumen persistente, credenciales ni variables heredadas. No se publican
  puertos, no usa `host`, red por defecto ni conecta a otra red.
- Solo el proxy tiene ruta de egress. Cada petición efectiva, redirect y
  conexión del navegador pasa por la autorización SSRF vigente antes de
  conectarse: esquema HTTP/S, puerto 80/443, DNS completo sin direcciones
  privadas, loopback, link-local o reservadas, y conexión fijada a la IP que
  se autorizó. Host, servicio, empresa y jurisdicción siguen siendo
  atribuciones separadas; una IP nunca acredita por sí sola la identidad de
  una empresa.
- No se amplía silenciosamente la política del proxy. Si el proxy o el request
  gate actuales no pueden volver a autorizar un redirect/tercero, observar
  IPv6, limitar un WebSocket o negar una petición de escritura, el destino o
  actividad se marca bloqueado/desconocido y la cobertura queda incompleta.
  No se permite una ruta directa como fallback.
- Este incremento no envía formularios. En una tarea posterior, el envío
  sintético requerirá una política explícita que construya datos no reales,
  restrinja campos y acción, limite el método/destino y compruebe el body antes
  de abrir egress. No se ejecutan altas, pagos, acciones destructivas ni
  submissions reales.

## Cuotas, deadline y cleanup

- Un único deadline compartido y un presupuesto del registry cubren ambas
  ramas, el proceso Docker, el proxy, los bytes observados por el bridge y el
  canal duplex. El opener deriva un `AbortSignal` que se cancela al alcanzar el
  `deadlineAt` compartido; no crea un segundo plazo. El máximo contable es
  **16 MiB agregados por análisis**. Los frames se cobran en ambos sentidos,
  stdout se cobra por chunk antes de retenerlo y las líneas host→Chromium antes
  de escribirlas. Dentro de esos mismos 16 MiB se reservan hasta 1 KiB wire
  total para terminales bridge: como máximo uno por sentido y 512 bytes por
  frame, incluidas longitud y tipo; no es capacidad adicional ni se puede usar
  para evidencia.
  Si se agota la cuota, se detiene la navegación y se limpia la sesión. Solo
  tras cleanup correcto se envía el terminal correlacionado
  `capture_budget_exceeded` y la cobertura incompleta; no se trunca evidencia
  para presentarla como completa.
- Antes de iniciar el proxy, el opener reserva la mitad del remanente actual
  para su egress; el resto queda disponible para stdout y frames. Al cerrar,
  `receivedBytes` se liquida contra esa reserva y se libera solo la diferencia
  no usada. La reserva no se libera si faltan estadísticas finales válidas o
  el contador excede su límite; cleanup falla y no se devuelve resultado
  publicable. Las ramas siguientes reutilizan el mismo objeto y el remanente.
- El proxy cuenta los bytes de respuesta que reenvía hacia Chromium: cuerpos
  HTTP o bytes que llegan desde el servidor por un túnel HTTPS. No cuenta
  cabeceras, solicitudes ni bytes enviados por Chromium al destino. Un fragmento
  del upstream puede materializarse antes de que el proxy lo recorte; además,
  Node ya materializó un chunk stdout antes de invocar el hook de medición.
  Por tanto, los 16 MiB son un límite de bytes observables/contabilizados, no
  una garantía de máximo instantáneo de RAM. El proxy acota lo reenviado y el
  duplex cobra antes de copiar o retener; ambos descartan el exceso y abortan.
- Los frames del bridge admiten como máximo 512 KiB por PNG y 64 KiB por
  control. No se crea una cuota independiente de 2 MiB.
- Playwright/CDP entrega un frame WebSocket completo antes de que el capturador
  pueda aplicar la cuota. Se acepta que Chromium lo materialice
  transitoriamente; el primer límite observable debe abortar Chromium y cerrar
  la sesión. No se conserva el frame si excede el presupuesto. El excedente
  interrumpe también la secuencia: no se inicia la segunda rama. Solo se
  preservan snapshots que ya se capturaron; checkpoints sin snapshot quedan
  incompletos con `capture_budget_exceeded`, sin eventos sustitutos.
- El `AbortSignal` derivado del signal y deadline compartidos cierra stdin,
  aborta Chromium, termina el child y espera su salida. El cleanup en `finally`
  intenta en orden: cerrar contexto/
  browser, eliminar el contenedor exacto, obtener stats finales acotadas del
  proxy, eliminar el proxy y eliminar solo la red interna creada. Marcar cada
  recurso `mayExist` antes de llamar a Docker para cubrir timeouts ambiguos.
  No borrar la red de egress compartida. Errores de cleanup son fallo terminal;
  no se devuelve resultado publicable ni readiness utilizable. Un EOF, reset,
  fallo de protocolo u otro cierre sin el terminal explícito de cuota continúa
  siendo fallo, no cobertura incompleta.
- Nombres y labels Docker se derivan de UUID validados, no de texto de página.
  El cleanup solo elimina recursos con el nombre/label y rol exactos de esta
  sesión. La red de otros jobs y los recursos centinela permanecen intactos.
- El bridge mantiene un contexto y presupuesto compartido tras cerrar la
  sesión `reject` para abrir la sesión nueva `accept_withdraw`. Solo se marca
  bridge terminal después de que ambas ramas alcancen su estado terminal y el
  cleanup del último proceso termine. Cualquier pérdida de lease, desconexión
  antes del estado terminal o fallo de cleanup aborta el rendezvous.

## Aceptación y pruebas TDD

1. Las pruebas del wrapper host y del protocolo/runner de sesión existentes
   validan campos exactos, secuencia de comandos, IDs, schemas de
   snapshots/acciones, límites de línea, stdout fragmentado, backpressure, EOF
   y ausencia de filtrado por stderr. Las pruebas del hook duplex demuestran
   que stdout se cobra antes de retener el chunk.
2. Tests del opener verifican configuración antes de Docker, resolución de cada
   referencia configurada a un ID `sha256` inmutable antes de crear recursos y
   la secuencia
   exacta de red interna → proxy en egress → alias fijo → Chromium solo en red
   interna; rechazan flags inyectadas, imagen/red/alias de usuario, puertos,
   mounts, socket Docker, `host` y red por defecto.
3. La integración usa fixture HTTPS sintética en Docker: Chromium completa
   navegación/control por proxy, el acceso directo desde browser falla, el
   proxy rechaza loopback/IP privada/DNS mixto/puerto/esquema bloqueado y cada
   redirect atraviesa autorización nueva. WebSocket y tráfico de formularios
   permanecen bloqueados salvo que exista una política específica ya aprobada.
4. El recorrido de una sesión y dos ramas comprueba contexts limpios,
   `before_consent → rejected` y `before_consent → accepted → reload → withdraw
   → reload`, correlación de comandos, budget acumulado, captura saneada y
   cleanup entre/conexiones. No usa API real ni llama a Luna.
5. Inyección de cancelación, pérdida de lease, timeout durante setup y sesión,
   child crash, frame incompleto, proxy sin contadores, stats superiores a la
   reserva y cleanup fallido cubren cada etapa; no devuelven un resultado
   completo ni dejan recursos etiquetados con el UUID. La cuota excedida es el
   caso terminal incompleto: tras cleanup correcto conserva solo observaciones
   reales y su causa, deja ausentes incompletos, y no abre la rama siguiente.
   EOF inesperado y cleanup fallido no producen resultado. Una red centinela y
   solicitudes privadas conservan su estado.
6. Contratos de Compose prueban que el coordinador es el único con Docker
   socket, Chromium solo está en red interna, proxy es el único miembro
   dual-homed y no hay puertos/volúmenes/secrets nuevos. Regresión de suites
   genéricas y privadas, laboratorio Docker, typecheck, lint, build y Sonar
   local pasan antes de push/CI.
7. Tests del entrypoint prueban la identidad única del rendezvous en ambos
   listeners, orden bridge-antes-de-genérico, mapeo completo de `createSession`,
   cierre idempotente, rollback si falla el listener genérico y disponibilidad
   legacy/privada sin readiness si el bridge está disabled, invalid o no logra
   arrancar.

## Límites

El resultado actual del bridge sigue siendo el estado de escenarios y bytes
usados; esta sesión no agrega la evidencia de tráfico a una observación
persistible. No conecta queue/API/UI, no calcula nota ética ni certificación,
no demuestra benchmark/coste y no habilita por sí sola un preview productivo.
No se hace CI/deploy hasta que el runtime Docker real, la ruta integrada y las
puertas locales pasen.
