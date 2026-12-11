# Observación DNS del proxy de captura pública v1

## Alcance

Este incremento conecta únicamente las resoluciones DNS que hace el proxy
aislado de captura con `PublicAuditCaptureDeterministicFactsV1`. La resolución
registrada debe ser la misma cuyo resultado privado autoriza y fija cada
conexión. No se hace una consulta adicional, no se cambia el conjunto de
destinos o puertos permitido y no se reutiliza el observer de auditoría
privada. La especificación general y la forma final de los facts están en
[`public-audit-proxy-dns-tls-facts-v1.md`](public-audit-proxy-dns-tls-facts-v1.md)
y [`public-audit-capture-deterministic-observations-v1.md`](public-audit-capture-deterministic-observations-v1.md);
este incremento separa la adquisición DNS real del trabajo TLS posterior.

El cambio incluye el proxy público de captura, su canal privado de contexto y
extracción de hechos, el coordinador/adaptador de sesión que conserva esos
hechos por rama, el ensamblado/validador DNS y pruebas Docker/LAB. No modifica
TLS, HTTP, cabeceras, score, rúbrica, persistencia, API pública ni rutas de
auditoría privada. No añade dependencias.

## Asociación exacta con captura

Cada intento de resolución se toma al comenzar la operación y queda asociado
al contexto inmutable que el proxy recibió antes de que el coordinador
Chromium iniciara el checkpoint:

```ts
type PublicAuditProxyCaptureContextV1 = {
  contractVersion: 1;
  analysisId: string;
  requestId: string;
  branch: "reject" | "accept_withdraw";
  phase: "before_consent" | "rejected" | "accepted" | "after_withdrawal";
  checkpoint: "initial" | "after_action" | "after_reload";
  contextSequence: number; // estrictamente creciente dentro de la sesión/branch
};
```

El coordinador publica contexto antes de cada checkpoint admitido:

- `before_consent/initial`: una vez por rama.
- `rejected/after_action`: rama `reject`.
- `accepted/after_action` y `accepted/after_reload`: rama `accept_withdraw`.
- `after_withdrawal/after_action` y `after_withdrawal/after_reload`: rama
  `accept_withdraw`.

La secuencia y el contexto se validan contra la máquina de estados de captura.
Una resolución copia el contexto vigente al iniciar la consulta; una respuesta
DNS que termine después de un cambio de fase conserva el contexto inicial. No
se etiqueta por hora de respuesta, proximidad a una navegación, orden de
eventos CDP ni hostname compartido. Dos resoluciones del mismo host en
checkpoints distintos producen facts distintos. Reutilizar una conexión no
produce una nueva resolución: el hecho permanece asociado al intento que la
autorizó.

La actualización del contexto y la extracción de facts usan un canal privado
coordinador-proxy del job. El worker invoca `docker exec -i` con el binario,
subcomando y ruta fijos en el contenedor exacto del proxy, sin shell y sin
interpolar datos del job en el comando; envía un único objeto JSON estricto por
stdin y recibe un único objeto por stdout. El entrypoint del canal conecta con
el servidor de control en `127.0.0.1` dentro del contenedor. Chromium comparte
únicamente el puerto de forward proxy y no puede invocar control ni Docker
API. El daemon verifica que el container ID resuelto por el coordinador tenga
los labels exactos de `analysisId`, `runId` y rol `public-audit-capture-proxy`
antes del exec; el propio JSON liga `analysisId`, `runId` y `requestId`.

