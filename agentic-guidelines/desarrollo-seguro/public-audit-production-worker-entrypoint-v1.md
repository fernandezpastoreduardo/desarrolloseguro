# Entry point del worker público en producción v1

## Alcance del incremento

Añadir un proceso de worker público separado que componga la cola y el
publisher públicos con `createPublicAuditWorkerLoopV1` y el processor
`public-audit-v1`. Este proceso debe poder arrancarse y apagarse de forma
independiente del worker privado. La configuración de producto está apagada
por defecto: sin `DS_PUBLIC_AUDIT_WORKER_ENABLED=true` el entry point termina
sin leer secretos, abrir PostgreSQL, inspeccionar sockets ni iniciar el loop.
Una configuración habilitada pero incompleta es un error de arranque cerrado,
nunca un fallback al worker privado.

Este es un único incremento de ciclo de vida/configuración y composición de
producción. Consume el processor público C3 a través de una factory tipada; no
vuelve a implementar captura, controles, fuentes, Luna, rúbrica ni ensamblaje.
La factory debe ser la composición C3 pública descrita en
[`public-audit-execution-assembly-v1.md`](public-audit-execution-assembly-v1.md).
Si esa factory o alguno de sus módulos de producto no está listo, el arranque
habilitado falla con una causa de configuración allowlisted y no consume jobs.

No modifica ni llama al `worker-entrypoint.ts`, `worker-composition.ts`,
`ScanJobProcessor`, `CatalogAwareScanExecutor`, `ProcessorAuditorScanExecutor`,
`PostgresScanStore`, scheduler, rutas privadas, certificación o sello. No
edita Compose, configuración del runtime coordinator, reglas del firewall,
migraciones o contratos API en este incremento. La activación de solicitudes
públicas HTTP sigue bajo el flag de API independiente y apagado por defecto.

## Interfaces y recursos de producción

El entry point público compone únicamente estos puertos:

- `PostgresPublicAuditJobStore` como `jobStore` de
  `createPublicAuditWorkerLoopV1`: `claimNext`, `renewLease`, `updateProgress`
  y `fail` llaman exclusivamente a funciones públicas dedicadas.
- `PostgresPublicAuditReportStore` como `reportStore`: publica solo mediante
  `publishUnderLease(jobId, leaseToken, report)` y el publisher C4 atómico.
- `createPublicAuditProcessorV1` como processor del loop, mediante la factory
  de producción C3. El mismo `Pool` público puede respaldar ambos stores; el
  pool se configura con `max: 1`, `application_name:
  desarrollo-seguro-public-audit-worker`, timeout de conexión acotado y TLS
  verificado obligatorio en producción.
- `createPublicAuditWorkerLoopV1` como único consumidor de cola. Respeta las
  duraciones acotadas de lease y esperas ya definidas por el loop.
- Clientes Responses públicos ya existentes para interpretación y captura
  visual. El único modelo es `gpt-6-luna`, endpoint y payload permanecen
  constantes, `store: false`, sin herramientas arbitrarias ni estado de
  conversación. El esfuerzo inicial será `low`, como ajuste prudente para el
  piloto; T14 medirá fixtures reales y coste y podrá proponer otro valor.

Los contratos ya preparados para el acceso de PostgreSQL son
[`public-audit-worker-login-role-v1.md`](public-audit-worker-login-role-v1.md)
y `PostgresPublicAuditJobStore`/`PostgresPublicAuditReportStore`. La factory no
puede aceptar ni sustituir las interfaces del worker privado. Los stores
públicos son estructuralmente compatibles con el loop existente y no necesitan
un adaptador que duplique sus operaciones.

## Configuración y secretos

La configuración solo se consulta cuando el flag está explícitamente activo:

- `DS_PUBLIC_AUDIT_WORKER_ENABLED`: únicamente el literal `true` habilita el
  proceso; ausente o `false` lo deja apagado; cualquier otro valor es inválido.
- `DS_PUBLIC_WORKER_DATABASE_URL_FILE` apunta al secreto dedicado que en
  Compose se copiará como
  `/run/development-security-secrets/public-worker-database-url`. La URL debe
  cumplir `public-audit-worker-login-role-v1.md`: usuario
  `ds_public_worker_login`, base `desarrollo_seguro`, host permitido,
  password no vacío, sin query/fragment ni newline. Nunca leer
  `DS_WORKER_DATABASE_URL_FILE`, variable DB directa, o una URL de `ds_worker`.
