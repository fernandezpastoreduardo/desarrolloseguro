# Verificación y límites

En auditorías públicas, un `probeErrorCode` con estado `unknown` tiene
prioridad sobre diagnósticos específicos de un control. Core y el trigger de
PostgreSQL generan el mismo resumen; así un error de transporte no invalida el
guardado del informe completo. La prueba PostgreSQL cubre el caso domain-v5 de
Rendimiento cuando coinciden el diagnóstico del perfil y el error de transporte.

Las comprobaciones principales son `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` y `pnpm test:postgres`. La puerta `pnpm ci:verify postgres` exige además el opt-in explícito `DS_TEST_POSTGRES_ISOLATED=1`, una URL PostgreSQL de loopback y un nombre de base de datos de pruebas; evita que una ejecución sin el contenedor aislado pase silenciosamente con los tests PostgreSQL omitidos. CI ejecuta estas puertas y un smoke de la imagen dentro de un entorno efímero.

Los e2e de Playwright del paquete web (`apps/desarrollo-seguro/web`) sirven la aplicación en un puerto libre de `127.0.0.1` que la configuración elige al empezar, así que varios worktrees pueden ejecutarlos a la vez sin configurar nada. CI fija `DS_E2E_PORT=4173`. Si quieres un puerto concreto, define `DS_E2E_PORT` con un entero entre 1024 y 65535, por ejemplo `DS_E2E_PORT=4273 ./node_modules/.bin/playwright test`; el servidor y las pruebas usan ese mismo valor. Las pruebas siguen afirmando que el navegador solo contacta con `127.0.0.1` en ese puerto; el origen y el host esperados salen de un único helper, `e2e/support/e2e-origin.ts`.

Los tests PostgreSQL validan el esquema y operaciones contra un cluster aislado; no son una prueba de despliegue. Las políticas de Compose y TLS validan configuración y material sintético, no certificados de producción, conectividad pública, firewall, carga ni recuperación de copias.

La interfaz y la API permiten solicitar y poner en cola un análisis autorizado. Tras encolarlo, el portal consulta el estado de forma limitada y muestra el informe cuando queda guardado. La certificación beta se persiste junto al informe y el sello público solo se verifica si el estado es `active` y el informe coincide con el certificado vigente. El widget del footer y la página de verificación limitan cada petición a diez segundos, incluido el consumo del cuerpo JSON, y fallan cerrados si la respuesta no termina o no se puede interpretar. El worker, el coordinador y los schedulers están definidos en Compose; los despliegues controlados confirmaron salud, ciclo inicial y recuperación aislada. El 20 de noviembre de 2026 se observó además una renovación programada real de `grumphya.com`: el scheduler generó un `reportId` nuevo, actualizó el puntero certificado y la ficha pública respondió correctamente. Las pruebas de fixture en PostgreSQL aislado no usan red externa. Ningún resultado debe interpretarse como auditoría independiente ni garantía de seguridad de un sitio.

### Evidencia histórica de certificación

Tras el despliegue #288 de Grumphya se solicitó otro análisis manual. El informe
`47a4d966-5346-4260-ae0e-43902425b496` devolvió `pass`, observó `DS-HDR-01`
con `csp: true`, obtuvo `100/100` en la evaluación Beta y dejó
`certifiedReportId` coincidente. La comprobación se realizó contra el endpoint
público sin lanzar Actions desde este repositorio. Esta observación es
histórica: el estado vigente y las condiciones de salida se mantienen en
[`beta-global-closure-assessment.md`](beta-global-closure-assessment.md), que
debe prevalecer si ambos documentos difieren.

En la revisión actual, el informe fresco
`ed8e8b27-ac46-4ad0-91b2-a3e803eb9ab9` observa `csp: false`, deja la evaluación
Beta en `70/100` y mantiene la certificación suspendida. No se considera
certificación activa hasta repetir el análisis después de corregir la CSP.

