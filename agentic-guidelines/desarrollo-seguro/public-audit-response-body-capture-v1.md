# Captura efímera de respuestas HTTP públicas v1

## Alcance del incremento T08-F

Añadir un lector aislado de cuerpos de respuesta HTTP para la auditoría pública
nueva. El lector solo procesa respuestas declaradas relevantes por un selector
determinista; conserva sus bytes transitoriamente en memoria, deriva una
proyección saneada y devuelve la respuesta original al navegador. No modifica
el observador compartido actual ni sus contratos de IPC. No activa todavía
captura de cuerpos de solicitud, Beacon o WebSocket, Luna, persistencia,
informes, API ni programación.

## Contrato de captura

- El lector se ejecuta en el nuevo proceso de captura pública aislado. No se
  añade a `privacy-browser-observer.ts`, `privacy-browser-executor-entrypoint.ts`,
  `runtime-coordinator-server.ts` ni al transporte público heredado.
- La captura usa CDP Fetch con pausa en `HeadersReceived` y
  `takeResponseBodyAsStream`; lee el stream secuencialmente con fragmentos de
  como máximo **64 KiB**. No
  usa `Response.body()`, `request.postDataBuffer()` ni
  `Network.getResponseBody`, que materializan cuerpos completos antes del
  control de cuota.
- Solo se captura un cuerpo si el selector local determinista lo marca como
  relevante y el tipo de contenido está en la allowlist de texto del contrato
  de evidencia. Las respuestas no seleccionadas continúan sin leer su cuerpo.
  Las redirecciones conservan su propio estado y cabeceras; no se leen como
  cuerpos ordinarios.
- Un cuerpo capturado no supera **1 MiB** y el total de buffers explícitos por
  run no supera **16 MiB**, incluyendo las cuatro fases de consentimiento. La
  cuota se reserva antes de copiar cada fragmento; `Content-Length` no se usa
  como sustituto del recuento real. Un cuerpo que exceda el
  límite no se trunca como si fuese completo: se cancela esa respuesta, se
  marca la etapa como incompleta con causa estable y se conserva la metadata
  permitida. Si la observación es esencial, no se publica nota.
- Para que la página siga recibiendo el cuerpo capturado, el lector completa
  `Fetch.fulfillRequest` con los bytes leídos y las metadata de respuesta
  admitidas. Si falla la lectura, cancelación, replay o abort, se cierra el
  stream y se resuelve la petición interceptada con fallo explícito; nunca se
  deja el navegador esperando indefinidamente.
- El replay no crea una segunda copia completa de los bytes originales. La
  codificación Base64 requerida por CDP se produce de manera incremental entre
  fragmentos; el payload original explícito sigue sujeto al límite agregado de
  16 MiB. La cadena Base64 vive solo hasta resolver `Fetch.fulfillRequest`.
- El consumidor analiza los bytes localmente y solo devuelve observaciones,
  razones allowlisted, hashes o extractos saneados permitidos por el contrato.
  La respuesta reconstituida pasa al navegador; los bytes no pasan por stdout,
  stderr, Docker logs, IPC heredado, cola, base de datos, API, Luna ni el
  informe.
- Al finalizar cada respuesta, el buffer de trabajo se sobrescribe y se
  liberan sus referencias. Al finalizar, abortarse o fallar el análisis, se
  descarta toda la sesión efímera. El informe persiste únicamente sus
  proyecciones saneadas durante la retención de 90 días.

## Aceptación TDD

1. Pruebas de módulo verifican stream secuencial, tamaño de fragmento, MIME,
   selector, cuota individual/agregada y rechazo sin truncación. Se cubren
   streams malformados, desconexión, timeout y cancelación.
2. Una prueba con Chromium real y fixture HTTPS local confirma que el cuerpo
   pequeño se analiza y se reproduce sin cambiar el contenido que ve la página.
3. La misma integración cubre respuesta chunked sin `Content-Length`,
   contenido con codificación de transporte, redirección, respuesta no
   elegible, cuerpo sobre 1 MiB, agotamiento de los 16 MiB y cancelación del
   navegador. Los resultados incluyen etapa y causa.
4. Un canary sintético aparece solo dentro del consumidor en memoria; no aparece
   en la observación JSON, stdout/stderr, logs Docker, IPC, entrada de Luna,
   persistencia ni HTML del informe.
5. Se demuestra cierre del stream y liberación de la sesión en éxito, fallo,
   timeout, cancelación y excepción durante `fulfillRequest`.
6. La reproducción del cuerpo no materializa una segunda copia completa y
   conserva byte por byte los límites entre fragmentos Base64 de 1 y 2 bytes.
7. No cambian los resultados del observador compartido ni la barrera privada.
   Worker, contrato de runtime público nuevo, LAB de extremo a extremo,
   typecheck, lint y SonarQube pasan; los gates de laboratorio de producción
   siguen siendo finales.

## Límites

El cuerpo de respuesta se inspecciona después de que Chromium reciba cada
fragmento. El lector limita lo que copia a sus propios buffers, pero no afirma
que elimine la memoria interna transitoria de Chromium. Si la API CDP no permite
reproducir la respuesta con fidelidad, la observación se marca incompleta y no
se sustituye por `response.body()` como fallback.
