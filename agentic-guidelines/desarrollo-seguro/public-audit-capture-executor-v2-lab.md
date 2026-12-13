# LAB Chromium del executor público V2

## Objetivo y límites

Añadir un recorrido de laboratorio, reproducible y aislado, que ejecute el
entrypoint de rechazo V2 real dentro de Chromium y compruebe el protocolo
duplex desde `start` hasta `closed`, EOF y salida del proceso. Usa el runtime,
observador CDP y executor compilados de Worker; no sustituye el smoke de
Chromium/TLS existente, que sigue comprobando su propio seam.

Este incremento no conecta el opener con solicitudes productivas, el Worker
loop, Luna/API real, persistencia, score ni informe. Las decisiones del host
son deterministas y solo usan la UI sintética del fixture. No navega a Internet,
no envía formularios y no realiza altas, compras ni acciones destructivas. No
cambia la auditoría privada, entrypoints/protocolos V1, Grumphya, históricos,
sello, certificación o scheduler. No añade dependencias npm.

El LAB debe ejecutar el artefacto exacto
`apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint-v2.js`.
No puede sustituirlo por el smoke browser entrypoint, un mock, un fixture de
resultado, ni el entrypoint V1.

## Componentes autorizados

- Mantener intactos el smoke `chromium-smoke-v2` y el wrapper NSS usado por
  V1. Añadir un wrapper NSS específico V2, o una abstracción que siga
  allowlisteando ambos artefactos por rutas exactas sin cambiar el
  comportamiento V1.
- Curar dentro del contexto efímero el entrypoint V2 compilado, todos sus
  módulos Worker/Core requeridos y los manifiestos de hash correspondientes.
  El verificador debe rechazar cualquier archivo faltante, adicional o con hash
  distinto. Copiar solo la lista cerrada requerida; no montar `dist/`, el repo,
  `node_modules` del host ni secretos.
- Usar la imagen local ya fijada
  `mcr.microsoft.com/playwright:v1.65.0-noble@sha256:9beb546099e11f52d62e505537914870e01a67e0e6b00ae41da4775324e73dbe`;
  inspeccionar antes que ese digest ya existe localmente y no tirar de una
  imagen remota. Copiar `playwright` y `playwright-core` versión `1.65.0` desde
  el store local de pnpm mediante el bundle verificado que usa el smoke V2 y
  conservar sus hashes/integridad del lockfile. El contexto no copia
  `node_modules` del host ni instala paquetes npm. La imagen V2 LAB puede añadir
  `libnss3-tools` conforme a la autorización ya concedida solo para LAB. No
  desactivar validación TLS ni usar flags de Chromium que la relajen.
- La CA y hoja TLS son aleatorias por ejecución; la CA vive solo en el host del
  LAB y el certificado hoja solo en el fixture. El wrapper crea una base NSS
  privada a la ejecución, instala únicamente esa CA de LAB y verifica su uso
  antes de arrancar el entrypoint V2.
- Reusar las reglas cerradas de redes egress del LAB. Browser únicamente en la
  red interna autorizada; su único destino de red es el proxy fijo. El proxy
  permite solo el hostname y puerto TLS sintéticos de esta ejecución hacia el
  fixture. No abrir puertos al host ni a Internet, no montar Docker socket y no
  conceder egress directo.

## Fixture y guion determinista

1. Asignar identidad y hostname únicos de la ejecución bajo el namespace
   sintético ya permitido por los contratos LAB; crear CA/leaf con SAN exacto,
   fixture HTTPS local y proxy limitado al alias/puerto del fixture. El
   certificado incorrecto o un CA no confiable deben fallar con TLS normal.
2. Servir una página accesible y determinista con un banner de consentimiento
   y un control inequívoco `Reject all`. El control es un botón en un formulario
   de método `GET` que apunta a la ruta exacta `/consent/reject` del mismo
   fixture. Esa ruta devuelve una página de confirmación determinista y una
   cookie opcional, `lab-consent=reject`, marcada `Secure; HttpOnly; SameSite=Lax`
   y limitada al host/ruta del fixture. El navegador no envía datos del usuario;
   el GET solo ocurre dentro del LAB y no muta recursos externos. No usar JS,
   POST, scripts, URLs de terceros, ni navegar a enlaces fuera de la URL inicial
   salvo ese envío local del formulario sintético autorizado. El caso negativo
   no confirmado no hace clic ni genera la petición/cookie.
