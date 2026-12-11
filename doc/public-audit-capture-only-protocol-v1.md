# Contrato capture-only público v1

El worker público y el runtime de captura usarán mensajes distintos del
transporte de escaneo legacy. Este módulo contiene los parsers estrictos de
esos mensajes: `parsePublicAuditCaptureOnlyRequestV1`,
`parsePublicAuditCaptureOnlyReadyV1` y
`parsePublicAuditCaptureOnlyResultV1`.

Una solicitud correlaciona `analysisId`, `runId`, `requestId`, hostname,
destino HTTP(S) y fecha límite. Los tres UUID deben ser canónicos y diferentes.
El hostname y la URL deben ser canónicos, la URL debe pertenecer al hostname y
no puede incluir credenciales, query o fragmento. El destino admite como
máximo 2 KiB; la fecha límite debe estar vigente y dentro del máximo de
435 segundos del coordinador. La composición podrá fijar un máximo menor.

La respuesta `ready` y cada resultado de captura se validan contra la misma
tupla. La captura usa dos contextos Chromium separados y ordenados: primero
`reject`, después `accept_withdraw`. Ambos reutilizan los mismos IDs
inmutables; el servidor admite una única ejecución por rama y rechaza replay,
orden incorrecto, una tercera conexión o cualquier diferencia de análisis,
run, request o hostname.

Cada sesión entrega `PublicAuditCaptureSessionBranchResultV1` después de
detener observadores y cerrar Chromium. Ese resultado contiene hechos
deterministas saneados con rama explícita y solo campos permitidos. Al cerrar
la segunda sesión, el ensamblador verifica ambos contratos y produce un único
`PublicAuditCaptureSessionResultV1` agregado. El agregado mantiene los dos
baselines `before_consent:initial`, combina los checkpoints posteriores y
renumera eventos, documentos, DNS y conexiones de forma estable. Las causas y
estados incompletos se conservan; una rama no completa no se presenta como
evidencia de la otra.

El host asigna `observedAt` al recibir cada snapshot correlacionado; no usa
tiempos suministrados por la página, Chromium o Luna. Un checkpoint completo
requiere una hora UTC canónica. En `before_consent`, los controles agregados se
fechan cuando llega el último de los dos baselines, y permanecen desconocidos
si falta una rama. El processor fija `startedAt` antes de resolver el destino y
reutiliza esa hora en sus Runs previo a Luna y final; cada `completedAt` se
mide por separado. Así las observaciones siempre quedan dentro del intervalo
validado del Run.

Los validadores rechazan propiedades desconocidas, IDs o ramas cruzados,
campos inconsistentes y contenido que no cumpla el contrato de hechos. No se
incluyen URLs, query, IP, cookies, almacenamiento, cabeceras arbitrarias,
cuerpos ni bytes de frames en el resultado público.

Estos parsers fijan y comprueban el contrato de datos. No crean por sí solos
un socket, una captura, una ruta HTTP ni una composición desplegable; esos
componentes se incorporan en incrementos posteriores antes de habilitar el
transporte en producción. Este contrato tampoco afirma que la ruta de admisión,
la persistencia o el informe estén conectados.

El processor interno `createPublicAuditProcessorV1` recibe una claim pública y
coordina resolución del destino, captura, proyección determinista, análisis con
Luna cuando la cobertura lo permite y ensamblado/validación del run y del
informe. Devuelve un resultado en memoria; no accede a stores ni finaliza la
cola. La lease se renueva durante el trabajo y la pérdida, deadline, cancelación
o fallo de cleanup impiden publicar un resultado tardío. El loop público será
el único que persista el resultado mediante la operación atómica aprobada.

El processor y su loop todavía no están registrados en el entrypoint de
producción y el parser capture-only todavía no tiene un socket. La auditoría
pública existente sigue siendo la ruta activa hasta completar transporte,
captura, API e informe y ejecutar el corte aprobado.
