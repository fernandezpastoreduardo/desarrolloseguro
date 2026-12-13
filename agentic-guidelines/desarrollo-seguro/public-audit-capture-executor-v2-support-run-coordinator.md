# Coordinador de creación de soporte V2 en Docker local

## Objetivo y límites

Orquestar en LAB la creación segura de sentinel, redes internas y containers
sintéticos fixture/proxy hasta la puerta `support-created`, usando planners,
cliente local, verificadores e infraestructura de cleanup existentes. Esta
unidad no inicia containers, no conecta redes secundarias, no genera tráfico,
no crea Chromium/executor, no llama a servicios externos y no modifica la
auditoría productiva.

El resultado es un manifest con IDs Docker completos para cleanup posterior.
Una respuesta de creación perdida o inválida debe poder reconciliar el recurso
solo por identidad canónica run-scoped y validación estricta; toda duda
preserva el sentinel. La prueba real create/cleanup se hará después de que este
coordinador y su contrato pasen validación local.

## Precondiciones y fase sin mutaciones

- Recibir un UUID v4 nuevo del caller; validar su forma y no reusar UUIDs.
- Crear una sola instancia de `lab-executor-v2-local-docker-client.mjs`;
  exigir preflight de endpoint Unix local o npipe y API Engine soportada, y
  reutilizar ese mismo cliente fijado para creación, reconcile y cleanup. Nunca
  resolver otro contexto entre esas fases, usar Docker remoto ni heredar
  credenciales externas.
- Comprobar antes de mutar que el inventario de containers/redes con el label
  exacto de run está vacío y que no existe el nombre del sentinel. Fallar si
  alguno aparece; no adoptar estado previo.
- Inspeccionar imágenes necesarias por ID inmutable local; para este tramo
  fixture y proxy deben compartir el digest LAB ya curado. Si falta o la
  inspección contradice el ID, detener antes de crear sentinel.
- Generar certificados de fixture en directorio temporal local de permisos
  restrictivos, con SAN exacto `scan-<runId>.example.net`, validados con
  OpenSSL local. No emitirlos a logs ni montarlos salvo read-only en fixture.
- Obtener inventario de subnet/gateway de redes locales y producir el plan IP
  V2; conservar sin alteración redes ajenas. Planificar comandos con
  `createLabExecutorV2NetworkPlan`, `createLabExecutorV2NetworkArguments` y
  `createLabExecutorV2SupportCreateArguments`.
- Si una precondición falla antes de crear sentinel, borrar inmediatamente el
  directorio temporal de certificados y devolver el error seguro; no dejar
  material temporal de un run que no llegó a mutar Docker.

## Mutaciones, orden y recibos

1. Crear primero un sentinel de red bridge local/internal con nombre
   `public-audit-v2-cleanup-sentinel-<runId>` y única label
   `org.desarrolloseguro.lab.sentinel=preserve-until-verified`. Inspeccionarlo
   por ID completo y validar tipo, nombre, driver bridge, scope local,
   internal=true, sin endpoints ni labels run/role. No crear otros recursos si
   esta identidad no queda confirmada.
2. Crear las dos redes planificadas, ambas `--internal`, con labels exactas
   run/role, subnets/gateways asignados, sin peers ni IPv6. Cada salida exitosa
   se admite solo como ID completo de 64 hex (con, como máximo, un LF final),
   seguida de `network inspect` por ID y validación estricta contra el plan.
3. Crear fixture y proxy en estado `created`, con IDs completos, imagen digest
   compartida, sin puertos, log-driver none, hardening exacto, mounts read-only
   del fixture y entorno/command del planner. Cada ID se inspecciona después
   de crear; nunca inferir identidad de la respuesta CLI solamente.
4. Construir el manifest de cleanup exclusivamente con sentinel, redes y
   containers inspeccionados y validados. Obtener snapshots nuevos y producir
   `support-created` con `verifyLabExecutorV2SupportPreStartInspection`; el
   recibo debe reflejar las dos redes vacías y ambos containers `created` sin
   endpoints efectivos.
5. Si el recibo es válido, devolver un handle terminal con `runId`, recibo y
   cleanup ownership-checked de `cleanupLabExecutorV2Support` a través del
   adapter Docker. El caller deberá cerrar ese handle; no inicia servicios.

No se ejecuta `network connect`, `container start`, `docker run`, `docker logs`
ni comandos de shell interpolados. Los argumentos se pasan como argv mediante
el cliente común. Los stdout/stderr de create/inspect se limitan y consumen en
memoria; solo se conservan IDs/proyecciones safe.