- `DS_PUBLIC_WORKER_DATABASE_TLS_CA_FILE` apunta a la CA interna ya desplegada
  como `/run/development-security-secrets/database-ca.crt`.
  `NODE_ENV=production` exige TLS y validación de certificado/hostname; no se
  admite desactivarlo mediante una variable.
- `DS_PUBLIC_WORKER_OPENAI_API_KEY_FILE` apunta al secreto nuevo y dedicado,
  con destino de Compose
  `/run/development-security-secrets/openai-api-key`. El secreto fuente se
  llamará `development_security_openai_api_key`, seguirá el directorio
  `DEVELOPMENT_SECURITY_SECRETS_DIR` y solo se montará en el servicio público.
  La composición lo lee una vez desde el archivo, valida que no esté vacío y
  pasa el valor solo a los dos clientes Luna de este proceso. No se exporta
  `OPENAI_API_KEY`, no se conserva en `process.env`, logs, pool, browser,
  coordinator, socket, datos de captura, fuentes o diagnósticos. El proceso no
  imprime el contenido ni el error de lectura del secreto.
- `DS_PUBLIC_AUDIT_CAPTURE_ONLY_SOCKET` y
  `DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_SOCKET` apuntan respectivamente a
  `/run/development-security-public-audit/capture-only.sock` y
  `/run/development-security-public-audit/capture-bridge.sock`; cada endpoint
  tiene UID/GID esperados configurados y validados por sus clientes. Ambos
  paths deben permanecer bajo el directorio dedicado; el cliente sigue
  validando con `lstat` tipo socket, propietario, grupo, permisos `0660` y
  directorio protegido antes de conectar.
- `DS_PUBLIC_WORKER_IDLE_DELAY_MS` y `DS_PUBLIC_WORKER_ERROR_DELAY_MS` aceptan
  solo enteros positivos dentro del límite operativo vigente.

El entry point usa las rutas de archivos en su configuración; no carga
secretos por argumentos, variables directas o mensajes de diagnóstico. El
secreto OpenAI ya autorizado por el usuario queda disponible únicamente en el
proceso público confiable. No se monta en el contenedor coordinator ni en
Chromium; el coordinator sigue con `network_mode: none` y es el único proceso
con acceso al socket Docker.

## Socket, volumen y red

La futura definición de Compose debe crear un volumen con nombre
`development-security-public-audit-runtime`, montado escribible por el
coordinator y de solo lectura por el worker público. Solo esos dos servicios
pueden montar ese volumen. El worker privado, API, scheduler, auditor externo
y contenedores de captura no lo montan. La captura pública se comunica por los
endpoints Unix existentes; el browser continúa sin egress directo y solo
alcanza el proxy de su análisis.

El worker público conserva la red privada interna `development-security-backend`
para PostgreSQL y se conecta además a la red externa ya existente
`development-security-analysis-egress` (`development-security-egress`) para
solicitudes Responses a `api.openai.com`, fuentes registradas y controles
públicos autorizados. No se crea una red de egress nueva ni se conecta el
worker privado a esa red. Se conserva el firewall existente: solo TCP público
80/443, bloqueo de rangos privados/reservados e IPv6 deshabilitado. La política
de aplicación mantiene destinos exactos para OpenAI/fuentes y resolución
fijada, validación SSRF y reautorización por cada salto para dominios medidos.
Esta red de worker no sustituye al proxy por análisis ni habilita acceso de
Chromium a la red compartida.

El servicio público no recibe `/var/run/docker.sock`, capacidades de Docker,
mounts del host, volúmenes de datos de captura ni credenciales privadas. El
servicio privado conserva sus mounts y redes actuales, sin el secreto
`development_security_openai_api_key` ni el nuevo volumen/socket.

## Ciclo de vida

- Al arrancar habilitado, validar todas las rutas/configuración, leer secretos,
  construir un pool público, stores públicos, processor público y loop. No
  reclamar trabajo hasta que todas las dependencias se hayan construido
  correctamente.
