# Sesión de captura pública V2

## Readiness de servicios sintéticos

Cuando fixture y proxy confirman que su listener interno está activo, cada
entrypoint emite una sola línea ASCII por stdout: `DS_LAB_V2_FIXTURE_READY <runId>`
para fixture y `DS_LAB_V2_PROXY_READY <runId>` para proxy, terminada
en LF. La línea identifica el rol y la ejecución para que el lifecycle pueda
validar la readiness sin guardar logs. Si el bind falla, no se emite el
marcador. El parser incremental ya compara bytes y rechaza cualquier byte
adicional sin guardar stdout; todavía no está conectado al arranque Docker. Las
comprobaciones TLS/CONNECT y el lifecycle forman parte de incrementos
posteriores, por lo que el marker por sí solo no acredita conectividad ni
habilita una captura.

## Inspección intermedia del soporte V2

Tras iniciar el fixture y conectar el proxy a la red interna del navegador, una
inspección de Docker valida que el fixture siga `running`, el proxy siga
`created`, y que sus endpoints, direcciones estáticas, alias, imágenes y
configuración coincidan con el plan. La proyección identifica solo los dos
servicios y no incluye metadata raw, secretos ni rutas locales. Este gate
topológico no declara que TLS esté listo y no autoriza aún el inicio del proxy,
Chromium ni una captura; ese flujo integrado sigue pendiente.

La sesión V2 recibe la URL HTTPS validada para el análisis y vuelve a comprobar
su forma canónica y que su hostname coincide exactamente con el dominio
solicitado antes de abrir un contexto. La URL se pasa al adaptador efímero de
captura, y no aparece en errores ni resultados.

La sesión V2 coordina las siete observaciones del piloto en el orden fijo de
rechazo y, después, aceptación y retirada. Usa un contexto aislado distinto
para cada rama y cierra el primero antes de abrir el segundo. Devuelve un único
paquete de captura solo después de comprobar identidad, orden y cierre de ambos
contextos.

La sesión comparte la cuota temporal de 16 MiB de todo el análisis con los
productores de observaciones y el agregador. La cuota no se reinicia al cambiar
de rama. Una observación incompleta conserva su causa y el informe posterior
debe mostrar la cobertura limitada; una identidad inválida, un deadline, una
cancelación, una lease perdida o un error de protocolo detienen la sesión. Si
el runtime no confirma su cierre dentro del plazo configurado, la sesión falla
con `capture_cleanup_failed` y no devuelve un paquete publicable.

Este incremento implementa el orquestador y sus puertos de prueba. No abre
Chromium ni Docker, no detecta controles de consentimiento, no captura por sí
mismo tráfico, cookies o almacenamiento, no llama a Luna y no está conectado al
Worker productivo. La integración con el capturador real requiere un gate
separado de Chromium/Docker que compruebe red aislada, TLS, redirects y cleanup;
los datos que el capturador real no observe deben seguir figurando como
incompletos.

## Observador CDP V2

`PublicAuditCdpObservationV2` observa un checkpoint mediante una sesión CDP ya
abierta. Usa una sola pareja de listeners para red y navegación del documento
principal. Mantiene la correlación CDP solo en memoria hasta `snapshot()` y
devuelve hechos allowlistados: secuencia, hostname, esquema, tipo de recurso,
estado HTTP, saltos de redirect y ordinal local de conexión. No exporta URL,
path, query, método, identificadores CDP, cabeceras arbitrarias ni cuerpos.
Clasifica también WebSocket, pero este incremento no lee sus frames.

Para el documento principal HTTPS proyecta únicamente cinco booleanos de
cabecera. Los datos TLS proceden del mismo response CDP y asocian el
`connectionId` efímero a un ordinal, sin exportarlo. Solo declara certificado
válido cuando el adaptador afirma que Chromium mantuvo la verificación TLS
activa y CDP reporta respuesta aceptada, estado seguro y SAN compatible. El
resto queda desconocido o incompleto. El smoke LAB Chromium V2 ya carga este
adaptador en Chromium real y comprobó una navegación sintética 302→200 por CDP,
con TLS validado y cleanup aislado. Todavía no conecta el adaptador al opener ni
valida el recorrido completo de captura del producto.

El runner clasifica la salida JSONL adjunta como vacía, JSON inválido o
diagnóstico fuera del esquema, conserva las líneas seguras anteriores y no
retiene texto bruto. También reduce Docker Inspect y stderr a booleanos y
clases allowlisted (`oomKilled`, presencia de error runtime, clase de salida y
clase de stderr); nunca incluye textos de error ni códigos numéricos.

Durante el desarrollo se corrigieron fallos de resolución del bundle y la
correlación TLS del redirect: CDP entrega los datos de esa respuesta en
`redirectResponse`, que el observador antes usaba solo para estado y destino.
Ahora registra su ordinal de conexión si hay metadatos suficientes; si faltan,
deja cobertura TLS incompleta en vez de fabricar evidencia. Los errores
observados en esas ejecuciones se redujeron a clases seguras y los recursos del
LAB se limpiaron.

