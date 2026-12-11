# Contratos de ejecución pública Run/Report v2

## Objetivo y versión

RunV2 y ReportV2 permiten incorporar hechos de captura v2, mediciones
deterministas y eventos de navegación manteniendo el perfil `public-audit-v1`.
La versión del perfil de producto/API no cambia. Los parsers V1 siguen siendo
estrictos, sin campos nuevos ni migración semántica de datos históricos.

Esta es una **tarea de contrato Core previa a Worker T12-C3**: Core incorpora
`PublicAuditCaptureDeterministicFactsV2`, RunV2 y ReportV2 junto a sus parsers
estrictos y pruebas de compatibilidad. Ninguno se considera disponible hasta
que ese incremento Core termine. El código consumidor valida explícitamente su
versión; nunca intenta V2 y después relaja el parser a V1.

## Contratos

- **RunV2** usa `policyVersion: "public-audit-run-v2"` y conserva el sobre
  RunV1 salvo los cambios de schema enumerados explícitamente aquí. Incluye
  `profileVersion: "public-audit-v1"`, `navigationEventsVersion` y
  `navigationEvents` según
  [`public-audit-requested-navigation-http-outcomes-v1.md`](public-audit-requested-navigation-http-outcomes-v1.md),
  y `deterministicMeasurements` según
  [`public-audit-deterministic-observation-transport-v1.md`](public-audit-deterministic-observation-transport-v1.md).
  La entrada se deriva de `PublicAuditCaptureDeterministicFactsV2` conforme a
  [`public-audit-capture-deterministic-facts-v2.md`](public-audit-capture-deterministic-facts-v2.md).
- RunV1 exige `finalHostname` y su `redirectChain` solo representa redirects
  HTTP; ninguno puede representar una navegación posterior iniciada por
  JavaScript. Por tanto, RunV2 no debe insertar esa navegación como redirect ni
  alterar el significado de `redirectChain`. `navigationEvents` conserva por
  separado redirects HTTP, navegaciones de documento y destino final de cada
  intento. RunV2 añade `finalScheme` y cambia `finalHostname` a `string | null`;
  ReportV2 proyecta esos tipos. Este cambio de schema es explícito y los
  parsers V1 nunca aceptan los campos o nulabilidad V2. Los top-level
  `finalHostname`/`finalScheme` representan el destino común de ambos baselines
  iniciales solo si están observados y concuerdan; si falta uno o divergen,
  quedan `null` mientras cada evento por rama conserva su destino medido.
  Si falta un baseline inicial o los dos destinos divergen, RunV2 queda
  `incomplete` y el score es `not_evaluable`; el informe conserva ambos
  destinos medidos y no elige uno como sustituto.
  El `redirectChain` heredado sigue significando una cadena HTTP completa sin
  atribución de rama: RunV2 la copia solo si ambas navegaciones basales tienen
  la misma secuencia ordenada de saltos (hostname origen, hostname destino y
  status). Si las cadenas difieren, queda vacío y `navigationEvents` es la
  fuente autoritativa por intento. Nunca se concatena, une parcialmente ni
  escoge una rama como resumen. Una divergencia de cadenas no hace por sí sola
  que el Run sea incompleto.
- **ReportV2** usa
  `policyVersion: "public-audit-published-report-v2"` y conserva el sobre y
  reglas de publicación de ReportV1 salvo los cambios explícitos de tipo/score
  especificados aquí.
  Añade `navigationEventsVersion`, eventos de navegación correlacionados con
  el RunV2, y la proyección saneada de `deterministicMeasurements` (o una
  proyección que preserve campos, referencias, fase, rama, checkpoint y horas
  sin pérdida). Debe vincular su `runId` al RunV2 de la misma ejecución.
