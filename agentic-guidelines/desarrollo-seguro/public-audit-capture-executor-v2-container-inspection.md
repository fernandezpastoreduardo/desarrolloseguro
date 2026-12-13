# Inspección de containers del LAB V2

## Puerta inicial de fixture/proxy creados

Antes de arrancar cualquiera de los procesos de soporte, el futuro runner debe
obtener una inspección independiente de los containers fixture y proxy en
estado `created`. Esta puerta se suma a las puertas de executor y de topología
runtime descritas abajo; no cambia el recibo compuesto actual, que requiere
fixture/proxy `running` y autoriza únicamente el arranque del wrapper del
executor.

El inspector nuevo será puro: recibe el plan V2 canónico, la asignación
estática de redes, el mismo ID inmutable de la imagen curada para fixture y
proxy, la identidad UID/GID de fixture, el directorio de certificados efímero y
un snapshot raw por rol. Solo proyecta los campos que necesita la siguiente
transición. No llama Docker, no inicia ni conecta containers, no decide
readiness y no produce argumentos de `start`.

### Estado esperado

- La entrada contiene exactamente `fixture` y `proxy`, ambos con ID Docker
  completo, nombre e imagen por ID esperados, labels run/role exactos,
  `State.Status: "created"`, `Running:false`, `Paused:false`,
  `Restarting:false`, `OOMKilled:false`, `Dead:false` y `Error:""`.
- Fixture reserva únicamente su IP de `fixtureNetwork`; proxy reserva su IP
  primaria de `fixtureNetwork`. `HostConfig.NetworkMode` debe ser esa red para
  los dos roles. No se espera que proxy tenga aún un endpoint efectivo en
  `browserNetwork`.
- En `NetworkSettings.Networks` debe aparecer exactamente la red primaria de
  cada rol. Su `IPAMConfig` debe ser `{ IPv4Address: <IP primaria asignada> }`;
  `NetworkID`, `EndpointID`, `Gateway`, `IPAddress`, `MacAddress` y demás campos
  de endpoint deben conservar los valores vacíos, nulos o cero observados en
  Engine para el estado creado. Un endpoint conectado, otra red o una IP
  reservada distinta invalida la inspección.
- La inspección de las dos redes planificadas debe verificar ID, nombre,
  labels run/role, driver bridge, `Internal:true`, IPv6 deshabilitado, subnet y
  gateway exactos. `Options` acepta solo `null`/vacío en Engines anteriores o
  el par autogenerado observado localmente:
  `com.docker.network.enable_ipv4="true"` y
  `com.docker.network.enable_ipv6="false"`. Ambas redes deben tener
  `Containers:{}` en esta puerta. El `Status.IPAM.Subnets[*].IPsInUse` puede
  contar reservas IPAM del Engine aunque no haya peers; no se interpreta como
  membresía. Este snapshot no se reutiliza como prueba de membresía runtime.
- Se validan, para cada rol, `Config.Entrypoint`/`Cmd` exactos, user, entorno
  cerrado, puertos sin publicar, hardening efectivo y mounts permitidos según
  este mismo documento. Fixture solo monta `leaf.pem` y `leaf.key` de esa
  ejecución en modo RO; proxy no monta archivos. La config del fixture conserva
  el alias explícito `public-audit-v2-fixture` dentro de su reserva `created`,
  pero sigue sin endpoint efectivo; el proxy no tiene alias en su red primaria.
  Para el proxy sin mounts, Engine 29.8.2 omite `HostConfig.Mounts`; se acepta
  esa omisión solo con mounts esperados vacíos, `HostConfig.Binds` y
  `VolumesFrom` nulos/vacíos, `Config.Volumes` nulo/vacío y `Mounts: []`.
  Si el fixture omite `HostConfig.Mounts`, la puerta falla porque requiere sus
  dos bind mounts RO.
  No se proyectan valores de entorno ni rutas del host.
