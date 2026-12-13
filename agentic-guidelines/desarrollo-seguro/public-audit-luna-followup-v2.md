# Seguimiento restringido de Luna V2

## Alcance

Define una sola rama textual de seguimiento para `public-audit-luna-advisory-v2`: lectura de fuente ya registrada o recheck determinista limitado a controles, fases, hostnames y refs observados. El dispatcher es distinto del flujo V1. La visión queda deshabilitada. Este incremento no conecta el dispatcher al processor, no acredita hallazgos, no modifica la rúbrica y no ejecuta red por sí mismo.

## Contexto de seguimiento

El cliente V2 recibe un contexto adicional opcional solo después de validar la solicitud inicial contra el manifiesto V2. El contexto tiene un discriminante y claves cerradas:

- `registered_source`: fuente con `sourceRef` y `version` idénticos a un registro del manifiesto, SHA-256 hexadecimal y hasta 32 KiB UTF-8 de texto no confiable. No admite URL, título, instrucciones ni destino de red.
- `recheck`: resultado terminal `rechecked` o `unavailable` correlacionado exactamente con el `request_recheck` inicial: mismo control, hostname, fase y refs. Medidas con nombres cerrados por control, contadores acotados, y causa técnica enumerada. No acepta IP, URL, path, query, header arbitraria ni nuevos destinos.

El wrapper de solicitud al proveedor es `{ outputFormat: "JSON", manifest, followup? }`. El follow-up se serializa como datos, separado de instrucciones estáticas; nunca se mezcla texto de fuente con instrucciones del sistema. Se conserva `store:false`, sin herramientas del proveedor ni chaining.

## Dispatcher

- Hace exactamente una llamada inicial. Sin solicitud devuelve la respuesta inicial.
- Para una solicitud de fuente o recheck, llama solo al broker correspondiente. Si el broker no produce un resultado seguro, devuelve su estado sin segunda llamada.
- Si produce una fuente o resultado de recheck válido, hace una segunda llamada con el follow-up verificado. Nunca ejecuta la solicitud terminal de esa segunda respuesta.
- No admite visión ni otra rama combinada. La cancelación intermedia detiene el flujo sin resultado exitoso.
- Broker, timeout y cuota global son responsabilidad de la composición. El dispatcher limita la cardinalidad de llamadas; no declara presupuesto global de bytes/gasto.

## Broker de fuente registrada

