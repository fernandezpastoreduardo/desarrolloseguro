# Controlador de solicitud y reintento del análisis público

## Alcance

Extraer del portal la coordinación técnica del envío de una solicitud de análisis
y su reintento, manteniéndola independiente de React. El controlador recibe la
operación HTTP como dependencia y devuelve resultados explícitos; el portal sigue
siendo responsable del estado visual, mensajes, foco, progreso y navegación.

Esta es una refactorización de comportamiento existente. No cambia autorización,
límites, estados, textos, rutas ni criterios del informe.

## Comportamiento que debe conservarse

- No enviar un POST si faltan el estado del dominio o la URL exacta, si falta la
  autorización explícita o automática, o si la vista está cargando y la solicitud
  no es automática.
- Evitar solicitudes simultáneas duplicadas para el mismo hostname y URL exacta;
  siempre liberar la admisión local cuando la promesa termine, incluso con error.
- Permitir reintentar sin volver a pedir autorización solo cuando el análisis
  previo se autorizó automáticamente para ese mismo hostname y URL. Al cambiar
  de objetivo, esa autorización implícita deja de ser válida.
- Enviar el hostname y la URL exacta a la operación de API existente. La operación
  HTTP continúa validando el payload y no expone cuerpos de error.
- Si el usuario cambia de objetivo mientras la solicitud está pendiente, descartar
  su resultado para la vista nueva sin dejar bloqueada la siguiente solicitud.
- Conservar en la respuesta `queued` o `running` el `jobId` recibido y entregarlo a
  la UI sin cambios. El controlador no devuelve ni muestra textos arbitrarios de error.
- Representar por separado solicitud ignorada, admisión correcta, fallo de envío y
  respuesta obsoleta. No convertir fallos del análisis en fallos del controlador
  de solicitud ni alterar los fallos técnicos del job.

## Límites

- El módulo no importa React ni modifica DOM, anuncios de accesibilidad, estilos o
  presentación.
- El módulo no decide el contenido de mensajes, puntuaciones, criterios jurídicos,
  elegibilidad del dominio ni semántica de estados recibidos de la API.
- La confirmación manual permanece en la vista actual; no se persiste ni se comparte
  con otro hostname o URL.
- La política de red sigue en `public-scan-api.ts`; el temporizador de estado sigue
  en `public-scan-polling-controller.ts`.
- No se añaden dependencias ni persistencia. El estado de autorización automática
  y de solicitudes simultáneas existe solo en memoria.

## Criterios de aceptación

1. Pruebas unitarias sin React cubren guardas de entrada/autorización, reintento
   automático limitado al mismo objetivo, deduplicación, liberación tras éxito o
   error y descarte de resultados obsoletos.
2. Las pruebas del portal y el recorrido E2E conservan solicitud inicial, respuesta
   en cola, fallo técnico de job y nuevo POST al pulsar «Volver a solicitar
   análisis», terminando en el informe esperado sin recargar.
3. Una solicitud autorizada manualmente puede reintentarse mientras la confirmación
   permanezca en la vista del mismo objetivo; al cambiar de objetivo se reinicia.
4. Los payloads, autorización, textos, intervalos, resultados visibles y cambios
   de estado coinciden con el comportamiento de `main` antes de esta extracción.
5. No cambian contratos HTTP, reportes, criterios, puntuaciones, presentación de
   incumplimientos ni diagnósticos del auditor.
6. La validación local cubre tests unitarios del controlador, suite web, Playwright
   y recorrido de laboratorio cuando el cambio altere su composición.
