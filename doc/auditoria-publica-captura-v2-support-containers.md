# Containers de soporte del LAB V2

El módulo `lab-executor-v2-support-container-plan.mjs` prepara argumentos
deterministas para crear la fixture HTTPS y el proxy local de V2. Consume el
plan de redes y sus direcciones estáticas ya validadas, el ID inmutable de la
imagen curada, la ruta de certificados y la identidad no root de fixture.

Fixture y proxy comparten el ID de imagen. El planner fija nombres y labels del
run, identidad, límites de memoria/CPU/PIDs, filesystem read-only, capacidades
vacías, logging desactivado, `/tmp` efímero y los dos entrypoints de Node
allowlisted. La fixture recibe solo el certificado hoja y la clave montados en
read-only y la IP asignada a su red interna. El proxy recibe la IP de fixture
para su red primaria y `DS_LAB_PROXY_HOST` con la IP de browser que el proceso
usará para escuchar.

El planner devuelve únicamente argv; no invoca Docker, no arranca servicios ni
conecta redes. El runner posterior debe adjuntar la red browser y alias al
proxy mediante el planner de red existente antes de iniciarlo, comprobar la
readiness y pasar las inspecciones contractuales. Estos argumentos no habilitan
el executor ni representan una captura LAB completa.

## Creación controlada del conjunto de soporte

`lab-executor-v2-support-run-composition.mjs` compone el ciclo completo hasta
`support-created`. Crea y valida un solo cliente Docker local, fijado al
endpoint aprobado, y pasa exactamente esa instancia al adaptador de recursos y
al cleanup. No vuelve a resolver el contexto ni la versión del Engine durante
el cierre.

El adaptador de recursos consulta una vez el inventario de redes/IPAM cuando el
coordinador llega a esa etapa, memoriza esa observación y calcula las subnets
del run con ella. El coordinador valida la misma observación antes de autorizar
las mutaciones; la composición no consulta IPAM por adelantado. Antes de crear
recursos confirma inventario run-scoped vacío, cinco nombres exactos libres e
imagen local disponible por ID inmutable. Luego prepara certificados, crea el
sentinel, las dos redes internas y los containers `created` de fixture y
proxy, y valida un recibo completo. Las redes Docker especiales `host` y `none`
se consideran sin subnets solo con sus drivers exactos; el driver y el nombre
de `network ls` deben coincidir con `network inspect`. No inicia containers, no
conecta redes y no genera tráfico.

`lab-executor-v2-support-certificates.mjs` crea sus puertos de filesystem sin
preparar material al construir el adaptador. El coordinador genera la hoja TLS
en `/private/tmp/public-audit-v2-<runId>/certificates`, una ubicación local
compartida con Docker Desktop, solo después de superar los gates de lectura.
OpenSSL valida la cadena, el uso de servidor TLS y el SAN sintético exacto
`scan-<runId>.example.net`. Las carpetas tienen modo `0700`; al finalizar,
quedan `ca.pem` y `leaf.pem` (`0444`), además de `leaf.key` (`0400`). La fixture
monta la hoja y su clave read-only; el executor monta solo `ca.pem` read-only
para importar confianza en NSS. La clave privada CA, CSR, serial y extensiones
temporales se eliminan al preparar el resultado.

El cleanup vuelve a comprobar ownership, ruta, modos y tipo de cada entrada.
Elimina únicamente nombres de certificado permitidos, sin recorrer carpetas ni
seguir symlinks. Un archivo extra, symlink o cambio de ownership hace fallar
cerrado la retirada y conserva el material dudoso para reconciliación; los
certificados válidos se eliminan solo después de confirmar el cleanup Docker.
Al cerrar, la composición construye el adaptador ownership-checked con el mismo
cliente fijado y delega la política al core `cleanupLabExecutorV2Support`.

Solo devuelve `support-created` si las inspecciones actuales pasan el contrato
completo. Si Docker aplica una creación y se pierde su respuesta, el
coordinador reconcilia el inventario y los nombres exactos; adopta únicamente
recursos con configuración e identidad validadas. El handle permite cerrar el
conjunto con cleanup ownership-checked y elimina certificados solo cuando el
cleanup Docker termina confirmado. Si queda una identidad o inspección incierta,
el coordinador pasa `preserveSentinel:true`: el cleanup puede retirar únicamente
IDs ya validados, no retira el sentinel, conserva certificados y reporta
cleanup incompleto. La composición rechaza una respuesta contradictoria del
adaptador y no expone errores Docker raw.

Cada operación queda limitada a 15 segundos. Las cancelaciones no interrumpen
la limpieza de seguridad; `close()` puede reintentarse tras un cleanup
incompleto. Los contratos focales de adaptador IPAM y composición pasan
**20/20** casos; ESLint, build Worker y `git diff --check` pasan.

La composición se probó dos veces contra Docker Desktop 29.8.2 con UUID nuevos
y una imagen V2 local por digest. En ambas ejecuciones produjo `support-created`,
los dos containers permanecieron en estado `created`, `close()` confirmó la
limpieza y el inventario run-scoped final quedó vacío. No se inició ningún
container del flujo, no se conectó la red secundaria y no se generó tráfico.

## Cleanup ownership-checked del executor

