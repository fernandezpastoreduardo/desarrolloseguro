# Facts DNS/TLS desde el egress de captura v1

## Alcance

Este complemento define cómo alimentar `PublicAuditCaptureDeterministicFactsV1`
con DNS y TLS observados durante la captura real. No cambia la forma allowlisted,
los controles, la rúbrica, el resultado público ni el transporte entre worker y
coordinador descritos en
[`public-audit-capture-deterministic-observations-v1.md`](public-audit-capture-deterministic-observations-v1.md).
El proyector continúa siendo puro. La adquisición y asociación se hacen en el
runtime de captura y sus adaptadores.

## DNS: la resolución que autoriza el socket

La fuente es la resolución ejecutada por el proxy restringido para autorizar y
fijar la conexión. La evidencia se produce desde el mismo conjunto de answers
que decide el destino de `connect`; no se hace una segunda consulta DNS para
rellenar facts. El resolver puede devolver internamente la dirección escogida
al código de conexión, pero esa dirección se descarta al construir el fact y
nunca sale del proxy.

Cada intento genera como máximo un `DnsFactV1` con los campos allowlisted ya
definidos: `branch`, `sequence`, `checkpoint`, `hostname`, `status`, recuentos
A/AAAA, `addressClass` y `authorization`. El fact se etiqueta con la rama y el
checkpoint activos cuando el coordinador autorizó ese intento; no se atribuye
por proximidad temporal posterior. `resolved` solo significa que se observó un
conjunto de respuestas y terminó la decisión de política. `authorization` es
`authorized` únicamente cuando esa misma decisión permitió abrir el socket;
un intento rechazado queda `blocked`. Un fallo del resolver usa
`resolution_failed`, recuentos `null`, clase `unknown` y nunca autorización
positiva.

`addressClass` describe el conjunto completo de answers evaluado por la
política: `all_public` si todos son públicos, `contains_non_public` si se
observó al menos uno no público y `unknown` si la fuente no pudo clasificarlo
por completo. No se publica ninguna IP ni prefijo. Si la implementación de
egress solo puede clasificar la familia que conecta, no puede afirmar
`all_public` para el conjunto DNS completo: usa `unknown` hasta que evalúe
todas las respuestas o la política defina explícitamente el alcance de la
clasificación.

No se emite un fact si no se puede conservar la relación entre el intento,
`branch`/`checkpoint` y la decisión de egress. La fuente DNS queda incompleta
con `dns_metadata_unavailable`; un rechazo de política queda incompleto con
`dns_resolution_blocked`. Ninguno de estos estados equivale a DNS inexistente.
Una resolución no se copia entre fases, checkpoints ni ramas, aunque el hostname
se repita.

## TLS: el handshake real de Chromium dentro del túnel

El proxy CONNECT actual es un túnel TCP opaco: por sí solo no observa protocolo,
certificado ni coincidencia de hostname TLS. No se afirmará que el proxy haya
validado TLS ni que un CONNECT TCP exitoso pruebe TLS correcto. Para esta
captura, la fuente TLS admisible es el handshake que Chromium ya realiza sobre
ese túnel, siempre que Chromium conserve activa su validación normal de
certificado y hostname.

La captura lee solo los metadatos de seguridad y el identificador de conexión
que CDP asocia a respuestas recibidas por Chromium. No abre un segundo socket,
no ejecuta una sonda TLS paralela, no instala una CA de destino y no usa
`--ignore-certificate-errors`, `ignoreHTTPSErrors` ni otro bypass. Para una
respuesta HTTPS recibida tras un handshake normal, el resultado exitoso permite
registrar certificado válido y hostname coincidente; se conserva únicamente el
protocolo TLS allowlisted. Si CDP o el browser no permiten demostrar un campo,
queda `unknown`. Un error categórico de certificado puede acreditar
`certificate=invalid`; `hostnameMatch=mismatch` solo se usa si el código
observado identifica inequívocamente una discrepancia de hostname. No se
deducen campos a partir del status HTTP, la IP ni el nombre de una empresa.

