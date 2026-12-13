# Composición del worker público V2

## Objetivo y límites

Conectar el loop dedicado `createPublicAuditWorkerLoopV2` con la composición de
producción de `worker-composition.ts`, usando exclusivamente la cola pública de
`ds_public_audit_jobs` y el publisher V2 bajo lease de
`ds_public_audit_reports`. Esta pieza hace posible que las solicitudes de la
API pública recorran un worker de producción, pero no construye ni arranca el
capturador Chromium.

No modifica el loop privado `runScanWorker`, `ScanJobProcessor`, sus stores,
credenciales o rutas; tampoco cambia scheduler del catálogo, sello,
certificación, histórico V1 ni la API. El runtime aislado de captura es una
dependencia aún pendiente y se inyecta por un seam; no se inicia Docker ni se
crea aquí una composición Docker alternativa. El worker público no obtiene un
fallback V1: cuando el processor/runtime V2 no está disponible, falla cerrado
sin publicar un informe V1.

## Dependencias existentes

- `createPublicAuditWorkerLoopV2` en
  `apps/desarrollo-seguro/worker/src/public-audit-worker-loop-v2.ts` reclama,
  renueva lease, persiste progreso, procesa, valida el resultado terminal,
  publica V2 o marca un fallo bajo lease.
- `PostgresPublicAuditJobStore` en
  `apps/desarrollo-seguro/persistence/src/public-audit-job-store.ts` implementa
  los ports de claim, lease, progreso y `fail` para la cola pública dedicada.
- `PostgresPublicAuditReportStore.publishV2UnderLease` en
  `apps/desarrollo-seguro/persistence/src/public-audit-report-store.ts` valida
  `{run, captureFacts, report}` y delega publicación atómica a C4.
- `PublicAuditCausalValidationV2` recibe allowlist versionada y su validador
  confiable; debe provenir del catálogo Core vigente, nunca del payload del
  sitio ni de Luna.
- `createPublicAuditProcessorV2` (cuando esté implementado) será factory
  inyectada. Su captura debe proceder de la composición/runtime aislada
  especificada por `public-audit-runtime-composition-v1.md` y sus contratos
  descendientes. Esta tarea no implementa dichos runtime ni sus ports internos.

La composición puede usar el `Pool` de PostgreSQL que ya crea
`createScanWorker`, pero solo puede ejecutar las funciones de cola e informes
públicos requeridas por los adapters anteriores. Si el diseño de privilegios
actual exige conexiones independientes, debe reutilizarse la configuración
existente autorizada para worker público; no ampliar grants ni fusionar roles
para simplificar la composición.

## Seam de composición

`createScanWorker(environment, writeTelemetry?)` mantiene su comportamiento por
defecto. Añadir un tercer argumento tipado opcional de composición/inyección que
permita probar la conexión sin Docker ni PostgreSQL real:

- factory de `PostgresPublicAuditJobStore` y `PostgresPublicAuditReportStore`
  o sus ports equivalentes;
- `createProcessor(onProgress)`, que devuelve el executor V2 y se construye
  solo si la configuración pública lo habilita;
- `causalValidation`, obtenida del catálogo versionado confiable; hasta que el
  validador causal Core esté implementado, la configuración pública habilitada
  debe fallar cerrada y el entrypoint normal permanece deshabilitado;
- factory del loop V2 y opciones de tiempos/sleep de prueba;
- diagnósticos de telemetría limitados a `stage`/`code`, sin hostname, URL,
  token de lease, texto externo ni stack.

Las factories por defecto construyen los adapters desde el Pool y el loop; la
validación causal debe proceder de Core e inyectarse desde una composición
confiable. En tests, los ports pueden sustituirse por dobles. No
exponer un seam público HTTP ni permitir que datos del claim, entorno auditado
o respuesta de Luna reemplacen ports, stores, allowlists o configuración de
red. Una configuración de worker público ausente/deshabilitada no debe
arrancar el loop V2; una configuración explícitamente habilitada pero
inválida debe fallar con error cerrado. Ninguna de las dos condiciones cambia
el arranque privado.

## Orquestación y estados terminales

La ejecución del worker conserva el loop privado y el scheduler actuales, y
añade el loop público V2 como tarea independiente bajo la misma señal de
apagado. La composición espera a las tres tareas. El cierre debe ser
idempotente, cerrar el Pool exactamente una vez y esperar cleanup del loop
público conforme a su contrato antes de resolver. El fallo fatal de cleanup
público propaga fallo del proceso; no se oculta mediante un valor por defecto.
Si una tarea falla, se aborta una señal compartida derivada, se espera que todas
las tareas terminen y solo entonces el entrypoint puede cerrar el Pool.