- El envelope recibido y las proyecciones normalizadas tienen claves exactas.
  `Config.Labels` de cada container debe contener los labels de run/role
  exactos y los dos labels OCI heredados de la imagen V2 fijada:
  `org.opencontainers.image.source=https://github.com/microsoft/playwright` y
  `org.opencontainers.image.version=1.65.0`. No se aceptan labels adicionales.
  En el objeto raw de Docker se validan estrictamente los campos consumidos de
  identidad, estado, `Config`, `HostConfig`, `NetworkSettings`, mounts y
  endpoint; el inspector ignora en memoria metadata estándar no consumida como
  `Created`, `Path`, `Args`, `Driver` o `GraphDriver`. No la conserva ni la
  proyecta. Cualquier deriva en los campos consumidos, etiqueta extra,
  configuración de rol, imagen por tag, recurso, montaje, comando, IP o
  endpoint causa fallo cerrado, sin datos parciales ni error original de
  Docker.

### Recibo mínimo

La salida tiene claves exactas y no incluye datos raw:

```js
{
  valid: true,
  phase: "support-created",
  runId,
  networkAddresses,
  networks: [
    { name, id, subnet, gateway, internal: true, enableIPv6: false, peers: [] },
  ],
  containers: [
    {
      role: "fixture" | "proxy", name, id, imageId, state: "created",
      primaryNetwork, reservedIp, endpointAttached: false,
      publishedPorts: false, commandVerified: true,
      hardeningVerified: true, mountsVerified: true,
      environmentVerified: true,
    },
  ],
}
```

`networks` contiene exactamente fixture-network y browser-network; `containers`
contiene exactamente fixture y proxy, en orden canónico. `networkAddresses` es
una copia inmutable del plan validado. Este recibo acredita configuración
creada y reservas IP; por sí solo no permite `network connect`, `docker start`
ni tráfico. El error estable es
`lab_executor_v2_support_pre_start_inspection_invalid`.

### Readiness y lifecycle posteriores

La readiness es una etapa posterior y distinta de esta inspección: no puede
aprobarse mientras el proceso siga en `created`. El lifecycle deberá iniciar
fixture/proxy solo después de recibir esta proyección y comprobar readiness
con deadline monotónico acotado y señal de cancelación. Como ambos roles fijan
`--log-driver=none`, readiness no puede depender de `docker logs`. Los
entrypoints deben emitir por stdout una única línea completa, exacta y
run-scoped cuando el listener esté listo: `DS_LAB_V2_FIXTURE_READY <runId>` y
`DS_LAB_V2_PROXY_READY <runId>`, cada una terminada en LF. El lifecycle debe
mantener `docker start --attach --interactive <id>` abierto mediante spawn y
streaming acotado, aceptar solo el marcador exacto correspondiente al rol/run,
no almacenar ni exponer stdout/stderr raw y conservar el handle del proceso
hasta cleanup. La prueba de readiness de fixture debe verificar TLS con la
CA/hostname sintéticos fijados y una respuesta permitida; la del proxy debe
verificar el listener en la IP/puerto asignados y únicamente el túnel sintético
allowlisted. No se aceptan certificados inválidos, destinos públicos, egress
directo, logs raw ni esperas sin límite. El parsing de streams, límites de
bytes/filas, estados terminales, cleanup y tratamiento de timeout pertenecen
al contrato de lifecycle, que debe especificarse antes de implementarlo.

Este incremento no cambia los entrypoints para emitir esos marcadores ni
implementa el proceso adjunto. Los marcadores son un requisito del incremento
posterior de runtime/readiness.

Esta feature no implementa ni autoriza creación de redes/containers, conexión
secundaria del proxy, start/readiness, executor duplex, Chromium ni cleanup.
Esos pasos deben tener su propio contrato de lifecycle y mantener ownership
por IDs y labels antes de retirar recursos.

### Pruebas requeridas para esta puerta

- Aceptar solo dos snapshots completos y dos redes vacías con direcciones,
  labels y configuración exactas; comprobar forma exacta, orden e
  inmutabilidad del recibo.
- Para fixture y proxy, alterar individualmente `State`, ID, nombre, image ID,
  labels, `NetworkMode`, nombre de red, `IPAMConfig` y cada campo de endpoint;
  cada alteración debe fallar sin devolver datos parciales.
- Probar comando y entorno exactos por rol; rechazo de campo/environment extra,
  puerto publicado, mount extra o escribible, user/config/hardening alterado.
- Aceptar `HostConfig.Mounts` omitido para proxy sin mounts y rechazar la misma
  omisión para fixture, que requiere ambos bind mounts.
