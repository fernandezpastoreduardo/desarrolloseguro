# Cableado de direcciones estáticas del executor V2

## Objetivo y límites

Usar sin transformación la salida de `createLabExecutorV2NetworkAddressPlan`
al preparar el executor y validar snapshots Docker. El planner de direcciones
ya asigna dos redes internas privadas; esta feature hace que las barreras de
create/pre-start/runtime comprueben que Docker usa esas asignaciones exactas.

No crea redes ni containers, no inspecciona el Engine ni ejecuta tráfico. Un
planner separado de containers fixture/proxy consume la misma salida de
direcciones y fija `DS_LAB_PROXY_HOST` a la IP browser del proxy. El runner
posterior debe pasar ese objeto sin modificar y cotejarlo en todas las puertas
de inspección antes de enviar el frame `start`.

## Contrato

- Los consumers reciben `networkAddresses` con claves exactas
  `{ runId, fixtureNetwork, browserNetwork }` del mismo run. Cada subnet y
  gateway/IP debe tener el mapeo fijo que produce el allocator compartido;
  validan la forma mediante `validateLabExecutorV2NetworkAddressPlan`.
- El create planner del executor recibe `networkAddresses` y añade exactamente
  `--ip=<browserNetwork.executorIp>` junto a la red browser fijada. No acepta
  otra dirección ni campos extra.
- Los verificadores de red y container reciben el mismo `networkAddresses`.
  Deben comprobar subnet y gateway de cada red, además de todas las IPs de
  fixture, proxy y executor observadas. El proxy mantiene su misma IP fijada
  en ambas redes. Las comparaciones se hacen tanto en `docker network inspect`
  como en `docker container inspect`, correlacionadas por IDs, endpoint y MAC.
- En pre-start el executor sigue desconectado: sus campos efectivos de endpoint
  (`NetworkID`, `EndpointID`, `IPAddress`, gateway, MAC, aliases y DNSNames)
  deben seguir vacíos. Docker Engine 29.8.2/API 1.56 sí conserva en
  `IPAMConfig` la reserva pedida por `docker create --ip`; se acepta únicamente
  `{ IPv4Address: <browserNetwork.executorIp> }`, sin IPv6 ni campos extra. En
  el snapshot de red solo se esperan fixture/proxy; la IP efectiva del executor
  se verifica después de `start` y de la inspección runtime.
- La salida proyectada de inspección no incluye secretos ni objetos raw. Una
  discrepancia de direcciones se reduce al error contractual existente, sin
  devolver snapshots de Docker.
- El recibo compuesto pre-start conserva una copia inmutable del plan de
  direcciones. El planner de `start` vuelve a comprobar subnet, gateway e IPs
  de fixture/proxy antes de emitir argumentos.
- La feature no autoriza el start por sí sola; continúa siendo necesario el
  recibo compuesto pre-start y el gate attach→inspección runtime→start.

## Aceptación y pruebas

- TDD: los contratos primero prueban el `--ip` estático y rechazan input de
  otra ejecución o direcciones manipuladas.
- Las pruebas de network inspector rechazan por separado subnet, gateway e IP
  desviadas en ambas redes, IP del proxy diferente entre redes, peers duplicados
  y executor runtime con IP distinta a la asignada.
- Los verificadores de container inspect rechazan la discrepancia tanto si
  aparece en `docker network inspect` como en `NetworkSettings.Networks`.
- El caso pre-start acepta executor todavía no conectado y fixture/proxy con
  las direcciones exactas, y el executor con solo la reserva estática en
  `IPAMConfig` y el resto de campos efectivos vacío. Rechaza IPAMConfig ausente,
  nulo, con dirección distinta, IPv6 o campos adicionales.
- Esta distinción se midió en Engine 29.8.2/API 1.56 con una red interna e
  imagen local: al crear con `--network <red> --ip 10.255.67.3`, el endpoint
  conserva `IPAMConfig: { IPv4Address: "10.255.67.3" }` antes del start, pero
  `NetworkID`, `EndpointID`, `IPAddress`, `Gateway`, `MacAddress` y DNS siguen
  vacíos. La prueba eliminó sus recursos run-owned.
- Pasan los contratos focales, `pnpm --filter @desarrolloseguro/worker test:lab`,
  typecheck, lint y `git diff --check`.
