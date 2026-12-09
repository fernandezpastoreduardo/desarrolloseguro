# Inventario de transición de la auditoría pública

## Alcance y reglas de decisión

Este inventario inicia T01 del plan de transición. Abarca los 874 archivos
rastreados en la punta `3e8676585f1dd71541067decbc9cef51e11c5ae6` y da prioridad
a las piezas conectadas con captura, evaluación, presentación y persistencia de
auditorías públicas, así como a sus consumidores privados y operativos.

Una ruta no se retira por su nombre ni por pertenecer a un subsistema público.
Cada consumidor y contrato debe quedar identificado antes de cambiarla. Las
decisiones iniciales son:

- **Proteger:** mantener contratos, rutas, autenticación, datos, dependencias y
  pruebas de auditoría privada.
- **Validar reutilización:** comprobar comportamiento y evidencia de un control
  determinista antes de trasladarlo al motor nuevo.
- **Adaptar:** conservar responsabilidad y consumidores, cambiando el contrato
  cuando la nueva transición lo requiera.
- **Sustituir:** implementar el comportamiento acordado y validar sus
  consumidores antes de retirar la implementación anterior.
- **Retirar después del corte:** borrar una pieza pública solo cuando exista
  reemplazo validado, migración compatible y ausencia de consumidores.
- **Pendiente de traza:** no tomar una decisión de borrado hasta completar la
  búsqueda de referencias, imports, llamadas, rutas y consumidores indirectos.

Este documento es el registro de decisiones de T01, no una autorización para
alterar rutas, contratos o datos existentes. El inventario asigna disposiciones
y consumidores por responsabilidad y patrón. La traza exacta de referencias se
repite antes de retirar cada pieza en T15.

## Punta y condiciones locales

- El plan se preparó sobre `3e8676585f1dd71541067decbc9cef51e11c5ae6`.
  Al reanudar el trabajo, `HEAD` era `fb8aa5deca0a515392aa574b4079765172d9a329`
  y la referencia local `origin/main` ya apuntaba a
  `4733ea2e96e65e5f0e1f71e94fd398abdd4c82c0`.
- `git fetch origin main` no pudo escribir `.git/FETCH_HEAD` por el permiso de
  solo lectura. Se inspeccionó la referencia `origin/main` disponible, se
  compararon sus cambios y se avanzó `main` mediante fast-forward a
  `4733ea2e96e65e5f0e1f71e94fd398abdd4c82c0`, sin conflictos ni solapamiento
  con los cambios locales de transición.
- Desde la base del plan, `fb8aa5d` añade contenido estático de audiencia en la
  portada. `4733ea2` actualiza paquetes del sistema de la imagen Ubuntu del
  navegador de privacidad y documenta esa actualización. La segunda afecta a
  `Dockerfile` y a las puertas locales de imagen; se integró el fixture TLS
  requerido por el smoke y se verificaron build, Chromium aislado, LAB-04 y
  Trivy. Ninguno altera contratos ni rutas de auditoría privada.
- Se leyó `AGENTS.md` del checkout actual y se aplicaron sus puertas; no se
  instalaron dependencias nuevas.

## Cobertura del repositorio

El inventario base de 874 rutas rastreadas se distribuye así: 626 en
`apps/desarrollo-seguro/` (worker 252, persistencia 148, core 99, web 93, API
33 y un fixture de contrato); 112 en `agentic-guidelines/`; 41 en `doc/`; 49
scripts raíz; 23 páginas/recursos de `desarrollo-seguro/`; y el resto en
configuración, Compose/Docker, workflow, lockfile y hooks. Las listas completas
se obtuvieron del índice Git, no de `node_modules`, `dist`, `coverage` ni otros
artefactos locales ignorados.

El corte afecta código TS/TSX de los cinco paquetes, sus pruebas Vitest y
PostgreSQL, Playwright E2E, scripts `.mjs`/shell, `pnpm-lock.yaml`,
`pnpm-workspace.yaml`, configuración TypeScript/Vite/Vitest/Playwright/Sass,
`Dockerfile`, `compose.production.yaml`, proxy/configuración PostgreSQL,
`sonar-project.properties`, Compose y configuración local de Sonar, workflow
CI, páginas estáticas, cinco estilos Sass/SCSS rastreados, tres SVG, la fuente
Fredoka y su licencia OFL. El único logotipo DS rastreado en las dos salidas
(página y app) se conserva; estilos nuevos solo SCSS. La base de patrones de
cookies tiene una licencia separada en
`worker/src/data/OPEN-COOKIE-DATABASE-LICENSE.txt`; revisar y conservar esa
atribución si se reutiliza el catálogo.

