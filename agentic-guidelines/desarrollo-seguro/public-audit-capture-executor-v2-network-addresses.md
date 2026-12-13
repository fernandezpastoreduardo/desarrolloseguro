# Direccionamiento estático de redes del executor V2

## Objetivo y límites

Producir direcciones IPv4 privadas, estáticas y deterministas para las redes
internas fixture y browser del LAB del executor V2. El runner necesita conocer
la IP del proxy browser al crear el container para fijar su entorno antes de
arrancarlo; también debe pasar las IP planificadas a Docker al crear/conectar
containers y compararlas con las inspecciones posteriores.

Este módulo no ejecuta Docker, crea redes ni inspecciona el Engine. Consume la
proyección validada `id`/`name`/`subnets` de `chromium-smoke-v2` Docker CLI y
reutiliza `createChromiumSmokeNetworkAddresses` y su espacio/algoritmo ya
establecido. No añade dependencias, no cambia el CLI V1/LAB previo, ni accede a
red pública.

## Proyección a argumentos Docker

`createLabExecutorV2NetworkArguments({ networkPlan, networkAddresses })` es un
planner puro separado. Verifica que ambos planes correspondan al mismo `runId`
y que `networkPlan` sea la salida canónica de
`createLabExecutorV2NetworkPlan`. Emite argumentos CLI de red cerrados y
ordenados, sin ejecutar Docker:

- Dos `network create` con driver bridge, `--internal`, subnet, gateway y las
  dos labels run/role declaradas por el plan.
- Para cada container, argumentos de red primaria `--network`, `--ip` y solo
  los `--network-alias` declarados para esa red primaria. La primera red de su
  lista es primaria; el orden del plan se conserva.
- Para cada red secundaria, `network connect --ip`, aliases declarados, nombre
  de red y nombre de container. El proxy conecta su segunda red; no se añade
  una conexión secundaria para fixture o executor.
- Los arrays/objetos devueltos son copias inmutables. Se rechazan planes
  alterados, discrepancia de runId, addresses malformadas, IPs fuera de su
  subnet, direcciones fuera del rango `10.240.0.0/12`, subnets solapadas,
  direcciones duplicadas, y campos extra antes de producir argumentos.

Este planner no inicia containers, no realiza inspecciones ni autoriza el
frame `start`. El runner consume sus argumentos después de asignar las redes;
las barreras existentes de inspección siguen siendo obligatorias.

## Estado de integración

El create planner del executor consume el mismo objeto y fija
`--ip=<browserNetwork.executorIp>`. El planner dedicado fixture/proxy fija sus
IPs primarias y `DS_LAB_PROXY_HOST=<browserNetwork.proxyIp>`. Los inspectores de
network/container y el planner `start` cotejan subnet, gateway e IP por rol con
la asignación. En pre-start, Docker conserva esa IP del executor como reserva
exacta `IPAMConfig: { IPv4Address: <browserNetwork.executorIp> }` mientras el
resto del endpoint permanece vacío; la observación Engine 29.8.2/API 1.56 se
documenta en `public-audit-capture-executor-v2-static-address-wiring.md`.

Estos módulos siguen siendo planners/verificadores puros. El runner todavía
debe pasar el mismo objeto inmutable por creación, inspecciones, apertura
duplex y cleanup; esta feature no ejecuta Docker ni autoriza el frame `start`.

## Contrato

- Entrada: `{ runId, dockerNetworkInventory }`, donde `runId` es UUID v4 en
  minúsculas y `dockerNetworkInventory` es la lista acotada producida por
  `listNetworks()`, con objetos exactos `{ id, name, subnets }`; `id` es un ID
  Docker completo, `name` no vacío y `subnets` contiene CIDRs IPv4 válidos que
  provienen de `docker network inspect`; `subnets: []` es válido para redes
  Docker sin IPAM como `host`/`none`. Se rechazan IDs/nombres duplicados,
  objetos con campos desconocidos, inventario malformado, más de 512 redes o
  más de 32 subnets por una red.
- Salida inmutable: `{ runId, fixtureNetwork, browserNetwork }`. Cada red
  contiene `subnet` y `gateway`; `fixtureNetwork` contiene `fixtureIp` y
  `proxyIp`; `browserNetwork` contiene `proxyIp` y `executorIp`.
- El allocator existente elige dos bloques `/24` separados dentro de su rango
  privado `10.240.0.0/12`, de manera determinista a partir de `runId`, y evita
  todos los subnets del inventario Docker. Gateway y direcciones de recursos
  siguen exactamente los offsets ya usados por el smoke LAB: gateway `.1`,
  proxy `.2`, fixture/executor `.3`. El proxy obtiene dos direcciones distintas,
  una por red.
- Todos los recursos deben quedar dentro de su subnet, fuera de network/broadcast
  y sin duplicados dentro de esa red. Los dos subnets elegidos no se solapan
  entre sí ni con ninguno del inventario.
- Rechazo estable: `lab_executor_v2_network_addresses_invalid` para input
  malformado y `lab_executor_v2_network_address_space_exhausted` si no quedan
  bloques disponibles. No se devuelven direcciones parciales ni se corrigen
  CIDRs malformados por inferencia.

## Criterios de aceptación y pruebas

- Contratos TDD verifican el mapeo completo para fixture/proxy/executor, dos
  ejecuciones iguales con el mismo UUID, UUID canónico en minúsculas, dos IPs
  distintas para proxy, uso de la proyección real de
  `listNetworks()` y el rechazo de subnets existentes que solapan una opción
  candidata.
- Rechazar UUID inválido, inventario nulo/no-array/sobre el límite, IDs o
  nombres repetidos, claves faltantes/extra y CIDR IPv4 malformado. Las redes
  sin IPAM aceptan `subnets: []`; los CIDR repetidos se consideran ocupación
  repetida y no alteran la selección. Se prueba el agotamiento con un subnet
  existente que cubra `10.240.0.0/12`.
- Las pruebas no duplican el hash ni la búsqueda de bloques del allocator
  compartido.
- El runner posterior usará las IPs de esta salida para `--subnet`/`--gateway`,
  `--ip`/`--network-alias` y `DS_LAB_PROXY_HOST`; la inspección de redes y
  containers deberá compararlas exactamente con esta misma salida antes de
  enviar el frame `start` al executor. Este módulo por sí solo no autoriza
  ningún `docker create`, `start` o tráfico.
- Los contratos del planner de argumentos prueban arrays exactos de creación,
  adjunción primaria y conexión secundaria para fixture/proxy/executor; orden,
  aliases/IPs, inmutabilidad y rechazos de deriva de plan/runId/addresses.
