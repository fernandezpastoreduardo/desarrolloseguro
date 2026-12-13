# Composición del processor público V2

## Alcance

Define la composición de una ejecución pública completa desde la claim V2
hasta un aggregate `PublicAuditPublishedReportV2` listo para C4. Este incremento
implementa el processor/composition y un entrypoint separado para el worker
público. No habilita aún despliegue ni conecta la captura hasta que el runtime
Chromium V2, el productor determinista y LAB cumplan sus gates. No modifica la
auditoría privada, endpoints V1, histórico, worker loop V1, sello,
certificación ni scheduler.

El processor reutiliza únicamente contratos aprobados y puertos neutrales:
`createPublicAuditCaptureSessionV2`, `PublicAuditCaptureBundleV2`, los
proyectores V2 de navegación y mediciones, `parsePublicAuditRunV2`, los
contratos saneados de Luna, el assembler ReportV2 y
`createPublicAuditWorkerLoopV2`. No conecta el processor con SQL, Docker,
OpenAI HTTP, filesystem de secretos ni API directamente; esas tareas quedan en
la composición del entrypoint mediante ports estrechos.

## Secuencia

1. Validar claim exacta (`analysisId === jobId`, `hostname`, `targetUrl`,
   lease token, perfil), generar UUIDv4 distintos `runId`, `requestId`,
   `reportId` e `findingId`, fijar deadline, señales cancel/lease y cuota global. Resolver y
   autorizar el destino de cada salto antes de conexión; no exponer URL/path a
   Luna ni a DTOs persistidos.
2. Ejecutar `createPublicAuditCaptureSessionV2` con la sesión V2 compuesta
   desde el runtime dedicado. Exigir los siete checkpoints, cierre confirmado
   de browser/proxy/bridge y el `PublicAuditCaptureBundleV2` correlacionado.
   Solo hechos V2; ningún fallback a V1. La cuota de captura es 16 MiB total,
   compartida por ambas ramas y todos sus buffers/checkpoints.
3. Proyectar `navigationFacts` con
   `projectPublicAuditNavigationFactsToEventsV1` y
   `deterministicFacts` con `projectPublicAuditDeterministicMeasurementsV2`.
   Construir RunV2 mediante un assembler de campos allowlisted y validarlo con
   `parsePublicAuditRunV2(run, { facts })`. Las capturas DNS/TLS/HTTP/cabeceras
   se puntúan solo desde evidencia correlacionada; unknown/incomplete sigue
   explícito. 404 y 5xx observados no se convierten en error interno.
4. Enviar a Luna solo el input V2 saneado con evidencia allowlisted, reglas de
   lectura y fuentes registradas. Usar Luna como único modelo; sus propuestas
   no cambian mediciones deterministas. Aplicar los scopes, límite de llamadas,
   fuentes y sanitización del contrato de Luna vigente. Un error/timeout deja
   el informe incompleto o falla bajo el catálogo existente; nunca inventar
   hallazgos, certeza, gravedad o cita legal.
5. Ensamblar ReportV2 con hallazgos validados, evidencia no sensible, grupos
   causales y rúbrica versionada. Reutilizar la misma regla de perjuicio más
   grave para duplicados causales, acumulación de consecuencias independientes,
   mínimos por infracción legal demostrada y topes grave/crítico 50/39. Pasar
   `reportId` generado al assembler y validar con
   `parsePublicAuditPublishedReportV2(report, { run, ...registeredContext })`.
   Nunca persistir una nota si una observación esencial falló; el informe debe
   expresar etapa, causa y limitación.
6. Devolver al loop un resultado terminal exacto `ready_for_persistence` o
   `incomplete`, con mismo analysis/run/request/report IDs y los DTOs
   validados. Fallos antes de resultado devuelven un failure code/stage
   allowlisted solo después de confirmar cleanup. C4 publica atómicamente bajo
   la misma lease y debe devolver el `reportId` entregado; sin publicación V1.

## Contratos de composición

- `PublicAuditProcessorV2` recibe solo claim validada, `AbortSignal`, callback
  de progreso tipado y puertos inyectados para ID/reloj, admission, capture,
  Luna, fuentes, proyección, ensamblaje y cleanup.