El validador del snapshot CDP ya sustituye el booleano opaco por una clase
allowlisted del primer criterio fallido —identidad, documentos, secuencias,
destino/redirect, TLS, cobertura, navegación, cabeceras o saneamiento—. Una
excepción de `snapshot()` tiene un código separado. El validador admite
únicamente las claves exactas del contrato V2, de forma recursiva; campos
adicionales como URL, cabeceras completas o IP rechazan el snapshot antes de
serializar o inspeccionar el valor añadido. El smoke real ya pasó con el
redirect capturado y TLS correlacionado.

La validación topológica del runner emite un código allowlisted separado para
la red, identidad de contenedor, membresía de cada servicio, bind del proxy,
puertos publicados, estados de ciclo de vida e identidad de imagen. Los valores
de Docker Inspect solo se comparan en memoria; los códigos no incluyen IPs,
nombres, labels, IDs ni texto del daemon. Los contratos ejercitan cada caso con
inspecciones simuladas y el smoke real confirmó `topology_valid`.

El observador reserva cada hecho antes de retenerlo. Un presupuesto compartido
por análisis limita la navegación a 400 eventos entre ambas ramas y los hechos
de red y TLS a 400 por rama y fuente; además, Core exige un máximo agregado de
400 filas por fuente y rama entre todas las fases. Las actualizaciones de un
hecho existente consumen bytes adicionales, pero no una fila nueva.
`snapshot()` es terminal: elimina listeners, deshabilita Page y
Network y borra los mapas de correlación; un error de cleanup impide entregar
un resultado. El adaptador se ejercitó en el LAB con el executor Docker, pero
este incremento no lo conecta al Worker productivo ni reemplaza DNS del proxy,
inspección de cuerpos, cookies, almacenamiento, formularios o captura de
frames.

## Captura visual de consentimiento (helper V2, sin integración productiva)

El helper executor-side `capturePublicAuditConsentEvidenceV2` acepta un único
`dialog`/`alertdialog` con un control habilitado compatible con la intención
solicitada (`reject_all`, `reject_optional`, `accept_all` o `withdraw`); si no
existe, puede aceptar una sola `region` cuyo nombre identifique
explícitamente cookies/privacidad. Requiere caja íntegra en viewport y no mayor
al 60 % del área. No navega ni interactúa. Reserva 512 KiB antes de pedir el AX
tree; CDP ya materializó la respuesta cuando se aplica el límite local de
4.096 nodos/512 KiB copiados. La reserva contable no impide que esa respuesta
transitoria supere 512 KiB (ni pone un límite previo a la memoria que use
Playwright); si supera los topes, se rechaza antes de proyectar o fotografiar.
Esa reserva no se libera. La inspección DOM se
limita a 2.048 elementos y 4.096 nodos de texto/256 KiB; reserva otros 512 KiB
antes del screenshot. Los campos, iframes, canvas, multimedia, imágenes y contenido
dinámico o con patrones directos de PII se enmascaran. También requiere un
fondo sólido opaco sin composición/transparencia, pseudo-contenido o imágenes
CSS, para no incluir píxeles de la página subyacente en las esquinas o a través
del panel.

Si la proyección textual está saneada pero la reserva, inspección o imagen
falla, devuelve el prompt con `imageAvailable:false` y causa estable. El caller
lo conserva para diagnóstico, marca cobertura incompleta y no invoca Luna ni
ejecuta una acción. Si no hay un contenedor/control seguro devuelve solo causa
y el caller marca cobertura incompleta.
El patrón de saneamiento es acotado y no demuestra ausencia universal de PII.
Playwright puede asignar transitoriamente el PNG antes de verificar su tamaño;
el helper borra y descarta resultados por encima de 512 KiB, pero esa
asignación transitoria no está acotada por la API de Playwright. El caller debe
limpiar sus salidas downstream.

Este helper vive del lado executor porque requiere el `Page` y la sesión CDP
activa del mismo contexto. Sigue aislado y no está agregado al bundle ni al
allowlist de producción; el contrato de integración que entregue esos dos
handles es una tarea posterior. No se abre una sesión CDP paralela.

## Runtime V2 de aceptación y retirada (aislado, sin conexión de producto)

El executor V2 ya dispone de runtimes separados para `reject` y
`accept_withdraw`. La segunda rama conserva una Page, contexto y sesión CDP;
captura la entrada, autoriza como máximo un clic accesible de aceptación,
captura el estado posterior y una recarga, y después permite como máximo un
clic de retirada/rechazo global y una recarga. Cada decisión usa un prompt e
intención correlacionados con su checkpoint. El host y el executor rechazan
intenciones o acciones de otros checkpoints.

Si una intención no se confirma, falta evidencia visual o el control deja de
ser único, visible, habilitado y compatible, la rama termina en el checkpoint
actual con cobertura incompleta y causa. No solicita las observaciones que
dependen de esa acción. Un clic terminado y su recarga no acreditan que la
preferencia se guardó ni que la retirada persistió.

Este runtime y su calendario de frames tienen pruebas simuladas y no están aún
conectados al opener/sesión que ejecuta análisis reales. No se ha comprobado el
flujo completo con Chromium/Docker ni con el LAB real; no constituye una pieza
lista para publicar en producción.