## Inventario por responsabilidad y decisión inicial

| Área | Rutas y consumidores identificados | Decisión inicial y razón |
| --- | --- | --- |
| Auditoría privada | `core/src/internal-audit-*`; `worker/src/internal-audit-*`; `worker/src/processor-auditor-*`; `worker/src/worker-composition.ts`; `agentic-guidelines/desarrollo-seguro/internal-audit-contract.md`; pruebas de contrato, runtime y PostgreSQL correspondientes; perfil y servicios privados de `compose.production.yaml` | **Proteger.** Es una ruta independiente con contrato autenticado para Grumphya. El worker público consume además una proyección allowlisted mediante `ProcessorAuditorScanExecutor`; conservar ese acoplamiento de lectura mientras se reemplaza el motor público. Fijar primero regresión de extremo a extremo en T02. |
| Composición del worker | `worker/src/scan-job-processor.ts`, `catalog-aware-scan-executor.ts`, `processor-auditor-scan-executor.ts`, `runtime-coordinator-*`, `worker-composition.ts` | **Adaptar tras trazar.** `ScanJobProcessor` reclama, ejecuta, diagnostica y persiste todos los trabajos públicos; es consumidor de alto riesgo. `ProcessorAuditorScanExecutor` añade transparencia y la proyección privada según hostname. No retirar ni dividir hasta identificar el contrato de orquestación y su regresión privada. |
| Controles deterministas de red y navegador | `worker/src/pinned-*`, `transport-v1-*`, `privacy-egress-*`, `privacy-browser-*`, `public-policy-*`, `performance-*`, `https-fixture-certificate*`, `public-page-response-budget.ts`; `worker/scripts/public-audit-lab/**` | **Validar reutilización control por control (T04–T07).** Sus consumidores incluyen ejecutores, presupuestos, contratos de evidencia, fixtures y gates de laboratorio. No asumir que una prueba existente acredita aislamiento, DNS fijado o captura completa. |
| Catálogos y evaluación pública | `worker/src/data/**`, `privacy-knowledge-*`, `provider-*`, `public-policy-*`; módulos de evaluación de `core/src`; `worker/src/development-security-processor-registry.ts` | **Validar o sustituir según evidencia.** Los catálogos y descubrimientos alimentan evaluaciones, atribución de proveedores y presentación; separar hechos deterministas de interpretación de IA. Mantener licencias y procedencia bajo revisión, sin convertir una IP en identidad. |
| Contratos y progreso | `core/src/public-audit-progress.ts`, contratos de escaneo y observaciones; `api/src/public-scan/**`; `web/src/public-scan-portal/**` | **Sustituir en fases.** API y portal consumen el modelo persistido y el estado del job. Versionar contratos nuevos antes de modificar los actuales y probar compatibilidad de informes históricos. |
| API pública | `api/src/public-scan/**`; módulos y configuración API; rutas `domains/:hostname/status`, `domains/:hostname/analysis-requests`, `reports/:reportId` y `domains/:hostname/history` | **Adaptar después de T03/T12.** El portal, enlaces históricos y automatismos consumen estas rutas. Mantener interfaces hasta que el contrato sustituto y sus consumidores estén probados. |
| Persistencia e históricos | `persistence/src/scan-store.ts`, adaptadores y lectores públicos, `scan-report-writer.ts`, parsers, stores de admission/lease; 85 archivos SQL (`001`–`084`, dos nombres `070_*`) | **Proteger y versionar.** El store es compartido por API y worker; migraciones son historia de datos y no se reescriben para limpiar código. Revisar lectura de informes existentes, proyección privada, leases, cuotas, retención y esquema de nuevas versiones antes de añadir migraciones. |
| Certificación, sello y programación | `persistence/src/report-badge-store.ts`, `public-beta-certification-reader.ts`, schedulers de retención/certificación; `api/src/report-badge/**`; `scripts/check-certification-transition.mjs`; pruebas PostgreSQL y workflows relacionados | **Proteger.** Informes nuevos no deben cambiar elegibilidad, vigencia, reglas de certificación, emisión/verificación del sello ni trabajo programado sin decisión contractual explícita. Verificar por separado durante T12 y corte. |
| Presentación pública | `web/src/public-scan-portal/**`, `web/public/**`, recursos Sass/SCSS y assets del informe; páginas estáticas de `desarrollo-seguro/**` | **Sustituir el informe y preservar consumidores de navegación.** Mantener enlaces, historial, estado de análisis, sello y acceso al portal. Identificar assets usados y conservar el logotipo y acento turquesa; estilos nuevos solo SCSS. |
| Laboratorio y calidad | `scripts/lighthouse-lab.mjs`, `scripts/lighthouse-static-server.mjs`, `worker/scripts/public-audit-lab/**`, `sonar-project.properties`, `compose.sonarqube.local.yaml`, `.env.sonar.local.example`, `.github/workflows/ci.yml`, `scripts/ci-verify.sh` | **Proteger y adaptar.** SonarQube y Lighthouse forman parte de las puertas obligatorias. Reutilizar fixtures solo tras verificar que prueban el nuevo contrato y las restricciones de privacidad. Lighthouse SEO sigue informativo con `/app/` en `noindex`; los umbrales de escritorio y móvil no cambian. |
| Documentación de personas y agentes | `agentic-guidelines/desarrollo-seguro/**`, `doc/**`, `wanna-bes.md`, `README.md` | **Actualizar por fases.** La especificación del motor nuevo vive en `agentic-guidelines/`; documentación de operación/uso terminada en `doc/`; retirar entradas implementadas de `wanna-bes.md`. Las descripciones de la versión anterior no son requisitos del motor nuevo. |
| Dependencias y paquetes | `package.json`, `pnpm-workspace.yaml`, manifiestos de `apps/desarrollo-seguro/*/package.json`, `pnpm-lock.yaml`, imágenes Docker y scripts de build | **Validar relación por consumidor antes de editar.** Mantener las dependencias privadas. No instalar nuevas librerías sin la revisión y autorización de `AGENTS.md`; retirar dependencias públicas solo tras demostrar que no tienen consumidores restantes. |

