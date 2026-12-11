# Contenedor de captura pública v1

El módulo de Worker `publicAuditCaptureContainerArgumentsV1` prepara un
array de argumentos Docker para el capturador público. Valida el nombre del
contenedor, la red interna efímera del análisis y la referencia de imagen antes
de construirlo. Fija usuario no privilegiado, filesystem read-only, límites de
CPU/memoria/procesos, ausencia de capabilities, `/tmp` temporal y ausencia de
logs Docker y montajes del host.

La topología aprobada usa una red Docker `internal` por análisis: browser y
proxy del análisis comparten esa red, mientras solo el proxy se conecta a la
red egress controlada. El capturador no obtiene una ruta directa a Internet ni
acepta el endpoint del proxy desde la solicitud de análisis.

`publicAuditCaptureRuntimeV1` compone una sesión efímera por UUID: crea la red
interna, arranca el proxy en la red egress configurada, ejecuta el capturador
con un protocolo JSON acotado y limpia sus recursos incluso si falla. El proxy
recibe el máximo de 16 MiB de tráfico por análisis y sus logs operativos son
locales, rotados en dos archivos de 1 MiB y acotados. El módulo está probado
con un cliente Docker
simulado; todavía no acredita el aislamiento real del host ni está conectado a
la cola pública. La integración y sus pruebas de conexión exclusivamente por
proxy están especificadas en
[`public-audit-capture-runtime-network-v1.md`](../agentic-guidelines/desarrollo-seguro/public-audit-capture-runtime-network-v1.md).
Las pruebas unitarias del constructor no acreditan aislamiento Docker en
ejecución. La auditoría privada/legacy continúa con sus argumentos y
`--network none` vigentes, sin usar el capturador nuevo como fallback.

El gate local de red se ejecuta con:

```bash
bash scripts/run-public-audit-capture-network-lab.sh
```

Construye imágenes de prueba
etiquetadas para una corrida, crea redes internas separadas, sirve un sitio TLS
sintético y valida el navegador real de Chromium. Comprueba navegación a través
del proxy, rechazo de egress directo y destinos loopback/IP privada, membresías
de red y limpieza conservando un recurso centinela. La fixture no expone puertos
del host y el runner elimina sus contenedores, redes e imágenes al terminar.

El fixture TLS usa una CA efímera y una hoja firmada con SAN del hostname de la
corrida. Antes de construir imágenes, el runner comprueba `CA:TRUE`, el uso
`keyCertSign`, el SAN exacto de la hoja y su cadena. El builder recibe y copia
solo el PEM público de la CA; Chromium lo importa a una base NSS temporal. La
hoja y su clave privada se montan únicamente en el contenedor fixture. Ninguna
clave privada entra en el contexto de build ni en las imágenes.

Este laboratorio valida aislamiento y política contra destinos sintéticos; no
demuestra aún conectividad por la red egress de producción ni que el nuevo
entrypoint de captura esté completo. No sustituye el gate de integración con la
cola, la persistencia ni el regresivo privado.

El proceso `public-audit-capture-executor-entrypoint.js` acepta una sola línea
JSON de hasta 4 KiB y usa exclusivamente
`http://public-capture-proxy:3128`. Abre una navegación HTTPS inicial en
Chromium headless, aplica el gate público de peticiones y devuelve una
proyección validada de dominios y redirecciones. No emite rutas, consultas,
cabeceras arbitrarias, cuerpos, cookies ni excepciones. También captura la
pantalla inicial con campos e iframes enmascarados y árbol semántico filtrado;
este único PNG viaja en Base64 por el protocolo efímero (512 KiB máximo, 1 MiB
por respuesta completa). Docker desactiva los logs de stdout del contenedor y
el worker no debe escribir ni persistir el artefacto. Luna todavía no está
conectada a este runner.

Una navegación correcta aún devuelve un run `incomplete`: DNS, los controles
deterministas, interpretación por Luna, estados de rechazo/aceptación/retirada
y persistencia quedan fuera de estos incrementos. La auditoría privada no usa
este proceso.

