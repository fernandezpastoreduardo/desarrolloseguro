# Integración LAB real de Playwright/CDP V2

## Propósito y alcance

Conectar `createPublicAuditCapturePlaywrightCdpAdapterV2` con Chromium real
dentro del LAB sintético V2. La aceptación demuestra una ventana real
`begin()` → navegación HTTPS sintética con redirect → `snapshot()` mediante
una `CDPSession` de Playwright, TLS normal validado y cleanup completo.

El LAB actual prueba Chromium/Playwright, TLS y el proxy/fixture aislados, pero
su `browser-entrypoint.mjs` observa respuestas con listeners Playwright y no
importa el adaptador TypeScript. Añadir este caso como escenario complementario
sin debilitar los tres escenarios de certificado existentes.

No conectar opener, Worker, cola, API, persistencia, Luna ni producción. No
implementar clicks, consentimiento, interacción con formularios, tráfico real
ni URL externa. Mantener el fixture, destinos sintéticos y allowlist actuales.

## Artefactos compilados y contexto curado

El contexto sigue siendo temporal y curado. No montar workspace,
`node_modules`, `.pnpm-store`, socket Docker, secretos o rutas del host en el
contenedor. Sin nuevas dependencias, restauración de paquetes o pull de la
imagen base.

Añadir al contexto únicamente estos módulos runtime compilados del Worker:

- `apps/desarrollo-seguro/worker/dist/public-audit-capture-playwright-cdp-adapter-v2.js`
- `apps/desarrollo-seguro/worker/dist/public-audit-cdp-observation-v2.js`
- `apps/desarrollo-seguro/worker/dist/public-audit-navigation-facts-capture-v2.js`
- `apps/desarrollo-seguro/worker/dist/public-audit-capture-facts-row-budget-v2.js`
- `apps/desarrollo-seguro/worker/dist/public-audit-capture-budget-ledger-v2.js`
- `apps/desarrollo-seguro/core/dist/scan-policy.js`
- `apps/desarrollo-seguro/core/dist/security-header-evidence.js`
- un `core/dist/lab-entry.js` generado en el contexto que solo reexporta
  `normalizeHostname` y `assessSecurityHeaders` desde los dos módulos Core
  anteriores
- `apps/desarrollo-seguro/core/package.json` reducido a metadata runtime que
  exporta `./dist/lab-entry.js`

Worker adapter, observer y parser solo consumen `normalizeHostname` y
`assessSecurityHeaders` del Core. El barrel real `dist/index.js` reexporta
decenas de módulos, incluyendo módulos privados y 73 `.spec.js` emitidos por el
build. No copiar ese barrel ni el árbol completo. El shim mínimo `lab-entry.js`
resuelve el mismo import de paquete del Worker y reexporta exclusivamente esas
dos funciones desde los módulos compilados reales. Así el LAB no ejecuta ni
incluye código de auditoría privada, tests, `.d.ts`, source o mapas. Core no usa
terceros runtime en estos módulos.

Compilar localmente antes de construir el contexto:

```sh
pnpm --filter @desarrolloseguro/core build
pnpm --filter @desarrolloseguro/worker exec tsc -p tsconfig.build.json
```

El builder debe rechazar archivos ausentes, symlinks, rutas fuera de sus
raíces, artefactos no allowlisted, `node_modules` o configuración local.
Copiar solo los JS enumerados y metadata mínima de Core. El source script set
de la imagen también queda en allowlist exacta; el builder compara inventario y
manifest y falla si falta o aparece un archivo:

- `browser-entrypoint.mjs`
- `build-stage.mjs`
- `chromium-scenarios.mjs`
- `diagnostic-contract.mjs`
- `fixture-entrypoint.mjs`
- `https-fixture.mjs`
- `nss-bootstrap.mjs`
- `proxy-entrypoint.mjs`
- `proxy-policy.mjs`
- `proxy-server.mjs`
- `playwright-package-tree-hash.mjs`
- `verify-adapter-runtime.mjs`
- `verify-playwright-bundle.mjs`

