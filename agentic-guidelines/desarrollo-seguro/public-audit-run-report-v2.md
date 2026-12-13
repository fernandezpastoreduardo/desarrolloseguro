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
  Para los nuevos ReportV2 de este contrato, `rubricVersion` es exactamente
  `public-audit-rubric-v2`; ScoreV2 no selecciona la aritmética V1 por
  conveniencia ni permite fallback entre versiones.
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
  distribución acreditada se representa aparte y cuenta solo organizaciones
  receptoras distintas sustentadas por evidencia, según la fórmula y límites de
  [`public-audit-rubric-v2.md`](public-audit-rubric-v2.md). Un finding legal es
  como mínimo `grave`; si es `critical`, conserva esa gravedad y el tope de 39.
  Muchos requests, hosts, endpoints o cookies sin más organizaciones
  receptoras acreditadas no añaden una penalización de volumen.
  Después de validar las reglas causales, el parser elimina `causalRuleRef` solo
  para construir la entrada tipada de rúbrica V2 y llama a
  `calculatePublicAuditRubricV2`; no adapta esa entrada al módulo V1. Compara
  grupos, gravedad efectiva, `consequencePenalty`, `distributionPenalty`, topes
  y score de forma canónica. Los hallazgos acreditados graves limitan a 50 y
  los críticos a 39. Score numérico exige cobertura esencial completa; si no,
  ReportV2 conserva `not_evaluable` con valor null. La nota ética no es una
  certificación.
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
   con sus contratos correspondientes. Los informes nuevos ReportV2 se
   recalculan solo con `public-audit-rubric-v2`. Los informes históricos V1
   siguen seleccionando su parser y cálculo V1 sin reescritura ni
   reinterpretación. No convierten una fila V1 en V2 ni cambian rutas/contratos
   legacy de auditoría privada.
5. **T12-E/corte:** integración PostgreSQL y LAB cubre escritura V2, lecturas
   V1/V2, historial y render antes de cambiar el tráfico público. Los escaneos
   programados, certificación y sello permanecen bajo sus reglas actuales.

No se recalculan scores, informes históricos, certificados ni sellos durante la
migración. El nuevo cálculo V2 solo se aplica al crear/validar un ReportV2; no
se ejecuta sobre `report_json` histórico V1 ni cambia su nota. Cualquier
alteración futura requiere decisión/product spec propio.

## Contrato de persistencia C4 V2

La operación C4 persiste una sola vez, bajo el lease de la solicitud pública,
el agregado saneado `{ run, captureFacts, report }` asociado al `reportId` que
el processor generó antes de validar ReportV2. `run` y `report` son los DTO
V2 ya validados; `captureFacts` es el FactsV2 allowlisted usado para comprobar
las correlaciones de RunV2. El store valida el agregado completo antes de la
llamada SQL y la publicación SQL inserta agregado e identidad/indexación en la
misma transacción que finaliza el job. Un replay idéntico es idempotente; un
replay del mismo ID con cualquier diferencia en las tres partes se rechaza.

FactsV2 no son originales ni tráfico bruto: solo contienen los campos exactos
del contrato `public-audit-capture-deterministic-facts-v2.md` (hostnames,
secuencias, estados, tipos, causas allowlisted, timestamps de checkpoints,
conteos DNS y clase/autorización de direcciones). No se conservan URL completa,
path, query, fragmento, IP o dirección DNS, cabeceras arbitrarias, cuerpos,
payloads, cookies, almacenamiento, frames WebSocket, contenido del sitio ni
texto de Luna. La cuota de captura efímera de 16 MiB no se convierte en permiso
para persistir esos bytes. No se reabre ni amplía la decisión de aplazar la
custodia de originales.