## Adaptador Playwright/CDP V2

`createPublicAuditCapturePlaywrightCdpAdapterV2` abre una sesión CDP para una
`Page` ya creada y expone ventanas `begin()` / `snapshot()` de un solo uso. Cada
ventana valida la atribución de rama y checkpoint, comparte el presupuesto de
filas y bytes del análisis y entrega un DTO con atribución allowlisted y hechos
saneados, sin exponer la sesión CDP ni opciones internas. Antes de materializar
el DTO final reserva 8 KiB para wrappers/metadatos del parser y 64 bytes por
evento de navegación para sus referencias/listas temporales; transfiere los
arrays de red/TLS ya reservados sin copiarlos. El parser valida y conserva por
referencia cada objeto de evento. No serializa toda la proyección para calcular
la cuota. `close()` y la cancelación limpian sin generar un snapshot; al
terminar se eliminan
listeners, mapas de correlación, frame IDs y referencias al observer/sesión.
Un fallo de cleanup no produce snapshot.

La atribución acepta solo `branch`, `phase` y `checkpoint`; no conserva claves
extra del caller. Si se cancela la apertura mientras Playwright crea la sesión,
la operación no devuelve ventana y desconecta cualquier sesión tardía.
Un `close()` durante una creación aún pendiente informa que no se ha podido
confirmar la limpieza, en vez de esperar indefinidamente.
Si la cancelación ocurre mientras inicia el observer, el cierre espera su
cleanup terminal; un fallo al retirar listeners o deshabilitar CDP se informa
como error de limpieza y no como cierre correcto.

El adaptador no crea Chromium, pulsa controles ni cambia el estado de
consentimiento. Tampoco captura bodies, cookies, almacenamiento, frames de
WebSocket, beacon, iframes o scripts diferidos. El puente
`createPublicAuditCapturePlaywrightCheckpointBridgeV2` coordina únicamente el
checkpoint `reject / before_consent / initial`: abre CDP antes de navegar a la
URL HTTPS canónica, espera `domcontentloaded`, compone con DNS de la misma
atribución y delega el DTO al Producer V2. Comparte el ledger y row-budget,
falla cerrado por abort/deadline y cierra Page y CDP antes de devolver el
resultado terminal.

El smoke LAB carga en Chromium real los módulos compilados del puente y
Producer desde una allowlist con hashes exactos. El fixture HTTPS sintético
comprueba la cadena 302→200, TLS válido, rechazos de CA/SAN, bloqueo del proxy
y de egress directo, topología y cleanup. La captura LAB entrega DNS explícito
como incompleto; así prueba que el Producer conserva esa causa. El smoke no
prueba aún el executor duplex del Worker, los estados de consentimiento ni la
integración de producción.

## Runtime Docker V2 aislado

El opener Docker V2 ya prepara una red interna propia por análisis, un proxy
unido a la red egress operativa y a esa red interna, y un contenedor Chromium
conectado únicamente a la red interna. El navegador usa un alias y puerto fijo
para el proxy; sus argumentos no publican puertos, no montan el workspace ni el
socket Docker, y fijan las imágenes por digest. Los nombres y labels V2 son
distintos de los recursos legacy.

Chromium se comunica con el proxy mediante HTTP sobre esa red privada por
ejecución; el executor fija el alias `public-capture-proxy:3128` y rechaza
cualquier destino sustituto. La conexión HTTP es IPC interno y no expone el
proxy como servicio público.

Antes de crear Chromium, el opener verifica la URL canónica, su hostname y la
identidad de análisis, ejecución y solicitud. Durante una rama solo acepta sus
checkpoints canónicos y fija el contexto DNS correspondiente antes de delegar
la observación al adaptador V2. El cierre elimina los contenedores y la red de
esa ejecución; si no confirma el cleanup, falla sin entregar un resultado.
Los plazos del runtime usan un reloj monotónico compartido desde la composición;
la espera del proxy y cada sondeo se acotan al deadline restante de la sesión.
Tras la captura, lee los hechos DNS de esa atribución y los entrega al adaptador
para componer el checkpoint. Comprueba que el proxy escucha mediante una
conexión TCP local ejecutada dentro del contenedor, sin leer logs de navegación.

Este incremento contiene el port Docker y pruebas con dobles; todavía no crea
el contenedor de navegador con un executor V2 funcional ni lo conecta al
Worker productivo. El smoke aislado que ejecuta el puente con Chromium real usa
su propio runtime de laboratorio y no sustituye esa integración. El path
reservado para ese executor es
`public-audit-capture-session-executor-entrypoint-v2.js`. El LAB también
necesita permitir ese path de manera exacta en su shim NSS V2, manteniendo
intacto el allowlist V1. El smoke real del puente y Producer ya pasa, pero falta
permitir y probar el entrypoint duplex y conectarlo al Worker. Este runtime no
está habilitado para producción.

