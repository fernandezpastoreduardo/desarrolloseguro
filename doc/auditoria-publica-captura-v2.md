# Sesión de captura pública V2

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
resto queda desconocido o incompleto. La semántica real de CDP detrás del proxy
requiere todavía el LAB Chromium V2 con CA confiado por NSS y fixtures de
certificado no confiable y SAN incorrecto.

El observador reserva cada hecho antes de retenerlo. Un presupuesto compartido
por análisis limita la navegación a 400 eventos entre ambas ramas y los hechos
de red y TLS a 400 por rama y fuente; además, Core exige un máximo agregado de
400 filas por fuente y rama entre todas las fases. Las actualizaciones de un
hecho existente consumen bytes adicionales, pero no una fila nueva.
`snapshot()` es terminal: elimina listeners, deshabilita Page y
Network y borra los mapas de correlación; un error de cleanup impide entregar
un resultado. Esta pieza aún no está conectada al executor Docker ni al Worker
productivo, y no reemplaza DNS del proxy, inspección de cuerpos, cookies,
almacenamiento, formularios o captura de frames.

## Runtime Docker V2 aislado

El opener Docker V2 ya prepara una red interna propia por análisis, un proxy
unido a la red egress operativa y a esa red interna, y un contenedor Chromium
conectado únicamente a la red interna. El navegador usa un alias y puerto fijo
para el proxy; sus argumentos no publican puertos, no montan el workspace ni el
socket Docker, y fijan las imágenes por digest. Los nombres y labels V2 son
distintos de los recursos legacy.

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
Worker. El path reservado para ese executor es
`public-audit-capture-session-executor-entrypoint-v2.js`. El LAB también
necesita permitir ese path de manera exacta en su shim NSS V2, manteniendo
intacto el allowlist V1. Hasta completar ambas piezas y superar el LAB real,
este runtime no está habilitado para producción.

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
de consentimiento ni captura tráfico con Chromium. Todavía no existe un
entrypoint Chromium V2 conectado al contenedor ni una integración LAB V2; el
transporte por sí solo no habilita la captura real ni el Worker productivo.

El bridge V2 conecta el transporte con la máquina de estados de una rama:
inicia el proceso, envía checkpoints, aplica el presupuesto compartido antes
de admitir payloads y deriva los frames ya validados a su consumidor. Una fila
que supera el límite se descarta y deja la cobertura incompleta. El bridge
confirma el cierre del proceso, pero el runtime debe confirmar aparte la
limpieza de contenedor y red. El opener también debe limpiar sus recursos tras
fallos y cancelaciones; terminar el proceso Docker CLI no equivale a eliminar
el contenedor, proxy o red. Este módulo todavía no crea el executor
Chromium, no realiza observaciones del navegador y no está conectado al Worker
productivo; requiere el entrypoint y el LAB Chromium V2 antes de cualquier
prueba real de captura.
