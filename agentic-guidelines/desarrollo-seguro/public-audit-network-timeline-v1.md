# Cronología saneada de red de auditoría pública v1

## Alcance del incremento T06-O

Crear un colector de eventos de red propio para el ejecutor público. Captura
metadatos de solicitudes/respuestas y redirect links efectivos por fase, sin
retener URLs, cuerpos ni valores de cabeceras. No importa ni modifica
`PrivacyRequestTimeline`, `privacy-browser-observer.ts`, recorder, IPC ni el
flujo privado. No analiza hallazgos, consentimiento, cookies de almacenamiento,
WebSocket frames ni tráfico POST; esos son contratos separados.

## Proyección

Cada evento persistible contiene únicamente: fase de inicio/respuesta/fin,
instantes monotónicos, hostname normalizado, método allowlisted o `OTHER`, tipo
de recurso allowlisted o `other`, MIME de solicitud/respuesta válido o `null`,
longitud declarada segura o `null`, estado HTTP o `null`, nombres saneados de
cookies enviados/recibidos, hostname del redirect declarado y hostname de
origen solo si Chromium siguió el salto. No persiste URL, ruta, query,
fragmento, userinfo, valores de cabecera, cookies, payload, identificador
personal ni excepción.

- Resuelve `Location` relativo contra la URL transitoria de la respuesta y
  extrae solo el hostname HTTP/S permitido. Un 3xx aislado conserva el destino
  declarado, pero no se presenta como seguido hasta observar la siguiente
  solicitud enlazada por Chromium.
- Lee nombres de cabecera y deriva de `Content-Type`, `Content-Length`,
  `Location` y `Set-Cookie` solo los campos descritos. Los errores parciales
  dejan campos afectados como `null` y estado HTTP conservado.
- Registra una sola cronología continua entre fases, con máximo **400
  solicitudes por análisis** y máximo **3 nombres de cookie por request**.
  Exceder cualquiera de las cuotas marca timeline incompleto y código estable;
  no reinicia cuota por consentimiento.
- Las llamadas async pendientes se esperan con timeout al tomar snapshot. Si
  expiran, el snapshot es incompleto; no se rellenan respuestas como éxito.

## Aceptación TDD

1. Tests cubren response metadata, MIME/longitud inválidos, cookie-name-only,
   query/userinfo/canaries, redirects absolutos y relativos y enlace
   efectivamente seguido.
2. Tests cubren request/response fallidos, eventos fuera de orden, error al
   obtener cabeceras, falta de response y cuotas agotadas entre fases.
3. La serialización nunca contiene URL, rutas, valores de cabecera/cookie,
   canaries o stack traces. No invoca `postData`, `postDataBuffer` ni lee
   cuerpos.
4. El tipo resultante pasa el contrato del ejecutor público. La cronología
   permanece separada de `PublicAuditRunV1` hasta que un mapper T12 la combine.
   No se cambian consumidores legacy ni ruta privada.
5. Se conserva la suite actual del timeline como regresión del comportamiento
   legacy; esta implementación nueva se prueba independientemente.
