# Adaptador Docker local para recursos de soporte V2

## Objetivo y límites

Implementar el puerto Docker de creación/reconciliación usado por
`createLabExecutorV2SupportRunCoordinator`. El adaptador solo inspecciona el
Engine local, asigna subnets contra un snapshot de IPAM, crea el sentinel, las
dos redes internas y los containers fixture/proxy detenidos en estado
`created`, e inspecciona los resultados. No inicia ni conecta recursos, no
ejecuta Chromium, no genera tráfico, no instala ni descarga imágenes y no
modifica la auditoría productiva.

La fábrica recibe el plan canónico, el `imageId` inmutable y una única instancia
de `createLabExecutorV2LocalDockerClient` ya validada. No recibe direcciones de
red precomputadas: el inventario Docker que permite asignarlas aún no se ha
leído cuando se construye el adaptador. La misma instancia de cliente permanece
fijada durante toda la operación y queda disponible solo para la capa privada
de composición del cleanup; nunca forma parte de receipts o DTOs.

## Construcción y orden de lecturas

- Entrada exacta: `{plan, imageId, dockerClient}`. `plan` debe ser exactamente
  `createLabExecutorV2NetworkPlan({runId})`; `imageId` es `sha256:` más 64 hex;
  `dockerClient` debe exponer el método `run` del cliente V2 ya fijado.
- La construcción es pura y no ejecuta comandos Docker. El cliente de entrada
  es la autoridad para endpoint local/API; el adaptador no resuelve contexto ni
  crea otro cliente.
- El coordinador conserva el orden:
  `preflight → inventario run vacío → nombres canónicos libres → imagen por ID
  → IPAM → certificados → sentinel → redes → containers → receipt`.
- `listNetworkIpam({timeoutMs})` se invoca después de validar la imagen y antes
  de preparar certificados o mutar Docker. La primera llamada obtiene un único
  inventario completo del Engine, inspecciona los IDs de red de ese inventario
  y proyecta `{id,name,subnets}`. La operación pasa esa misma proyección al
  coordinador y, antes de devolverla, calcula y guarda en memoria la asignación
  canónica con `createLabExecutorV2NetworkAddressPlan({runId,dockerNetworkInventory})`.
- La lectura se memoriza como una promesa/snapshot por instancia. Llamadas
  posteriores a `listNetworkIpam` devuelven el mismo snapshot inmutable y no
  repiten `network ls` ni `network inspect`. Si la lectura o la asignación
  fallan, se memoriza el fallo y no se toma silenciosamente otro snapshot; una
  ejecución nueva crea otro adaptador y otro `runId`.
- El coordinador calcula la asignación con el mismo planner a partir de la
  proyección devuelta. Los resultados deben ser idénticos y deterministas. El
  adaptador conserva su copia para validar cada mutación: `createNetwork` y
  `createContainer` fallan antes de invocar Docker si aún no existe el snapshot
  o si los argv no son exactamente los producidos por los planners usando esa
  asignación.
- No se permite tomar un inventario adicional para validar argv ni aceptar
  direcciones aportadas por otro caller. Esto evita que el plan use un snapshot
  y las mutaciones se autoricen con otro (TOCTOU lógico dentro del proceso).

## Operaciones y límites

El adaptador proporciona los puertos de Docker `preflight`, `listRunInventory`,
`inspectCanonicalResource`, `inspectResource`, `inspectImage`,
`listNetworkIpam`, `createSentinel`, `createNetwork` y `createContainer`.
Filesystem/certificados y cleanup se componen desde sus adaptadores dedicados,
con la misma instancia privada de cliente fijado.

- `listRunInventory` enumera containers en todos los estados y networks con el
  filtro exacto de label del run; inspecciona candidatos y devuelve solo
  `{id,name,role}`. IDs abreviados, duplicados, roles inesperados o más de los
  límites del coordinador son fallo cerrado.
- `inspectCanonicalResource` acepta solo los nombres del plan para el run y el
  nombre exacto del sentinel. Un `{absent:true}` requiere el matcher de ausencia
  exacto por nombre; respuestas no concluyentes fallan.
- `inspectResource` inspecciona solo IDs completos. Los objetos raw existen
  únicamente dentro de la frontera adapter→coordinador para pasarlos a los
  verificadores estrictos; no se incluyen en resultados ni logs.
- `inspectImage` inspecciona el digest solicitado y devuelve solo
  `{present,id}`. No se resuelve ni acepta tag mutable.
- `listNetworkIpam` limita JSONL y número de redes/subnets, valida IDs y
  entradas, usa lotes acotados de `network inspect` y devuelve solo la forma que
  consume el allocator. Docker devuelve `IPAM.Config: null` en sus redes
  especiales: solo se proyecta `subnets: []` para la pareja exacta `host` con
  driver `host` y `none` con driver `null`; cualquier otra ausencia de IPAM es
  incompleta y falla cerrada. El ID, nombre y driver de cada inspección deben
  coincidir con la fila de `network ls`. Si no puede obtener un snapshot
  completo, no asigna.
- `createSentinel` usa argv cerrado y la única label sentinel acordada.
  `createNetwork` y `createContainer` comparan cada argumento con el planner
  canónico exacto y requieren el snapshot IPAM cacheado; sus salidas se aceptan
  solo como un ID completo de 64 hex con opcional LF final y stderr vacío.
- Todas las llamadas tienen timeout máximo de 15 segundos, stdout/stderr
  limitado a 256 KiB por operación, `shell:false` a través del cliente local y
  errores allowlisted sin mensajes raw. Las operaciones de creación pasan el
  `AbortSignal` según el contrato del coordinador; lecturas no reciben señal.
- No hay operaciones `container start`, `container attach`, `network connect`,
  `docker run`, logs, pulls/builds/tags/removes de imagen ni shell.

## Contratos de aceptación

- Construir adapter no llama Docker y no recibe `networkAddresses`.
- Contrato de orden confirma que el snapshot IPAM se toma tras el image inspect
  y solo una vez por adapter; llamadas repetidas devuelven la misma asignación
  derivada sin nuevas órdenes `network ls`/`network inspect`.
- Contrato compara la asignación cacheada con la calculada por el coordinador
  desde el snapshot devuelto. Cambios del inventario posterior no se consultan
  ni alteran la asignación de ese run.
- Intentar crear sentinel/redes/containers antes del snapshot falla sin Docker
  mutation. El sentinel solo se crea después de las puertas del coordinador.
- `createNetwork` y `createContainer` aceptan solo argv exactamente generados
  desde el plan, imagen, certificados, identidad y asignación del snapshot;
  opciones adicionales, direcciones alteradas, roles/nombres ajenos o salida
  truncada/extra se rechazan.
- Contratos cubren las redes especiales `host`/`none` sin IPAM, inventario
  malformado/incompleto, IDs duplicados, subnets inválidas, exceso de
  redes/configs/salida, discrepancias entre `network ls` y `network inspect`,
  errores daemon y ausencia exacta; ningún error devuelve argumentos, inspect
  raw, stdout/stderr ni rutas de certificados.
- El cliente pasado permanece idéntico al usado por el cleanup composer; no se
  vuelve a resolver contexto ni endpoint. Contrato focal, LAB, Worker,
  typecheck, lint y `git diff --check` pasan antes de cualquier prueba real.

Esta unidad no inicia containers. La creación real de recursos se hace en un
incremento integrado posterior, con UUID exclusivo e inventarios inicial/final
vacíos y limpieza validada.