El agregado es contexto interno de validación y no amplía la API pública. Las
funciones de lectura pública y de historial seleccionan por el discriminador
persistido: para V1 devuelven y validan `report_json` existente sin cambios;
para V2 el API recupera `run`, `captureFacts` y `report`, revalida sus esquemas,
IDs, hostname, perfil, tiempos, refs y proyecciones deterministas, y entrega al
cliente únicamente `report`. No devuelve FactsV2 ni RunV2 como campos
adicionales ni los incluye en el resumen del historial. Los errores de versión
desconocida, sidecar faltante o correlación inválida fallan cerrados; no se
intenta validar V2 como V1.

La causalidad se acredita una sola vez antes de publicar, mientras están
disponibles el contexto de admisión y bridge efímero del request. En particular,
la regla 404 requiere probar que ambas ramas abrieron la URL exacta solicitada;
esa URL, path, query y fragmento no se persisten. La lectura posterior vuelve a
validar la estructura y consistencia del agregado, pero no simula de nuevo el
contexto efímero ni vuelve a afirmar causalidad a partir solo del hostname.
Para conservar la decisión de publicación, las filas V2 son inmutables, solo la
función atómica de publicación puede crearlas y el lector solo acepta el
agregado completo cuya identidad de report/run coincide con la fila y el job.
Los validadores y el catálogo causal usados en publicación deben ser
versionados en los DTO y conservarse en el informe. Si en el futuro se exige
reproducir esa prueba causal, será necesario diseñar evidencia de admisión
saneada y una versión de contrato propia; no se almacenará la URL exacta para
resolverlo.

Core ofrece dos operaciones separadas: `parsePublicAuditPublishedReportV2`
requiere el validador causal real y solo se usa antes de guardar; el nuevo
`parsePublicAuditStoredReportV2` no acepta callback causal y solo se usa para
leer un agregado ya publicado. Esta segunda operación vuelve a validar
estructura exacta, catálogo de referencias, pertenencia finding/grupo,
referencias evidence/source, proyecciones Run/Report, correlación, rúbrica,
score y topes. Omite exclusivamente el predicado causal que depende de la
admisión/bridge efímero. Está prohibido usar el modo de lectura durante la
publicación o pasar un callback que responda siempre `true` para sortear el
validador.

Las columnas/JSON sidecar V2 son nullable para mantener filas V1 byte por byte;
la fila nueva V2 exige las tres partes y el discriminador V2, sin sustituir el
JSON legacy ni modificar las migraciones ya aplicadas. El agregado no es una
tabla de evidencia bruta separada: comparte exactamente la retención del
informe público que lo contiene y se elimina en las mismas purgas/inactividad
vigentes. No se crea retención indefinida ni una política distinta para FactsV2.
El informe público y su historial conservan las reglas actuales (límite visible
de 12 y purgas existentes); no se purga ni reescribe ningún informe V1,
certificado o sello por esta migración.

La migración forward-only `091_distinct_public_audit_v2_report_id.sql` protege
también el contrato de identidad en PostgreSQL: en filas V2,
`report_json.reportId` debe ser distinto de `report_json.runId`; para filas V1
la constraint evalúa a verdadero y conserva su comportamiento. El publisher
SQL directo que intente igualarlos debe fallar dentro de la transacción, sin
insertar informe ni finalizar el job. No se modifica la migración 090 aplicada.

Antes de persistir, el store mide la serialización UTF-8 compacta de las tres
partes juntas y rechaza el agregado si supera 16 MiB. SQL mantiene un guard de
16 MiB sobre la representación de JSONB, incluso para llamadas directas al
publisher que eviten el store. Como JSONB añade espacios al representar
objetos y arrays, esta comprobación es conservadora y puede rechazar un
agregado cuyo JSON compacto esté ligeramente por debajo de 16 MiB. Es un techo de seguridad
de almacenamiento por análisis, igual a la cuota total efímera ya aprobada;
no autoriza a guardar datos que los parsers V2 prohíben. Los parsers Core deben
conservar además sus límites de cardinalidad y tipos. Si el agregado excede el
techo, no se publica una fila parcial ni se elimina el gate: el job termina con
error de persistencia controlado y sin cifra no sustentada.

### Aceptación de persistencia V2

