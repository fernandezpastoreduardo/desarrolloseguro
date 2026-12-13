# Plan de containers fixture/proxy del executor V2

## Objetivo y límites

Proyectar la configuración acordada de fixture y proxy V2 a argumentos Docker
cerrados, deterministas y sin ejecutar Docker. El plan consume la topología
canónica V2 y la asignación estática de direcciones ya validada. No crea redes,
containers o imágenes, no inicia procesos y no conecta el proxy a la segunda
red.

Los dos roles usan la misma imagen curada del run y sobreescriben el entrypoint
solo con `node` y el script exacto de su rol. El runner adjunta después la red
secundaria browser al proxy, verifica topología/readiness y solo entonces
arranca los containers. El executor mantiene su propio create planner y sus
gates previos separados.

## Contrato de entrada

- `networkPlan` debe ser exactamente `createLabExecutorV2NetworkPlan({ runId })`.
- `networkAddresses` debe pasar
  `validateLabExecutorV2NetworkAddressPlan({ runId, networkAddresses })`.
- `imageId` debe ser `sha256:` seguido de 64 hex minúsculas. Se pasa el ID
  inmutable del artefacto curado, nunca un tag del registry o una imagen base.
- `certificateDirectory` es absoluta, canónica y no contiene separadores de
  opciones Docker (`NUL`, newline, coma, dos puntos o backslash).
- `fixtureIdentity` es `{ uid, gid }` exacto, con enteros entre 1 y 65534.
- Se rechazan campos desconocidos en todas las entradas estructuradas.

## Args por rol

Fixture y proxy devuelven un objeto congelado con `{ runId, imageId, fixture,
proxy }`; cada rol incluye `{ name, args }`, donde `args` contiene un argv plano
para `docker create`:

- Ambos fijan `--interactive --pull=never`, nombre y labels run/role exactos,
  imagen por ID, `--entrypoint node`, CMD del script por rol y ausencia de
  publish, env-file, socket Docker, red host, privilegios o montajes de host.
- Ambos fijan root filesystem read-only, usuario no root, `cap-drop ALL`,
  `no-new-privileges`, 64 PIDs, 128 MiB de memoria y swap, 0.5 CPU, shm de 64
  MiB, logging `none` y `/tmp` tmpfs de 16 MiB con `rw,noexec,nosuid,nodev`.
- Fixture usa UID/GID de ejecución, red fixture primaria con la IP estática
  asignada y alias único `public-audit-v2-fixture`; monta solo `leaf.pem` y
  `leaf.key` de la ejecución como read-only en sus rutas fijas. El entorno
  añade `HOME`, run ID, host sintético y paths fijos de certificados.
- Proxy usa `10001:10001`, red fixture primaria con su IP estática asignada y
  sin alias allí; no monta archivos. El entorno añade `HOME`, run ID, host
  sintético y `DS_LAB_PROXY_HOST` igual a su IP browser asignada. No recibe
  secretos ni otras variables arbitrarias.
- El proxy debe conectarse a la red browser con la IP estática/alias declarados
  por `createLabExecutorV2NetworkArguments` antes de arrancar; este planner no
  genera ese `network connect` ni prueba readiness.

## Criterios de aceptación

- Contratos comparan argv exacto, orden, nombres, imagen, labels, redes/IPs,
  paths/env/entrypoints/CMD y readonly flags para ambos roles.
- Cambios de runId, plan, IP, identidad, image ID, ruta insegura o campos extra
  se rechazan con código estable y sin emitir argumentos parciales.
- Se rechazan opciones de egress, ports, mounts extra, privilegio, env-file y
  comandos que sustituyan o amplíen el entrypoint de rol.
- TDD, contratos LAB, lint y `git diff --check` pasan. Ningún test llama a
  Docker ni accede a red externa.
- Esta feature solo describe los argumentos de creación; no significa que la
  imagen contenga esos scripts, que el runner esté integrado ni que se haya
  ejecutado el LAB real.