- **ScoreV2** es un DTO propio, no una ampliación permisiva de ScoreV1:
  `policyVersion: "public-audit-score-v2"`, `rubricVersion`, `state`, `value`,
  `reasonCodes` y `severityCaps`. Cada tope identifica `factGroupRef`,
  `severity: "grave" | "critical"` y `maximum: 50 | 39`; existe exactamente
  un tope por cada grupo que contenga hallazgo acreditado confirmado de esa
  gravedad. Se deriva del grupo rubricado, de modo que duplicar findings del
  mismo hecho no multiplica topes. Un grupo crítico usa 39; cualquier grupo
  grave usa 50; si existen ambos, se aplican los dos y gana el menor. `scored`
  exige `essentialObservationStatus: complete`, `value` entero 0–100, cero
  causas y cumplimiento de todos los topes. `not_evaluable` exige `value: null`,
  al menos una causa cerrada; el estado esencial no completo incluye
  `essential_observation_incomplete`, y ese código se rechaza si el estado
  esencial es completo. Los códigos de causa se conservan del
  ScoreV1. El parser V2 calcula los topes desde grupos/hallazgos y rechaza
  cualquier resumen que no coincida con ellos y con la rúbrica recalculada.
- ReportV2 incluye `causalGroupingVersion:
  "public-audit-fact-grouping-v1"`, grupos con `factGroupRef`, `causalRuleRef`,
  `findingIds` y `evidenceRefs`, y solo para escala de seguimiento/distribución
  `scaleBasis` más una lista de `verifiedOrganizations` con referencias de
  evidencia. El constructor valida reglas registradas e identidad causal según
  [`public-audit-fact-grouping-v1.md`](public-audit-fact-grouping-v1.md); Luna
  puede proponer relaciones, pero el host las valida antes del cálculo.
  `PublicAuditFindingV1` no tiene identidad de grupo: cada finding acreditado
  debe pertenecer a exactamente un grupo. Un hecho repetido recibe una sola
  penalización base, la de su consecuencia acreditada más grave; la
  multiplicidad acreditada se representa aparte mediante la regla de escala.
  Después de validar las reglas, el parser elimina `causalRuleRef` de los
  grupos y reconstruye la entrada rubricada compatible
  `{ essentialObservationStatus, findings, factGroups, evidenceRefs, sourceRefs }`
  para `calculatePublicAuditRubricV1`; compara grupos, severidad,
  `consequencePenalty`, `scalePenalty`, topes y score de forma canónica.
  Los hallazgos acreditados graves limitan a 50 y los críticos a 39. Score
  numérico exige cobertura esencial completa; si no, ReportV2 conserva
  `not_evaluable` con valor null. La nota ética no es una certificación.
- Ambos parsers tienen claves exactas, enumeraciones y límites cerrados. No
  aceptan secretos, URLs completas, query/fragmentos, IP, payloads, originales,
  cabeceras arbitrarias ni texto libre del sitio/modelo. El parser del informe
  valida que cada ref y evento resuelva al análisis/Run correcto y que los
  resúmenes derivados concuerden con el Run y la rúbrica versionada.
- Campos V2 no se añaden a los parsers V1. El lector histórico selecciona el
  parser por discriminador persistido/versión ya validada; versión ausente o
  desconocida falla de forma explícita y segura.
- Las fases de consentimiento del Run/Report siguen siendo
  `before_consent`, `rejected`, `accepted`, `withdrawn`. Los hechos internos de
  fase `after_withdrawal` y su checkpoint de recarga se proyectan
  explícitamente a `withdrawn`; se conserva el nombre interno del hecho, la
  rama, checkpoint y timestamp como procedencia. No se renombra a posteriori
  el evento de captura.

## Timestamps y propiedad de datos

Todas las horas nuevas proceden del reloj UTC inyectable del host al observar
el evento/checkpoint, de acuerdo con
[`public-audit-capture-checkpoint-times-v1.md`](public-audit-capture-checkpoint-times-v1.md)
y con el contrato facts V2. No se derivan de tiempos de Luna, página,
navegador, hora final ni intervalo total del Run. Las referencias enlazan
medición determinista y navegación sin copiar evidencia bruta.

El mismo RunV2 se valida antes de Luna y después de incorporar propuestas
validadas, con `completedAt` apropiado a cada snapshot. Luna recibe solo la
proyección allowlisted. El informe no incorpora originales ni detalles que
estén excluidos por sus parsers.

## Migración en etapas

1. **Contrato Core previo a Worker T12-C3:** añadir facts V2, RunV2 y ReportV2,
   parsers separados y fixtures válidos/inválidos. Fijar pruebas que demuestren
   que fixtures históricos V1 siguen parseando idénticamente y que los parsers
   V1 rechazan claves V2. Worker C3 no comienza hasta completar esta tarea.
