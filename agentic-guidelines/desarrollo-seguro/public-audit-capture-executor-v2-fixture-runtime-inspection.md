# Inspección runtime del fixture V2 y proxy conectado

## Objetivo y límites

Definir la inspección que sigue al arranque adjunto del fixture y a la conexión
del proxy a `browserNetwork`, antes de iniciar el proceso del proxy. El inspector
es puro: no ejecuta Docker, no conecta ni inicia recursos, no lee stdout, no
prueba TLS/CONNECT y no autoriza Chromium. El marker del fixture debe validarse
por separado con el parser de readiness; `State: running` no demuestra que TLS
responda.

## Fase aceptada

La entrada contiene el plan V2 canónico, asignaciones IPv4, IDs de imagen
inmutables iguales para fixture/proxy, identidad UID/GID del fixture, directorio
efímero de certificados, snapshot raw de las dos redes y un snapshot
`docker container inspect` por rol. La topología de redes se normaliza contra
el plan para esta fase —fixture y proxy presentes, executor aún ausente—; no se
acepta un objeto `valid:true` armado por el caller como prueba de Docker.

- Fixture debe estar `running` en `fixtureNetwork`, en la IP estática asignada,
  con el alias fijado, labels, imagen, comando, entorno, mounts y hardening
  exactos del plan.
- Proxy permanece `created` sin proceso iniciado, pero tiene endpoints
  efectivos en `fixtureNetwork` y `browserNetwork`, en las IPs estáticas
  asignadas y con aliases del plan. Su red primaria sigue siendo
  `fixtureNetwork`.
- `fixtureNetwork` contiene exactamente fixture y proxy; `browserNetwork`
  contiene solo proxy. El executor aún no forma parte de estos snapshots o
  peers y se creará después de esta fase. Esto no afirma que no exista otro
  recurso en el daemon. Las identidades de
  container/network/endpoint, gateway, subnet, MAC e IPv4 deben corresponder
  entre `inspect` de containers, `inspect` de redes y plan canónico.
- Se aplican las mismas reglas estrictas de configuración consumida que en la
  puerta `support-created`; cualquier extra o deriva de identidad,
  configuración, puertos, red, endpoint o estado falla cerrado. Ignorar raw
  Docker metadata no consumida y nunca proyectarla.
- El recibo seguro identifica fase `fixture-running-proxy-connected` y
  proyecta los dos roles, estados, endpoints y flags de verificación. No afirma
  readiness de servicio, conectividad TLS ni autorización de start del proxy.
  Error estable: `lab_executor_v2_fixture_runtime_inspection_invalid`.

El recibo será una copia profunda inmutable con claves exactas y esta forma:

```js
{
  valid: true,
  phase: "fixture-running-proxy-connected",
  runId,
  networkAddresses,
  networks: [{ id, name, subnet, gateway, peers: [{ name, containerId, endpointId, ipv4Address, macAddress }] }],
  containers: [{
    role: "fixture" | "proxy", name, id, imageId,
    state: "running" | "created",
    networks: [{ name, networkId, endpointId, ipAddress, macAddress, aliases }],
    publishedPorts: false, commandVerified: true, hardeningVerified: true,
    mountsVerified: true, environmentVerified: true,
  }],
}
```

Networks and containers appear in canonical plan order. Network `peers` contain
fixture/proxy only. No raw fields, readiness flag, stdout or secret/path values
are included.

## Exclusiones de la transición

Esta puerta no crea ni elimina containers, redes o certificados. No admite
fixture en `browserNetwork`, proxy con estado `running`, executor presente,
peers adicionales, puertos publicados, imagen por tag, configuración relajada
ni topología parcial. Los fallos de inspect no deben devolver datos parciales
ni errores raw. El lifecycle posterior debe comprobar readiness del fixture,
obtener este recibo y solo entonces solicitar el start adjunto del proxy.

## Aceptación y pruebas

- Contrato acepta fixture `running`, proxy `created` con sus dos endpoints y
  las dos redes con peers exactos.
- Variar uno a uno estado/ID/nombre/image/labels/comando/entorno/hardening/
  mounts/puertos/IP/alias/endpoint/MAC/network ID/subnet/gateway/peer debe
  fallar con el error estable, sin datos parciales.
- Rechazar proxy ya `running`, fixture `created`, executor o peer extra,
  membresía faltante/extra y snapshots/env envelope con claves extra.
- El recibo no incluye variables, rutas, stdout, metadata Docker raw ni
  strings de error. Contrato LAB, lint Worker y `git diff --check` verdes.
- No se afirma prueba con Docker real, marker, TLS, CONNECT, limpieza o
  readiness completa; esas validaciones corresponden al lifecycle integrado.