```ts
type PublicAuditProxyControlRequestV1 =
  | { protocolVersion: 1; kind: "set_context"; analysisId: string; runId: string;
      requestId: string; branch: "reject" | "accept_withdraw";
      phase: "before_consent" | "rejected" | "accepted" | "after_withdrawal";
      checkpoint: "initial" | "after_action" | "after_reload"; contextSequence: number }
  | { protocolVersion: 1; kind: "read_dns_facts"; analysisId: string;
      runId: string; requestId: string };

type PublicAuditProxyDnsReadResponseV1 = {
  protocolVersion: 1;
  kind: "dns_facts";
  analysisId: string;
  runId: string;
  requestId: string;
  branch: "reject" | "accept_withdraw";
  status: "complete" | "incomplete";
  causeCode: "dns_metadata_unavailable" | "dns_observation_limit_exceeded" |
    "dns_resolution_blocked" | null;
  attemptsConsumed: number; // 0–300; counts started resolver attempts, including failures and >32 answers
  observations: PublicAuditProxyDnsObservationV1[];
};

type PublicAuditProxyDnsObservationV1 = {
  localSequence: number; // monotonic only within this proxy session
  contextSequence: number; // the immutable context copied at lookup start
  phase: "before_consent" | "rejected" | "accepted" | "after_withdrawal";
  checkpoint: "initial" | "after_action" | "after_reload";
  hostname: string;
  status: "resolved" | "resolution_failed";
  aRecordCount: number | null;
  aaaaRecordCount: number | null;
  addressClass: "all_public" | "contains_non_public" | "unknown";
  authorization: "authorized" | "blocked" | "unknown";
};
```

Cada request y respuesta JSON tiene máximo 4 KiB y 1 MiB respectivamente,
termina en LF y no puede traer bytes extra. La respuesta `set_context` solo
confirma estado categórico/sequence; `read_dns_facts` devuelve la respuesta
terminal acotada mostrada arriba, no identidad de socket o información del
contenedor. Los hechos permanecen en RAM; stdout del exec transporta solo facts
saneados durante la extracción. Se preservan los logs y estadísticas agregadas
acotadas ya existentes del proxy, sin incluir facts DNS, respuestas DNS raw,
IPs, CNAMEs ni errores arbitrarios. stderr/logs contienen como máximo códigos
cerrados de error, nunca evidencia DNS raw. No se
envían tokens ni comandos de control al sitio, a peticiones HTTP/CONNECT, a
headers de navegador, a Luna ni al informe. Si no puede demostrarse el origen
del contexto, su secuencia es inesperada o falta un contexto al resolver, el
proxy falla cerradamente para esa conexión y marca la fuente incompleta; no
asigna un contexto por defecto.

## Fact allowlisted

La observación se habilita mediante una opción explícita del proxy usada solo
por la sesión de captura pública. La opción queda desactivada por defecto y no
se activa por variable global, imagen compartida o despliegue. Si se omite, el
proxy conserva exactamente su comportamiento previo: no registra ni exporta
facts DNS y sus consumidores compartidos mantienen el mismo contrato, logging,
estadísticas y política. Al habilitarla en la sesión pública, se preservan los
logs y las estadísticas agregadas acotadas existentes, pero nunca contienen
facts DNS, answers, direcciones IP u otros datos DNS crudos.

El proxy conserva en RAM como máximo una observación proyectable por intento,
con `localSequence` por sesión. Solo al ensamblar ambas ramas se convierte en
`PublicAuditCaptureDnsFactV1`, con los campos del contrato publicado:

```ts
type PublicAuditCaptureDnsFactV1 = {
  branch: "reject" | "accept_withdraw";
  sequence: number; // único y creciente, asignado por el agregador del análisis
  checkpoint: "initial" | "after_action" | "after_reload";
  hostname: string; // canónico; solo si coincide con el destino solicitado
  status: "resolved" | "resolution_failed";
  aRecordCount: number | null; // 0–32, suma A+AAAA <=32; null en fallo DNS
  aaaaRecordCount: number | null; // 0–32, suma A+AAAA <=32; null en fallo DNS
  addressClass: "all_public" | "contains_non_public" | "unknown";
  authorization: "authorized" | "blocked" | "unknown";
};
```