El builder también valida el inventario completo del directorio fuente
`chromium-smoke-v2/` contra su allowlist de fuentes conocida. Incluye scripts
host-only presentes en ese directorio (`build-context.mjs`, `certificates.mjs`,
`cli.mjs`, `docker-cli.contract.mjs`, `docker-cli.mjs`, `docker-plan.mjs`,
`docker-runner.mjs`, `network-addresses.mjs`, `playwright-bundle.mjs`,
`runner-contract.mjs` y `run-smoke-lab-v2.mjs`) y los excluye del contexto de
imagen. `diagnostic-contract.mjs` contiene únicamente el schema allowlisted y
sus sanitizadores; no importa módulos host ni planner Docker. El plan de
cleanup `runner-contract.mjs` sigue siendo host-only porque depende de
`docker-plan.mjs`. El hasher puro
`playwright-package-tree-hash.mjs` es compartido con el verificador runtime y
se incluye en la lista de scripts runtime fijados. Una fuente nueva,
un symlink, directorio o archivo no reconocido debe fallar el builder hasta
actualizar explícitamente la allowlist y sus contratos.

Generar un manifest con SHA-256 de cada Worker/Core/script runtime, del shim y
package metadata reducida, e identidad/versiones de contrato y Playwright
fijado por LAB.
En build de imagen y al iniciar el browser entrypoint, verificar el inventario
exacto y todos los hashes **antes de importar** cualquier módulo Worker/Core;
después importar realmente las exports ESM del adapter y Core. La imagen corre
como UID no root. Docker recibe solo el contexto temporal, sin montaje del
workspace y sin egress runtime.

Se mantiene la instalación previamente autorizada de `libnss3-tools` durante
build LAB. El acceso a repositorios Ubuntu durante ese build no habilita egress
del contenedor en ejecución ni forma parte del tráfico de Chromium.

### Diagnóstico cerrado de etapas de imagen

Cada instrucción `RUN` del Dockerfile V2 debe invocar `build-stage.mjs` con una
etapa allowlisted. La primera copia del wrapper se hace explícitamente desde el
contexto curado a `/tmp/build-stage.mjs` antes del primer `RUN`; así la etapa de
paquetes no presupone que los scripts runtime ya se hayan copiado. El wrapper ejecuta las órdenes con argumentos separados,
captura y descarta stdout/stderr del proceso hijo en memoria y, si falla,
emite únicamente uno de estos markers y termina con código no cero:

- `lab_build_os_packages_failed`: actualización/instalación NSS y limpieza de
  índices apt.
- `lab_build_playwright_verification_failed`: verificación/import del bundle
  Playwright fijado.
- `lab_build_adapter_verification_failed`: preparación de permisos inmutables
  y verificación/import de los módulos Worker/Core.

Las operaciones de permisos se agrupan con la verificación del adapter para
que el Dockerfile no necesite una etapa RUN sin diagnóstico cerrado. `COPY`
usa ownership explícito para UID 10001. Los scripts runtime se copian como
archivos planos con `--chmod=0444` para que el UID/GID del fixture pueda
leerlos aunque el contexto temporal los cree con permisos `0600`; el destino
de la copia es el directorio de runtime, no el árbol de directorios fuente,
para mantener sus permisos de traversal. El runner clasifica estos markers en
códigos de resultado allowlisted dentro de memoria; no imprime ni persiste la
salida bruta de Docker. Los contratos deben cubrir stdout, stderr, ANSI y
fallos de cada etapa, y afirmar que únicamente escapa el marker de etapa.

