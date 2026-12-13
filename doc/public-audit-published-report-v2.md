# Informe público de auditoría v2

`PublicAuditPublishedReportV2` publica una auditoría enlazada a su
`PublicAuditRunV2`. Conserva las secciones públicas existentes y añade eventos
por rama, mediciones deterministas, grupos causales versionados y ScoreV2. El
parser exige coincidencia con el Run en identificadores, objetivo, destino,
perfil, tiempos, estado, redirecciones, etapas, consentimiento, cobertura,
fuentes y mediciones. Cuando los dos baselines no acuerdan un destino común,
el informe conserva `finalHostname` y `finalScheme` como `null` y no muestra
una cifra si la cobertura esencial quedó incompleta.

Cuando RunV2 registra una causa técnica de una etapa incompleta, ReportV2
conserva ese `causeCode` exacto en su cronología y cobertura. Añade
`diagnosticCode: "assessment_incomplete"` como diagnóstico público común. Así
el diagnóstico no cambia ni sustituye la causa técnica, y no se presenta una
causa interna como si fuera un diagnóstico distinto. El informe agrega los
diagnósticos por etapa y control para que la cronología y las lagunas de
cobertura queden explicadas. La validación V2 comprueba la causa contra RunV2 y
el diagnóstico contra el catálogo; la proyección usada para validar estructura
V1 omite el campo adicional y mantiene intactos los informes históricos.

La rúbrica se recalcula desde hallazgos, evidencia y grupos. Cada grupo conserva
su regla causal; el host la valida antes de aceptar una penalización. Los
hallazgos acreditados sin relación causal demostrada se rechazan para que el
ensamblador los rebaje a candidatos antes de construir el informe. ScoreV2
vincula los topes de gravedad al grupo causal y debe coincidir con la rúbrica
recalculada. La nota expresa una valoración ética y no constituye una
certificación.

El parser y el cálculo de ReportV1, así como los informes históricos,
permanecen estrictos y sin cambios. Los informes v2 no incluyen originales de
captura, payloads, cookies, URLs completas ni cabeceras arbitrarias.

## Cálculo de rúbrica V2

Core dispone ahora de `calculatePublicAuditRubricV2`, un cálculo puro separado
de la rúbrica V1. Por cada grupo causal validado aplica una sola base por la
consecuencia acreditada más grave: 3 puntos para gravedad baja, 8 moderada, 50
grave y 61 crítica. Un hallazgo legal conserva gravedad crítica si está
acreditada y tiene como mínimo gravedad grave. Los topes por grupo son 50 para
grave y 39 para crítica.

La distribución añade 2 puntos por cada organización receptora distinta
acreditada después de la primera, con un máximo de 30 por grupo. Hosts,
solicitudes y cookies de una misma organización cuentan una sola vez; una IP o
hostname sin atribución sustentada no basta. El volumen de requests o cookies
no penaliza por sí solo.

`PublicAuditPublishedReportV2` recalcula y compara esta rúbrica tanto al
validar el DTO público como al validar informes asociados a un Run y al
revalidar informes almacenados. También contrasta ScoreV2 con la versión, cifra,
estado y topes derivados de la rúbrica. La comparación canónica de objetos no
depende del orden de sus claves.

La validación compartida de campos estructurales usa una proyección temporal
para el parser V1 sin devolver su rúbrica ni su puntuación en el informe V2.
En esa proyección, un hallazgo legal crítico se representa como grave para
ajustarse únicamente al límite histórico de V1; el informe V2 se calcula con
el hallazgo original y mantiene su tope crítico de 39. Los datos publicados
siempre conservan `public-audit-rubric-v2`. ReportV1 mantiene su parser,
contratos y cálculo originales; no se recalculan ni reescriben informes
históricos.

El DTO V2 también transporta `modelAdvisories`: pistas de Luna con categoría,
código de resumen y referencias a evidencia/fuentes del mismo informe. Los
nuevos informes incluyen siempre el array, aunque esté vacío. Para preservar
informes V2 históricos, los lectores normalizan la propiedad ausente a `[]`;
si está presente y malformada, el informe se rechaza. El proyector Worker las
convierte únicamente desde un advisory terminal validado `candidate_report`,
con referencias opacas generadas por el host. No incluyen texto libre, certeza
ni gravedad y no se convierten en findings, grupos causales o entradas de
rúbrica; por tanto no alteran score ni topes. La interfaz usa un catálogo
estático, explica que no son hechos acreditados ni modifican la nota, y enlaza
las fuentes sin publicar el contenido bruto. La validación y la presentación
están implementadas; todavía no se conectan a la salida del processor productivo.

El Worker también dispone de `composePublicAuditReportV2`: recibe una única
composición RunV2, sus FactsV2 y evidencia correlacionada, y los entrega al
ensamblador ReportV2 con el `reportId` y el validador causal proporcionados
por el host. El adapter no sustituye findings, score, fuentes ni evidencia;
ReportV2 se vuelve a validar contra Run y contexto causal. La regresión usa
una captura incompleta y confirma `not_evaluable` sin receptores inferidos ni
hallazgos fabricados. Esta ruta interna aún no está conectada al processor
productivo ni desplegada.