El proxy no usa `PublicAuditCaptureDnsFactV1` internamente: acumula
`PublicAuditProxyDnsObservationV1` con `localSequence` por sesión/rama y copia
`contextSequence`, `phase` y `checkpoint` vigentes al iniciar la resolución.
Al extraer y agregar ambas ramas, el ensamblador asigna `DnsFactV1.sequence`
global, contiguo y determinista 1–N ordenando por rama y `localSequence`; no
deduplica intentos. El fact final se agrega a la fase acreditada directamente
por el par `phase`/`checkpoint` capturado, validando que ese par coincide con
la máquina de estados de la rama. El tipo publicado no repite `phase`, porque
la fase contenedora ya la identifica; `PublicAuditProxyDnsObservationV1` sí la
incluye para conservar esa asociación sin ambigüedad. No contiene `analysisId`.
La extracción final de la rama y el
resultado capture-only vuelven a validar IDs, hostname, rama, fase, checkpoint,
secuencia, cardinalidad y claves exactas.

El `localSequence` y `contextSequence` reinician en cada sesión/branch. Cada
observación conserva exactamente el `contextSequence`, fase y checkpoint
copiados al inicio de su lookup; el validador rechaza un par no existente en
la máquina de estados de esa branch, aunque una respuesta termine después de
un cambio de contexto. El
coordinador mantiene un presupuesto DNS compartido de 400 resoluciones por
análisis: cada proxy/sesión admite como máximo 300 intentos y, antes de abrir la
segunda rama, el coordinador le pasa
`min(300, 400 - attemptsConsumedPrimeraRama)`. La respuesta terminal
`attemptsConsumed` cuenta cada intento iniciado, incluso lookup fallido,
bloqueo de política, timeout y respuesta con más de 32 answers, aunque un
intento no haya producido una observación proyectable. No se cuenta una
resolución que el presupuesto ya impidió iniciar. Una rama que termine antes
no regala cuota por encima de 400. Agotar el límite impide iniciar otra
resolución y deja incompleta la cobertura restante.

`resolved` indica que la consulta produjo un conjunto de respuestas válido,
no que todos los destinos sean seguros. `authorized` solo se afirma después
de que la política existente autorice la conexión y únicamente para la misma
resolución fijada al socket. `blocked` requiere una decisión de política
observada para ese intento. Un error del resolver genera `resolution_failed`,
recuentos `null`, clase `unknown` y autorización `unknown`; no prueba que el
dominio carezca de DNS. Un rechazo sin respuestas puede producir
`resolution_failed` solo si el proxy puede demostrar esa etapa; si solo conoce
que el flujo fue denegado, registra estado `incomplete` con la causa
`dns_resolution_blocked`, sin fabricar una respuesta.

`addressClass` describe el conjunto completo de answers de esa resolución:
`all_public` solo si todas las answers A y AAAA se clasificaron públicas;
`contains_non_public` si se demostró al menos un answer no público; `unknown`
si hubo familia o answer que la política no pudo clasificar. La política de
egress actual solo clasifica IPv4 para conectar y no usa AAAA; hasta definir y
probar un clasificador IPv6 independiente, cualquier answer AAAA hace que la
clase sea `unknown`, salvo que otra answer ya demuestre
`contains_non_public`. Esta adquisición no cambia la decisión actual de egress
ni la autorización por destino. No afirma `all_public` usando solo la
dirección elegida para conectar, ni oculta una answer no evaluada. Si la
consulta devuelve más de 32 answers A+AAAA, no limita ni proyecta un recuento
truncado: omite la observación DNS de ese intento y marca la fuente incompleta
con `dns_observation_limit_exceeded`. Este límite de evidencia no cambia la
decisión ni la conexión permitida por la política existente; el proxy conserva
el mismo comportamiento de autorización/conexión, salvo cuando se haya agotado
el presupuesto global de intentos, que bloquea cualquier resolución nueva.

La política compartida IPv4 actual arroja excepción cuando la respuesta contiene
una IPv4 no pública, con lo que perdería los datos mínimos para un fact de
bloqueo. La ruta opt-in de captura pública debe envolver el mismo resultado de
resolver y la misma política en un resultado interno discriminado —
`authorized`, `blocked` o `resolution_failed`— que conserve únicamente
metadatos ya saneados para el fact. La variante `authorized` retiene la
dirección seleccionada solo dentro del proxy hasta `connect`; `blocked` retiene
recuentos y clasificación, nunca las direcciones; `resolution_failed` tiene
recuentos `null`. El adapter debe reconocer el rechazo de política por su
resultado/código interno, no adivinando a partir de texto de excepción. No
convierte el rechazo en autorización, no cambia el destino/familia/puerto
permitidos ni la forma de bloqueo existente. No modifica la función compartida
ni su comportamiento por defecto; regresión específica prueba el camino
preexistente sin el opt-in.