## Respuestas ambiguas y recuperación parcial

Docker puede aplicar una mutación y perderse la respuesta CLI. Tras cualquier
error, timeout, output inválido o cancelación posterior al comienzo del sentinel,
el coordinador reconcilia antes de cleanup:

- Para redes/containers, enumerar por label run exacto (`ps --all` para
  containers). Admitir solo nombres canónicos del plan, ID completo y labels
  run/role exactas. Inspeccionar cada candidato por ID y validar su
  configuración relevante contra el planner (imagen, estado permitido,
  hardening, mounts, env, IP/reserva y red); no basta la label para adoptar.
  Como la puerta existente `support-created` valida el conjunto completo, la
  recuperación parcial requiere un verificador/proyección estricto por recurso
  para cada rol, que consuma solo los campos Docker del contrato y falle ante
  deriva; el cleanup adapter por sí solo no prueba configuración suficiente
  para adoptar un recurso de create ambiguo.
- La búsqueda por label no basta para decidir que el run quedó vacío. En
  reconciliación y antes de retirar sentinel, inspeccionar por nombre exacto
  cada recurso canónico esperado (dos redes, fixture y proxy), además de
  enumerar por label. Un nombre canónico presente con ID/config/label ausente,
  incorrecta o no validable es incertidumbre: no adoptar ni borrar ese recurso,
  no declarar inventario vacío y conservar sentinel. Los nombres canónicos
  ajenos fuera de este run no se inspeccionan ni modifican.
- Para sentinel, buscar solo su nombre exacto; aceptar solo label sentinel
  exacta y atributos bridge/local/internal sin endpoints y sin labels run/role.
  El sentinel no lleva label run. No retirar un recurso de nombre coincidente
  con atributos/labels distintos.
- Registrar cada ID desde que quede validado. Si la lista o inspección falla,
  hay nombres/labels duplicados, un candidato no valida, aparecen recursos run
  no canónicos o no puede confirmarse ownership, no mutar los candidatos
  dudosos; preservar sentinel y devolver cleanup incompleto con códigos
  allowlisted para reconciliación operativa.
- Pasar al cleanup existente solo el subconjunto de manifest validado. El
  cleanup puede retirar recursos validados; elimina sentinel únicamente tras
  inventario run vacío, confirmación por inspección exacta de que los cuatro
  nombres canónicos fixture-network, browser-network, fixture y proxy están
  ausentes, containers/redes registrados ausentes y su propia identidad
  confirmada. La comprobación de esos cuatro nombres debe ser una operación
  del puerto de cleanup ejecutada por `cleanupLabExecutorV2Support` justo
  después de verificar inventario run vacío y justo antes de `cleanSentinel`;
  una inspección preliminar del coordinador no cierra la carrera. Ampliar el
  contrato del coordinador/adapter para ese gate. No forzar ni borrar por
  nombre/label. Docker no ofrece una operación atómica que combine la
  inspección con el `network rm` posterior; la revalidación inmediata minimiza,
  pero no elimina, esa ventana TOCTOU.
- El port de cleanup admite `preserveSentinel` explícito. Ante cualquier
  incertidumbre detectada durante reconcile (inventario, nombre canónico,
  identidad o inspección sin validar), el coordinador lo fija en `true`: el
  cleanup puede retirar únicamente IDs ya validados, omite `cleanSentinel`,
  conserva los certificados y devuelve siempre `cleanupComplete:false` y
  `sentinelPreserved:true`. Una respuesta de éxito del port no puede anular
  esta barrera del coordinador.
- Una cancelación no interrumpe el cleanup de seguridad. Informar el motivo
  original separado de `cleanupComplete`, `sentinelPreserved`, inventario y
  códigos de cleanup; nunca convertir cleanup incompleto en éxito.
- Retener certificados temporales mientras cualquier container propiedad del
  run pueda seguir existiendo. Borrarlos solo después de cleanup completo. No
  eliminar imágenes compartidas por este coordinador; su retención/limpieza es
  una tarea separada. Si cleanup queda incompleto, retenerlos hasta una
  reconciliación que confirme que ningún container run-owned puede usarlos.

## API segura

- Entrada de composición mediante puertos inyectados para Docker, reloj,
  filesystem temporal/certificados, planners e inspectores; la función no lee
  `process.env` salvo que el factory Docker local lo haga explícitamente.