El 20 de noviembre de 2026 se ejecutó además `pnpm test:postgres` contra un
PostgreSQL efímero aislado en loopback: 93 pruebas de persistence y 1 de worker
pasaron, incluidas recuperación de leases expirados y rechazo de leases
obsoletos. El gate `pnpm ci:verify postgres` exige el opt-in y la URL de
loopback antes de permitir esta suite.

Ese mismo día, un proceso efímero del scheduler contra un nombre de servicio
sin PostgreSQL disponible emitió una única notificación JSONL categórica
`certification_audit_cycle_failed`, sin datos de conexión. La prueba verifica
el canal de runtime; no sustituye una incidencia observada en el VPS.

## 30 de noviembre de 2026 · auditoría interna publicada de Grumphya

La API de producción devolvió `fresh` para el informe vigente
`1904f09d-1778-481e-901b-a05f9cc36306`, con la auditoría interna `complete` y
14 de 14 criterios en `pass`; el auditor estaba habilitado y los servicios
estaban saludables. La lectura fue de solo consulta. La comprobación anterior
(`8abe7852-0a6b-40e2-bbf0-6dcd008b0a48`) también estaba completa. No se reprodujo
el estado global «En revisión» ni se modificaron criterios, datos o servicios
de Grumphya.

## 30 de noviembre de 2026 · resolución pública de dominios

La lectura pública del store delega ahora en `PublicScanDomainResolver`, que
compone el lector PostgreSQL con la resolución existente de alias. Las pruebas
unitarias verifican las URLs exactas, bypasses, evidencia vigente, cadenas,
destino ausente y errores. La suite PostgreSQL conserva los casos integrados de
alias sintético y Grumphya.

`pnpm ci:verify quality` pasó con 1.674 tests de los cinco paquetes y
`pnpm ci:verify audit` no encontró vulnerabilidades conocidas. El gate
`pnpm ci:verify postgres` pasó: persistencia 204/204 y Worker 1/1 en PostgreSQL 19
efímero. Playwright pasó 7/7; LAB-04 recorrió el flujo real aislado hasta el
informe persistido y mostrado. Lighthouse dio 100 en Rendimiento, Accesibilidad y
Buenas prácticas en móvil y escritorio, con SEO 60 informativo. SonarQube
Community devolvió Quality Gate `PASSED` con 468 archivos; avisó de 67 rutas LCOV
no resueltas que incluyen artefactos `dist`, y de dependencias simbólicas que el
contenedor del scanner no pudo seguir. No hubo cambios semánticos ni deploy.

## 30 de noviembre de 2026 · presentador de auditoría interna

Se extrajo el resumen de los 14 controles internos de
`public-scan-portal.tsx` a `internal-audit-summary.tsx`. La extracción conserva
la presentación, textos, grupos, estados, formato de fecha, accesibilidad y la
regla que limita la sección a Grumphya; no cambia ejecución, evaluación,
puntuaciones ni datos.

Las pruebas directas del presentador y del portal pasaron 59/59. La cobertura
completa recorrió Core 518/518, Persistencia 260 aprobadas (199 omitidas por
requerir PostgreSQL), Web 160/160, API 133/133 y Worker 608 aprobadas (1 omitida).
PostgreSQL 19 aislado pasó Persistencia 204/204 y Worker 1/1. Playwright pasó
7/7; Lighthouse móvil y escritorio obtuvo 100 en Rendimiento, Accesibilidad y
Buenas prácticas (SEO 60 informativo). LAB-01 pasó y LAB-04 completó el flujo
de UI a informe persistido, incluidas cookies por fases y ambos perfiles de
rendimiento. SonarQube Community local pasó su Quality Gate con 462 archivos
indexados; registró 12 rutas LCOV sin resolver bajo artefactos Lighthouse y la
advertencia de que Node 26 no es LTS. Trivy 0.76.2 pasó las ocho imágenes y
PostgreSQL 19 con el resumen bloqueante sin hallazgos altos/críticos; el informe
diagnóstico completo de PostgreSQL se conservó solo durante la ejecución local.
La prueba de actualización PostgreSQL 17→19 también pasó, con el volumen fuente
sin cambios. El deploy permaneció omitido durante P4.