Para diagnosticar la etapa Playwright sin exponer texto de proceso, el
verificador reduce sus fallos a los subcódigos cerrados
`playwright_bundle_manifest_invalid`, `playwright_bundle_import_invalid`,
`playwright_bundle_package_resolution_invalid`,
`playwright_bundle_package_version_invalid` y
`playwright_bundle_package_hash_invalid` (más
`playwright_bundle_verification_invalid` como fallback). El wrapper puede
leer ese marker JSON acotado solo en memoria y emitir uno de estos markers de
build, sin texto adicional: `lab_build_playwright_manifest_invalid`,
`lab_build_playwright_import_invalid`,
`lab_build_playwright_resolution_invalid`,
`lab_build_playwright_version_invalid`, `lab_build_playwright_hash_invalid` o
`lab_build_playwright_verification_failed` como fallback. No se incluyen
rutas, errores, stack ni salida original.

El browser job mantiene el último estado de etapa en memoria y conserva los
diagnósticos ya obtenidos si una preparación posterior falla. Emite códigos
cerrados para `scenario_plan_failed`, `launch_plan_failed`,
`nss_plan_failed`, `nss_home_create_failed`, `browser_context_failed`,
`adapter_start_failed`, `adapter_navigation_failed`,
`adapter_snapshot_failed` y `adapter_cleanup_failed`, usando sus stages
`browser_setup`, `browser`, `adapter_cdp` y `nss` correspondientes. Ningún
catch de preparación debe colapsar a `capture_failed` si conoce la etapa; nunca
propaga el error original.

El runner host conserva cada línea JSONL saneada del browser antes de comprobar
exit code y cobertura esperada, tanto para salida 0 como no cero. La salida
cruda, stderr y líneas que no cumplan el contrato se descartan; los diagnósticos
válidos anteriores a una línea inválida se conservan. `docker start --attach`
clasifica la salida únicamente como vacía (`browser_output_empty`), JSONL
inválido (`browser_output_json_invalid`) o diagnóstico fuera del schema
(`browser_diagnostic_schema_invalid`). Cada caso publica el diagnóstico seguro
correspondiente además de las observaciones válidas ya saneadas. Si Chromium
termina con código no cero después de emitir evidencia válida, se conservan esas
observaciones y se añade `browser_process_failed`. Ese diagnóstico puede incluir
solo `processOutcome: { oomKilled, runtimeErrorPresent, exitCodeClass, stderrClass }`.
`oomKilled` y `runtimeErrorPresent` son booleanos derivados de Docker Inspect;
`exitCodeClass` pertenece al enum `0`, `permission_denied`,
`command_not_found`, `aborted`, `killed`, `crashed`, `other_nonzero` o
`unavailable`. `stderrClass` se calcula solo en memoria desde el stderr
capturado por `docker start --attach` y pertenece al enum `empty`,
`module_resolution`, `syntax_error`, `permission_denied`,
`shared_library_missing`, `sandbox_failure`, `other_nonempty` o `unavailable`.
Si el texto parece diagnóstico de Docker CLI no relacionado con Chromium y no
coincide con un patrón conocido, se clasifica como `other_nonempty`. El texto
de `State.Error` y el stderr nunca se conservan ni imprimen. El runner prefiere
la proyección de `start --attach` a la de `docker wait`, que no recibe ese
stderr. Si el JSONL es válido pero falta una observación requerida, se añade
`browser_observations_incomplete`. Nunca se retienen ni imprimen fragmentos,
bytes o texto de líneas inválidas.

Después de aceptar todas las observaciones del browser, la verificación final
de topología conserva un diagnóstico separado para cada assertion:
`network_plan_invalid`, `container_identity_invalid`,
`fixture_membership_invalid`, `proxy_membership_invalid`, `proxy_bind_invalid`,
`browser_membership_invalid`, `published_ports_detected`,
`container_lifecycle_invalid` e `image_ownership_invalid`. El JSONL incluye
primero las observaciones browser ya saneadas y después el primer diagnóstico
topológico fallido. Los campos de Docker Inspect se comparan solo en memoria;
nunca se publican IPs, nombres, labels, IDs, estados sin reducir ni mensajes
del daemon.

