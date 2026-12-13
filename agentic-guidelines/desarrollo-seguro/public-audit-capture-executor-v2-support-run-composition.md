# Composición local del soporte LAB V2

## Objetivo y límites

Componer el cliente Docker local fijado, el adaptador de recursos, el adaptador
local de certificados y `createLabExecutorV2SupportRunCoordinator` para obtener
un resultado `support-created` y un `close()` ownership-checked. Esta fábrica
es un límite de composición: no añade política de captura, no inicia ni conecta
containers, no ejecuta Chromium, no envía tráfico, no persiste evidencia y no
modifica la auditoría productiva, los informes, el sello, la certificación, el
scheduler, la auditoría privada ni Grumphya.

El incremento usa una imagen LAB V2 ya presente, identificada por un digest
Docker completo e inmutable. Construirla, descargarla, retaggearla o borrarla
queda fuera de esta fábrica. Si falta la imagen, el coordinador falla antes de
crear sentinel o cualquier recurso Docker.

## Entrada y dependencias

La fábrica recibe `runId`, `imageId` y dependencias locales inyectables de
Docker/filesystem/OpenSSL para contrato. `runId` es UUID v4 minúsculo, nuevo y
no reutilizado; `imageId` es `sha256:` seguido de 64 hex. En producción:

1. Construir exactamente un `createLabExecutorV2LocalDockerClient`, que valida
   endpoint Unix/npipe local y versión compatible de Docker Engine, y fija ese
   endpoint para toda la operación. No se resuelve contexto ni se construye un
   segundo cliente.
2. Construir sin mutación el `createLabExecutorV2SupportResourceDockerAdapter`
   con ese cliente, el plan canónico y el digest de imagen; no pasarle
   `networkAddresses`, porque todavía no existe un inventario IPAM observado.
3. Construir sin generar certificados el
   `createLabExecutorV2SupportCertificates`; sus métodos operan solo cuando el
   coordinador los llama.
4. Pasar los puertos de recursos y certificados al coordinador. Componer su
   puerto `cleanup` en una clausura privada que, al recibir plan, manifest y
   motivo, construye `createLabExecutorV2SupportCleanupDockerAdapter` con el
   mismo objeto `dockerClient` y llama a `cleanupLabExecutorV2Support`,
   reenviando `preserveSentinel` sin alterarlo.

La instancia del cliente nunca forma parte de un DTO o resultado público. La
fábrica no acepta un cliente Docker arbitrario en producción: solo usa el
cliente devuelto por `createLabExecutorV2LocalDockerClient`, comprobado por una
marca de procedencia privada del módulo del cliente (no basta con comprobar que
el objeto tenga un método `run`). Para contratos, se inyectan entorno y
`execFile` simulado al constructor real del cliente; no se sustituye el factory
por un objeto `{run}` arbitrario. Las pruebas verifican que cada adapter recibe
la misma identidad de objeto y que no se realizan resoluciones adicionales de
endpoint/API.

Si una inicialización falla antes de invocar el coordinador, devolver un error
estable y saneado de etapa de configuración, sin causa raw ni datos de entorno.
Como todavía no se generaron certificados ni se mutó Docker, no se invoca
cleanup. Si el coordinador devuelve `failed`, conservar literalmente su
resultado allowlisted y su handle de retry si existe; no reconstruir ni
generalizar la causa.

## Secuencia y responsabilidades

El coordinador es dueño del orden interno:

`preflight → inventario vacío → nombres canónicos libres → imagen por ID →
IPAM/subnets → certificados → sentinel → redes → fixture/proxy created →
receipt support-created`.

El adapter de recursos toma el inventario de redes en `IPAM/subnets`, después
de la inspección de imagen. Cachea una sola lectura/proyección y deriva con el
allocator la asignación del run antes de devolver ese mismo snapshot al
coordinador. El coordinador aplica el mismo allocator al snapshot recibido;
ambas asignaciones deben coincidir. Las operaciones posteriores de creación
validan sus argv contra la asignación que el adapter cacheó de ese snapshot.
No se hace una lectura IPAM en la composición ni una segunda lectura para
autorizar mutaciones. Si el snapshot falla, el adapter conserva el fallo y no
vuelve a consultar dentro del mismo run. Así el orden del coordinador y la
asignación de direcciones dependen de una sola observación del Engine.