El LAB V2 ya cuenta con un asignador determinista de subnets/IPs privadas y un
planner puro que proyecta la topología aprobada a argumentos Docker: creación
de las dos redes internas, red primaria de cada container y conexión secundaria
del proxy. El planner no ejecuta esos argumentos ni inicia containers. El
create planner del executor ya fija `--ip` a su dirección asignada de la red
browser, y los inspectores de red/container más el planner `start` comparan
subnet, gateway e IPs de fixture/proxy/executor con el mismo plan. El executor
sigue desconectado en pre-start. El planner de containers fixture/proxy fija
`DS_LAB_PROXY_HOST` a la IP browser asignada. El runner aún debe pasar ese plan
por todas las etapas antes de iniciar la captura.

En la lectura pre-start, Docker conserva la IP pedida por `--ip` como una
reserva en `IPAMConfig: { IPv4Address: "<IP asignada>" }`. Una comprobación
local con Engine 29.8.2/API 1.56 confirmó que `NetworkID`, `EndpointID`,
`IPAddress`, gateway y MAC siguen vacíos antes del arranque; aliases y DNSNames
siguen a `null`. El inspector acepta únicamente esa reserva exacta y exige el
resto de campos en su estado vacío.

## Cliente local Docker V2

Los comandos acotados del builder de imágenes LAB y del cleanup Docker comparten
`lab-executor-v2-local-docker-client.mjs`. El cliente resuelve y valida un
endpoint Unix local o npipe, consulta la versión de API, fija el host validado
para los comandos posteriores y construye un entorno de proceso reducido. No
hereda credenciales de aplicación o nube. Usa `execFile` sin shell, limita la
salida combinada a 64 KiB para el builder y 256 KiB para cleanup, y restringe
los comandos normales a 15 segundos (el build de imagen tiene un límite propio
de cinco minutos).

La lectura local de solo consulta se comprobó contra Docker Engine 29.8.2/API
1.56 mediante `docker ps`; el resultado fue cero containers activos. No se
inició ningún container en esa comprobación. Este cliente espera la terminación
del comando y no sirve para `docker start --attach` persistente: el lifecycle
de readiness requiere un adaptador streaming separado que consuma bytes sin
retener logs y supervise timeout, cancelación y cleanup.

La puerta `support-created` valida por separado el snapshot `created` de
fixture y proxy antes de permitir cualquier lifecycle futuro. Comprueba las
reservas IPAM exactas, que ambas redes internas siguen vacías, la imagen curada
compartida, comando, variables de entorno, hardening, puertos y mounts. El
recibo es inmutable y no incluye metadata raw, valores de entorno ni rutas del
host. Esta validación no crea, conecta ni arranca containers. El siguiente
incremento deberá integrar un lifecycle V2 con ownership y readiness
acotadas; como el logging Docker está desactivado, la readiness tendrá que leer
marcadores run-scoped por stdout adjunto, nunca depender de `docker logs`.
Una prueba local con Docker Engine 29.8.2 creó los dos networks internos y los
containers fixture/proxy en estado `created`; el inspector aceptó el recibo y
el cleanup por IDs/labels verificó que no quedaran recursos. No se inició
ningún proceso ni hubo tráfico saliente.

El verificador de red `fixture-ready` exige fixture y proxy como únicos peers de
`fixture-network`, y una `browser-network` vacía, antes de conectar el proxy.
Valida el plan canónico, las direcciones estáticas y el IPAM observado; rechaza
un proxy ya conectado, un executor prematuro, peers o direcciones extra y
cualquier deriva de red. El lifecycle
`startLabExecutorV2FixtureProxyAttachLifecycle` ya compone ese gate con el
attach/readiness del fixture, deriva un único `network connect` con IDs Docker
completos, reinspecciona ambas redes y containers y devuelve el recibo final
solo desde `verifyLabExecutorV2FixtureRuntimeInspection`. La limpieza conserva
el sentinel ante discrepancias; si queda incompleta, devuelve un handle limitado
para reintentar la reconciliación.

Los contratos sintéticos verifican el orden, la topología previa, la conexión,
la reinspección, fallos ambiguos y el retry tras cleanup incierto. **Esta
composición aún no se ha ejecutado contra Docker real en esta sesión.** No inicia
proxy, Chromium o executor, no genera tráfico externo y no está conectada al
Worker productivo. La validación del lifecycle con Engine local y el arranque
del siguiente componente siguen pendientes.

## Coordinador de limpieza del soporte V2

El cleanup puro recibe un manifest parcial de fixture, proxy y redes de una
ejecución y un puerto de operaciones con inventario/inspect Docker saneados.
Revisa el inventario por `runId`, inspecciona cada ID completo antes de
mutar, detiene containers activos con gracia de 3 segundos y timeout de
operación de 15 segundos, y solo los retira tras confirmar estado terminal.
Retira redes internas únicamente vacías, verifica ausencia e inventario final,
y elimina el sentinel al final. Si hay una discrepancia o incertidumbre,
conserva el sentinel y devuelve códigos de fallo allowlisted sin salida Docker
raw. La respuesta distingue recursos retirados durante esta llamada de los que
ya estaban ausentes.