- Rechazar cualquier endpoint de red conectado, peer inesperado, IPv6,
  subnet/gateway/IP o plan de direcciones discrepante, snapshots duplicados o
  claves desconocidas en el envelope/proyección normalizados; aceptar metadata
  raw estándar irrelevante sin conservarla. Comprobar el par `Options` de red
  autogenerado y el alias reservado del fixture; rechazar cualquier otro valor.
- Contratos no ejecutan Docker ni abren sockets. No afirman readiness ni
  simulan que un servicio creado esté escuchando.

## Objetivo y límites

Antes de enviar el frame de protocolo `start` que lanza Chromium, normalizar la
salida local de `docker container inspect` de la fixture, el proxy y el
executor. Hay tres puertas separadas: validar fixture/proxy creados antes de
arrancar procesos de soporte, validar la configuración del executor creado y
validar la topología real cuando el proceso ya está adjunto y bloqueado a la
espera de protocolo. Un incumplimiento bloquea el avance. Los inspectores no
ejecutan Docker ni eliminan recursos, y no modifican el network plan ni el
runner.

El executor se crea con `docker create --interactive --pull=never`. Antes de
`docker start --attach --interactive <id>`, un recibo compuesto debe validar:
(1) `docker network inspect` sin executor conectado, con solo fixture y proxy
en fixture-net y solo proxy en browser-net; (2) fixture y proxy `running`, con
identidad, aliases y endpoints correlacionados con esas redes; (3) executor
`created`, aún unattached, con hardening, mounts y entorno aprobados. Ese start
inicia solo el wrapper V2, que espera el frame binario inicial; todavía no
inicia Chromium. El runner inspecciona de nuevo container y redes, valida los
endpoints runtime y solo entonces envía el frame binario `start`. Un recibo que
solo valide al executor no autoriza el start.

El contrato consume el plan V2 canónico, IDs de imagen ya comprobados, UID/GID
de la fixture, el directorio de certificados de la ejecución y un snapshot raw
por rol. Solo acepta el formato de `docker container inspect` que devuelve un
array de un objeto por cada nombre/ID solicitado. Nunca devuelve ni incluye en
errores los objetos raw, valores de entorno, rutas host, variables secretas o
errores Docker.

## Identidad del comando executor

En ambas puertas (executor `created` antes de adjuntar y executor `running`
después de adjuntar) se valida literalmente la identidad efectiva del proceso
contra `Config.Entrypoint` y `Config.Cmd` de la imagen V2. Los valores esperados
son `Entrypoint: ["node", "scripts/public-audit-lab/lab-capture-nss-entrypoint-v2.mjs"]`
y `Cmd: ["apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint-v2.js"]`,
según `images/Dockerfile.executor-v2`. El `docker create` puede aportar el mismo
`Cmd` como argumento de imagen; no debe sustituir ni ampliar el entrypoint.
Falta, tipo incorrecto, elemento extra o cualquier desviación invalida la
inspección.

El recibo del executor y el recibo compuesto pre-start exponen
`commandVerified: true` únicamente después de verificar ambos campos. Los
recibos runtime de fixture y proxy también lo exponen después de validar su
entrypoint y comando dedicados. El plan que genera
`docker start --attach --interactive` exige ese flag para los tres roles en el
recibo compuesto; no confía en un recibo que haya omitido la identidad del
proceso. La misma comprobación se aplica al inspector runtime. Los containers dedicados
de soporte usan `Entrypoint: ["node"]` y un `Cmd` exacto por rol:
`scripts/public-audit-lab/lab-executor-v2-fixture-entrypoint.mjs` para fixture y
`scripts/public-audit-lab/lab-executor-v2-proxy-entrypoint.mjs` para proxy. Se
rechaza cualquier valor ausente, tipo incorrecto, elemento extra o desviación
en cualquiera de los tres roles.

## Identidad, estado y topología

- Cada objeto debe tener el ID completo de 64 hex, `Name` igual a `/${name}`,
  `Image` igual al ID inmutable entregado para ese rol y exactamente los labels
  `org.desarrolloseguro.lab.run` y `org.desarrolloseguro.lab.role` del plan.