## Rutas, datos, trabajos y scripts con consumidores

- API pública actual, con prefijo `api/desarrollo-seguro/v1`: `GET
  /domains/:hostname/status`, `POST
  /domains/:hostname/analysis-requests`, `GET /reports/:reportId` y `GET
  /domains/:hostname/history`. El portal web llama a esas cuatro rutas. El
  controlador aplica rate limiting; el servicio valida entrada, alias,
  autorización de nueva revisión, opt-out, historial y proyección.
- API del sello, bajo `/badges`: emisión, verificación y revocación. Consume
  `PostgresScanStore` y estado de certificación; las páginas estáticas
  `sello.html`, `verificar.html`, `verificar.js`, `badge-api.mjs` y
  `badge-widget.js`/`badge-widget.scss` son clientes de esas rutas y se
  preservan.
- Persistencia incluye informes, jobs, dominio/admisión, checks, métricas,
  progreso, resumen/diagnóstico privado, transparencia, comparaciones,
  hallazgos legales, acceso de primera entrada, catálogo de proveedores,
  `ds_beta_certifications`, eventos de certificación y `ds_report_badges`.
  Funciones invocadas por código rastreado: `ds_ensure_fresh_scan`,
  `ds_request_on_demand_scan`, `ds_claim_next_scan`, `ds_update_scan_progress`,
  `ds_fail_scan`, la cadena `ds_complete_scan_with_*`,
  `ds_complete_scan_with_internal_audit_public`,
  `ds_enqueue_due_certification_scans`, `ds_purge_expired_reports` y
  `ds_purge_inactive_public_reports`. Las migraciones SQL son históricas;
  `scripts/check-migration-registry.mjs` verifica su correspondencia con
  `persistence/src/run-migrations.ts`.
- Trabajos públicos: solicitudes `on_demand`, renovaciones de dominios
  monitorizados y auditorías programadas para certificaciones activas. La
  admisión y los leases serializan el worker. Los schedulers separados de
  certificación y retención ejecutan funciones restringidas con rol y conexión
  propios; no cambiar su agenda ni retención para el motor nuevo. Retención de
  evidencia privada (30 días) e informes públicos siguen separadas.