Este coordinador y su contrato con operaciones simuladas no implementan todavía
un ciclo completo del lifecycle. El adaptador
`lab-executor-v2-support-cleanup-docker.mjs` fija el Engine a un endpoint local,
comprueba API, mantiene un entorno hijo reducido, enumera por label run-scoped y
reinspecciona ownership antes de cada stop/remove. Solo devuelve DTOs
allowlisted y trata como ausencia mensajes Docker exactos para el ID completo.

La integración local con Docker Engine 29.8.2 creó una red interna vacía
`fixture-network` y su sentinel, llamó al coordinador por el adaptador y
comprobó la retirada por ID, inventario vacío y sentinel ausente. No creó ni
arrancó containers ni produjo tráfico. El adapter y la prueba real aún no
cubren stop/remove de un container contra Engine; ese paso se validará con el
lifecycle de fixture/proxy antes de arrancar esos servicios.

## Codec de frames del executor V2

Existe ahora un codec binario puro para el canal del executor. Codifica y lee
un frame por llamada, valida el header antes de reservar/copiar el payload,
conserva el remainder como vista para procesarlo solo tras autorizar el frame,
y rechaza truncamientos, bytes inválidos, claves duplicadas y metadata fuera de
la allowlist. Transporta 14 sources versionadas de hechos, incluidos payload,
cookies/storage, WebSocket, beacon, iframes, scripts diferidos y metadata de
formularios.

El codec no valida por sí solo el significado o la privacidad de cada fact, ni
orquesta secuencias, cuotas, consentimiento, procesos o cleanup. El decoder
entrega al autorizador los bytes UTF-8 reales de la cabecera del wire antes de
asignar el payload, para aplicar el límite acumulado sin reserializar el JSON.
El host debe validar el schema del source antes de usarlo.

## State machine del host executor V2

El módulo puro `public-audit-capture-executor-host-v2.ts` coordina cada rama
secuencialmente sobre el codec: fija identidad y branch en `start`, exige
secuencias crecientes en ambas direcciones, aplica el calendario canónico de
checkpoints, correlaciona reservas/grants de un solo payload y vincula prompts,
imagen y decisión de consentimiento. Verifica los conteos de hechos al cerrar
cada checkpoint y comparte topes de frames, reservas, bytes de cabecera y filas
entre las ramas del análisis. El presupuesto compartido admite hasta 400 hechos
`navigation` por análisis y hasta 400 filas por combinación de rama, fase y
fuente para `network`, `dns` y `tls`; los contadores de fase sobreviven a los
checkpoints sucesivos. Si una fila ya no cabe, `receive()` devuelve
`discarded_row_limit`; el llamador debe descartarla sin reenviarla ni persistirla.
El host marca la fuente y el checkpoint incompletos con
`capture_budget_exceeded`, en vez de tratar el exceso como error de protocolo.
Una decisión de consentimiento no confirmada impide atribuir checkpoints
posteriores; el cierre solo se considera exitoso con `closed`, EOF entre
frames, salida cero y cleanup confirmado.

El host valida cada payload de controles contra un esquema acotado y devuelve
solo una proyección marcada como contenido de página no confiable; nunca
devuelve el JSON original como evidencia confiable. La acción permitida depende
del checkpoint: rechazo en el inicial de la rama reject, aceptación en el
inicial de accept/withdraw y retirada en el último checkpoint de aceptación.
Una discrepancia de intent o referencia produce una respuesta sin acción y
marca consentimiento incompleto. Tras `closed`, cualquier error del executor
impide el éxito; una cancelación explícita del Worker termina como abortada.

El metadata del prompt declara `imageAvailable`. Si anuncia imagen, el host exige
una imagen correlacionada antes de aceptar la decisión. Si no anuncia una, no
acepta imagen ni autoriza clic y deja la cobertura de consentimiento incompleta.
Así el consumidor puede decidir si debe esperar exactamente un frame de imagen.

Esta pieza es únicamente la máquina de estados y su presupuesto de transporte;
no crea procesos, streams, Docker, Chromium, llamadas a Luna ni composición con
el Worker. No sustituye la validación del schema versionado de cada fact ni el
ledger C3 de evidencia. El adapter debe pasar `authorizeIncomingHeader` como
callback `authorize(header, encodedHeaderBytes)` del decoder: el host valida
estado, dirección, identidad, secuencia, atribución y tamaño permitido antes
de que el codec asigne el payload. `receive(frame, encodedHeaderBytes)` consume
esa única admisión correlacionada y no vuelve a cobrar el frame/cabecera. Si el
header pasa pero su fila rebasa el límite, el codec completa la lectura
acotada para que `receive()` devuelva `discarded_row_limit`; el adapter no debe
reenviar ni persistir ese fact.

El proceso Chromium aislado aún no recibe una interfaz de presupuesto de filas.
La composición debe suministrar a su productor el estado/cuota vigente antes de
la serialización para que reclame filas antes de emitirlas; tras cada rama el
estado actualizado debe alimentar la siguiente. La state machine host vuelve a
comprobar la cuota al recibir los frames, como autoridad final. Hasta conectar
esa interfaz de preemisión, el host puede descartar el hecho tras recibirlo,
pero no evita que Chromium lo haya materializado temporalmente. Las pruebas
focalizadas cubren los calendarios, orden, identidad, atribución, cuotas,
consentimiento, preadmisión de cabeceras y condiciones de terminación.