- La puerta de configuración exige fixture y proxy `running` y executor
  `created`. La puerta runtime exige los tres `running`, con
  `Running`/`Paused`/`Restarting`/`OOMKilled`/`Dead` coherentes con `Status` y
  `Error` vacío. La inspección de estado terminal posterior corresponde al
  contrato de lifecycle.
- `HostConfig.NetworkMode` debe coincidir con la red primaria exacta de cada
  rol. En estado `created`, `NetworkSettings.Networks` contiene el nombre
  `browser-net` con los 15 campos observados de endpoint vacíos, nulos o cero;
  para el executor, esto no representa una conexión efectiva. En el recibo
  compuesto, `docker network inspect` sí debe incluir los endpoints runtime de
  fixture y proxy ya verificados, y no debe incluir un endpoint efectivo del
  executor. La puerta inicial `support-created` descrita arriba es la única que
  espera ambas redes con `Containers: {}`.
- En la puerta runtime, `NetworkSettings.Networks` debe contener exactamente
  los nombres de redes del plan para cada rol. Cada endpoint debe exponer un ID
  de red/endpoint válido y una IPv4 privada válida. Se cruza por nombre de red `NetworkID`,
  `EndpointID`, `IPAddress`, MAC e ID del container con el resultado normalizado
  de `docker network inspect`; cualquier discrepancia bloquea el start. Fixture solo está en fixture-net; executor solo en
  browser-net; proxy está en ambas. IPv6 global y port bindings de host no están
  permitidos. El Engine local generó MACs `b6:01:7f:9b:be:ee` y
  `a2:22:95:77:96:b4`; se admite formato de seis octetos hexadecimal con bits
  local-unicast activos y se exige igualdad exacta entre ambas inspecciones.
- En la puerta runtime, `Aliases` debe ser exactamente la lista de aliases
  explícitos del plan, o `null` si no hay ninguno. `DNSNames` debe contener
  exactamente el nombre de container, el ID corto de 12 caracteres y los
  aliases explícitos. El Engine local observó `Aliases:null` y
  `DNSNames:[container-name,shortID]` sin alias; al conectar con alias explícito
  observó `Aliases:[alias]` y `DNSNames:[container-name,alias,shortID]`.
  Executor no tiene alias explícitos; proxy no tiene alias explícito en
  fixture-net y solo `public-capture-proxy` en browser-net. Un extra invalida
  el resultado.

## Hardening y mounts

- El snapshot local observó `PidMode=""`, `IpcMode="private"`, `UTSMode=""`,
  `UsernsMode=""`, `Devices=[]`, `DeviceRequests=null` y
  `LogConfig={Type:"none",Config:{}}`; estos valores se validan exactamente.
- Fixture usa el UID/GID no root entregado al normalizador; proxy usa
  `10001:10001` y executor `1001:1001`. `HostConfig.ReadonlyRootfs` debe ser true,
  `Privileged` false, `CapDrop` exactamente `ALL`, `CapAdd` vacío y la opción
  `no-new-privileges` efectiva. `Devices` y `DeviceRequests` deben estar vacíos;
  el `LogConfig.Type` debe ser `none` sin opciones. Se rechazan puertos
  publicados.
- Recursos esperados: fixture y proxy, memoria y swap 128 MiB, CPU 0.5,
  `PidsLimit` 64, `/dev/shm` 64 MiB y `/tmp` tmpfs 16 MiB modo `1777`;
  executor, memoria y swap 1024 MiB, CPU 1, `PidsLimit` 128, `/dev/shm`
  128 MiB y `/tmp` tmpfs 64 MiB modo `0700`, UID/GID 1001. La inspección
  compara valores efectivos del Engine (`Memory`, `MemorySwap`, `NanoCpus`,
  `PidsLimit`, `ShmSize`, `Tmpfs`) con esos límites.
- Fixture monta solo `leaf.pem` y `leaf.key` desde el directorio efímero
  indicado, en `/run/public-audit-lab/leaf.pem` y `.key`, ambas RO; el modo de
  la key debe ser `0400`. Executor monta solo `fixture-ca.pem` RO en
  `/run/public-audit-lab/fixture-ca.pem`. Proxy no tiene bind mounts. Los
  tmpfs permitidos son los anteriores; cualquier volumen, socket, mount extra o
  bind escribible invalida el snapshot. El Engine local muestra el bind
  configurado con `ReadOnly:true` y el mount efectivo con `Mode:""`, `RW:false`
  y `Propagation:"rprivate"`; el modo vacío corresponde a `--mount ...
  readonly`. La inspección no revela el modo Unix del archivo fuente;
  la creación de certificados debe comprobar `0400` de la key por separado.

