# P4 · adaptador de respuesta runtime e ingestión de rendimiento

## Objetivo

Separar dos fronteras comprobables del recorrido de una auditoría: la adaptación
de la respuesta no confiable del executor en Worker y la validación de evidencia
`DS-QUAL-02` del perfil `domain-v5` en Core. El lote reduce acoplamiento sin
cambiar la evidencia aceptada, el resultado del control ni los contratos públicos.

## Alcance

1. Añadir `worker/src/runtime-executor-response-adapter.ts`. Recibe la respuesta
   no confiable y el contexto de la petición, delega la validación de protocolo
   a `parseTransportV1ExecutorResponse` y devuelve una unión discriminada con el
   resultado validado o el fallo normalizado. `docker-runtime-coordinator-runner.ts`
   conserva la creación/cierre de sesiones, la secuencia de fases, progreso,
   registro de diagnósticos y la construcción final de `ScanRunInput`.
2. Añadir `core/src/domain-v5-performance-ingestion-policy.ts`. Encapsula la
   allowlist y reglas de validación de evidencia de rendimiento `domain-v5`, la
   lista de métricas obligatorias para completitud y la proyección del estado
   seguro de `DS-QUAL-02`. `scan-ingestion-policy.ts` conserva la sanitización
   general y la orquestación de checks y delega únicamente este caso.

No se amplía el perfil ni se cambian datos del contrato. Las firmas definitivas
pueden ajustarse para encajar en los tipos internos existentes, pero deben
conservar los siguientes contratos observables:

```ts
type RuntimeExecutorResponseOutcome =
  | { kind: "success"; result: ScanExecutorResult }
  | {
      kind: "failure";
      failureCode: ScanFailureCode;
      diagnostic?: TransportV1ExecutorDiagnostic;
      failureDiagnostic?: ScanFailureDiagnostic;
    };

function adaptRuntimeExecutorResponse(
  input: unknown,
  context: Pick<TransportV1ExecutorRequest, "requestId" | "profileVersion" | "targetUrl">,
): RuntimeExecutorResponseOutcome;

function sanitizeDomainV5PerformanceEvidence(
  input: unknown,
): Record<string, boolean | number | string>;

function resolveDomainV5PerformanceStatus(
  submittedStatus: SanitizedScanCheck["status"],
  sanitizedEvidence: Record<string, boolean | number | string>,
): SanitizedScanCheck["status"];
```

`adaptRuntimeExecutorResponse` delega el parseo actual del protocolo y recibe
errores de validación con los códigos existentes (`executor_response_invalid` o
`executor_result_invalid`). `request_invalid` se normaliza a `transport_failed`;
los demás códigos de fallo conservan su valor. Si la respuesta incluye ambos
diagnósticos admitidos, los preserva ambos en la unión. El runner conserva la
precedencia actual al escribir el diagnóstico runtime: `failureDiagnostic`
antes que `diagnostic` de observación de red.

El contexto del adaptador obtiene `expectedTargetPath` del `targetUrl` validado,
incluida la query, mediante `parseScanTargetUrl`; si no hay `targetUrl`, conserva
`/`. Para `domain-v5`, solo se acepta el scope exacto devuelto por el executor.

## Payload y evidencia de `DS-QUAL-02`

La evidencia admitida de rendimiento `domain-v5` mantiene estos campos y sus
unidades actuales:

- HTTP: `inspected`, `responseTimeMs`, `responseBytes`.
- Móvil: `mobileFcpMs`, `mobileSpeedIndexMs`, `mobileScoreModelVersion`,
  `mobileLcpMs`, `mobileClsMilli`, `mobileTbtMs`, `mobileTtfbMs`,
  `mobileTransferBytes`, `mobileScore`.
- Escritorio: `desktopFcpMs`, `desktopLcpMs`, `desktopClsMilli`, `desktopTbtMs`,
  `desktopTtfbMs`, `desktopTransferBytes`, `desktopScore`.
- Diagnóstico opcional por perfil: `mobileDiagnosticCode`,
  `mobileMissingMetricsMask`, `desktopDiagnosticCode` y
  `desktopMissingMetricsMask`.

El conjunto requerido para el estado seguro de `domain-v5` permanece el actual:
los 16 campos de métricas móvil/escritorio de
`DOMAIN_V5_PERFORMANCE_EVIDENCE`. `inspected`, `responseTimeMs` y `responseBytes`
están permitidos por el control, pero no forman parte hoy de ese predicado de
completitud; esta extracción conserva ese comportamiento exactamente y no añade
requisitos. Los campos de diagnóstico también quedan fuera de completitud. Se
preservan los tipos, rangos, versiones de modelo y listas allowlisted vigentes.
Campos desconocidos se descartan; los campos reconocidos con valor inválido
siguen provocando `scan_evidence_invalid`. Valores parciales válidos y
diagnósticos permitidos permanecen en la evidencia sanitizada aunque falten
otras métricas.