## Transporte duplex Docker V2

El Worker cuenta ahora con un transporte binario duplex reutilizable para
ejecutar un proceso Docker con stdin y stdout como pipes. Autoriza la cabecera
antes de que el codec copie el payload, entrega un frame por lectura, conserva
el resto para la siguiente petición y espera el cierre del stream y del proceso
con límites de tiempo. Los bytes de stderr se descartan; los fallos se exponen
solo como códigos seguros.

Este módulo transporta frames, pero no interpreta hallazgos, ejecuta acciones
de consentimiento ni captura tráfico con Chromium. El smoke LAB separado ya
ejecuta el puente Playwright y Producer V2 dentro de Chromium real, pero el
entrypoint executor duplex aún no está conectado a ese contenedor ni al Worker
productivo; el transporte por sí solo no habilita esa captura integral.

El bridge V2 conecta el transporte con la máquina de estados de una rama:
adjunta primero el proceso Docker sin escribir frames. `start()` queda
bloqueado hasta que `verifyRuntimeTopology()` ejecute con éxito la inspección
de endpoints runtime que entrega el caller. Esa función debe rechazar
topologías incompletas o incoherentes; el bridge impide omitir la verificación,
pero no consulta Docker ni puede validar que un callback haya leído el Engine.
El runner debe pasar el inspector contractual V2 como callback. Después aplica el
presupuesto compartido antes de admitir payloads y deriva los frames ya
validados a su consumidor. Una fila que supera el límite se descarta y deja la
cobertura incompleta. El bridge confirma el cierre del proceso, pero el runtime
debe confirmar aparte la limpieza de contenedor y red. El opener también debe
limpiar sus recursos tras fallos y cancelaciones; terminar el proceso Docker
CLI no equivale a eliminar el contenedor, proxy o red. Este módulo todavía no crea el executor
Chromium, no realiza observaciones del navegador y no está conectado al Worker
productivo. El LAB Chromium prueba el seam de navegación/Producer, pero no este
recorrido duplex; requiere el entrypoint, su cleanup Docker y la integración
con el Worker antes de probar una auditoría V2 de extremo a extremo.

## Autorización local de rechazo V2

`authorizePublicAuditConsentRejectActionV2` valida el prompt saneado y la
decisión estructurada antes de delegar al executor la revalidación local de una
referencia accesible. Solo permite `reject_all` o `reject_optional` confirmados
en el índice inicial de la rama reject, con certeza confirmada y referencia
presente. Rechaza prompts malformados, referencias duplicadas, fases distintas,
cancelación y deadline vencido antes de pedir la operación local. El seam de
revalidación recibe solo referencia opaca, rol, nombre, intent esperado,
deadline y señal; nunca selectores ni coordenadas. También debe comparar la
semántica del nombre accesible actual; si no concuerda, devuelve
`semantic_mismatch` sin clicar. El helper no reintenta y conserva los resultados
aplicado, no accionable, stale, semánticamente incompatible e incierto.

Esta pieza aún no ejecuta Chromium ni conecta el prompt a Luna o al executor
duplex. Un resultado `applied` significa que el puerto local terminó el clic;
no demuestra que el sitio respetó el rechazo ni permite atribuir el checkpoint
posterior sin la observación integrada de la misma sesión.

## Interpretación de consentimiento con Luna V2

`createPublicAuditLunaConsentDecisionClientV2` acepta solo el prompt saneado de
rechazo y una imagen PNG saneada marcada como disponible. Envía una solicitud
stateless a la Responses API con `store:false`, sin herramientas, límites de
bytes y deadline, usando el ledger común. El resultado se normaliza al contrato
V2; una decisión incierta, contradictoria o con una referencia que no pertenece
a un botón/enlace habilitado no autoriza acción. La API key solo se usa en la
cabecera de autorización y no se incluye en el cuerpo.

El cliente aún no está integrado en una sesión de captura productiva; las
pruebas usan `fetch` simulado y no hacen llamadas reales a OpenAI. La
disponibilidad de imagen sigue siendo obligatoria para cualquier acción. La
interpretación de Luna no prueba que una elección se aplique ni que el sitio
respete el rechazo.

`coordinatePublicAuditCaptureConsentDecisionV2` implementa el intercambio host
de un prompt con su imagen correlacionada, una llamada a ese cliente y una
decisión cerrada devuelta al executor. Si falta imagen, Luna falla o su
respuesta no confirma un control permitido, el coordinador envía una decisión
sin acción. Borra el buffer transferido al terminar. Un evento de imagen
ausente o no correlacionado aborta la captura por error de protocolo. Este
coordinador aún no está conectado a `PublicAuditCaptureSessionV2`, al driver de
la Page persistente ni al flujo de producción; no autoriza por sí solo un clic.