3. Crear el executor con `docker create --interactive --pull=never`. Antes de
   iniciar ningún proceso, normalizar las redes con
   `verifyLabExecutorV2PreStartNetworkInspection(plan, rawNetworks)` y validar
   juntos fixture/proxy `running`, executor `created`, hardening y endpoints
   mediante `verifyLabExecutorV2PreStartInspections(...)`. Solo ese recibo
   compuesto se pasa a `createLabExecutorV2DockerStartArguments`. Adjuntar el
   ID completo con `docker start --attach --interactive`. Esto arranca el wrapper
   V2, no Chromium: el wrapper espera el primer frame del protocolo en stdin
   binario; stdout permanece binario y stderr separado. El host no envía todavía
   `start`.
4. Inspeccionar de nuevo executor y redes. Exigir estado `running`, endpoints
   efectivos, aliases y DNSNames exactos y correlación de IDs, MACs e IPs entre
   `docker container inspect` y `docker network inspect`. Solo tras aprobar esta
   segunda puerta el host envía el frame binario `start` con target HTTPS del
   fixture, identidad, deadline monotónico, hostname, proxy, perfil
   `public-audit-v1` y rama `reject`.
5. Verificar `ready`; solicitar checkpoint 0; aceptar `budget_reserve` solo
   mediante el ledger de prueba acotado y devolver `budget_grant` concordante.
   El host valida identidad, secuencias, atribuciones, correlación y límites de
   cada frame antes de aceptar payloads.
6. Leer hechos iniciales saneados y un único prompt. Validar que la imagen
   correlacionada está disponible y es PNG dentro de límites. Enviar una
   `consent_decision` determinista, correlacionada con ese prompt, que autorice
   únicamente el control semántico `Reject all`; no aceptar selector, script,
   coordenada ni instrucción desde la página.
7. Exigir exactamente un `consent_action_result` `applied` con `causeCode:null`
   antes de `checkpoint_complete(0)`, con conteo de consentimiento y cobertura
   coherentes con el protocolo. El host solo solicita checkpoint 1 después de
   validar ese resultado. La navegación posterior permanece en la misma Page y
   BrowserContext.
8. Solicitar checkpoint 1; validar hechos `reject/rejected/after_action`,
   continuidad de la observación, conteos y cobertura contra el resultado del
   fixture. El LAB no convierte fuentes todavía no implementadas en completas.
   Enviar `close` y exigir `closed`, EOF en frontera de frame, proceso con
   código 0 y cleanup confirmado. No aceptar bytes o frames posteriores al
   terminal.
9. Ejecutar al menos un caso negativo donde la decisión no esté confirmada o
   no haya imagen: el executor debe informar `not_applied` con causa permitida,
   completar checkpoint 0 como incompleto, cerrar limpiamente y nunca aceptar
   índice 1. Añadir casos de TLS host incorrecto y CA no confiable; deben
   terminar con causa estable y cleanup verificado, sin relajación TLS.

La observación de cabeceras permanece incompleta hasta definir su DTO
propietario en el contrato de frames. No inferir filas `headers` a partir de
campos de `network` ni contar filas que no fueron enviadas. El LAB puede
verificar las cabeceras existentes dentro del checkpoint local, pero no
serializarlas como source independiente.

## Aislamiento, recursos y diagnóstico

- Crear recursos con `runId` único y labels de propiedad. Cada recurso tiene un
  único responsable de cleanup. No eliminar imágenes base compartidas.
- El plan puro V2 reserva exactamente estas redes internas por ejecución:
  `public-audit-v2-fixture-${runId}` y
  `public-audit-v2-browser-${runId}`. Sus labels son exactamente
  `org.desarrolloseguro.lab.run=${runId}` y
  `org.desarrolloseguro.lab.role=fixture-network|browser-network`.
- Los containers se llaman `public-audit-v2-fixture-${runId}` (rol `fixture`),
  `public-audit-executor-v2-${runId}` (rol `public-audit-executor-v2`) y
  `public-audit-v2-proxy-${runId}` (rol `proxy`); cada uno usa los mismos dos
  labels con su rol correspondiente (`org.desarrolloseguro.lab.run` y
  `org.desarrolloseguro.lab.role`). La fixture pertenece solo a
  `fixture-${runId}`, el executor solo a `browser-${runId}` y el proxy a ambas;
  por tanto, el proxy es el único peer compartido. La fixture declara solo el
  alias `public-audit-v2-fixture` en su red y el proxy solo declara
  `public-capture-proxy` en la red del browser, conforme a la URL fija que
  valida el entrypoint compilado. No se asignan aliases al
  executor ni al proxy en la red de fixture.