- `PublicAuditRuntimeCompositionV2` une browser/proxy/bridge al productor; no
  toma URL, destinos, permisos, mounts, flags Chromium ni opciones Docker de
  la página o Luna. El runtime debe vivir en el container/rede aislados ya
  definidos y pasar LAB antes de registrarse en el entrypoint.
- `PublicAuditReportAssemblerV2` consume RunV2, observaciones Luna parseadas,
  registro de fuentes y evidencia allowlisted; recibe `reportId` explícito.
  Cualquier falta de correlación/registro invalida el ensamblaje.
- `PublicAuditWorkerEntrypointV2` arranca exclusivamente el loop V2 contra la
  cola pública y el publisher C4. La configuración deshabilitada o inválida
  debe fallar cerrada y no arrancar el loop V1 ni cambiar el servicio privado.

### Orquestador puro de Processor V2

`createPublicAuditProcessorV2(dependencies, onProgress)` es un coordinador
sin I/O propio; no es un entrypoint ni una composición ejecutable en producción.
Requiere estos puertos exactos y no tiene defaults:

1. `admission.execute({ claim, requestId, signal, deadlineAt })` devuelve solo
   `requestedUrl404Context` ligado a `requestId`, `claim.targetUrl` y ambos
   `openedTargetUrls`; la admisión real debe resolver y autorizar cada salto
   antes de conectar.
2. `capture.execute({ claim, ids, admission, signal, deadlineAt })` devuelve
   el bundle V2 validado. Comparte el ledger/captura de 16 MiB; el orquestador
   exige IDs y hostname idénticos y no acepta bundle V1.
3. `runComposer.execute({ claim, ids, bundle, startedAt, signal })` devuelve
   la composición RunV2 validada usando navegación del mismo bundle.
4. `luna.execute({ runComposition, signal, deadlineAt, reserveBytes })` devuelve la investigación Luna
   validada y advisories no puntuables. Cancelación se propaga como fallo de
   etapa `luna`, sin armar Report ni usar advisories parciales.
5. `assessment.execute({ claim, ids, runComposition, luna, admission, signal, reserveBytes })`
   devuelve `{ finalRunInput, reportInput }`. `finalRunInput` contiene los
   campos ya evaluados y correlacionados que requiere el assembler Run final.
   `reportInput` debe contener exactamente `findings`, `factGroups`, `sources`,
   `legalConsequences`, `diagnostics`, `limitations` y `summaryCode`; no incluye
   `modelAdvisories`, que el orquestador toma exclusivamente de Luna. No hay
   assessment vacío por defecto. El puerto solo puede devolver hallazgos y
   fuentes ya validados y correlacionados; el orquestador no los infiere desde
   advisory ni inventa pesos/certeza. `limitations` es una lista de códigos;
   `diagnostics` contiene listas allowlisted listas para el assembler Report.
6. `finalRunComposer.execute({ claim, ids, bundle, initialRunComposition, luna,
   finalRunInput, startedAt, completedAt, signal, deadlineAt })` devuelve la
   composición RunV2 final y conserva el bundle/Facts/evidence de la misma
   captura. `finalRunInput` procede literalmente del assessment validado;
   identidades deben coincidir con la composición previa.
7. `reportComposer.compose(input, admissionContext)` devuelve un ReportV2
   validado. La producción debe enlazarlo al assembler real con causalidad Core;
   los dobles de prueba no son aptos para composition productiva.
8. `cleanup.execute({ ids, signal })` confirma la destrucción de todos los
   recursos efímeros. Se ejecuta incluso ante excepción o cancelación, con una
   señal separada de grace limitada, solo si un port marcó mediante
   `markCleanupRequired()` que abrió o pudo abrir recursos. Si falla cleanup,
   el resultado nunca es publicable.