1. Migración forward-only: V1 existente sigue leyéndose sin cambio; la
   publicación nueva V2 requiere un agregado completo y conserva la fila V1
   intacta. La versión ausente/desconocida y los sidecars incompletos fallan
   cerrados.
2. Pruebas SQL verifican atomicidad con finalización bajo lease, rollback,
   lease perdido, colisión de `reportId`, replay idéntico y conflicto al variar
   run, FactsV2 o ReportV2.
   Tests Core prueban que publicación rechaza un validador causal que falla,
   lectura admite el mismo informe publicado sin callback y la lectura sigue
   rechazando referencias, estructuras o proyecciones inconsistentes.
3. Las lecturas de informe individual e historial validan fila y agregado,
   devuelven solo ReportV2 y preservan el formato público V1; comprueban además
   que API no expone los sidecars.
   Las pruebas de historial con pool falso incluyen una fila V2 completa y
   verifican que el store devuelve el agregado revalidado con sus sidecars
   internos, usando la consulta y argumentos de historial existentes. También
   rechazan filas V2 con sidecar ausente, correlación inválida o columnas
   indexadas inconsistentes; los sidecars nunca forman parte de la proyección
   HTTP de historial.
4. Pruebas de límites verifican el máximo UTF-8 de 16 MiB, el rechazo SQL de
   `reportId == runId` y que no cambien informe/job, y que el límite no
   permite campos prohibidos; los datos persistidos permanecen bajo la política
   de retención del informe y no sobreviven a su purga.
5. Pruebas de regresión prueban que rutas, DTO, certificados, sellos,
   scheduler, datos y pruebas privadas permanecen sin cambios.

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
Las comparaciones canónicas de objetos Run/Report ignoran el orden de inserción
de claves: el serializador recorre cada objeto plano con claves ordenadas por
`localeCompare` usando locale `en-US`, `usage: sort`, `sensitivity: variant`,
`caseFirst: false` y `numeric: false`; si la colación devuelve empate para dos
claves distintas, desambigua por orden de puntos de código. El orden de arrays
se conserva, pues representa secuencias de eventos o resultados.

El validador causal recibe el grupo, sus hallazgos, evidencia pública, flujos,
fuentes y RunV2 validado. Puede cerrar sobre el contexto de admisión/bridge
efímero del mismo request para verificar una regla que requiera la URL exacta;
ese contexto no se copia al informe ni al log. El parser reutiliza los
validadores ReportV1 para el resto del sobre,
hallazgos, fuentes, evidencias, flujos, consecuencias legales, diagnósticos,
limitaciones y composición. Antes de calcular, quita `causalRuleRef` solo para
proyectar los grupos a la entrada tipada de `calculatePublicAuditRubricV2`; el
campo causal permanece en el informe V2 y pasa por validación causal del host.
Los grupos con hallazgos acreditados requieren resultado causal verificado.
Las referencias de findings, fuentes, evidencias, flujos y consecuencias
legales deben resolver dentro del mismo informe. La rúbrica declarada debe
tener `rubricVersion: "public-audit-rubric-v2"`; se recalcula con el módulo V2
separado y se compara canónicamente con el campo rubricado, incluidas las
penalizaciones base y de distribución. ScoreV2 debe coincidir con dicha
rúbrica y con los topes reconstruidos por grupo. La evaluación legal conserva
gravedad crítica y aplica grave como mínimo, tal como fija la rúbrica enlazada.
Un destino común null solo admite estado incompleto,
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
   no aceptan claves V2 y conservan sus proyecciones históricas byte por byte y
   sin reescritura. Una lectura histórica V1 nunca ejecuta la rúbrica V2.
5. Pruebas de rúbrica ReportV2 recalculan exclusivamente
   `public-audit-rubric-v2`: un hecho con findings repetidos cobra una base por
   su consecuencia más grave; un finding legal crítico sigue crítico; los
   receptores distintos acreditados añaden solo la penalización versionada y
   acotada; requests/cookies múltiples al mismo receptor no crean penalización
   de volumen; cambios manipulados de score, penalizaciones o versión fallan.
