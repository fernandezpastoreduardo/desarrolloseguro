# Protocolo del ejecutor de captura pública v1

## Alcance del incremento T08-G

Definir un proceso de captura pública independiente antes de escribir su parser
o ejecutor. El proceso no se conecta aún al coordinador Docker, API, worker,
consentimiento, Luna, persistencia ni presentación. No importa ni modifica
`privacy-browser-observer.ts`, `privacy-browser-executor-entrypoint.ts` ni el
IPC del runtime actual. La auditoría privada y su proceso one-shot permanecen
fuera de este protocolo.

El proceso solo recoge una captura de navegador pública y devuelve una
proyección saneada. La evaluación determinista, la composición del sobre
`public-audit-run-v1` y sus etapas Luna/persistencia pertenecen a los
incrementos posteriores.

## Invocación

- Entrada: una sola línea JSON por `stdin`, máximo 4 KiB, con exactamente
  `protocolVersion: 1`, `requestId` UUID, `hostname` normalizado y `targetUrl`
  canónica HTTP(S), sin credenciales y con el hostname inicial exacto. Se
  rechazan claves desconocidas, cabeceras, proxy, cookies, payloads y
  configuración ejecutable. La admisión de query/fragmento conserva la regla
  del parser público vigente; esta especificación no amplía esa política.
- El ejecutor no hereda secretos ni usa variables de entorno para ampliar
  destino, puertos, egress o límites. La asignación de proxy/egress pertenece
  al runtime aislado futuro y se valida allí, no por el mensaje de entrada.
- La captura navega inicialmente al `targetUrl` recibido, sin reconstruirlo
  desde el hostname. Los siguientes saltos se autorizan mediante el contrato de
  redirect y su broker; el proceso no resuelve ni abre destinos por cuenta
  propia.
- Una invocación termina al producir una respuesta terminal o fallar. No acepta
  mensajes adicionales en `stdin` ni trabajos encadenados.

## Respuesta y datos

- `stdout` contiene exactamente una línea JSON acotada con las claves
  `protocolVersion`, `requestId`, `hostname`, `captureStatus`, `causeCode` y
  `run`. El envelope exige `protocolVersion: 1`; `requestId` es el UUID de la
  solicitud; `hostname` debe coincidir con ella; `captureStatus` es
  `complete|incomplete|failed`; `causeCode` es `null` solo en `complete` y, de
  otro modo, un código allowlisted; `run` valida con
  `parsePublicAuditRunV1()` y queda asociado al mismo UUID/dominio.
- Códigos de causa v1: `capture_budget_exceeded`, `capture_cancelled`,
  `capture_timeout`, `capture_navigation_failed`, `capture_protocol_failed`,
  `capture_observation_incomplete` y `capture_cleanup_failed`. Los códigos
  `capture_budget_exceeded`,
  `capture_cancelled`, `capture_timeout` y `capture_observation_incomplete`
  producen `captureStatus: incomplete`; `capture_navigation_failed`,
  `capture_protocol_failed` y `capture_cleanup_failed` producen
  `captureStatus: failed`.
- Como el ejecutor solo produce las etapas de captura, consentimiento y
  observación determinista, `run.status` nunca puede ser `complete`,
  `run.lunaModelVersion` debe ser `null` y el ejecutor no puede declarar
  completas las etapas Luna ni persistencia. `captureStatus: complete` exige
  que `run` tenga la etapa `capture` completa y `causeCode: null`.
  `captureStatus: incomplete` exige `run.status: incomplete` y una etapa de
  captura incompleta/skipped o una observación esencial incompleta.
  `captureStatus: failed` exige `run.status: failed` y una etapa fallida.
  El coordinador posterior compone
  el informe final sin degradar fallos/incompletitud de captura.
- La respuesta tiene máximo 1 MiB UTF-8. No contiene rutas/query, cuerpos,
  valores de cookies/storage, credenciales, stack traces, excepciones
  arbitrarias ni datos de formularios. `stderr` queda vacío para datos de
  entrada o navegación; diagnósticos de operación solo pueden ser códigos
  allowlisted sin URL ni excepción libre.