En el host, la creación del contenedor browser, `docker start --attach` y
`docker wait` son subetapas distintas. Un fallo sin clasificación Docker
específica produce `browser_container_create_failed`,
`browser_container_start_failed` o `browser_container_wait_failed`; un código
Docker ya allowlisted conserva su diagnóstico más concreto. La salida cruda y
stderr nunca se conservan ni imprimen.

## Escenario de integración

Extender `browser-entrypoint.mjs` con un caso aparte del TLS smoke:

1. Crear BrowserContext nuevo con `ignoreHTTPSErrors: false`, Page e identidad
   sintética con UUIDs distintos. Crear row budget para ese análisis y ledger
   de 16 MiB.
2. Construir el adapter con la Page real, hostname sintético run-scoped,
   reserva ligada al ledger, AbortSignal del runner y TLS normal acreditado por
   el BrowserContext creado.
3. Abrir la atribución permitida `reject / before_consent / initial` con
   `begin()` antes de navegar.
4. Navegar solo al endpoint sintético HTTPS existente que devuelve 302 a la
   ruta final del fixture y luego 200. No usar `setContent`, mocks CDP ni
   Internet. Ambas solicitudes deben pasar por el alias de proxy y la política
   allowlist actuales.
5. Obtener `snapshot()` y clasificar su aceptación con el primer criterio
   fallido, en este orden fijo: identidad (`adapter_snapshot_identity_invalid`),
   dos documentos principales 302/200 (`adapter_snapshot_documents_invalid`),
   secuencias crecientes (`adapter_snapshot_document_sequence_invalid`),
   hostname/esquema HTTPS del final (`adapter_snapshot_final_document_invalid`),
   destino y seguimiento de redirect (`adapter_snapshot_redirect_invalid`),
   ordinal de conexión (`adapter_snapshot_connection_sequence_invalid`),
   correlación TLS↔conexión (`adapter_snapshot_tls_connection_mismatch`),
   validez TLS/SAN/protocolo (`adapter_snapshot_tls_invalid`), cobertura
   (`adapter_snapshot_coverage_incomplete`), hechos de navegación
   (`adapter_snapshot_navigation_incomplete`), cabeceras booleanas
   (`adapter_snapshot_headers_invalid`) y canary/sanitización
   (`adapter_snapshot_sensitive_data_detected` o
   `adapter_snapshot_sanitization_failed`). Un rechazo de `snapshot()` produce
   el código fijo `adapter_snapshot_error`. Un snapshot que cumple todo produce
   `adapter_cdp_redirect_observed`. El clasificador no conserva ni devuelve el
   snapshot, error, URL, texto de canary ni detalles de la condición; solo
   `{accepted, code}`. Afirmar solo señales realmente entregadas por
   Chromium/CDP; las demás permanecen unknown/incomplete.
   El control de payload usa allowlist de claves exactas, no denylist. A nivel
   superior admite `analysisId`, `runId`, `requestId`, `requestedHostname`,
   `branch`, `phase`, `checkpoint`, `observedAt`, `network`, `tls`, `headers`
   y `navigationFacts`. `network` y `tls` contienen solo `coverage` y su array
   `events` o `facts`; una cobertura contiene `status` y `causeCode`. Un hecho
   de red admite únicamente `branch`, `sequence`, `documentSequence`,
   `connectionSequence`, `phaseAtStart`, `checkpoint`, `responsePhase`,
   `hostname`, `scheme`, `resourceType`, `isMainDocument`, `outcome`,
   `statusCode`, `redirect`, `securityHeaders` y `observedAt`. `redirect`
   admite solo `toHostname`, `toScheme`, `followed`; `securityHeaders` solo
   `hsts`, `nosniff`, `frameProtection`, `referrerPolicy`, `csp`. Un hecho TLS
   admite únicamente `branch`, `connectionSequence`, `hostname`,
   `observedPhase`, `checkpoint`, `protocol`, `certificate`, `hostnameMatch`
   y `observedAt`. `navigationFacts` admite únicamente `contractVersion`,
   `analysisId`, `runId`, `requestId`, `requestedHostname`, `coverage` y `events`;
   sus coberturas contienen `branch`, `phase`, `checkpoint`,
   `status` y `causeCode`, y sus hechos contienen la atribución, `sequence`,
   `kind`, `observedAt`, `responseObservedAt`, `destinationStatusCode`,
   `destinationObservedAt`, `fromHostname`, `fromScheme`, `toHostname`,
   `toScheme`, `statusCode`, `initiatorType`, `sourceSequence` y
   `destinationSequence`. Cualquier clave extra en cualquier nivel, incluidos
   `requestUrl`, `responseHeaders` o `clientIp`, clasifica como
   `adapter_snapshot_sanitization_failed` sin inspeccionar ni exponer su valor.