- Decisión de scripts: `scripts/run-development-security-public-audit-lab-01.sh`,
  `...lab-04.sh` y `smoke-public-domain-scan.*` son **adaptar tras validar** para
  el recorrido; `check-internal-audit-config.*`,
  `check-internal-audit-resources.*`, `provision-internal-audit-identity.sh`,
  `test-internal-audit-identity-policy.mjs` y
  `test-internal-audit-route-policy.mjs` son **proteger**. Los scripts de
  migración, certificación y sello quedan **protegidos**; Lighthouse, Sonar,
  sandbox, TLS, Compose, egress, Trivy y CI son **conservar/adaptar por gate**.
  Los scripts de publicación estática y assets se mantienen mientras sus
  páginas consumidoras existan.
- Decisión de documentación: en `agentic-guidelines/desarrollo-seguro/`, los
  contratos privados, las reglas legales y operación/seguridad se **protegen**;
  especificaciones únicamente públicas previas se **marcan para reconciliar**
  al aprobar sus reemplazos. En `doc/`, los runbooks de API/persistencia,
  privacidad, retención, certificación y sello se **protegen y actualizan**; las
  guías que describen solo el informe viejo se reescriben después del corte.
  Ningún documento se borra hasta confirmar su consumidor humano o de agente.

## Trazado actual del recorrido y de los consumidores

El recorrido público actualmente comprobado en código es:

1. `web/src/public-scan-portal/public-scan-portal.tsx` compone la consulta,
   progreso y lectura del informe. Sus políticas de contrato, polling y
   presentación están en `public-scan-*`, los presentadores vecinos y sus
   pruebas dentro de `web/src/public-scan-portal/`.
2. `web/src/public-scan-portal/public-scan-api.ts` consume las rutas de
   `api/src/public-scan/public-scan.controller.ts`: consulta de estado,
   solicitud de análisis, informe por ID e historial. El controlador delega en
   `public-scan.service.ts`, que valida objetivo, consentimiento de solicitud,
   alias, estado, opt-out y proyección pública.
3. La API y el worker comparten `PostgresScanStore`. La API crea/consulta jobs y
   lee informes; el worker reclama leases, informa progreso, registra fallo o
   persiste el resultado completo. `persistence/src/scan-report-writer.ts`,
   `public-scan-row-parser.ts`, los lectores y el store convierten entre filas,
   payloads versionados y proyección pública.
4. `worker/src/worker-composition.ts` crea el store, catálogo, coordinador de
   runtime, cliente del auditor privado, `ProcessorAuditorScanExecutor` y
   `ScanJobProcessor`. Este último controla lease, heartbeat, progreso,
   diagnóstico, validación final y persistencia. El runtime aislado ejecuta los
   controles públicos.
5. `ProcessorAuditorScanExecutor` consulta transparencia de procesadores para
   los dominios propios y, para `grumphya.com`, el resultado privado allowlisted
   mediante `ProcessorAuditorClient`. Solo adjunta al informe público los 14
   estados resumidos; el informe privado completo sigue en el canal/socket y
   servicio separados. La ruta `development-security-internal-audit` de
   `compose.production.yaml` es un trabajo opcional de una ejecución; el worker
   conserva el servicio `development-security-processor-auditor` en el montaje
   normal.
6. La escritura pública pasa por `PostgresScanReportWriter.completeScan` y la
   cadena de funciones versionadas hasta
   `ds_complete_scan_with_internal_audit_public` (migración 037), que valida la
   proyección allowlisted y su asociación con `grumphya.com`. Los lectores
   públicos reconstruyen el resumen y API/portal lo exponen solo para Grumphya.
   En paralelo, `ds_purge_expired_reports`,
   `ds_purge_inactive_public_reports` y `ds_enqueue_due_certification_scans`
   son invocadas por schedulers bajo el rol dedicado; el sello consume el
   informe certificado vigente.

Este trazado confirma que una sustitución no puede borrar `ScanJobProcessor`,
`PostgresScanStore`, el protocolo del `ProcessorAuditorClient`, sus dos
operaciones, la proyección privada ni las rutas y lecturas de sello/certificación
por semejanza de nombre. Se deben validar sus contratos y regresiones antes de
separar o cambiar código compartido.

## Inventario acotado de archivos candidatos

Los patrones de abajo describen el conjunto candidato y asignan una decisión a
cada archivo que coincide. `*.ts` y `*.spec.ts` se mantienen juntos mientras se
valida cada responsabilidad: el código puede sustituirse y la prueba adaptarse,
pero no se elimina una prueba solo porque cambie la implementación.