El loop recibe solo claims del store público y valida
`profileVersion: "public-audit-v1"`, correlación de hostname/URL e identidad.
Los terminales permitidos son:

- `ready_for_persistence`: el loop publica el agregado ReportV2 con
  `publishV2UnderLease` y la fila/job termina `complete`;
- `incomplete`: publica un ReportV2 que expresa etapa, causa y cobertura
  insuficiente, y la fila/job termina `incomplete`;
- `failed`: no se publica informe; el código de fallo allowlisted se escribe
  en el job únicamente tras confirmar la misma lease.

El publisher C4 es el único escritor exitoso/finalizador. Debe devolver el
mismo `reportId` emitido por el processor y enlazarlo atómicamente al job. No se
llama `publishUnderLease` V1 ni a un finalizador aparte. Una lease perdida,
shutdown, error de persistencia o respuesta de publicación incierta prohíbe un
fallback o una segunda escritura. La recuperación de lease expirada sigue la
política existente de la cola.

## Persistencia y separación

- Los adapters operan sobre `ds_public_audit_jobs` y
  `ds_public_audit_reports`, sin escribir en tablas privadas ni alterar las
  filas históricas V1.
- C4 guarda el agregado V2 en una única transacción y aplica la validación Core,
  límite del aggregate, causal refs, identidad y lease de la migración vigente.
- Se conserva la política de historial existente; la API lee el DTO V2 por su
  discriminador sin exponer `run` ni `captureFacts`.
- No se guardan originales, archivos de captura, cookies, valores de storage,
  secretos o tráfico bruto. El runtime que todavía falta define la destrucción
  de evidencia efímera y no queda sustituido por esta integración.
- `runProviderCatalogScheduler` permanece sin modificaciones y no se inicia un
  scheduler público nuevo.

## Aceptación y pruebas TDD

1. Tests unitarios de la composición verifican factories/inyección,
   configuración habilitada, deshabilitada y malformada, señal común de
   shutdown, idempotencia de close y que cada loop/store se construya una sola
   vez.
2. Tests contractuales prueban que el loop V2 recibe únicamente el job store
   público, publisher V2, catálogo causal confiable y processor inyectado; no
   se pasan referencias al processor privado ni al scan store para procesar
   claims públicas.
3. En una ejecución válida, una claim pública atraviesa processor fixture,
   `publishV2UnderLease` y la respuesta API de informe/historial. El mismo
   `reportId` aparece en processor, fila persistida, estado terminal del job y
   endpoint. La lectura no incluye `run` ni `captureFacts`.
4. Fixture `incomplete` persiste estado y cobertura explícitos sin fabricar
   score cuando una observación esencial falló; fixture `failed` marca el job
   sin fila de informe.
5. Si el perfil, lease, DTO, `reportId`, causal group o publisher no valida, se
   comprueba que no hay publicación V1, escritura privada, fallback ni doble
   finalización. Los errores inciertos permanecen disponibles para la
   recuperación de lease existente.
6. La auditoría privada se prueba antes/después con la misma composición,
   configuración, stores, rutas y resultados que la línea base; tests incluyen
   trabajos privados concurrentes con solicitudes públicas y aseguran que las
   claims de cada cola no cruzan processors ni publishers.
7. El scheduler de catálogo sigue arrancando y cerrando con su comportamiento
   previo. Pruebas de contrato verifican que no se invoca lógica de sello,
   certificación ni scheduler de escaneos a partir de una solicitud pública.
8. La integración con PostgreSQL aplica la migración pendiente en el esquema
   local y atraviesa enqueue → claim → progress/heartbeat → publicación C4 →
   lectura de job/report/history, además de V1 histórico y retención vigente.
   La API y la auditoría privada pasan sus pruebas de contrato e integración.
9. No declarar el flujo desplegable ni completo hasta que la captura/runtime
   aislada que recibe el seam esté implementada y pase su LAB. Ejecutar local
   primero todas las pruebas/puertas requeridas por `AGENTS.md`; después CI y
   deploy autorizado, con verificación post-deploy separada.

## Documentación humana

Tras implementar y verificar el worker conectado, actualizar `doc/` para
explicar el ciclo público de solicitud, análisis y estados terminales. No
duplicar aquí detalles de operación humana ni exponer información interna de
lease, sidecars o allowlists.