- `stderr` queda vacío para datos de entrada o navegación; diagnósticos de
  operación solo pueden ser códigos allowlisted sin URL ni excepción libre.
- La salida no es un informe final, no calcula nota y no se persiste ni publica
  directamente. El consumidor debe validarla y completar las etapas posteriores
  antes de emitir un informe.
- Respuesta inválida, demasiado grande, con canary sensible o incompatible se
  trata como fallo de captura. Nunca se transforma en cobertura completa,
  observación favorable o nota por defecto.
- No se permite guardar cuerpos originales en disco, logs o IPC. La memoria
  efímera total de payload por análisis es 16 MiB entre fases; excederla
  interrumpe la observación afectada con cobertura incompleta y causa estable.

## Límites de seguridad y aislamiento

- El proceso no recibe socket Docker, store, lease, credenciales OpenAI, API,
  variables de la app ni información del auditor privado.
- El ejecutor browser público corre en la red Docker `internal` efímera y
  exclusiva del análisis. No tiene egress directo; su único camino de salida es
  el proxy del mismo análisis, que además está conectado a la red de egress
  controlada. El endpoint de proxy es configuración fija del runtime, nunca
  viene en el request ni en salida de Luna.
- En la etapa de runtime se exigirá root filesystem read-only, usuario
  no privilegiado y única conexión `--network <internal-per-run>` para el
  ejecutor público, temporales en `tmpfs`,
  límite swap igual a memoria, `--log-driver none`, sin volúmenes persistentes
  y eliminación verificable del contenedor/contexto al finalizar.
- El protocolo no lleva payload bruto dentro de `stdout`, `stderr`, IPC,
  respuesta de Luna, base de datos o informe. El capturador entrega bytes
  directamente a inspectores locales que solo emiten campos de proyección
  allowlisted.

## Aceptación TDD antes de cablear runtime

1. El parser acepta un request mínimo válido y rechaza claves desconocidas,
   UUID/hostname inválidos, URL ausente/malformada/con hostname discordante,
   credenciales, secretos, exceso de longitud y JSON malformado con un código
   estable. La integración usa un `targetUrl` de ruta no raíz y prueba que el
   navegador abre esa ruta antes de seguir la redirección del fixture.
2. El parser de respuesta rechaza versión, requestId/hostname no coincidente,
   estado/código inválidos, campos no permitidos, tamaño excesivo y campos que
   contengan proyección sensible fuera del esquema.
3. La serialización conserva solo los campos de contrato y queda debajo del
   límite de stdout; los canaries de URL, cookie, formulario y cuerpo no llegan
   a `stdout`, `stderr` ni a la proyección.
4. Pruebas de importación/contrato prueban que el ejecutor nuevo no importa los
   módulos de observación/protocolo de auditoría privada/legacy. No se toca el
   runtime compartido en este incremento.
5. El build/typecheck/lint del paquete worker y su suite existente pasan. La
   prueba Chromium local, contrato integrado y LAB se añaden al productor de
   captura en su incremento de implementación antes de conectarlo al runtime.

## Secuencia y límites

Primero se implementará y probará el parser/serializador del protocolo sin
ejecución de navegador. Después se añadirá un productor independiente que use
Chromium/CDP y el capturador de respuestas. Un incremento distinto definirá y
probará sus opciones Docker y cleanup; solo tras esos gates se diseñará el
contrato de coordinación/broker que lo conecte a jobs públicos. El camino
compartido actual no se usa como fallback ni se modifica para acelerar el
piloto.

El subincremento de navegación T08-G.1 está definido en
[`public-audit-browser-navigation-producer-v1.md`](public-audit-browser-navigation-producer-v1.md):
opera sobre página y sesión CDP ya aisladas, no crea runtime ni implementa el
entrypoint. Su aceptación no sustituye el protocolo de proceso, la composición
de `PublicAuditRunV1` ni la integración de consentimiento. La topología de red
queda fijada por la decisión aprobada en
[`public-audit-capture-container-v1.md`](public-audit-capture-container-v1.md):
T08-H construye los argumentos del contenedor y T08-I implementará la creación,
conexión exclusiva al proxy y cleanup comprobable, separado del runtime de
auditoría privada/legacy.