## 30 de noviembre de 2026 · transporte local del auditor de processor

La comunicación Unix-socket se extrajo a
`worker/src/processor-auditor-transport.ts`; el cliente mantiene validación de
respuesta y fallbacks. Los tests directos del transporte, cliente y servidor
Unix pasaron 15/15, junto con lint y typecheck del Worker. El gate local de
calidad y cobertura completa habían pasado antes de un ajuste posterior al
fixture; se repitieron los tests afectados, lint y tipos.

PostgreSQL 19 limpio pasó Persistencia 204/204 y Worker 1/1. E2E pasó 7/7;
Playwright usó un puerto temporal porque `127.0.0.1:4173` pertenece a la vista
previa activa de `feat/uxui`, que se dejó intacta. Lighthouse puntuó 100 en
Rendimiento, Accesibilidad y Buenas prácticas en móvil y escritorio (SEO 60
informativo). LAB-01 pasó y LAB-04 recorrió la solicitud, reintento, navegador,
inventarios por fase, mediciones de rendimiento, persistencia y presentación del
informe público. LAB-04 es regresión del flujo público; no acredita por sí solo
la persistencia de la auditoría interna certificada.

SonarQube Community local pasó Quality Gate con 374 fuentes analizadas. Trivy
0.76.2 pasó en ocho imágenes de aplicación y PostgreSQL bajo el gate que ignora
avisos sin arreglo; el informe diagnóstico completo de PostgreSQL mostró 71
HIGH y 1 CRITICAL, todos sin arreglo disponible. `pnpm ci:verify audit` no halló
vulnerabilidades conocidas. PR #132 pasó CI #784/#785 y se integró por squash
como `90ce1e4`; el CI posterior de `main` #786 pasó los cinco gates. Deploy se
omitió en las tres ejecuciones. No hubo cambios en producción.

## 30 de noviembre de 2026 · diagnóstico público del auditor interno

Se añadió un diagnóstico de ejecución separado de la auditoría legal: resultado
completo, etapa y operaciones realizadas o código categórico de fallo. Worker y
transporte conservan el origen del fallo; PostgreSQL lo valida, guarda inmutable
y permite leerlo con el rol de informes. La API y `/app` lo muestran solo para
Grumphya. La prueba integrada recorre el runner, socket Unix, worker, PostgreSQL
y lectura pública, y confirma que los 14 criterios no cambian.

Validación local final: Core 549/549; Persistencia 265/265 unitarios y 209/209
PostgreSQL; Worker 632/632 (2 omitidos) y 2/2 PostgreSQL integrados; API 137/137;
Web 165/165. `pnpm quality:check` pasó en el contenedor Linux de desarrollo
(lint, typecheck, suites unitarias y build). Pasaron Playwright 7/7, LAB-01,
LAB-04, contratos LAB 17/17, migraciones (78), preflight y `sandbox:check`.
Lighthouse obtuvo 100 en Rendimiento, Accesibilidad y Buenas prácticas tanto en
móvil como en escritorio; SEO 60 informativo. El preview activo de 4173 quedó
intacto; Playwright usó un puerto temporal.

SonarQube Community local pasó Quality Gate con cobertura LCOV tras corregir dos
issues de ordenación. Trivy 0.76.2 pasó el gate de ocho imágenes y PostgreSQL:
no hubo HIGH/CRITICAL con arreglo disponible. El informe bruto de PostgreSQL
contiene 71 HIGH y 1 CRITICAL, todos sin arreglo publicado. CI y deploy aún no
se han ejecutado; no hubo cambios en producción.
