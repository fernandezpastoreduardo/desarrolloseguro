# Primera navegación pública del capturador

El productor de navegación v1 observa una única visita inicial en una página
Playwright que ya creó el runtime público. El runtime debe entregarle un
contexto nuevo y aislado, un session CDP exclusivo y el gate de requests que
aplica la política de destino. El productor no crea Chromium ni configura la
red; usarlo con un navegador de salida directa no es seguro.

Navega a `https://{hostname}/`, espera `domcontentloaded` hasta 15 segundos y
mantiene una ventana de observación de un segundo. No espera `networkidle` para
evitar que conexiones persistentes bloqueen el análisis. Redirecciones quedan
registradas en la cronología y el resultado identifica el hostname final. El
path y los parámetros de consulta no salen del navegador.
Si Playwright termina sin respuesta de navegación, el productor devuelve un
fallo técnico y no marca la observación como completa.

El resultado es una observación técnica, no un informe: devuelve estados y
causas acotados, host inicial/final y eventos saneados. No devuelve HTML,
payloads, cookies, valores de cabeceras, texto de página ni stack traces. Una
navegación fallida, una observación incompleta o un error de cierre no se
presentan como éxito.
Si una navegación falla y también falla el cleanup, el resultado nombra el
cleanup como causa terminal para que no se oculte una limpieza no verificada.

El llamador es dueño de la página y el contexto, y debe cerrarlos después. El
productor cierra el interceptor y el session CDP que recibió. Esta pieza no
está conectada a jobs, API, persistencia, consentimiento, Luna ni presentación;
tampoco demuestra el aislamiento de egress del runtime.

La implementación se comprueba con fixtures unitarias y con Chromium contra
una fixture HTTPS en loopback. `pnpm --filter @desarrolloseguro/worker test`,
`typecheck` y `lint` cubren el paquete; el loopback requiere el permiso del
laboratorio local correspondiente.