- El filesystem expone `prepareCertificates({runId})` y dos retiros separados:
  `removeCertificates({runId,certificateDirectory})` tras cleanup Docker
  completo, y `discardPreparedCertificates({runId,candidateDirectory})` cuando
  el envelope de preparación no pasa validación antes de la primera mutación
  Docker. El port de discard no confía en el resto del envelope ni en UID/GID:
  solo acepta un directorio absoluto, no symlink, bajo el root temporal dedicado
  del LAB y con nombre directo exactamente asociado al UUID. Revalida el
  ownership/root y elimina solo los archivos de certificado allowlisted y ese
  directorio; no recorre subdirectorios ni sigue symlinks. Un candidato que no
  cumple el scope se conserva y se devuelve un código seguro.
- El adapter de certificados usa el área de intercambio local compartida con
  Docker Desktop `/private/tmp` y un directorio dedicado por ejecución:
  `/private/tmp/public-audit-v2-<runId>/certificates`. No reutiliza directorios
  existentes por run. Comprueba con `lstat` el root, run directory,
  certificate directory y sus propietarios/modos antes de operar; ningún
  componente de esa ruta puede ser symlink. El root dedicado y cada carpeta de
  ejecución se crean con modo `0700`. La identidad del fixture sale del UID/GID
  local no privilegiado válido; si no se puede establecer, falla antes de
  mutar Docker.
- OpenSSL se invoca por argv local con `shell:false`, timeout y salida acotada.
  El SAN contiene exactamente `scan-<runId>.example.net`, y el adapter valida
  cadena CA, propósito `sslserver` y SAN antes de devolver éxito. La clave CA,
  CA, CSR, extensiones y serial solo viven durante preparación; se eliminan por
  nombre allowlisted. El directorio preparado contiene exactamente `leaf.pem`
  y `leaf.key`, con modos `0444` y `0400`. El modo `0700` de su directorio
  restringe también los archivos temporales durante la generación.
- `removeCertificates` y `discardPreparedCertificates` no recursan. Revalidan
  ownership y cada componente con `lstat`, aceptan solo archivos regulares con
  nombres de certificado allowlisted, eliminan por `unlink` y retiran solo las
  carpetas run/certificates vacías del scope exacto. Symlinks, archivos
  adicionales, subdirectorios o cambios de ownership/mode hacen fallar el
  cleanup sin seguir ni borrar contenido dudoso.
- Resultado allowlisted con estado `support-created` o `failed`, receipt
  validado cuando exista, `cleanupComplete`, `sentinelPreserved`, proyección de
  IDs/roles confirmados y códigos de error por etapa. No incluir raw inspect,
  argv con rutas/certificados, stdout/stderr, paths, key material ni mensajes
  del daemon.
- `close()` es idempotente y memoiza su operación en curso. Ante cleanup
  incompleto el resultado permite retry/reconciliación; no elimina certificados
  ni sentinel mientras el ownership siga incierto.

## Contratos de aceptación

- Contratos Node con operaciones simuladas ejercitan orden estricto de
  preflight → sentinel → redes → containers → inspection `support-created`;
  éxito no ejecuta start/connect y devuelve IDs completos.
- Simular error antes/después de que cada create se aplique pero antes de
  recibir/parsear el ID; recuperar solo el recurso exacto validado. Probar
  colisión de nombre, label/rol/imagen/config/IP/red incorrectas, salida
  truncada/extra, inventario por label vacío con un nombre canónico ocupado y
  label errónea/ausente, inspect no disponible, cancelación por fase y cleanup
  parcial. En incertidumbre, sentinel permanece y no se mutan recursos dudosos.
  El contrato del verificador por recurso cubre fixtures parciales sin aceptar
  una proyección `support-created` incompleta.
- Probar retries concurrentes de close, certificados retenidos mientras haya
  containers, cleanup ordenado y salida sin secretos/raw.
- Probar envelope de certificados malformado con candidate path válido del
  run: elimina solo los archivos permitidos; path fuera del root, UUID distinto,
  symlink o contenido extra no se sigue ni borra.
- Worker completo, LAB, typecheck, lint y `git diff --check` verdes. No se
  requieren dependencias nuevas.
- Una prueba Docker real de este coordinador se ejecutará después de pasar sus
  contratos, con UUID exclusivo, imagen ya presente, inventario inicial/final
  vacío y límites internos. Esta especificación no autoriza a arrancar
  containers.