| Patrón de archivo rastreado | Decisión para cada coincidencia | Consumidor y justificación |
| --- | --- | --- |
| `apps/desarrollo-seguro/web/src/public-scan-portal/**` | **Sustituir por fases**, conservando pruebas de contrato e integración hasta que el informe nuevo las cubra | Composición del portal, búsqueda/URL, polling, solicitud, progreso, ficha, historial, certificado y presentadores. `internal-audit-summary.*` es un consumidor de la proyección privada y queda protegido. |
| `apps/desarrollo-seguro/api/src/public-scan/**` | **Adaptar/sustituir por contrato**; mantener rate limit, validación de dominio, estado, lectura de informes e historial mientras tengan consumidores | `PublicScanController` y su web client; la capa determina qué historial e informe ven las visitas y crea solicitudes. |
| `apps/desarrollo-seguro/api/src/report-badge/**` | **Proteger** | Emisión/verificación/revocación usa la identidad del dominio y el informe certificado vigente; la app pública sirve el widget/verificador. Solo una decisión de certificación aparte puede cambiarlo. |
| `apps/desarrollo-seguro/core/src/{domain-ethics-score,global-score,privacy-score,public-evidence,public-policy-assessment,scan-check-result-policy,scan-evidence-sanitizer,scan-ingestion-policy,scan-policy,scan-profile-contract-policy,scan-target-url,public-audit-progress,scan-failure-diagnostic,scan-hostname-redirect-evidence,security-header-evidence,public-page-response-budget,domain-v5-*}.ts` y pruebas homónimas | **Validar/reemplazar por especificación** según responsabilidad | Consumidos por worker, API, persistencia o portal para controles, nota, evidencia, contratos y diagnósticos; su idoneidad debe probarse individualmente. |
| `apps/desarrollo-seguro/core/src/internal-audit-*.ts` y sus pruebas | **Proteger** | Contrato, auth, firmas, scopes, runner, lector, evidencia privada, nota y resumen. No forma parte del motor público sustituible. |
| `apps/desarrollo-seguro/persistence/src/scan-store*`, `scan-report-writer*`, `public-scan-*`, `scan-admission-*`, `scan-job-lease-*`, `internal-audit-diagnostic-persistence*` | **Adaptar con contratos y lectura histórica** | Consumidos por API/worker; alojan jobs, leases, informes versionados y proyección interna. Store compartido: probar privados e históricos antes de cambios. |
| `apps/desarrollo-seguro/persistence/src/report-badge-store*`, `public-beta-certification-reader*`, `certification-scheduler*`, `retention-scheduler*` | **Proteger** | Persistencia de sello y certificación, programación y borrado de informes son límites del corte; no alterar reglas por la nueva nota ética. |
| `apps/desarrollo-seguro/persistence/migrations/*.sql` (85 archivos: versiones 001–084 y dos nombres `070_*`) | **Conservar historia inmutable**; añadir una migración nueva solo si el contrato aprobado lo exige | `run-migrations.ts` y `scripts/check-migration-registry.mjs` registran y validan todos los nombres completos. Guardan informes, admisión, ejecución, privacidad, certificación y sello; la limpieza de código nunca reescribe migraciones aplicadas. |
| `apps/desarrollo-seguro/worker/src/privacy-*`, `public-policy-*`, `pinned-*`, `transport-v1-*`, `performance-*`, `speed-index.ts`, `lighthouse-mobile-profile.ts`, `passive-page-signals*`, `provider-*` | **Validar reutilización por control**; **sustituir** cuando la prueba de exactitud o seguridad falle | Componen captura, egress, análisis de documentos, proveedores, controles, observaciones y rendimiento. Sus tests y fixtures se conservan como corpus hasta migrar cobertura. |
| `apps/desarrollo-seguro/worker/src/internal-audit-*`, `processor-auditor-*`, `development-security-processor-registry.ts` y pruebas homónimas | **Proteger** | Auditoría privada autenticada, diagnóstico privado y canal de proyección con transparencia; `ProcessorAuditorScanExecutor` es también consumidor público. |
| `apps/desarrollo-seguro/worker/src/{scan-job-*,worker-*,runtime-*,docker-*,executor-*,egress-*,isolated-transport-v1-*}` y pruebas homónimas | **Proteger primero; adaptar tras T02/T04** | Orquestan leases, límites, destrucción de recursos, separación de procesos y salida de red de los trabajos. No son evidencia de que cada control existente sirva al motor nuevo, pero sí infraestructura compartida que exige regresión. |
| `apps/desarrollo-seguro/worker/scripts/public-audit-lab/**`, `scripts/run-development-security-public-audit-lab-*.sh`, `scripts/lab-04-container-state.sh` | **Conservar y adaptar fixtures tras mapear su alcance** | Workflows, pruebas de contratos de red/navegador, fixtures TLS/egress y gates de privacidad consumen estos archivos. No retirarlos hasta sustituir su evidencia de laboratorio. |
| `desarrollo-seguro/*.html`, `*.js`, `*.scss`, `assets/**`; `web/public/**` | **Preservar páginas, logo y verificador; validar assets por uso** | Navegación pública, sello, verificador e identidad visual. La revisión del informe no habilita retirar contenido público no relacionado. El logo actual se conserva; CSS escrito nuevo debe ser SCSS. |
| `compose.production.yaml`, `Dockerfile`, `docker/**`, `scripts/ci-verify.sh`, `scripts/lighthouse-lab.mjs`, `scripts/run-sonarqube-local.mjs`, `.github/workflows/ci.yml`, manifiestos de paquetes y lockfile | **Proteger puertas/servicios privados; adaptar por consumidor** | Build, servicios aislados, schedulers, laboratorio, Sonar, tests y release. Un cambio de paquete se hace solo al retirar su último consumidor público y con los privados verificados. |
| `agentic-guidelines/desarrollo-seguro/**`, `doc/**`, `wanna-bes.md` | **Reconciliar por contenido y versión** | Guidelines antiguas no son requisitos del motor nuevo; conservar reglas de límites/operación aplicables. `doc/` se actualiza al terminar comportamiento nuevo y `wanna-bes.md` solo se limpia de elementos efectivamente implementados. |