- La política del proxy permite un solo túnel TLS: el hostname
  `scan-${runId}.example.net`, puerto 443, dirigido al alias de fixture en el
  puerto 8443. El browser solo alcanza el proxy por `browser-net`; no tiene
  membresía, ruta ni alias hacia la red de fixture.
- Esta topología es deliberadamente fixture-only y no tiene egress público.
  No se puede usar para navegar a dominios auditados. La captura pública real
  requiere un plan de proxy/egress separado que preserve el bloqueo de salida
  directa del browser y autorice destinos con las reglas SSRF vigentes.
- Antes de abrir Chromium, el runner compara la inspección local normalizada
  con el plan canónico: nombres, roles, labels, membresía, aliases, redes
  `internal` y ausencia de puertos publicados deben coincidir exactamente.
  Cualquier peer, red, alias, etiqueta o puerto adicional invalida el plan y
  bloquea el proceso. La inspección no se toma de una respuesta del contenedor.
- Para redes, la fuente es la respuesta cruda de `docker network inspect` sobre
  las dos redes del run. Se acepta el esquema Docker de red local con `Id`,
  `Name`, `Created`, `Scope`, `Driver`, `EnableIPv4`, `EnableIPv6`, `IPAM`,
  `Internal`, `Attachable`, `Ingress`, `ConfigFrom`, `ConfigOnly`, `Containers`,
  `Options` y `Labels`, con `Status` opcional y sin otros campos desconocidos.
  El builder y el futuro runner primero validan de forma pura cualquier override
  `DOCKER_API_VERSION` presente antes de invocar el CLI. Después resuelven el
  endpoint efectivo de Docker: `DOCKER_CONTEXT` prevalece sobre `DOCKER_HOST`;
  con contexto explícito inspeccionan su metadata local, sin contexto explícito
  ni `DOCKER_HOST` inspeccionan el contexto actual, y si solo hay `DOCKER_HOST`
  validan directamente ese valor. El endpoint debe ser local `unix://` o
  `npipe://`; se rechazan `tcp://`, `ssh://`, esquemas malformados y cualquier
  endpoint no local antes de inspeccionar imágenes, construir o crear recursos.
  Luego `docker version` debe reportar Server `APIVersion >= 1.51` y la versión
  efectiva (override si existe, Server si no) debe ser compatible con ese
  Server. Este preflight ocurre antes de crear contexto/imagen o cualquier
  recurso; la versión mínima expone `EnableIPv4`.
  `Status` se valida cuando aparece y puede faltar en respuestas de engines que
  no lo implementan. `Driver` debe ser `bridge`,
  `Scope` `local`, `EnableIPv4` true, `Internal` true, `EnableIPv6` false,
  `Attachable` e `Ingress` false, `ConfigOnly` false y `ConfigFrom.Network`
  vacío. `IPAM` usa únicamente el driver `default`, una configuración IPv4
  `Subnet`/`Gateway`, y opciones vacías; las opciones de la red también deben
  estar vacías. Si `Status` aparece, solo se permite
  `Status.IPAM.Subnets[<subnet IPv4>]` con `IPsInUse` y `DynamicIPsAvailable`
  enteros no negativos; el CIDR debe coincidir con `IPAM.Config`, los recuentos
  deben cubrir los endpoints y la suma debe coincidir con el tamaño del pool.
  `Status` no puede declarar IPv6 ni subredes adicionales. Los endpoints de
  `Containers` se limitan a
  `Name`, `EndpointID`, `MacAddress`, `IPv4Address` e `IPv6Address` vacío.
  Nombres, IDs, labels, endpoint set, direcciones IPv4 válidas dentro de su
  subred y subredes no solapadas se verifican contra ambas redes; cualquier
  red/peer adicional o dato IPv6 invalida el resultado.
- `docker network inspect` no devuelve aliases del endpoint en `Containers`.
  La inspección de containers contrasta `Aliases` y `DNSNames` por membresía:
  `Aliases` debe ser `null` sin alias explícito o coincidir exactamente con los
  alias del plan; `DNSNames` debe contener solo nombre de container, ID corto y
  alias explícitos. Las MAC del Engine pueden variar, por lo que se valida su
  formato local-unicast y su igualdad exacta entre ambas inspecciones.
