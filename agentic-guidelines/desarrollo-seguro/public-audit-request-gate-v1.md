# Gate de solicitudes del ejecutor público v1

## Alcance del incremento T06-N

Definir un gate de navegador exclusivo del capturador público nuevo. Valida una
solicitud antes de que Chromium la envíe y devuelve una decisión pequeña y
saneada. No modifica ni importa `PrivacyBrowserRequestGate`, su recorder, la
auditoría privada ni su protocolo. No amplía el proxy existente ni se conecta
al ejecutor todavía.

## Política por solicitud

- Se autoriza únicamente `http:`/`https:` en puertos efectivos 80/443,
  hostname normalizado y no literal IP, sin userinfo ni fragmento. Se usa el
  parser ya probado `authorizePrivacyTarget()` para esta regla; el broker aún
  resuelve y fija la dirección pública al abrir cada conexión.
- Cada destino, incluidos redirects y subrecursos de terceros, vuelve a pasar
  por el gate del navegador. La decisión `allowed` no identifica una empresa,
  jurisdicción ni dueño del host; esos atributos requieren fuentes posteriores.
- `GET`, `HEAD` y `OPTIONS` sin cuerpo son de lectura/preflight permitidos.
  `POST`, `PUT`, `PATCH`, `DELETE` y los demás métodos quedan bloqueados en esta
  versión. La apertura futura de un POST sintético será un contrato separado
  que valide acción, origen, destino y payload; no se reutiliza el permiso
  temporal del gate legacy.
- Una solicitud con `Authorization` o `Proxy-Authorization`, cuerpo declarado,
  `Content-Length` positivo o `Transfer-Encoding` se bloquea, aunque el método
  sea de lectura. Solo se inspeccionan nombres/indicadores; el gate no lee ni
  guarda valores de cabeceras, cookie, URL completa ni bytes.
- `ws:`/`wss:` se normaliza al equivalente `http:`/`https:` solo para evaluar
  host/puerto. El handshake seguro de lectura se admite dentro del mismo
  presupuesto; la captura acotada de frames y el límite de memoria se definen
  por separado. Métodos o credenciales del handshake siguen sujetos a las
  reglas anteriores.
- El máximo inicial es 400 solicitudes por análisis, compartido entre las
  cuatro fases. La cuota se consume antes de evaluar la solicitud; la
  solicitud 401 bloquea y deja el presupuesto en estado agotado. El gate no
  permite reiniciar la cuota al cambiar de consentimiento.
- La decisión contiene solo `allowed`, hostname opcional, método normalizado y
  un código de razón allowlisted. No incluye URL, header, payload ni texto de
  excepción. El caller agrega fase y diagnóstico estable.

## Aceptación TDD

1. Tests cubren HTTP/HTTPS, WS/WSS, redirects host distintos, puertos,
   hostname inválido/IP literal, userinfo, fragmentos, protocolo prohibido y
   hostname normalizado.
2. Tests bloquean métodos con side effects, cuerpo en método de lectura,
   autorización, proxy-autorización y cuota agotada; ningún dato secreto llega
   a decisiones o serialización.
3. La cuota agrega cuatro fases y un redirect entre hosts sigue el mismo gate;
   reintentar o pasar de fase no restablece el contador.
4. Se conserva la prueba del `PrivacyBrowserRequestGate` legacy y la suite de
   auditoría privada. No se toca el browser recorder/coordinator existente.
5. El gate no se declara SSRF suficiente sin el proxy/broker por conexión que
   valida DNS pública y fija la IP. Su resultado no habilita navegación directo
   desde el proceso.