## Entorno de arranque

- Fixture: `DS_LAB_RUN_ID`, `DS_LAB_HOSTNAME`, `DS_LAB_CERTIFICATE_PATH` y
  `DS_LAB_PRIVATE_KEY_PATH`, con valores derivados del run y destinos internos
  fijados.
- Proxy: exactamente `DS_LAB_RUN_ID`, `DS_LAB_HOSTNAME` y
  `DS_LAB_PROXY_HOST`; los valores corresponden al run, hostname sintético e IP
  browser asignada. Alias upstream, host allowlist y puertos son constantes del
  entrypoint V2, no configuración duplicada del container.
- Executor: solo `DS_LAB_RUN_ID` y `DS_LAB_CAPTURE_HOSTNAME` como variables
  suministradas al container. En los tres roles, la imagen fijada añade
  exactamente `PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin`,
  `LANG=C.UTF-8`, `LC_ALL=C.UTF-8` y
  `PLAYWRIGHT_BROWSERS_PATH=/ms-playwright`; fixture y proxy añaden además
  `HOME=/tmp/public-audit-lab-v2`. El executor no configura `HOME` en el
  container; el wrapper lo define solo para su proceso hijo. La lista completa
  de claves y valores debe coincidir; una clave ajena o de credencial invalida
  el snapshot. Los valores nunca aparecen en la proyección.

## Proyección y diagnóstico

La respuesta pre-start compuesta contiene únicamente `valid`, fase, runId,
proyecciones de fixture/proxy con identidad, redes y estado, la inspección
normalizada de redes, y la proyección del executor creado con nombres de red y
flags verificados. La respuesta runtime contiene `valid`, runId y por rol el ID,
estado, image ID, redes con IP y aliases explícitos observados, y flags
booleanos para puertos, hardening, mounts y entorno verificados. Las
excepciones usan un código estable
`lab_executor_v2_container_inspection_invalid`; no conservan errores raw como
`cause`.

## Contrato y límites de evidencia

- Contratos puros con snapshots independientes para fixture, proxy y executor;
  probar cada rol/campo alterado, memberships/aliases extra, puertos publicados,
  identidad/image/labels cruzados, mounts y variables de entorno adicionales.
- En las puertas pre-start y runtime, probar por separado `Config.Entrypoint` y
  `Config.Cmd` correctos e incorrectos para el executor. El recibo
  `executor-created` y el compuesto deben incluir `commandVerified: true`; el
  planner debe rechazar un flag ausente o falso antes de generar argumentos
  `start`.
- Para fixture y proxy, probar por separado `Config.Entrypoint` y `Config.Cmd`
  exactos y alterados en runtime. Rechazar además cada una de las variables
  legacy `DS_LAB_ALLOWED_HOSTS`, `DS_LAB_FIXTURE_ALIAS`,
  `DS_LAB_FIXTURE_PORT` y `DS_LAB_PROXY_PORT` cuando aparezca en el proxy.
  Las variables permitidas son exactas: fixture usa imagen base, `HOME`, run ID,
  hostname y rutas de certificado/llave; proxy usa imagen base, `HOME`, run ID,
  hostname y `DS_LAB_PROXY_HOST`.
- El builder de `docker start` solo acepta el recibo compuesto pre-start:
  presencia y estado de fixture/proxy, identidad/imagen, membership exacta de
  endpoints, aliases/DNSNames y cross-correlation de ambas redes deben haber
  pasado junto a la inspección del executor creado. Probar rechazos por cada
  omisión o alteración antes de que pueda generar argumentos `start`.
- Un snapshot local confirmó que `.Mounts` no contiene `/tmp` ni `/dev/shm`:
  los tmpfs se verifican en `HostConfig.Tmpfs` y `ShmSize`. El contrato de
  endpoint runtime usa snapshots independientes de la puerta pre-start.
  Cualquier otro campo que difiera del Engine local bloquea integración hasta
  actualizar el contrato con evidencia, sin ampliar allowlists por inferencia.