- Registrar la identidad de un sentinel ajeno preexistente y no modificarlo ni
  eliminarlo nunca. Crear además un sentinel temporal con label de propiedad de
  este `runId`; después de la prueba, comprobar que el cleanup no lo afectó,
  eliminar exactamente ese sentinel y verificar su ausencia. Inspeccionar que
  no sobreviven containers, redes ni volúmenes owned por el run, y que no se
  crearon imágenes run-owned si el contrato no las necesita.
- Fallo, timeout, abort y fallo de cleanup se distinguen en diagnósticos
  allowlisted por etapa. No escribir URL, HTML, headers, cookies, payloads,
  prompt/imagen, errores crudos, variables secretas o salida Docker arbitraria
  en logs. Limpieza incompleta debe fallar el LAB y conservar suficiente estado
  seguro para operaciones; no reportar éxito parcial.
- El ejecutor no recibe `OPENAI_API_KEY`, token, credenciales de aplicación ni
  acceso de host. No realiza llamadas a Luna ni a ningún servicio externo.
- Usar `--pull=never` para todas las ejecuciones del test. Comprobar la
  presencia de las imágenes fijadas antes de mutar recursos; si falta una,
  terminar antes de iniciar containers y solicitar una preparación explícita
  fuera de este test. Nunca descargar imágenes implícitamente.

## TDD y artefactos a actualizar

Antes de construir o arrancar Docker, añadir contratos que fallen con la
implementación actual y cubran:

1. wrapper NSS V2 exacto: usuario no root, `HOME`, certificado, hostname,
   entrypoint V2, base NSS efímera, cadena certutil y propagación del exit code;
   entrada V1 no se altera.
2. manifiesto/contexto de build: inventario cerrado de JS compilado, hashes,
   ausencia de repo/dependencias/secretos, y rechazo de fuentes extra,
   faltantes o manipuladas.
3. argumentos/plan Docker y proxy: imagen digest ya presente, `--pull=never`,
   dos redes aisladas según roles, opciones de hardening actuales, hostname y
   destino sintéticos exactos, sin puerto público, socket Docker ni egress
   directo.
4. proceso duplex real: frames fragmentados, reserva y grant bloqueantes,
   prompt/imagen/decisión/resultado/ambos checkpoints/cierre/EOF/exit code,
   límites y estados de terminal. El test no pasa si usa stubs en lugar del
   binario compilado.
5. diagnósticos y lifecycle: TLS inválido, timeout, abort, salida temprana,
   protocolo inválido y cleanup fallido con códigos cerrados; sentinel
   preservado y cero recursos run-owned tras los casos limpiables.

Después, actualizar o ampliar los contratos existentes de build de imágenes,
NSS, docker CLI, manifiesto/contexto de runtime, proxy/runner, diagnósticos y
limpieza para incluir V2 sin cambiar V1. Añadir un comando dedicado, por
ejemplo `pnpm --filter @desarrolloseguro/worker lab:chromium-executor-v2`, y su
contrato. No redefinir el comando smoke actual para que aparente cubrir este
proceso.

## Criterios de aceptación y comandos

- Especificación previa y contratos nuevos pasan con fixtures antes del código;
  las fuentes y hashes corresponden al árbol compilado final.
- `pnpm --filter @desarrolloseguro/worker build`, sus pruebas focalizadas,
  `pnpm --filter @desarrolloseguro/worker test:lab`, typecheck, lint y
  `git diff --check` pasan.
- El comando LAB integrado se ejecuta localmente con Docker Desktop, sin pull,
  contra el executor compilado real. Prueba el caso positivo de consentimiento,
  los casos negativos especificados, TLS, proxy, bloqueo de egress, secuencias
  y cuotas, salida final y cleanup/sentinel.
- Repetir `docker ps` y la inspección por labels del run para demostrar que no
  quedan contenedores ni redes; verificar que la base de imagen compartida
  sigue presente y que el sentinel temporal fue retirado.
- Correr la suite Worker completa y repetir el LAB real tras cualquier cambio
  del protocolo, wrapper, artefactos compilados o reglas de cleanup.

Este LAB valida solo el executor de rechazo V2 y su frontera con Chromium.
No es una auditoría de un dominio público, no valida aceptación/retiro,
formularios o fuentes extendidas, no conecta el opener/sesión a producción y no
habilita API, persistencia, publicación de informes, despliegue ni fallback
V1. Esos pasos requieren especificaciones y gates propios.