IPs, respuestas DNS crudas, prefijos, CNAMEs, TTL, servidor resolutor, socket
address, excepciones, payloads y logs del sitio no forman parte del fact. Las
IPs pueden existir transitoriamente en memoria privada del proxy para clasificar
y conectar; se descartan al proyectar. Ningún raw IP puede cruzar el canal de
sesión, aparecer en logs/diagnósticos, llegar a Luna o persistirse en informe.
El informe puede exponer hostname, recuentos, clasificación, resultado de
autorización y cobertura conforme a la evidencia allowlisted existente.

## Límites, fallos y seguridad

### Servidor loopback de control

El proceso proxy público expone un servidor TCP de control solo en
`127.0.0.1:<puerto fijo de producción>` dentro de su contenedor. No escucha en
`0.0.0.0`, IPv6, socket Unix ni interfaces de red del host. El puerto puede
inyectarse únicamente como seam de pruebas; el arranque de producción siempre
usa el puerto constante documentado en el módulo.

Cada conexión lleva exactamente una request JSON UTF-8 terminada en LF. El
cliente hace half-close de escritura tras esa línea; el servidor espera EOF,
rechaza bytes vacíos, más de una línea, datos extra, JSON/UTF-8 malformado y
requests mayores de 4 KiB, y responde como máximo 1 MiB seguido de LF antes de
cerrar. Mantiene un único estado serializado en memoria: parsea y confirma
`set_context` antes de avanzar; no deja que conexiones concurrentes reordenen
transiciones ni permitan dos `read_dns_facts`. La callback `readFacts` se
invoca como máximo una vez y solo después de una transición válida; el
servidor valida su respuesta con el parser puro antes de escribirla. Si una
callback, validación, límite o escritura falla, cierra la conexión con un
fallo genérico, sin logs, stderr ni stdout.

La respuesta `context_set` se construye a partir del request validado y se
valida también con el parser puro. El módulo ofrece callbacks `setContext` y
`readFacts`; esta tarea no conecta el servidor con el proxy, Docker, Chromium,
egress ni otros procesos. No se añade dependencia.

La aceptación de esta unidad cubre secuencias legales de ambas ramas,
callback/contexto y orden de respuesta, tamaño de request y response,
half-close, JSON y UTF-8 inválidos, múltiples líneas, bytes extra,
concurrencia, replay de facts, una sola lectura de facts y el bind exclusivo
`127.0.0.1` usando el puerto fijo de producción y un puerto efímero solo en
pruebas.

- Máximo 400 intentos DNS por análisis, incluido el rechazo; máximo 300 por
  sesión/rama, con el remanente compartido trasladado explícitamente a la
  sesión siguiente; máximo 32 answers A+AAAA por observación DNS. Los facts
  respetan la cuota efímera compartida de 16 MiB y el terminal reservado ya
  aprobado. El exceso de answers deja incompleta la fuente DNS sin truncar
  facts ni alterar la decisión de egress; agotar la cuota global sí impide
  iniciar nuevas resoluciones.
- La secuencia de intento se asigna al entrar en el resolver. Facts terminales
  se ordenan de forma reproducible por rama contractual y secuencia; no se
  deduplican por hostname, pues borrar intentos impediría distinguir ramas,
  checkpoints y políticas.
- Cada destino vuelve a pasar por la autorización SSRF existente por conexión
  y redirección. Rechaza hosts malformados, literales IP y rangos no públicos
  de acuerdo con esa política. Ningún fact permite reutilizar un destino o
  una IP como nueva autorización, conectar fuera del proxy o inferir identidad
  de empresa/servicio a partir de una dirección.
