# Interceptor CDP del capturador público v1

## Alcance del incremento T06-P

Conectar el gate de requests, la cronología saneada y el lector de respuestas
HTTP en un adaptador CDP pequeño para una página ya creada. El adaptador no
lanza Chromium, no navega por sí mismo y no configura proxy/egress; requiere un
contexto cuya red ya está limitada por el runtime público. No modifica ni llama
al observer, recorder, coordinator o IPC compartido/legacy.

## Protocolo de eventos

- Habilita CDP Network para metadatos sin `maxPostDataSize` y CDP Fetch en
  etapas Request y Response. No solicita postData, bodies completos ni cuerpos
  de solicitudes.
- En cada `Fetch.requestPaused` de Request, entrega a
  `PublicAuditRequestGateV1` hostname/URL transitorios, método, nombres de
  headers y señales de tamaño. Continúa solo una lectura permitida; deniega
  fail-closed solicitudes inválidas, con cuerpo, credenciales o método de
  escritura. Nunca incluye URL/headers/payload en diagnósticos.
- Recoge `Network.requestWillBeSent`, `responseReceived`, `loadingFinished`,
  `loadingFailed` y redirects. Como CDP reutiliza `requestId` entre redirects,
  el adaptador asigna ids de timeline internos monotónicos por salto; asocia un
  redirect declarado con el siguiente `requestWillBeSent` del mismo id solo
  cuando hostname destino coincide.
- En Response, delega cuerpos textuales seleccionados a
  `PublicAuditResponseBodyCaptureV1`; el resto usa `Fetch.continueResponse`.
  Las respuestas no seleccionadas, redirects, cancelaciones y errores siempre
  resuelven la pausa sin dejar request pendiente.
- La fase de consentimiento se actualiza sin reiniciar request budget ni
  timeline. El adapter no hace clicks y no permite POST en esta versión.
- `snapshot()` devuelve únicamente eventos saneados y diagnóstico allowlisted.
  El canary sintético de URL/cookie/header/body no sale del proceso.
- El cierre deshabilita Fetch/Network, retira todos los listeners y cancela las
  lecturas activas; un fallo de cleanup vuelve el resultado incompleto/fallido,
  nunca completo.

## Límites deliberados

- Este incremento no captura `sendBeacon`/POST, formularios, WebSocket frames,
  storage snapshots, consent clicks, DNS/IP efectiva, fuentes ni Luna. Indica
  su etapa como no observada; no las presenta como cobertura completa.
- WebSocket CDP entrega mensajes completos ya materializados por Chromium y no
  ofrece una cuota previa. No habilitar frames ni declarar límite de memoria
  efectiva en este cambio. Una implementación posterior debe documentar esta
  limitación o elegir una estrategia que la controle y marcar cobertura
  incompleta cuando el browser pueda exceder la cuota.
- El gate permite destinos HTTP/S públicos según parser, pero la seguridad
  SSRF efectiva depende del proxy/broker por conexión que resuelve DNS y fija
  la IP pública. No ejecutar este adaptador desde un browser con red directa.

## Aceptación TDD

1. Fake CDP tests cubren request aprobado/bloqueado, contenido inseguro, evento
   malformado, redirect chain con requestId reutilizado, error/timeout y estado
   terminal de snapshot.
2. Tests prueban pausas resueltas en todas las rutas: `continueRequest`,
   `failRequest`, `continueResponse`, replay, timeout y cleanup.
3. Fixture HTTPS Chromium local permite comprobar una navegación chunked con
   body capture y replay; un canary no aparece en snapshot ni serialización.
4. No se toca el browser legacy ni el private barrier. El adapter permanece
   desconectado de jobs/API hasta que exista launcher público con proxy
   controlado y cleanup verificado.

## Decisión de producto para captura WebSocket

El propietario acepta aplicar el límite agregado de 16 MiB a los buffers
explícitos del capturador, cerrar el WebSocket y marcar la observación
incompleta al agotarlo. Chromium puede haber materializado internamente el frame
antes del callback; esa limitación se documenta y no se presenta el límite como
una cota estricta de toda la memoria nativa del navegador. La captura de frames
pertenece a un incremento propio que valide cierre y presupuesto.