La cronología CDP registra también nombres de cookies enviadas. Chromium puede
omitir la cabecera `Cookie` del evento principal de solicitud; el interceptor
usa `Network.requestWillBeSentExtraInfo` y descarta los valores inmediatamente.
En redirects Chromium reutiliza el ID y el evento extra puede llegar antes o
después del evento principal de su salto. Por eso el capturador espera a que la
cadena termine y exige una proyección por cada petición de red no bloqueada.
Si una cadena tiene varios saltos y aparece una cookie, omite los nombres y
marca la cronología incompleta porque CDP no permite identificar con certeza el
salto de `ExtraInfo`; los nombres leídos directamente en las cabeceras del
evento de cada petición sí se conservan. En una petición única puede atribuir
los nombres extraídos de `ExtraInfo`. Las observaciones vacías no se publican;
un conteo que no coincide con la cadena también deja la cronología incompleta.

Las pruebas del runner verifican el proxy fijo, el límite de entrada, el
protocolo de una línea, el parser de la imagen acotada y el carácter parcial
del run. Una integración local ejecuta Chromium real a través de un proxy
HTTPS sintético y un fixture TLS, sin acceder a servicios externos. La prueba
de topología Docker valida aparte el proxy egress del contenedor. El capturador
sigue sin integrarse con la cola, Luna, la persistencia ni el informe.

El adaptador `openPublicAuditCaptureDuplexProcessV1` mantiene una única sesión
Docker interactiva para intercambiar mensajes JSONL acotados por stdin/stdout.
El `stdin` del capturador admite hasta seis líneas de comando (`start`,
`accept`, recarga, retirada, recarga y `close`), con máximo 4 KiB por línea y
un límite agregado de 24 588 bytes, derivado de seis líneas más sus
delimitadores LF/CRLF. El transporte
mantiene además el límite de salida de 16 MiB y hasta 16 frames de salida por
proceso, con límites de tiempo y cancelación. Descarta stderr y no registra el
contenido transportado. El proceso Docker permanece fuera de la red interna
del análisis: conserva únicamente los pipes de su proceso local.

`publicAuditCaptureSessionWorkerRuntimeV1` conecta ese proceso con la topología
aislada. Valida el snapshot inicial antes de entregarlo al callback del host;
este puede cerrar sin acción o elegir un control `reject_*` o `accept_all` del
snapshot. El runtime conserva el navegador y el observador en la misma sesión,
y devuelve el estado posterior solo cuando el ejecutor confirma el click y la
fase coincide. Un estado no aplicado o incierto no se presenta como acción
completada. Tras aceptar, el caller puede pedir una única recarga de la URL
actual. Sus peticiones pasan por el mismo gate y la cronología queda en fase
`accepted`; el nuevo snapshot tiene un ID propio. Esta observación permite
decidir qué comprobar después, pero no acredita todavía que el sitio haya
persistido las preferencias ni que la persona pueda retirar el consentimiento.
Un estado incompleto conserva su causa y no se marca como persistido. Ante fallo,
invalidez o aborto termina el proceso, limpia el contenedor, proxy y red de esa
corrida y no devuelve un resultado publicable si la limpieza falla. La API
sigue fuera de la cola y no persiste ni presenta estos resultados.

Hay además un adaptador aislado para que Luna clasifique, sin actuar, los
controles visibles en un snapshot aceptado tras recargar. Exige evidencia
completa y vincula cada control a un nodo del árbol accesible. No está conectado
al job público ni declara que una retirada haya persistido; véase
[`public-audit-luna-accepted-consent-inspection-v1.md`](public-audit-luna-accepted-consent-inspection-v1.md).

Los fallos iniciales del navegador indican la etapa de arranque. Los fallos de
navegación clasificables se reducen a códigos seguros de TLS, túnel de proxy,
DNS o conectividad; los demás conservan una causa genérica. No se devuelven el
mensaje de Chromium, URL, texto de la página ni datos de red originales.

La prueba local del runtime usa un sitio HTTPS sintético y una imagen derivada
efímera que ignora el certificado autofirmado del fixture. Ese bypass solo
existe en la imagen de prueba; no forma parte de la imagen de captura de
producción y el smoke no demuestra validación de certificados públicos. La
imagen y la validación TLS de producción conservan su configuración normal.