La composición únicamente suministra puertos. El cleanup se delega al core y
al adapter ownership-checked; con incertidumbre, `preserveSentinel:true`
permite retirar solo recursos con IDs validados, nunca retira el sentinel,
retiene certificados y conserva `cleanupComplete:false` incluso si un adapter
devolviese una señal contradictoria.

El resultado exitoso contiene solo `status`, `runId`, receipt validado,
proyecciones de roles/IDs y handle `close()`. El fallo contiene los códigos
allowlisted del coordinador, proyecciones verificadas y estado de cleanup. No
exponer cliente, argv, rutas de certificados, stdout/stderr, errores Docker,
objetos de inspección raw, identidad de host, environment, material
criptográfico o secretos.

Operaciones prohibidas en esta fábrica y en su composición:

- `container start`, `container attach`, `network connect`, `docker run`,
  pull/build/tag/remove de imágenes, logs, volúmenes o cambios globales Docker.
- Docker remoto, SDK/daemon desde otro container, shell o interpolación de
  comandos. El CLI se invoca por argv mediante el cliente local fijado.
- Abrir endpoints externos, iniciar SonarQube/Grumphya o alterar servicios de
  otros proyectos.

## Cancelación y fallo

- El `AbortSignal` se pasa únicamente a preparación de certificados y
  mutaciones creadoras según el contrato del coordinador. Lecturas y cleanup
  tienen timeout acotado de 15 segundos por operación y no reciben señal de
  cancelación.
- Si la cancelación sucede antes del sentinel, eliminar solo el directorio de
  certificados validado del run y devolver `support_run_aborted`.
- Si sucede durante o después de una mutación, reconciliar por inventario
  run-label y nombres exactos, validar cada identidad/configuración parcial,
  ejecutar cleanup de IDs verificados y preservar sentinel/certificados ante
  incertidumbre. No declarar éxito a partir de una inspección preliminar.
- Los códigos expuestos permanecen en la lista cerrada definida por el
  coordinador y los adapters. Mensajes de excepciones inferiores no se
  propagan.

## Contratos de aceptación

- Contrato de composición con ports inyectados verifica que se crea una sola
  instancia del cliente, se valida el endpoint local/API antes de la primera
  mutación y se pasa la misma instancia al adapter de recursos y al cleanup.
- Verifica que `cleanupLabExecutorV2Support` recibe el manifest validado, el
  `runId`, el motivo allowlisted y el valor exacto de `preserveSentinel`; no se
  genera otro cliente durante cleanup.
- El recorrido feliz devuelve receipt `support-created` únicamente después
  de que todos los inspectores pasen; `close()` termina con inventario vacío y
  sentinel ausente. El historial de comandos demuestra que no hubo start,
  attach, connect, build, pull ni egress.
- Los casos de endpoint remoto/API no compatible, imagen ausente, conflicto de
  nombre, cancelación, respuesta Docker perdida, identidad/configuración
  inválida, certificado malformado y cleanup parcial confirman cero mutaciones
  prematuras, recovery fail-closed, conservación del sentinel y salida
  redactada.
- Los contratos focales de cada módulo, integración de composición, suite LAB
  completa, Worker completo, typecheck, lint y `git diff --check` pasan antes
  de la prueba real de Engine.
- La prueba real local usa UUID exclusivo e imagen digest ya presente; antes y
  después comprueba inventario run vacío, crea solo las dos redes internas y
  containers fixture/proxy detenidos en `created`, valida receipt, los limpia
  por IDs y confirma sentinel ausente/inventario vacío. No arranca containers
  ni toca otros stacks. Si el Engine responde con texto `not found` distinto a
  los matchers exactos, el contrato falla cerrado y se ajusta tras observar el
  formato local real; no se amplían los matchers de forma genérica.

Esta fábrica no integra attach/readiness ni tráfico TLS/Chromium. Esos pasos
requieren incrementos posteriores ya especificados y sus propias pruebas
integradas.