## Estados y reglas que se conservan

- Si falta cualquier campo de los 16 perfiles en
  `DOMAIN_V5_PERFORMANCE_EVIDENCE`, el estado seguro es `unknown`, aunque el
  estado enviado fuera `pass` o `fail`.
- Con evidencia completa, `not_applicable` sigue convirtiéndose en `unknown`;
  un estado enviado distinto de `pass` conserva su estado actual; `pass` solo se
  conserva cuando el conjunto requerido está completo.
- La sanitización no infiere una puntuación a partir de las métricas ni decide
  umbrales de Lighthouse. El executor/observador mantiene la decisión enviada.
- Los códigos y máscaras móviles y de escritorio se preservan por separado y
  `getPerformanceDiagnosticSummaries` mantiene su orden, allowlist y resumen.
  No se exponen texto crudo de errores, URLs, valores secretos ni payloads del
  browser en los diagnósticos.
- El `summary`, `limitation`, severidad, fecha, `targetPath`, método y demás
  campos del check mantienen exactamente sus valores actuales. En particular,
  una query del URL permanece en el scope y en el check.

## Exclusiones explícitas

- No se modifican criterios, puntuaciones o metodología de rendimiento, perfiles
  de Lighthouse, umbrales, pesos, veredicto global, estado legal ni conclusiones
  jurídicas.
- No se cambia el protocolo, las rutas HTTP, los DTO/payloads públicos, las
  migraciones ni el esquema de persistencia.
- No se alteran presupuestos/red, aislamiento Docker, límites del executor,
  orden de fases, callbacks de progreso, reglas de retry/cancelación o cleanup.
- No se cambian los estados o textos visibles del informe ni la política general
  de otros controles de Core.
- No se añaden dependencias, no se borran pruebas/código en este corte y no se
  despliega durante P4.

## Criterios de aceptación

### Pruebas directas

- Worker: respuesta válida; versión de protocolo y request ID incorrectos;
  `domain-v5` con ruta y query exactas; scope distinto; fallo `request_invalid`;
  cada código de fallo allowlisted; diagnósticos de red y de fallo explícito,
  incluidos ambos a la vez; y errores de parseo con los códigos actuales.
- Core: valores completos, parciales y fuera de rango frente al corpus
  compartido `test-fixtures/domain-v5-performance-contract.json`; query exacta;
  validación de límites; rechazo de campo conocido inválido; descarte de campo
  desconocido; preservación de métricas parciales y diagnósticos; y tabla de
  estados `pass`/`fail`/`unknown`/`not_applicable` con cobertura completa e
  incompleta. Afirmar que los campos HTTP continúan permitidos, pero fuera del
  predicado actual de completitud.
- Afirmar equivalencia exacta del objeto sanitizado completo para los casos
  completos y parciales del corpus, incluidos `summary`, `limitation`, campos de
  evidencia presentes y ausentes y `status`.

### Recorrido integrado

- Ejecutar una respuesta `domain-v5` para una URL con ruta y query por el runner,
  comprobar que el executor devuelve exactamente ese scope y pasar los checks a
  `sanitizeScanObservations`.
- Cubrir al menos una medición parcial con diagnóstico móvil y otra con
  diagnóstico de escritorio: el control queda `unknown`, los campos válidos de
  ambos perfiles sobreviven, las métricas ausentes no se rellenan y el resumen
  seguro identifica el perfil y las mediciones faltantes.
- Verificar que una respuesta completa conserva estado, métricas y puntuaciones
  previos hasta persistencia/lectura y presentación del informe. Los fallos de
  parseo deben seguir cerrando la sesión y publicar el diagnóstico runtime
  categórico existente, sin sustituir el resultado por valores por defecto.
- Mantener y ejecutar la regresión integrada que verifica el scope exacto
  `/careers?campaign=summer`, además de los recorridos de fallo, cancelación y
  cleanup del runner.

## Gates locales y CI

Antes de CI, ejecutar en paralelo cuando no compartan recursos las pruebas
directas del adaptador Worker y de la política Core; después, las suites
completas Worker y Core, typecheck, lint y build de los paquetes afectados. A
continuación ejecutar `ci:verify quality`, PostgreSQL + Worker, `ci:verify
audit`, Playwright, LAB-01 y LAB-04 completo en aislamiento, Lighthouse móvil y
escritorio, SonarQube Community y Trivy sobre el SHA final. Lighthouse debe
obtener al menos 96 en Performance, Accessibility y Best Practices en escritorio
y móvil; SEO sigue siendo informativo para `/app/` con `noindex`. Revisar que los
recursos temporales se limpien y que stacks preexistentes permanezcan intactos.

Solo con todos los gates locales verdes se hace push y se monitoriza CI hasta
verde. No se hace deploy durante P4.