El `connectionSequence` es efímero, numérico y asignado determinísticamente por
el adaptador desde la identidad opaca de conexión de CDP. La relación se
mantiene por rama, para cubrir conexiones nuevas y reutilizadas; no se expone el
ID crudo de CDP. Un fact se asocia a la rama y al checkpoint del primer
handshake observado. Requests multiplexadas o reutilizadas conservan la misma
secuencia. Si una conexión sirve varios hostnames, cada hostname requiere su
propia validación observada por Chromium. Si la relación CDP no es unívoca, se
omite el fact afectado y TLS queda incompleto; no se correlaciona por IP,
ordinal de request ni mera coincidencia de hostname.

## Secuencia de integración

1. El coordinador establece el contexto inmutable de `analysisId`, rama,
   `requestId`, fase y checkpoint antes de abrir o reanudar la navegación.
2. El proxy registra una observación DNS en el punto de decisión, reutilizando
   el mismo resultado privado para el socket fijado.
3. CDP registra la respuesta y metadatos TLS del tráfico que Chromium completó
   por el proxy; los adaptadores los reducen a los facts existentes.
4. El adaptador valida ramas, checkpoints, secuencias y cardinalidades antes
   de combinar las dos ramas en orden `reject`, `accept_withdraw`.
5. Si faltan eventos esperados, atribución o metadatos mínimos, se conserva la
   causa categórica y la cobertura DNS/TLS incompleta. No se sintetizan facts ni
   se declara completa la observación determinista.

## Aceptación y pruebas TDD

- Unitarias del resolver/proxy prueban que cada intento consulta DNS una sola
  vez, que el socket usa un answer de esa misma consulta y que los facts solo
  incluyen recuentos/clase/decisión; un canario de IP no aparece en logs,
  frames ni facts.
- Unitarias cubren resolución permitida, answer no público, fallo DNS,
  clasificación parcial, mismo hostname en ambas ramas y en checkpoints
  distintos, secuencias estables, límite agotado y rama/checkpoint ausente.
- Unitarias CDP cubren handshake correcto, error de certificado, protocolo
  ausente, conexión reutilizada, conexión coalescida entre hostnames, identidad
  opaca repetida/ambigua y metadatos faltantes. Nunca deben convertirse en
  certificado válido por defecto.
- La integración local/LAB usa DNS y servidor HTTPS sintéticos, Chromium real y
  la ruta de proxy restringido. Para el caso positivo, confía el CA efímero en
  el almacén NSS del Chromium de prueba; mantiene la verificación TLS habilitada
  y no requiere Internet. Los casos inválidos usan certificados de prueba
  expirados o de hostname distinto y comprueban bloqueo/cobertura incompleta.
- La integración completa ejecuta ambas ramas secuenciales y demuestra que
  cada fact conserva rama/checkpoint, el egress conectó al answer de la
  resolución registrada, TLS corresponde al handshake de Chromium sobre la
  conexión capturada, no hay una segunda consulta TLS/DNS y el resultado pasa
  el validador/proyector existente.
- Los tests de regresión privados comprueban que no se cambia el observer
  privado, sus probes, autenticación, datos ni sus rutas.

Las pruebas unitarias y de fixtures son offline. La integración con Chromium,
CA local y proxy debe ejecutarse en LAB; no acredita DNS público ni conectividad
de producción. Si el entorno no puede demostrar la relación de conexión o la
validación normal de Chromium, esa parte permanece `unknown` y bloquea la
cobertura completa del control afectado.

## Riesgos y límites

- El túnel CONNECT no ve el handshake interior. La evidencia TLS depende de la
  visibilidad y semántica real de CDP; una prueba stub no basta para declarar
  que se ha capturado TLS.
- La resolución doble crea una condición TOCTOU y puede reportar respuestas
  distintas de las usadas para conectar. La única fuente válida es la misma
  ejecución del resolver que fijó el socket.
- La unión por IP, aunque sea temporal, puede confundir destinos compartidos y
  no identifica proveedor, servicio ni empresa. Las IP solo pueden permanecer
  transitoriamente en el proxy para conexión y clasificación de seguridad.
- Las pruebas existentes que desactivan la validación TLS son útiles para
  interacción de UI, pero no sirven como aceptación de evidencia TLS. Deben
  seguir separadas del caso LAB que demuestra validación normal.