6. Afirmar que ni output, diagnóstico ni resultado incluyen URL, path, query,
   IP, IDs CDP, texto de fixture, headers no allowlisted, cuerpos, errores,
   stack o secretos.
7. En `finally`, cerrar adapter, BrowserContext y Browser; esperar terminación
   y limpieza LAB existente. También ante fallo/cancelación, ejecutar cleanup y
   emitir solo código seguro.

El adapter es dueño de su sesión CDP/observer. El harness es dueño de
BrowserContext, Browser y navegación. No se adapta el `captureCheckpoint()`
del opener: el escenario llama a `begin()`, navega y llama a `snapshot()`.

## Contratos y validación

### Contratos previos a Docker

- Extender el contrato de `build-context`: solo incluye los módulos Worker
  enumerados, los dos módulos Core especificados, el shim metadata Core,
  bundle Playwright verificado y la allowlist exacta de scripts LAB. Rechaza symlinks/context escape,
  `.env*`, dependencias extra, worktrees y `.pnpm-store`.
- Comprobar imports ESM reales del adapter, observer, row-budget, ledger y
  Core dentro de la imagen. `require.resolve` por sí solo no basta.
- Códigos de resultado `stage/code` allowlisted; nunca propagar excepción,
  URL, stdout bruto o `error.message`.
- Contratos unitarios verifican cada clase del clasificador y un fixture
  completo válido. El código de clase es el primer criterio fallido según el
  orden fijado arriba; ni el resultado clasificador ni el JSONL incluyen el
  snapshot o error original.
- Cleanup del adapter, BrowserContext, Browser y Docker ante éxito, error y
  cancelación. Confirmar ausencia real de todos los recursos propios antes de
  retirar el sentinel.
- Preservar digest de imagen, bundle Playwright, topología, proxy allowlist,
  certificados, NSS aislado por escenario y condiciones cleanup existentes.

### Gates y recorrido

1. Suites focales de contexto, Docker, browser entrypoint y runner.
2. ESLint, typecheck Worker/Core y `git diff --check`.
3. Ejecutar LAB Chromium V2 completo con digest ya local y `--pull=false`;
   no iniciar Docker con contratos, lint o typecheck fallidos.
4. Exigir resultados seguros positivos para redirect/TLS previo, caso nuevo
   adapter/CDP, CA no confiable, SAN incorrecto, proxy readiness/allowlist,
   topología y cleanup.
5. Tras éxito y fallo, comprobar mediante proyecciones Docker allowlisted que
   no queda ningún recurso del run; sentinel y directorios temporales/NSS
   también deben quedar borrados.
6. Ejecutar suites LAB V1 y regresiones privadas. Informar por separado unit,
   integration, Chromium/LAB y resultado cleanup.

## Límites de evidencia

El éxito demuestra que el módulo TypeScript real se cargó en el contenedor y
que observó navegación sintética real de Chromium/CDP por proxy/fixture LAB.
No demuestra captura completa del producto, consentimiento, cookies,
almacenamiento, payloads, WebSocket, beacon, iframes, workers, scripts
diferidos, DNS real, identidad de terceros, Luna, score, persistencia, API,
coste, rendimiento o producción. Ninguna de esas coberturas puede marcarse
completa con este smoke.