El listado exacto por coincidencia se obtiene desde el índice de Git con los
patrones de la columna izquierda. Antes de borrar cualquier coincidencia, la
PR del corte debe aportar la búsqueda de referencias/imports y enlazar su
decisión a la traza de consumidores correspondiente. Esa comprobación puntual
de todos los consumidores directos e indirectos sigue siendo una condición de
T15; no reabre el inventario inicial de T01.

## Trazas pendientes y criterio para T01

1. Revalidar la traza import/call/job/ruta/persistencia de cada coincidencia
   inmediatamente antes de borrarla, incluyendo referencia inversa desde código
   y tests; el inventario asigna ahora una disposición a cada patrón candidato y
   explica su consumidor.
2. Separar consumidores privados de acoplamientos compartidos en worker,
   `core`, `persistence` y API. Registrar cómo se invoca la auditoría privada,
   qué servicios/secretos/volúmenes/redes necesita y qué proyección consume el
   informe público de Grumphya.
3. Identificar las tablas, funciones SQL y políticas de retención asociadas a
   auditorías, informes, certificación y sellos; conservar la cadena histórica
   de migraciones.
4. Verificar configuración local de SonarQube Community y laboratorio
   Lighthouse antes de que las tareas de implementación dependan de esas
   puertas.
5. T01 queda cerrado con el mapa por responsabilidad y patrón candidato. T02
   ejecuta la barrera privada de extremo a extremo; no se cambia código
   compartido hasta que esa evidencia esté disponible.

## Criterios de aceptación de T01

- La punta de `main` y cambios posteriores se reconcilian antes de editar.
- Cada archivo candidato cae en un patrón de inventario con disposición y
  consumidor justificado; la decisión final de borrado requiere revalidar sus
  referencias en el mismo cambio de retirada.
- Rutas compartidas, persistencia histórica, certificación, sello y schedulers
  están trazados hacia sus consumidores y pruebas.
- Se identifican servicios, paquetes, scripts, estilos, assets, rutas API,
  migraciones y documentación que el corte podría afectar.
- T02 tiene una lista concreta de contratos privados y recorridos de regresión
  que debe ejecutar antes de tocar componentes compartidos.

**Resultado T01:** inventario y barrera de cambio definidos; T01 cerrado. La
revalidación puntual previa al borrado sigue siendo una condición obligatoria
de T15, no un permiso para retirar anticipadamente.