- Registrar `SIGINT` y `SIGTERM` con un único `AbortController`. La primera
  señal cancela el loop; las señales repetidas no inician un segundo cierre.
- Esperar a que `run(signal)` se resuelva y complete la limpieza de la claim
  activa. Después cerrar el pool exactamente una vez. Un fallo de cierre se
  comunica con un código categórico y exit status no cero, sin excepción
  textual ni secretos.
- En errores de arranque o ejecución, cerrar todos los recursos que sí se
  crearon y no convertirlos en un fallback a `createScanWorker`.
- No escribir tráfico original en archivos/logs/DB. El tráfico capturado es
  efímero; el informe saneado va al store público bajo lease y sigue la
  retención histórica vigente.

## Aceptación TDD

1. El parser de configuración demuestra apagado por defecto; en ese caso no
   lee secretos ni crea pool/stores/processor/loop. Solo `true` inicia la
   composición. Literales desconocidos y valores inválidos fallan cerrados.
2. Tests de secretos cubren rutas relativas/ausentes, URL privada o con
   identidad incorrecta, CA ausente o inválida, key vacía y archivos ilegibles;
   ningún mensaje, error capturado o log contiene password, API key o cuerpos.
   El pool confirma `max: 1`, TLS obligatorio y `application_name` público.
3. La prueba de composición confirma que los stores públicos se pasan al loop
   y el processor C3 único llega al `createProcessor` del loop. Una claim usa
   solo el perfil `public-audit-v1` y la publicación pasa exclusivamente por
   `publishUnderLease`; una respuesta de processor inválida nunca se publica.
4. Los clientes Luna reciben la clave leída desde el secreto dedicado y
   esfuerzo `low`, mantienen modelo/endpoint fijos, y los tests usan `fetch`
   simulado: no se hace una llamada de inferencia real. La clave no aparece en
   procesos o puertos distintos del worker confiable.
5. El cliente capture-only y bridge usan las rutas dedicadas; tests rechazan
   socket común con el coordinator legacy, path fuera del volumen, propietario
   incorrecto o permisos inseguros. El contrato de infraestructura comprobará
   luego que el volumen solo se monta en coordinator + worker público, nunca
   en el worker privado.
6. Tests de ciclo de vida comprueban `SIGINT`/`SIGTERM`, cancelación de la
   claim en curso, espera de cleanup y cierre idempotente del pool; ningún
   recurso se crea en modo apagado o tras una configuración inválida.
7. Contrato estático de imports demuestra ausencia de imports de composición,
   store, processor, scheduler o cliente de auditoría privados. Un fixture de
   integración ejecuta claim → processor público (puertos controlados) →
   publisher C4 stub → idle/shutdown sin ejecutar código legacy ni OpenAI real.
8. Typecheck, lint, Worker suite, pruebas de contrato y suites de privacidad
   privadas pasan. La integración PostgreSQL pública aislada comprueba claim,
   progress, renovación y publicación; el laboratorio de captura valida los
   dos sockets y el recorrido de navegador por el proxy. Sonar local queda
   verde. CI y deploy se mantienen fuera de este incremento.

## Secuencia de esta tarea

1. Implementar primero el lector de configuración y pool dedicado con sus
   pruebas, sin crear el entry point ni editar Compose.
2. Añadir el entry point/handler de señales, stores y loop con tests de
   inyección y regresión de imports.
3. Integrar la factory C3 únicamente cuando exista completa; comprobar el
   recorrido de processor hasta C4 en PostgreSQL aislado.
4. Tras validar este código y la configuración de secretos, un incremento
   separado añade el servicio Compose, el volumen dedicado y sus pruebas de
   aislamiento. Solo después de que pasen gates locales se contempla CI y
   deploy. La API permanece apagada hasta completar benchmark, informe,
   Lighthouse y el corte acordado.

## Límites

Este incremento no crea/modifica secretos de producción en el host, no hace
llamadas reales a Luna y no activa la ruta de admisión pública. No cambia la
auditoría privada, scheduler, certificación, sello, informes históricos ni
ningún dominio/servicio distinto de Desarrollo Seguro. No añade dependencias.
