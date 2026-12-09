# Aislamiento y egress del motor público v1

> **Decisión de piloto:** la captura original es efímera, exclusivamente en
> memoria y descartada al terminar. No se habilita el almacén persistente T08;
> el ciclo de vida temporal se rige por
> [`public-audit-ephemeral-evidence-v1.md`](public-audit-ephemeral-evidence-v1.md).

## Alcance de T04

Esta tarea fija el límite de ejecución antes de ampliar la captura pública. No
añade capacidades de navegador, formularios ni persistencia. El motor nuevo
usará la ejecución aislada existente solo si supera las verificaciones de este
documento. La auditoría privada y su proceso one-shot permanecen intactos.

## Modelo de confianza

- El API valida un hostname público y encola un job. El Worker coordina un
  runtime por ejecución y persiste el resultado validado.
- El coordinador es el único componente autorizado para crear y retirar los
  recursos de Docker por job. El executor recibe hostname y perfil por IPC
  acotado, no recibe variables de entorno heredadas, secrets, store, lease ni
  socket Docker, y se ejecuta en `--network none`.
- El broker de egress dispone de red de salida; el executor no. La autorización
  y resolución de cada destino se realizan en el broker para cada conexión y
  sus direcciones aprobadas se usan directamente, sin resolver otra vez al
  abrir el socket.
- El navegador de privacidad se conecta a un proxy por red efímera `internal`.
  Solo el proxy se conecta también a la red de egress. Al terminar o cancelar
  el job se destruyen red, navegador, proxy y volumen asociados; el cleanup no
  afecta recursos de otras ejecuciones.
- Luna no ejecuta dentro del navegador, broker o coordinator y no obtiene una
  ruta de red libre. Sus herramientas posteriores se especifican con T10 y
  deben utilizar los mismos límites de destino y observación.

## Política de destino

- Admitir únicamente `http:` y `https:` por puerto efectivo 80 u 443; rechazar
  IP literals, userinfo, fragmentos, nombres inválidos, destinos locales,
  privados, reservados o especiales.
- Resolver y fijar cada dirección pública permitida por conexión. El broker de
  transporte acepta IPv4/IPv6 solo cuando toda la respuesta está validada como
  globalmente enrutable; el proxy del navegador actual es IPv4-only. Rechazar
  respuestas vacías, mezclas con direcciones denegadas, mapped/translation
  especiales o respuestas excesivas; no abrir una segunda resolución entre
  autorización y conexión.
- El proxy HTTP transparente solo admite GET/HEAD sin cuerpo ni autorización.
  HTTPS usa CONNECT por 443; el browser/protocol de captura debe vigilar el
  contenido de aplicación para observar POST sintéticos, beacons y WebSockets,
  y bloquear acciones fuera de alcance. T07 especifica los formularios; no se
  ejecutan envíos reales, compras, altas ni acciones destructivas.
- Límites de conexiones, concurrencia, bytes y tiempo se imponen en los
  componentes de runtime; no se amplían para el nuevo scanner sin contrato y
  pruebas de recursos.
- El transporte actual limita la redirección superior al hostname exacto o su
  alias `www`; no satisface todavía la decisión de T06 de seguir un destino
  externo. Cuando se habilite esa captura, cada salto tendrá que volver a
  validar esquema, puerto, DNS y dirección, y nunca heredará cookies,
  autorización ni headers de credenciales del origen. No se publica el nuevo
  motor antes de pasar esa validación.

## Trazas, fallos y datos

- El diagnóstico registra etapa y código allowlisted, sin URL sensible, cuerpo,
  cookie, secreto ni texto arbitrario de excepción.
- El timeout/cancelación aborta sockets y procesos y espera el cleanup terminal.
  La ausencia de broker, IPC o salida válida es fallo explícito, no cobertura
  cero ni resultado de éxito por defecto.
- Los buffers brutos no se escriben en disco ni logs y no se guardan en filas
  de informe o salida pública. El piloto aplica el presupuesto y limpieza
  efímeros de T08-F; la custodia persistente de originales se aplaza.
- Un error de política de destino no reintenta por otro DNS, protocolo,
  dirección IP o puerto.

## Criterios de aceptación para la implementación de T04

- Revisión adversarial y pruebas de denegación para loopback, RFC1918, link
  local, multicast, reservado, IP literal, DNS mixto, DNS rebind, userinfo,
  puertos alternativos y esquemas fuera de HTTP/S.
- Pruebas que demuestran destino conectado igual al IP fijado, denegación de
  redirects fuera del alcance que existe hoy y ausencia de redirección
  silenciosa hacia otro host. La reautorización de una cadena externa es gate
  obligatorio de T06.
- Pruebas de límites y abortos que comprueban cierre de sockets, procesos,
  contenedores, red y volumen aunque una etapa falle.
- Tests unitarios, de IPC y de runtime aislado terminan correctamente; el
  recorrido PostgreSQL posterior a la ejecución sigue rechazando respuestas
  inválidas y conserva lease/diagnóstico.
- La verificación local de sandbox confirma executor sin red, broker/proxy con
  egress controlado, mount/socket con permisos esperados y cleanup terminal.
- No se modifican dependencias, contratos privados, permisos de producción,
  `compose.production.yaml`, retención ni reglas de certificación en este corte.

## Decisiones diferidas

La observación de tráfico de aplicación, contenido sintético, WebSockets,
`sendBeacon` e interacción de consentimiento se valida con T06–T07. La
atribución de destino y fuentes se valida en T09. Las herramientas de Luna se
validan en T10. Ninguno de estos pasos permite ampliar la salida de red libre
del agente ni persistir secretos.

## Resultado de T04

T04 queda aceptada como verificación del runtime reutilizable, sin cambios de
código de producto. Pasaron la suite Worker (T02), sus pruebas de políticas,
IPC y coordinator, y `scripts/verify-executor-sandbox.sh`. El smoke real
confirmó executor sin red, broker fail-closed, mount/socket con propietario y
modo esperados, límites del contenedor y cleanup completo. El build local de
los paquetes y la Quality Gate local de Sonar también pasaron.

Límite observado: el smoke no resolvió `example.org` por `EAI_AGAIN`, así que no
demostró una conexión pública satisfactoria. T05/T06 deben usar fixtures
deterministas para verificar controles y redirects externos; el DNS bloqueado
por sí solo no se cuenta como éxito de captura. El redirect actual conserva el
límite exacto-host/alias `www` hasta que T06 implemente y valide la política
externa. No se modificó configuración de producción, contrato privado ni
dependencias.