- El canal de control lo invoca el worker mediante `docker exec -i` con
  ejecutable, subcomando y ruta fijos; los argumentos Docker se pasan como
  array, nunca por shell ni con interpolación de valores del job. Usa stdin y
  stdout JSON con límites de 4 KiB y 1 MiB. El daemon valida que el nombre/ID
  del contenedor pertenezca exactamente al `runId`/`analysisId` activos y al
  proxy fijado por el coordinador. El proceso de control escucha en loopback,
  preserva los logs/estadísticas agregadas existentes y no habilita puertos ni una ruta desde
  Chromium. Acepta solo la identidad del job activa, request UUID,
  ramas/checkpoints autorizados y secuencia monotónica; rechaza replay, cambio
  de análisis, contexto futuro, checkpoint repetido/omitido y claves extra.
- El coordinador cierra y espera el cleanup de Chromium primero; después extrae
  una vez los facts por el canal privado mientras el proxy sigue vivo y, tras
  validar el resultado, detiene el proxy y libera la red/job. No se extrae
  antes del cierre del navegador ni después de parar el proxy. Si extracción,
  validación o cleanup falla, no se acepta un resultado publicable. La salida
  stdout contiene solo facts allowlisted; no raw IP ni errores arbitrarios.
- El lookup queda acotado por el timeout de conexión existente de 5 s y por el
  deadline global del análisis. Como `dns.lookup` no ofrece cancelación para
  esa operación, al vencer el timeout el proxy descarta su promesa, deniega la
  request y marca la fuente incompleta; mantiene vivo el canal loopback para
  extraer facts tras cleanup del navegador. La cancelación/deadline global
  termina el contenedor mediante la secuencia de cleanup. Aunque el resolver no
  pueda cancelarse, su resultado tardío nunca se utiliza para conectar ni para
  añadir o mutar un fact después del timeout/cierre. Timeout, cancelación,
  pérdida de lease, cierre
  prematuro, callback de observación perdido o error de protocolo da
  `dns_metadata_unavailable` o la causa terminal de captura correspondiente y
  marca fuente/checkpoints como `incomplete`. Una observación malformada o con asociación contradictoria
  falla el análisis con `observer_result_invalid`; no se convierte en unknown
  silencioso ni en éxito.
- Una respuesta DNS completa pero bloqueada queda registrada como resultado
  del control y no como conexión exitosa. Un fact que no se asocie a un destino
  observado por la navegación se rechaza; una navegación que requiera DNS y no
  tenga fact asociado deja ese destino como no resuelto/incompleto. No se
  rellena evidencia por coincidencia temporal o por un fact de otra rama.

## Aceptación TDD

1. Tests unitarios del proxy prueban el callback/collector sobre una única
   llamada real al resolver: el mismo conjunto de answers determina decisión y
   conexión fijada; no existe una segunda lookup. Cubren A, AAAA, respuestas
   mixtas, clasificación completa/parcial, resultado interno discriminado de
   política autorizada/bloqueada sin alterar la autorización previa, lookup
   fallido, timeout de 5 s, deadline global, cancelación, answer límite y
   fallo de conector; un resolver que resuelva tras el timeout no conecta.
   Cubren por separado el proxy sin el opt-in para probar comportamiento
   compartido idéntico al previo.
2. Tests del canal privado prueban contextos válidos y la matriz completa de
   rama/fase/checkpoint, secuencia creciente, contexto tomado al iniciar el
   intento aunque la respuesta concluya tras avanzar la fase, concurrencia de
   resoluciones, y rechazo de replay, request cruzado, transición ilegal,
   frame sobredimensionado, extracción antes de cleanup de Chromium, extracción
   después de detener proxy, containerId/labels de otro run, y conexión desde
   Chromium. Prueban executable y subcomando constantes, JSON acotado por
   stdin/stdout, ausencia de shell/interpolación y salida sin datos en Docker
   logs.
