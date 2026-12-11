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

## Endurecimiento T06-P.1

- CDP define Response-stage por la presencia de `responseStatusCode` **o**
  `responseErrorReason`. Un error sin status no pasa por la autorización de
  requests ni por el lector de body: marca la entrada de timeline como fallida,
  devuelve un `causeCode` genérico saneado y resuelve la pausa con
  `Fetch.continueRequest` para preservar el fallo original de red.
- Si `Network.enable` o `Fetch.enable` falla parcialmente al arrancar, intenta
  deshabilitar ambos dominios con resultados independientes y retira todos los
  listeners. La causa pública sigue siendo `public_audit_cdp_start_failed`.
- El gate inyectado en el test Chromium solo autoriza GET HTTPS al host exacto
  del fixture, puerto efímero y ruta `/`; el flujo prueba también que otro host
  de fixture es denegado antes de conectarse.

### Aceptación de endurecimiento

1. Un `responseErrorReason` sin status no llama el request gate, completa la
   pausa, marca el evento fallido y no serializa el valor original de CDP.
2. Fallo de `Fetch.enable` después de `Network.enable` intenta ambos `disable`,
   elimina listeners y mantiene el error público estable de arranque.
3. La prueba Chromium de loopback verifica host/puerto/ruta/método exactos y
   demuestra el bloqueo observable de un destino alternativo.

## T06-P.2: nombres de cookies de solicitudes

### Consumidores y alcance

`PublicAuditCdpNetworkInterceptorV1` solo lo consumen `public-audit-capture-runner-v1.ts` y `public-audit-capture-session-browser-v1.ts`, mediante `public-audit-browser-navigation-producer-v1.ts`. No modifica lectores, interceptores, contratos ni pruebas de auditoría privada.

### Contrato

- Escucha `Network.requestWillBeSentExtraInfo` porque Chromium puede omitir la cabecera `Cookie` de `Network.requestWillBeSent.request.headers`; los dos eventos pueden llegar en distinto orden.
- Los flags indican si se emitirán `requestWillBeSentExtraInfo` y `responseReceivedExtraInfo` para ese salto, pero no identifican un evento `ExtraInfo` individual: Chromium puede emitirlo antes o después del evento principal de su salto. Como además reutiliza `requestId` en redirects, conservar solo el orden observado no prueba a qué salto pertenecen las cookies.
- Conserva únicamente proyecciones saneadas y acotadas (nombres de cookies, posiblemente vacíos), nunca valores. Los flags CDP ayudan a validar la secuencia de respuestas, pero no se usan para atribuir un evento de solicitud individual. Al completar la cadena, exige una proyección por cada salto de red no bloqueado por la auditoría. Si falta o sobra una proyección, no incorpores nombres de `ExtraInfo` y marca la observación incompleta. Si hay una sola petición y una única proyección con nombres, atribúyelos a esa petición; si la cadena reutiliza `requestId` en varios saltos y aparece cualquier nombre, no infieras por orden: omite los nombres de `ExtraInfo` y marca la observación incompleta. Los nombres ya extraídos de `requestWillBeSent.request.headers` están ligados directamente a su petición y pueden conservarse. Las proyecciones vacías no se publican. El snapshot solo finaliza cadenas completadas (`loadingFinished` o `loadingFailed`); una observación que aún no puede correlacionarse queda incompleta.
- La evidencia final conserva como máximo tres nombres seguros por request, igual que el contrato del timeline. Valores, atributos, encabezados completos y payloads no salen del callback de CDP ni aparecen en snapshots o logs.
- Las cookies de respuesta siguen proyectándose desde `Set-Cookie` bajo el contrato T06-O; este incremento solo completa cookies enviadas en solicitudes.

### Aceptación TDD

1. Una prueba demuestra el fallo previo: `requestWillBeSent` no incluye `Cookie`, mientras `requestWillBeSentExtraInfo` sí; el snapshot contiene solo el nombre `_ga`, nunca su valor.
2. Pruebas modelan redirects con proyecciones vacías y con nombres; los nombres nunca se asignan entre saltos cuya correlación no es única.
3. Una `ExtraInfo` vacía que se queda sin salto atribuible no vuelve incompleta la captura con flag `false`; una `ExtraInfo` con nombres que contradice `false` sí deja la observación incompleta.
4. Pruebas de ExtraInfo huérfano/duplicado, respuesta con flags ausentes, flags contradictorios y cola sin reconciliar producen observación incompleta sin reasignación.
5. Si ExtraInfo de B llega antes del evento principal de B y A también emite ExtraInfo, no se reasigna por ordinal: se omiten los nombres y la cronología queda incompleta.
6. La prueba Chromium local reproduce `ExtraInfo` vacía con `hasExtraInfo=false`; otra establece una cookie sintética, recarga el documento y observa su nombre en el timeline; valores canary no aparecen en serialización.
7. Pasan el timeline, interceptor CDP, runner de sesión pública y suite de auditoría privada sin cambios funcionales en esta última.