2. **T12-C3:** crear y validar RunV2/ReportV2 en memoria. No alterar persistencia,
   migraciones, rutas, API, Web ni consumidores legacy.
3. **T12-C4/persistencia:** añadir migración forward-only y almacenamiento/
   lectura explícita por versión. Las filas históricas permanecen intactas y
   se leen por V1; los nuevos informes públicos se escriben solo por V2. La
   migración 086 no se edita para reinterpretar filas existentes.
4. **T12-D/API-Web:** API y Web hacen dispatch estricto por versión y renderizan V1/V2
   con sus contratos correspondientes. No convierten una fila V1 en V2 ni
   cambian rutas/contratos legacy de auditoría privada.
5. **T12-E/corte:** integración PostgreSQL y LAB cubre escritura V2, lecturas
   V1/V2, historial y render antes de cambiar el tráfico público. Los escaneos
   programados, certificación y sello permanecen bajo sus reglas actuales.

No se recalculan scores, informes históricos, certificados ni sellos durante la
migración. Cualquier alteración futura requiere decisión/product spec propio.

## Aceptación Core

### Parser de informe V2 (incremento Core)

`parsePublicAuditPublishedReportV2(input, context)` recibe un `PublicAuditRunV2`
previamente validado, la lista de reglas de agrupación permitidas y un
validador causal obligatorio del host. El informe conserva el sobre saneado
ReportV1, con `finalHostname: string | null`, `finalScheme`, ScoreV2,
`causalGroupingVersion: "public-audit-fact-grouping-v1"`, grupos V2,
`navigationEventsVersion`, `navigationEvents` y
`deterministicMeasurements`. El parser valida claves exactas, versión y
correlación con runId, hostname, destino final, perfil, reglas, tiempos,
estado, cadena HTTP, consentimiento, etapas, fuentes, eventos y mediciones del
Run validado. Los eventos y mediciones publicados deben coincidir exactamente
con los objetos saneados del Run; no se reinterpreta ni reconstruye evidencia.

El validador causal recibe el grupo, sus hallazgos, evidencia pública, flujos,
fuentes y RunV2 validado. Puede cerrar sobre el contexto de admisión/bridge
efímero del mismo request para verificar una regla que requiera la URL exacta;
ese contexto no se copia al informe ni al log. El parser reutiliza los
validadores ReportV1 para el resto del sobre,
hallazgos, fuentes, evidencias, flujos, consecuencias legales, diagnósticos,
limitaciones y composición. Antes de calcular, quita `causalRuleRef` solo para
proyectar los grupos a la forma aritmética V1; el campo causal permanece en el
informe V2 y pasa por validación causal del host. Los grupos con hallazgos
acreditados requieren resultado causal verificado. Las referencias de findings,
fuentes, evidencias, flujos y consecuencias legales deben resolver dentro del
mismo informe. Se recalcula la rúbrica V1 y se compara de forma canónica con
el campo rubricado; ScoreV2 debe coincidir con dicha rúbrica y con los topes
reconstruidos por grupo. Un destino común null solo admite estado incompleto,
esenciales no completos, etapa `navigation` incompleta y redirectChain vacío;
no se sustituye por hostname solicitado al devolver el informe.

Un contexto sin validador causal, una regla no permitida, un grupo acreditado
sin prueba causal, referencias cruzadas, Run/report divergentes o score/rúbrica
manipulados se rechazan con error genérico. El parser no transforma findings
acreditados en candidatos: esa decisión pertenece al ensamblador antes de
formar el DTO.

1. Parsers V2 aceptan fixtures válidos Run/Report con las dos ramas, ambos
   baselines, eventos de navegación y mediciones deterministas correlacionadas.
2. Rechazan versión, IDs, hostname, fases/checkpoints, referencias, timestamps,
   cardinalidad o relaciones Run/Report inválidas y cualquier campo sensible o
   desconocido.
3. ReportV2 con score evaluable exige cobertura esencial completa y rúbrica
   consistente; una observación esencial incompleta conserva el estado/causa y
   no ofrece cifra insuficientemente fundamentada.
4. Pruebas de compatibilidad confirman que los parsers y fixtures V1 no cambian,
   no aceptan claves V2 y conservan sus proyecciones históricas sin reescritura.