`createPublicAuditCaptureConsentPromptV2` convierte candidatos de controles
accesibles a la proyección saneada del protocolo. Limita la entrada, los roles,
las dimensiones, los nombres y los controles; excluye nombres con patrones
directos de URL, correo, teléfono, IP o token. Los nombres visibles que exceden
el límite hacen que la proyección quede incompleta en vez de truncarse. Las
referencias `c1`…`c16` solo se resuelven mediante un cierre local del executor;
no se generan selectores ni se devuelven atributos DOM. El builder reserva
estimaciones de sus asignaciones con el ledger compartido antes de crear la
proyección. Los patrones no garantizan la detección de toda información
personal. El builder todavía no captura ni enmascara una imagen, consulta el
árbol real del navegador o integra los controles con Luna. Por eso declara
`imageAvailable:false`, que el host interpreta como cobertura incompleta y
nunca como autorización para actuar.

## Runtime fixture/proxy sintético del executor V2

El LAB tiene entrypoints sintéticos V2 dedicados: el fixture solo sirve la
página de rechazo y su GET local, con Host/SNI exacto; el proxy solo admite
`CONNECT` al host y puerto TLS de esa ejecución, y se conecta a la dirección fija
del fixture. Ambos rechazan rutas o destinos no autorizados sin registrar
requests. El contexto curado de la imagen V2 ahora incluye y hashea exactamente
los cuatro módulos runtime de fixture/proxy (módulo y entrypoint por rol), y
excluye sus contratos de prueba. El inspector runtime verifica por rol
`Entrypoint: ["node"]`, el `Cmd` de entrypoint dedicado y el conjunto cerrado de
variables de entorno; el proxy ya no acepta alias/puertos heredados. La prueba
compuesta traslada `commandVerified` para fixture y proxy al gate previo al
`docker start`. El entrypoint y comando por defecto del executor no cambian.
El gate puro `support-created` valida su configuración antes de un futuro
arranque, pero no hay todavía un lifecycle Docker V2 que los cree, conecte o
arranque; tampoco están conectados a una captura real.

## Attach/readiness de fixture V2 en LAB

El cliente Docker local compartido añade `spawnAttached`, limitado a
`docker start --attach --interactive <ID completo>`, con el endpoint local y el
entorno de proceso que el mismo cliente ya validó. El lifecycle
`startLabExecutorV2FixtureAttachUntilReady` exige una inspección `support-created`
con el fixture exacto en estado `created`, cierra stdin y pasa stdout por bytes
al parser de marker. Drena stderr sin conservarlo y falla si contiene datos,
si la salida no coincide exactamente o si el proceso termina antes de readiness.

El inicio, preflight y marker comparten un plazo monotónico total de hasta 15
segundos. Ready devuelve un handle vivo con estado de salud; los bytes
posteriores, salida del proceso, cancelación y fallos activan cleanup
ownership-checked. El cierre terminal del handle invoca el cleanup; solo cuando
Docker confirma inventario vacío y retirada del sentinel termina el proceso
local attach. Ante cleanup incierto conserva el sentinel y deja el handle
abierto para permitir reconciliación. Los streams de stdin, stdout, stderr y
el child observan errores/cierres; los mensajes crudos nunca entran al código
de diagnóstico. El handle separa un snapshot de salud inmutable de la promesa
`closed`, que registra incluso la salida local tardía tras vencer el grace period.

Los contratos con procesos simulados cubren fragmentación, salida adicional,
stderr, EOF, spawn fallido, deadline, cancelación y cleanup incierto. Este
incremento no se ha probado contra Docker real, no conecta proxy a la red del
navegador, no produce `fixture-running-proxy-connected` y no inicia proxy,
Chromium ni executor. Esa integración queda para el siguiente incremento LAB;
no está conectada al Worker productivo ni habilita pruebas de auditoría en
producción.

## Attach/readiness del proxy V2 en LAB

`startLabExecutorV2ProxyReadinessLifecycle` parte del recibo fresco
`fixture-running-proxy-connected`, arranca solo el proxy por ID completo y
vuelve a inspeccionar redes y containers. El inspector requiere fixture y proxy
`running`, memberships, IPs, aliases, command, mounts, environment, puertos e
hardening acordes al plan. El recibo nuevo `fixture-proxy-ready` procede del
verificador, no del marker del proceso.

El proxy no emite `DS_LAB_V2_PROXY_READY` hasta que su listener esté activo y
una sonda run-scoped complete un CONNECT TCP al fixture sintético usando el
alias fijo `public-audit-v2-fixture:8443`. La sonda acepta solo el status
`200 Connection Established`, limita el intercambio y cierra el socket sin
enviar payload TLS. Esto acredita la ruta listener-proxy-fixture desde el
propio proxy; el executor aún debe comprobar la ruta desde su red y Chromium
debe validar TLS normalmente con el CA de esta ejecución.

El attach comparte parser por rol, deadline monotónico, cancelación, reducción
de diagnósticos y cierre condicionado a cleanup ownership-checked. Si el
cleanup es incierto, el resultado no publica readiness y ofrece un handle
limitado para reintentar. Contratos sintéticos y lint pasan; Docker Engine real
no se usó en este incremento. Chromium/executor, captura y Worker productivo
siguen pendientes.

## Gate canónico antes de retirar el sentinel

