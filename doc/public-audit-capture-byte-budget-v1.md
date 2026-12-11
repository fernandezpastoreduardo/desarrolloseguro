# Presupuesto de captura pública v1

Cada análisis dispone de un máximo agregado de **16 MiB**. El mismo objeto de
presupuesto acompaña a las ramas `reject` y `accept_withdraw`; cerrar una sesión
no reinicia la cuota. El inicio de ambas ramas conserva la URL canónica
solicitada, el hostname y los mismos identificadores del análisis; Chromium
navega a esa URL exacta y las redirecciones conservan su propio destino final.
La identidad de cada snapshot contiene la solicitud y el hostname observado,
sin duplicar la URL completa en cada evento. Se cobran los frames del bridge en ambos sentidos
(cabecera, tipo y payload), los chunks de stdout del navegador antes de
retenerlos en el lector duplex y las líneas que el host envía al navegador antes
de escribirlas. Si se agota la cuota, la captura se detiene y su cobertura queda
incompleta. No se trunca evidencia para presentarla como completa.

La cuota incluye hasta **1 KiB wire** reservado para comunicar un agotamiento:
un terminal de hasta 512 bytes por sentido, contando cabecera y tipo. Esta
reserva forma parte de los 16 MiB y no puede usarse para evidencia. El terminal
solo contiene IDs correlacionados, rama y `capture_budget_exceeded`; no incluye
URLs, capturas, texto ni observaciones. El cliente y el coordinador intercambian
el terminal y el acuse solo tras detectar una cuota excedida. El coordinador
detiene la sesión, ejecuta el cleanup y entrega cobertura incompleta únicamente
si la limpieza concluye correctamente. Los hechos ya observados se conservan;
las etapas y ramas que no llegaron a observarse quedan incompletas con su causa.
No se inicia la rama restante tras el agotamiento. Si falla el protocolo, el
transporte o el cleanup, no se acepta un resultado terminal.

El opener reserva de forma exclusiva parte del remanente para el proxy antes de
iniciarlo. La cuota disponible para esa sesión se envía al contenedor del proxy;
al cerrarlo, sus contadores se liquidan contra la reserva. El gasto real se
carga y el remanente no usado se libera. Una reserva no se libera si faltan
estadísticas finales válidas o si el contador supera lo reservado: cleanup falla
y no hay resultado publicable. La reserva inicial es la mitad del remanente
disponible en ese momento; por tanto, el navegador/bridge conservan la otra
parte y cualquier cuota liberada puede servir a la siguiente rama.

El contador `receivedBytes` del proxy mide únicamente los bytes de respuesta que
este reenvía hacia el navegador: el cuerpo HTTP o los bytes recibidos del
servidor a través de un túnel HTTPS. No incluye cabeceras, solicitudes ni bytes
enviados por el navegador al destino. El proxy recorta los bytes reenviados al
llegar a su cuota, cierra las conexiones y marca `budgetExceeded`; por eso ese
contador no representa todo el tráfico de red ni el uso de memoria del proceso.

El lector duplex llama a `onOutputBytes(chunkBytes)` antes de copiar o guardar
cada chunk recibido por stdout. Node ya ha materializado ese chunk para emitir
el evento, así que la cuota no es un límite absoluto de RAM: un chunk individual
puede existir transitoriamente antes de cobrarse. Del mismo modo, el proxy
recibe un fragmento del upstream antes de recortarlo al remanente y puede
materializarlo transitoriamente. Los límites de respuesta del proxy y el
presupuesto agregado limitan lo que se reenvía y retiene después de la
medición; no garantizan el tamaño máximo instantáneo de memoria de esos
fragmentos. El sistema aborta la captura cuando la cuota observable se supera.

Los frames de control admiten hasta **64 KiB** y los PNG hasta **512 KiB**. El
lector duplex admite líneas stdout de hasta **1 MiB** y entradas de hasta
**4 KiB**. El máximo genérico del coordinador (256 KiB) es independiente y no
se ha ampliado. No se escriben los originales a disco, informes o logs.

Las pruebas de `public-audit-capture-bridge-frame-v1.spec.ts` cubren el límite,
las reservas exclusivas, la liquidación y los errores de cuota. Las pruebas de
`docker-public-audit-capture-session-driver-opener-v1.spec.ts` verifican la
reserva de egress, su liquidación, el fallo por estadísticas ausentes, el
presupuesto compartido con stdout y el cierre. Las pruebas de
`public-audit-capture-duplex-process-v1.spec.ts` cubren el límite de stdout y
su medición antes de retener los chunks.

## Arranque del coordinador

Cuando está configurado el socket del bridge, el coordinador inicia primero
ese listener y después el socket genérico. Ambos comparten un único registro
temporal para correlacionar el trabajo público. El coordinador solo puede
emitir la señal de disponibilidad pública cuando el listener del bridge ya
está abierto.

Si el bridge está desactivado, su configuración es inválida o no puede abrirse,
el socket genérico sigue disponible para el flujo privado y legacy. No se
registra readiness pública. Si falla el arranque del socket genérico después
de abrir el bridge, este se cierra durante el rollback. En un cierre normal se
espera primero el cleanup del socket genérico y después el del bridge.

La fábrica de sesión adapta el hostname, IDs, plazo, señal y presupuesto
validados al opener Docker. Usa las imágenes Chromium y egress ya configuradas
por operaciones y la red de egress existente. Antes de abrir recursos comprueba
el destino con el resolver público IPv4 existente; el proxy conserva su
verificación por conexión. Esta integración no cambia la API de resultados ni
la composición de jobs del Worker.

Las pruebas de `runtime-coordinator-entrypoint.spec.ts` cubren el orden de
arranque, la identidad compartida del registro, el mapeo de sesión, el fallback
sin readiness pública, el rollback y el cierre idempotente. El test de
`public-audit-capture-bridge-session.chromium.integration.spec.ts` conserva el
recorrido de navegador local a través del bridge.