- Resuelve exclusivamente `sourceRef/version` de la solicitud contra las fuentes que ya están en el manifiesto y catálogo curado; no acepta URL ni host de Luna.
- Usa el lector HTTPS registrado ya existente, limitado por el catálogo y su política de egress; el adaptador elimina metadatos que no forman parte del follow-up y solo conserva ref, versión, hash y texto extraído no confiable.
- Si la lectura falla, se cancela o excede 32 KiB UTF-8, no hace la segunda inferencia. Errores y metadatos crudos no salen del broker.
- El broker V2 acepta solo el control enum, hostname y fase de la solicitud validada. DNS se limita a hosts observados. TLS/HTTP/cabeceras requieren un hecho DNS previo `resolved`, `all_public`, `authorized` para el mismo host; no basta con que aparezca en redirect/evidencia.
- El adaptador de sonda no recibe URL, path, método ni headers del modelo. El control determina el probe fijo, hostname y fase. Los sockets de sonda se ejecutan dentro del proxy efímero del análisis, que es el único container con egress. El Worker no abre conexiones de destino ni hay fallback de red directa. Se invoca mediante un comando fijo `docker exec` y el canal de control local del proxy; el nombre del container se deriva de UUID validados y la identidad analysis/run debe coincidir con los labels.
- Los probes fijados son: DS-DNS-01 consulta A/AAAA sin devolver direcciones; DS-TLS-01 hace handshake con verificación normal de certificado/hostname; DS-TLS-02 prueba solo versiones enumeradas; DS-HTTP-01 emite HEAD al origen HTTP y registra status/esquema/Location saneados sin seguir destinos; DS-HDR-01 hace HEAD HTTPS y proyecta solo cabeceras de seguridad booleanas. Sin cookies, Authorization, datos del sitio como instrucciones, path/query del modelo ni seguimiento de redirects. Redirect externo queda como `unavailable`/evidencia incompleta, sin visitar un host nuevo.
- Antes de lanzar `docker exec`, el broker reserva en el ledger global el máximo de **2 MiB** por recheck. Si no puede reservarlo, no inicia el comando ni genera egress. El proceso de sonda además limita a 24 conexiones/probes y 2 MiB recibidos; el proxy aplica los límites SSRF y fija cada conexión al IPv4 público que acaba de resolver. El resultado solo incluye bytes realmente observados y hechos tipados. La reserva de ledger es monotónica y consume el máximo aunque la respuesta use menos; ese margen conservador debe considerarse en la cobertura/coste del análisis.
- El broker reserva los 2 MiB en el ledger global monotónico antes de invocar `docker exec`; si se rechaza la reserva no ejecuta comando ni egress. Los contadores del proxy reflejan bytes/conexiones observados, se correlacionan con el request y se validan en el parser; la cuota global consumida sigue siendo la reserva completa de 2 MiB aunque se usen menos.
- El comando/control limita stdin/stdout, deadline, cancelación y salida JSON; no transmite bodies, IPs, cabeceras crudas ni errores de sistema. Su parser rechaza claves adicionales, host distinto, operación no enumerada, path/método aportado, identity discordante, contadores fuera del límite y salida excesiva. El cleanup del proxy efímero es obligatorio antes de entregar el follow-up.
- La respuesta del control solo puede aportar medidas tipadas enumeradas, después de correlacionarse con identity/control/host/fase y límites. Un resultado sin medidas ni causa útil no dispara una segunda inferencia.

## Aceptación TDD

- Parser acepta solo fuente del registro exacto y resultado ligado al request; rechaza refs huérfanas, versión distinta, extra keys, texto excesivo, estado inválido y cualquier argumento de red libre.
- El cliente V2 transmite el contexto como dato JSON y revalida la respuesta contra el manifiesto original. Las regresiones V1 permanecen sin cambios.
- El lifecycle one-shot crea el proxy con nombre y labels derivados de analysis/run UUID, sin puertos publicados, mounts ni Docker socket dentro del container. Se conecta únicamente a la red egress configurada, ejecuta la imagen fijada con filesystem read-only, usuario sin privilegios, capacidades descartadas, cuotas CPU/RAM/PID y tmpfs acotado. Pasa al proxy solo sus tres UUID de identidad; no hay credenciales de Luna ni tráfico capturado. Espera el control loopback antes de devolver un handle. `close()` verifica labels antes de borrar, reintenta cleanup de forma acotada y no borra un recurso de otro run. Ante error de apertura, fallo cerrado y cleanup completo preceden a propagar el error.
- Tests del dispatcher cubren no request, fuente/recheck, fallo/unavailable, cancelación, segunda llamada única y request terminal no ejecutado.
- Build, typecheck, lint y tests focales pasan; documentación humana describe los límites. El control de proxy se especifica primero y se implementa en incrementos separados; no se conecta a producción hasta pruebas de Docker/LAB de identidad, SSRF, cuota, red interna y cleanup.

El broker V2 valida el request, liga el runId a RunV2, reserva 2 MiB antes del probe y parsea la respuesta V2. El cliente Docker deriva el nombre del proxy del runId e inspecciona su estado/labels antes de ejecutar el CLI fijo. Las pruebas usan el control simulado; todavía falta empaquetar y ejecutar el CLI dentro del proxy, su control server/probes, el lifecycle one-shot y el gate LAB. No se debe conectar al transporte legacy ni a un socket de red del Worker.
