# P4 · proyecciones de navegador y adaptador de proceso Docker

## Alcance

Dos extracciones del Worker que conservan las entradas, resultados y errores
actuales del informe:

1. `privacy-browser-observer.ts` conserva navegación y llamadas Playwright. Un
   módulo puro recibe resultados crudos de lectura y normaliza, filtra, limita y
   proyecta los snapshots de cookies y claves de almacenamiento.
2. `docker-runtime-coordinator-runner.ts` conserva selección de comandos,
   orquestación, reintentos y lifecycle del trabajo. Un adaptador separado ejecuta
   procesos Docker, gestiona stdin/stdout/stderr, timeout/cancelación y límites de
   salida; recibe callbacks explícitos para clasificación, progreso y diagnósticos.

## Invariantes de privacidad

- No guardar ni devolver valores de cookies, almacenamiento o `window.name`.
- Las cookies de visita a política eliminan todos los puntos iniciales del dominio
  y conservan `sameSite` (incluido `unspecified`) y expiración positiva; las
  capturas ordinarias eliminan solo un punto y conservan únicamente metadatos ya
  publicados.
- Se siguen filtrando nombres y dominios vacíos tras sanitización, sin cambiar la
  regla de completitud basada en el recuento crudo.
- La completitud de cookies usa el recuento crudo anterior a filtrado y límite.
- Las claves mantienen orden y duplicados. Frames sin URL HTTP(S) se omiten sin
  marcar incompletitud; errores de lectura sí la marcan. El exceso sobre el límite
  vuelve incompleto el resultado.
- Se mantienen distintos los límites de captura de 200 y de fase de 50 elementos.

## Invariantes del adaptador Docker

- Anteponer `--host unix://<socket>` sin alterar los argumentos restantes.
- Conservar stdin opcional, señales, `SIGTERM`, códigos de error y timeout actual.
- Aplicar los mismos topes de stdout y stderr; reconocer progreso JSONL y devolver
  intactas las líneas que no sean eventos conocidos. Al cerrar stdout, procesar
  también el fragmento final que no termina en newline.
- Un stdout que excede su tope falla; stderr conserva su contador total y limita
  solo el texto capturado. La regex de stderr permitida se acepta únicamente con
  códigos de salida no cero.
- Analizar solo diagnósticos allowlisted; los errores del callback diagnóstico
  no cambian la salida ni el resultado del proceso. Emitir el diagnóstico seguro
  antes de resolver el proceso; nunca volcar stderr crudo, incluido en LAB.
- Conservar aceptación de ciertos códigos no cero, la clasificación de stderr y
  los diagnósticos seguros de fallo de Docker.

## Criterios de aceptación

- Cada módulo tiene pruebas directas de sus límites, errores y reglas de orden.
- Las suites existentes del observer y del coordinador verifican su fachada.
- Tras cerrar ambos cortes juntos, `ci:verify quality`, PostgreSQL, auditoría de
  dependencias, Playwright, LAB-01, LAB-04, Lighthouse y Sonar pasan localmente;
  el análisis Trivy de imágenes se verifica en CI. No se hace deploy durante P4.
- No se modifican criterios, puntuaciones, evidencia legal, protocolo, persistencia
  ni payload público.