3. Tests del presupuesto demuestran un máximo de 300 intentos por proxy/sesión
   y 400 por análisis; tras 300 en la primera rama, la segunda admite solo 100;
   con 120 en la primera, puede admitir como máximo 280 en la segunda. Confirman
   que `attemptsConsumed` incluye lookups fallidos y answers >32, incluso si
   esos intentos no producen observación proyectable; confirma que el límite
   no se pasa a la segunda rama como si hubiera más cuota disponible. La
   secuencia `localSequence` reinicia por proxy/rama; el agregador asigna una
   `DnsFactV1.sequence` global y estable solo a observaciones válidas, sin
   exceder 400 ni reutilizar facts de otra rama.
4. Una respuesta con más de 32 answers A+AAAA se observa como fuente
   incompleta, sin contar respuestas truncadas ni producir un fact; las pruebas
   demuestran que la autorización y conexión siguen el comportamiento egress
   previo, salvo si el presupuesto global ya impide iniciar el lookup.
5. Tests del adaptador prueban correspondencia exacta con eventos HTTP/CDP por
   host, rama, fase, `contextSequence` y checkpoint, incluida redirección y
   subrecurso; hostname repetido en otra fase; resolución tardía que conserva
   su contexto inicial; destino sin DNS observable; DNS sin evento de
   navegación; límite 400; fallo de fuente; y no propagación de IP, CNAME, TTL,
   error arbitrario o campos extra.
6. El ensamblado acepta solo hechos coherentes con el contrato existente,
   conserva los hechos DNS observados antes de cobertura parcial y marca cada
   destino/checkpoint ausente con su causa. No eleva `captureComplete` cuando
   falte una fase/checkpoint o haya límite/cleanup fallido. Los tests del
   proyector prueban orden determinista, agregación por rama y hostname, y que
   `resolution_failed` no se redacta como DNS inexistente.
7. Una prueba unitaria de privacidad usa direcciones canario IPv4/IPv6 y
   comprueba su ausencia en facts serializados, frame de sesión, diagnósticos,
   informes y prompt/entrada de Luna. La allowlist del validador rechaza
   explícitamente cualquier clave `address`, `ip`, `answers`, `cname`, `ttl`,
   `resolver` o `errorMessage`.
8. La integración Docker/LAB usa el proxy público aislado, DNS sintético local,
   Chromium real sin egress alternativo y el fixture HTTPS ya aprobado. Una
   navegación carga dominio inicial, destino de redirect y subrecurso; un
   fixture de respuestas mixtas/privadas acredita bloqueo. El test comprueba
   que cada socket permitido usa una answer de su fact, y el fact conserva
   rama/checkpoint de la resolución real, incluidos cambio de contexto y
   requests pendientes. No depende de Internet ni trata un fallo DNS público
   como resultado positivo.
9. El recorrido LAB recorre captura de ambas ramas, cleanup de Chromium,
   extracción DNS con el proxy aún activo, cierre del proxy, ensamblado de
   hechos y proyección DNS. Inspecciona todos los frames y salidas para excluir
   IP cruda, simula límite, cancelación y cleanup fallido, verifica estado
   terminal seguro, y confirma que no se activa persistencia ni API en este
   incremento.
10. La regresión privada ejecuta tests de los consumidores previos de
   `privacy-egress-proxy`, `privacy-egress-policy`, observer/egress privados y
   la suite worker relevante, confirmando que el proxy sin el opt-in mantiene
   protocolo, auth, logs, stats, datos, rutas, resolución y política previos.
11. Typecheck, lint, build, contratos, integración y LAB pasan localmente antes
   de CI. No se incorporan dependencias. Al completar la implementación se
   documentan operación y límites en `doc/` y se elimina de `wanna-bes.md` lo
   que haya quedado implementado.

## Fuera de alcance

No se prueba DNS público o geolocalización; no se guarda tráfico bruto; no se
determina empresa, servicio, jurisdicción, reputación o relación corporativa;
no se capturan handshakes TLS aquí; no se alteran reglas de score,
certificación, scans programados, hosting, despliegue o informe histórico.