El orden observable es admission → capture → Run previo a Luna → Luna →
assessment → Run final → Report → cleanup. La generación de `runId`,
`requestId`, `reportId`, `findingId` y el deadline ocurre antes de los puertos;
los IDs son UUID distintos entre sí y de `analysisId`. El progreso usa únicamente
stages/codes del contrato del Worker. Cada port recibe el mismo `signal` de
shutdown/lease; capture, Luna y assessment reciben además
`budget.reserve(byteLength)`.
Admission y capture pueden llamar `markCleanupRequired()` antes de crear
cualquier recurso, incluso si después lanzan. Si se aborta, no se devuelve
éxito. El orquestador valida correlación y shapes de salida antes de continuar.
Los errores de puertos se normalizan a una etapa y código de catálogo; no
incluyen mensajes externos.

Este módulo no fija el presupuesto total de serialización/Luna más allá de la
cuota de captura ya aprobada. Ningún adapter productivo puede conectarse hasta
que el ledger global, admission real, capturador Chromium, producer de
assessment y cleanup runtime estén compuestos y verificados. El resultado de
los tests puros solo prueba orden y correlación de puertos.

### Adaptador puro de composición Run/assessment/Report

`createPublicAuditProcessorCompositionV2` puede enlazar los tres adaptadores
puros existentes sin habilitar un entrypoint: `composePublicAuditRunV2`,
`createPublicAuditDeterministicAssessmentV2` y
`composePublicAuditReportV2`. La composición exige como entrada un
`PublicAuditCausalValidationV1` confiable y pasa la misma instancia al
assessment y al assembler ReportV2. El adapter de Run recibe un puerto
`runInput.execute` para producir los campos explícitos del composer desde cada
entrada del processor; la función real de composición valida RunV2 y su bundle.
Admission, capture, Luna, final Run composer y cleanup siguen siendo puertos
inyectados. No se asigna un assessment vacío ni se crea un producer de
hallazgos por inferencia.

El contexto `requestedUrl404Context` devuelto por admission debe llegar sin
transformación al assessment y a `composePublicAuditReportV2`; los IDs del
processor, incluido `reportId`, pasan sin sustitución. El assessment
determinista actual solo implementa la evaluación de la URL solicitada con
evidencia 404 y la valida causalmente; no acredita otros hallazgos, servicios,
fuentes ni perjuicios. La composición no debe declararse lista para producción:
los productores de Run final, captura, admisión, Luna y limpieza aún requieren
contratos y validación de runtime propios.

Aceptación: pruebas con los composers reales verifican identidad del bundle,
propagación exacta del contexto de admission, uso de la misma instancia causal,
`reportId` distinto de `runId`, correlación de IDs y paso de la evaluación y
advisories de Luna a ReportV2. El cambio no altera persistencia, rutas, activación
del runtime ni auditoría privada.

La fixture incompleta sin findings verifica que assessment y Report leen el
catálogo de la misma instancia causal, pero no invoca `validateCausalGroup`.
La invocación causal para el hallazgo 404 permanece cubierta por las pruebas
específicas del assessment y ensamblador; la composition todavía no tiene una
fixture de extremo a extremo con esa finding y no afirma cubrirla.

La integración focal del Processor ejecuta `Processor.execute` con la admisión
V2 y los adapters Run/assessment/Report reales. Solo capture, Luna, Run final y
cleanup son puertos controlados. La ejecución debe devolver un aggregate
`incomplete` con nota nula, `reportId` correlacionado y cleanup completado; no
habilita el runtime ni valida captura, Luna, persistencia o C4 de producción.

## Retención y privacidad

No se almacenan brutos ni tráfico original. Las capturas efímeras se destruyen
al concluir cleanup; no se crean rutas de lectura de artefactos. El informe
usa el historial público existente y conserva campos públicos V2 saneados.
Luna y logs no reciben URLs completas, cookies, valores de storage,
credenciales, cabeceras arbitrarias, cuerpos, payloads, IPs, IDs CDP,
prompts de página ni datos sintéticos individuales. No añadir dependencias.

## Aceptación TDD e integración

1. Tests por módulo cubren validación de claim/IDs/deadline, Runtime/captura,
   proyección facts+navegación, input/respuesta Luna, rúbrica y assembler.
2. Tests contractuales cubren `reportId` idéntico desde processor hasta C4,
   claves extra, IDs cruzados, hostname inconsistente, captura incompleta,
   fallo de cleanup, cancelación, pérdida de lease, timeout y reserva de cuota.
