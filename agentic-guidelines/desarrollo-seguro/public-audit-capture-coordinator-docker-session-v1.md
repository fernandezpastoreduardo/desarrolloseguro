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
  limpia los recursos Docker de la sesión desde el coordinador.
- `worker/src/public-audit-capture-session-driver-host-v1.ts` implementa
  `PublicAuditCaptureSessionDriverV1` como proxy de un proceso duplex, valida
  correlation IDs y traduce sus respuestas al contrato local.
- `worker/src/public-audit-capture-session-driver-protocol-v1.ts` define
  mensajes JSONL estrictos y saneados entre host y navegador, con su spec.
- `worker/src/public-audit-capture-session-driver-child-v1.ts` corre dentro de
  la imagen instalada de Playwright, invoca
  `openPublicAuditCaptureSessionBrowserV1` y sirve comandos del host.
- `worker/src/docker-public-audit-capture-session-process-v1.ts` encapsula
  `spawn` de `docker run --interactive`, stdin/stdout acotados, cancelación,
  deadline y cierre de proceso. No modifica `runDockerProcess` ni transporte
  privado.
- `worker/src/public-audit-capture-bridge-server-v1.ts` adapta su factory
  `createSession` a esta apertura y le entrega la identidad y el presupuesto
  compartido del rendezvous.
- `worker/src/runtime-coordinator-entrypoint.ts` conecta el opener al bridge
  solo si su listener y registry están íntegros; un setup fallido deja el
  socket genérico disponible para solicitudes legacy y rechaza las públicas.
- `worker/src/runtime-container-arguments.ts` añade argumentos dedicados o
  reutiliza los existentes de navegador restringido, sin alterar los arrays
  que usan los runtimes privado y legacy.

Se reutilizan sin librerías nuevas la imagen configurada
`DS_RUNTIME_PRIVACY_BROWSER_IMAGE` (Playwright ya instalado),
`openPublicAuditCaptureSessionBrowserV1`, el protocolo de sesión y el
adaptador existente de consentimiento. La clave de OpenAI no se pasa a Docker.
Si la imagen/entrypoint existente no incluye el nuevo módulo al construir el
runtime, se actualizan sus artefactos de build, sin instalar dependencias.

La factory recibe solo datos ya validados del rendezvous:

```ts
type PublicAuditCaptureSessionOpenInputV1 = {
  analysisId: string;
  hostname: string; // host canónico; nunca URL libre
  runId: string;
  requestId: string;
  deadlineAt: number; // único deadline compartido de análisis
  signal: AbortSignal;
  captureBudget: PublicAuditCaptureAnalysisBudgetV1; // compartido entre ramas
};
```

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

- Un único deadline y un objeto de presupuesto del registry cubren ambas
  conexiones de escenario, el proceso Docker, proxy, tráfico observado, frames
  y captura UI. El segundo escenario recibe el remanente; no inicia un budget
  propio. El límite duro es **16 MiB agregados por análisis**. Contar bytes
  antes de retener/copiar; al alcanzar o excederlo, detener el tráfico/proceso,
  descartar buffers y declarar observación incompleta. No truncar evidencia ni
  continuar como si estuviera completa.
- El proxy recibe como máximo el remanente disponible, informa sus contadores
  al cerrar y su total se carga al mismo presupuesto. Si sus contadores no son
  fiables, no se puede afirmar cobertura completa. La cuota de frames del
  bridge conserva como máximo 512 KiB por PNG y 64 KiB por control; actualizar
  sus contadores para que compartan el límite de análisis vigente y no una
  cuota independiente de 2 MiB.
- Playwright/CDP entrega un frame WebSocket completo antes de que el capturador
  pueda aplicar la cuota. Se acepta que Chromium lo materialice
  transitoriamente; el primer límite observable debe abortar el proceso y
  cerrar la sesión. No se conserva el frame si excede el presupuesto.
- El `AbortSignal` compartido cierra stdin, aborta Chromium, termina el child y
  espera su salida. El cleanup en `finally` intenta en orden: cerrar contexto/
  browser, eliminar el contenedor exacto, obtener stats finales acotadas del
  proxy, eliminar el proxy y eliminar solo la red interna creada. Marcar cada
  recurso `mayExist` antes de llamar a Docker para cubrir timeouts ambiguos.
  No borrar la red de egress compartida. Errores de cleanup son fallo terminal;
  no se devuelve resultado publicable ni readiness utilizable.
- Nombres y labels Docker se derivan de UUID validados, no de texto de página.
  El cleanup solo elimina recursos con el nombre/label y rol exactos de esta
  sesión. La red de otros jobs y los recursos centinela permanecen intactos.
- El bridge mantiene un contexto y presupuesto compartido tras cerrar la
  sesión `reject` para abrir la sesión nueva `accept_withdraw`. Solo se marca
  bridge terminal después de que ambas ramas alcancen su estado terminal y el
  cleanup del último proceso termine. Cualquier pérdida de lease, desconexión
  antes del estado terminal o fallo de cleanup aborta el rendezvous.

## Aceptación y pruebas TDD

1. Contratos del child/host validan campos exactos, secuencia de comandos,
   IDs, schemas de snapshots/acciones, máximo de línea, agregado 16 MiB,
   stdout fragmentado, backpressure, EOF y ausencia de filtrado por stderr.
2. Tests del opener verifican configuración antes de Docker y la secuencia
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
5. Inyección de cancelación, pérdida de lease, timeout, child crash, frame
   incompleto, presupuesto agotado, proxy sin contadores y cleanup fallido
   cubren cada etapa; no devuelven un resultado completo y no dejan recursos
   etiquetados con el UUID. Una red centinela y solicitudes privadas conservan
   su estado.
6. Contratos de Compose prueban que el coordinador es el único con Docker
   socket, Chromium solo está en red interna, proxy es el único miembro
   dual-homed y no hay puertos/volúmenes/secrets nuevos. Regresión de suites
   genéricas y privadas, laboratorio Docker, typecheck, lint, build y Sonar
   local pasan antes de push/CI.

## Límites

El resultado actual del bridge sigue siendo el estado de escenarios y bytes
usados; esta sesión no agrega la evidencia de tráfico a una observación
persistible. No conecta queue/API/UI, no calcula nota ética ni certificación,
no demuestra benchmark/coste y no habilita por sí sola un preview productivo.
No se hace CI/deploy hasta que el runtime Docker real, la ruta integrada y las
puertas locales pasen.