El cleanup ownership-checked vuelve a enumerar los recursos por label y,
justo antes de retirar el sentinel, inspecciona por nombre exacto las dos
networks y ambos containers. Si un nombre canónico sigue presente, las labels
no coinciden o la inspección no confirma ausencia, el cleanup conserva el
sentinel para permitir reconciliación segura. No elimina por nombre ni por
selector de labels.
Docker no combina la inspección final y la retirada del sentinel en una
operación atómica; la consulta inmediatamente anterior minimiza esa ventana de
carrera, pero no puede eliminarla.

## Creación del executor V2 después de readiness

`createLabExecutorV2ExecutorCreateLifecycle` consume un handle y recibo
`fixture-proxy-ready`, reinspecciona fixture/proxy/redes, genera argv de create
desde el plan cerrado y vuelve a inspeccionar el container creado antes de
devolver `executor-created`. El lifecycle no llama a `start` ni conecta el
executor; el gate compuesto pre-start existente sigue siendo obligatorio antes
de iniciar el protocolo.

Los contratos cubren orden, recibo predecesor obsoleto, salida de create
ambigua, cancelación, deadline, drift posterior y retry de cleanup con sentinel.
Esta entrega solo tiene validación simulada: el acceso a Docker no se usó, y no
demuestra creación real, Chromium, captura end-to-end ni integración productiva.

## Attach bloqueado e inspección runtime del executor V2

`createLabExecutorV2ExecutorRuntimeAttachLifecycle` exige el recibo
`executor-created`, revalida el estado pre-start, y solo entonces abre el
`docker start --attach --interactive` existente por ID completo con stdin
abierto para el protocolo binario. No envía bytes todavía. Comprueba una
inspección runtime fresca más `docker top` acotado: PID del wrapper y
exactamente los dos procesos Node esperados, sin Chromium ni procesos
adicionales. La proyección omite el texto de procesos.

El handle puede transferir el mismo child una sola vez al futuro adaptador
duplex; así se evita un segundo `docker start`. El cleanup del run se confirma
antes de terminar el CLI local, y deja retry si queda incierto. El lifecycle no
manda el frame `start`: el bridge V2 existente sigue siendo su única puerta.
El cliente Docker conserva el stdin abierto solo con el método explícito
`spawnAttachedOpenStdin`; `spawnAttached` mantiene su cierre actual para
fixture/proxy. El cleanup cierra el canal después de confirmar limpieza del
run. Contratos focales (**24/24**), LAB (**378/378** con permisos locales
ampliados), lint y typecheck pasan. No se usó Docker real; por tanto el formato
efectivo de `docker top`, la topología de runtime y la sesión Chromium aún no
están demostrados en Engine.

## Adaptador duplex para el child ya attachado

`adoptPublicAuditCaptureDuplexChildV2` envuelve los streams del child que ya
superó el attach e inspección runtime. No vuelve a ejecutar `spawn` ni `docker
start`; valida stdin abierto y streams antes de instalar listeners, y reutiliza
el decoder binario, el deadline y la cancelación del duplex existente. El
bridge acepta este adaptador mediante su seam `openProcess`: los tests verifican
que el mismo child sigue idle hasta el gate y solo entonces recibe `start`.

Las pruebas focales duplex+bridge pasan (**30/30**), el `pnpm test` del Worker
terminó con exit 0 y LAB **378/378**; lint y typecheck pasan. Todo esto usa
procesos simulados; el attach real, `docker top`, Chromium y captura aún
requieren el smoke autorizado de Docker.

## Adopción duplex de un child ya attachado

`adoptPublicAuditCaptureDuplexChildV2` adapta los streams del child vivo que
devuelve el lifecycle LAB después de inspeccionar su topología. A diferencia
de `openPublicAuditCaptureDuplexProcessV2`, no llama a `spawn`; valida el stdin
abierto, streams, deadline, cancelación y autorización de headers antes de
instalar listeners. El bridge puede recibirlo por `openProcess`, manteniendo el
mismo proceso desde attach hasta el protocolo.

Las pruebas focales de duplex y bridge pasan (**30/30**) y prueban que el
proceso no recibe bytes antes del gate; el Worker completo y LAB pasan. Esta
unión está verificada con streams simulados. Falta aún un runner que componga
resource lifecycle → executor attach → adaptador → captura y falta validarlo en
Docker/Chromium real.

## Composición opcional del worker público V2

`createScanWorker` admite un tercer argumento interno para componer el loop de
la cola pública V2. La composición usa el mismo `Pool` y crea los adapters
dedicados `ds_public_audit_jobs` y `ds_public_audit_reports`; los loops comparten
una señal derivada de apagado. Si uno falla, la señal común se cancela, se
espera el cierre de todos y se propaga el error; cerrar el Pool es idempotente.

El argumento está deshabilitado por defecto y no existe una opción HTTP para
activarlo. El entrypoint de producción todavía no lo habilita: falta el
Processor V2. La composición obtiene de Core el validador versionado de la
regla 404; este exige que el mismo `evidenceRef` una el hallazgo público con la
medición HTTP inicial del `RunV2`. Las pruebas locales validan el seam, esa
correlación y la orquestación, no el procesamiento de jobs ni el acceso
productivo a PostgreSQL.