El manifest de cleanup ahora acepta el executor V2 junto a fixture y proxy,
incluido un subconjunto durante reconciliación de creaciones parciales. Antes
de la primera mutación verifica inventario por labels y los cinco nombres
canónicos del run (tres containers y dos redes). Un descriptor inválido, recurso
run-labeled no registrado, colisión de nombre o inspección incierta bloquea
todas las mutaciones y conserva el sentinel.

Cuando el ownership está completo, detiene/elimina por ID el executor, luego
proxy y fixture; después retira las redes vacías y, solo tras comprobar que
inventario y nombres están ausentes, el sentinel. La auditoría de ownership se
repite durante cada operación de stop/remove. Contratos LAB **384/384**, suite
Worker completa, lint y typecheck pasan con permisos de loopback; no se ejecutó
Docker real en este incremento.

## Contexto scoped para continuación interna

La composición puede recibir el callback interno `withSupportCreatedContext`.
Solo lo invoca después de validar el recibo y handle de soporte. Entrega una
vista congelada y ligada al run con el cliente Docker local validado, direcciones,
identidad, ruta de certificados (`ca.pem`), recursos y puertos scoped de lectura
y cleanup. El contexto no se devuelve ni serializa; sin callback se conserva el
contrato `support-created` existente. El valor devuelto por el callback se
ignora, y cualquier excepción se reduce a un código de error mientras el
coordinator reconcilia el run. Esto habilita una composición posterior, pero no
ejecuta todavía executor, bridge o captura.

## Composición V2 hasta el executor bloqueado

El runner LAB puede encadenar la creación support, fixture en marcha, proxy
conectado y listo, creación del executor y attach runtime. Cada lectura usa IDs
completos del mismo run y el cleanup existente con verificación de ownership.
El resultado es una capacidad interna con recibo seguro, cierre del run y una
transferencia one-shot del proceso ya adjunto. Aún no envía bytes de protocolo,
no inicia Chromium y no navega por un dominio.

Los contratos LAB **398/398**, lint y typecheck pasan. Son comprobaciones de
código con adaptadores controlados: el smoke real de Docker/Chromium sigue
pendiente porque el daemon no está accesible en esta sesión.

## Arranque del puente duplex V2 en fixture sintética

El LAB puede adoptar el mismo proceso ya adjunto, revalidar redes, containers y
los dos procesos Node bloqueados, y solo entonces enviar el frame `start` al
puente. El target está fijado a `scan-<runId>.example.net` por el proxy privado
de la fixture. El inicio protocolario lanza el navegador, pero esta etapa no
envía checkpoints ni navega; el bridge expone únicamente operaciones de captura
controladas y cleanup del run.

Contratos focales del runtime y del duplex: **21/21**; suite LAB **410/410**;
lint y typecheck pasan. La suite usa adaptadores y snapshots sintéticos; no se
probó Docker/Chromium real ni se conectó el camino a Worker/API productivos.

## Host-flow de rechazo sobre el mismo bridge

El handle protocol-ready del LAB puede continuar el flujo V2 de rechazo sin
volver a adjuntar el proceso ni repetir la comprobación de topología y el frame
`start`. `runRejectBranch(client)` recibe explícitamente el cliente Luna, se
puede ejecutar una sola vez y devuelve solo el estado de consentimiento, los
estados/conteos de checkpoints y causas técnicas permitidas. No devuelve
capturas, prompts, frames ni hechos brutos. El rechazo solo puede actuar sobre
la interfaz de la fixture sintética.

Las pruebas focales del host-flow pasan **15/15** y las del contrato de
composición duplex **10/10**, incluida la importación compilada y recorrido del
host-flow real con eventos sintéticos; build, lint y typecheck pasan. La suite
LAB pasó **420/420** al habilitar listeners loopback locales. No se ejecutó
Docker/Chromium real ni una petición real a Luna, así que el recorrido completo
sigue pendiente de ese smoke.

## Ejecutar el rechazo V2 de la fixture

Con Docker local sano, la imagen base fijada disponible y `OPENAI_API_KEY`
configurada en el entorno del proceso anfitrión, se puede iniciar un solo
recorrido sintético con:

```sh
pnpm --filter @desarrolloseguro/worker lab:reject-v2
```

La CLI crea UUID distintos, presupuesto compartido de 16 MiB y deadline para el
recorrido. La clave se usa únicamente en el host para la petición Luna con
esfuerzo `high`; el cliente Docker proyecta un entorno limitado y no la recibe.
La salida contiene solo etapa/código o estado de rechazo y checkpoints. Al
terminar verifica cleanup del runtime y elimina la imagen solo si demuestra su
ID, ownership y ausencia. No se ha ejecutado todavía esta CLI con Docker ni ha
hecho una petición Luna real; los contratos solo prueban su orquestación con
adaptadores sintéticos.

El comando solo devuelve exit code cero si la fixture produce un rechazo
confirmado, la acción queda aplicada, el checkpoint posterior está completo y
los hechos saneados muestran la solicitud inicial HTTPS y la navegación
documental posterior en el mismo hostname sintético, con respuesta 200. La
fixture envía el formulario GET; no usa un redirect HTTP. El contrato de
navegación elimina las rutas, por lo que la comprobación acredita host, esquema,
secuencia y estado, no la ruta exacta. La CLI solo expone un booleano de
verificación y no imprime host ni URL. Si falta alguno de los hechos, el
rechazo no se confirma o falta cobertura posterior, devuelve
`capture_observation_incomplete` y exit code distinto de cero, aunque el cleanup
sí se complete.