3. Un E2E local con fixtures deterministas ejecuta claim → admisión → ambas
   ramas → siete checkpoints → cleanup → RunV2 → Luna mock saneada → ReportV2 →
   publisher C4 → lectura del informe. Aserta no escritura en tablas/contratos
   privados y no publicación si cualquier gate falla.
4. LAB Chromium real valida proxy-only egress, redirect permitido, SSRF/
   destinos privados bloqueados, TLS normal con CA efímero NSS, DNS ligado al
   socket, `securityDetails`, cabeceras, consent/rechazo/aceptación/retirada,
   cleanup exacto y presupuesto. Si un control no se puede medir, el resultado
   conserva causa/cobertura incompleta; no se marca completo por inferencia.
5. Arranque del entrypoint V2 se prueba con configuración válida, ausente e
   inválida; no se arranca producción hasta que tests privados, API/persistencia,
   Lighthouse, Sonar local y recorrido completo pasen conforme a `AGENTS.md`.
   CI y deploy autorizados son gates posteriores, no sustituyen LAB local.

## Fuera de alcance de este incremento

Capturar o enviar formularios de sitios auditados, navegación por enlaces DOM,
persistencia de tráfico bruto, inspección visual no saneada, habilitar egress
IPv6, migrar la API privada o cambiar certificación/scheduler. Esas capacidades
requieren contratos/versiones y gates propios.

## Ensamblaje RunV2

- El ensamblador es una función pura del Worker, sin IO, reloj, UUID, Luna ni acceso a stores. Recibe el bundle V2 validado, los eventos de navegación y mediciones deterministas ya proyectados, y los campos explícitos `runId`, `hostname`, `startedAt`, `completedAt`, estado, versiones y metadatos de etapas/cobertura/fuentes/observaciones.
- Solo construye las claves admitidas por `PublicAuditRunV2`; no acepta un objeto RunV1 arbitrario ni hace spread de entradas externas. `runId` y `hostname` deben coincidir con `bundle.deterministicFacts`; `deterministicMeasurements.requestId` debe coincidir con el bundle.
- La navegación se valida como `PublicAuditNavigationEventsV1` y las mediciones como `PublicAuditDeterministicMeasurementsV1`. El objeto final se valida mediante `parsePublicAuditRunV2(run, { facts: bundle.deterministicFacts })`; FactsV2 son contexto transitorio y nunca se incluyen en el resultado.
- Como el DTO de navegación compatible V1 no contiene `requestId`, el assembler re-proyecta `bundle.navigationFacts` con los IDs de navegación recibidos, indexados por attribution. El resultado debe ser exactamente igual a `navigationEvents` tras validarlo; IDs, hechos o secuencias de otro bundle se rechazan. Las mediciones conservan su propio `requestId` y deben coincidir con `bundle.requestId`.
- `finalHostname` y `finalScheme` proceden únicamente del destino común completo de los dos baselines `reject` y `accept_withdraw` antes del consentimiento. Si no concuerdan o falta evidencia, ambos son `null`, el run es `incomplete`, la etapa `navigation` y cobertura `unobserved` explican la causa concreta y `essentialObservationStatus` no puede ser `complete`. La cobertura usa el identificador informativo `DS-NAV-01`, separado de observaciones HTTP por fase y sin penalización de nota.
- Errores HTTP observados, incluidos 404 y 5xx, permanecen hechos de navegación y no se convierten en errores internos del ensamblador. La nota de disponibilidad solicitada se evalúa después como hallazgo acreditado por la regla versionada propia.
- La función devuelve exclusivamente el RunV2 parseado o un error allowlisted estable. Rechaza identidades cruzadas, versiones incompatibles y evidencia incompleta presentada como completa.

### Aceptación específica

Tests TDD cubren proyección de campos permitidos, identidad y requestId cruzados, navegación V1 válida pero cruzada con FactsV2, destino baseline completo/incompleto, 404/5xx observados, FactsV2 ausente del resultado, mutaciones y claves extra, y verificación final del parser Core. La suite del Worker y los consumidores privados siguen siendo gates de regresión; el ensamblador no modifica contracts V1 ni la cola privada.
