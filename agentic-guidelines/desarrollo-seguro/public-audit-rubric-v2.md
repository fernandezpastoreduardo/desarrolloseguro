# Rúbrica ética pública V2 para ReportV2

## Estado y alcance

Esta especificación define la transición de cálculo para `ReportV2`. Es una
propuesta versionada previa a implementación. No modifica la aritmética,
parsers, API, persistencia, presentación ni informes `public-audit-rubric-v1`
existentes; no recalcula informes históricos y no interviene en certificación,
sello, auditoría privada ni escaneos programados.

Los informes nuevos que seleccionen `public-audit-rubric-v2` deben validar y
recalcular esta rúbrica determinista en Core. Un parser o consumidor nunca
debe probar V2 y caer silenciosamente a V1. El `rubricVersion` guardado en cada
ReportV2 identifica exactamente las reglas y pesos con los que se obtuvo su
nota.

## Principios de evaluación

- La gravedad mide el impacto de una consecuencia acreditada; la certeza mide
  la fuerza de la evidencia. Se informan por separado. Solo un finding
  `accredited`, `confirmed` y con referencias de evidencia válidas participa en
  la nota. Candidates, sospechas, datos no atribuibles y observaciones
  incompletas no descuentan puntos ni activan topes de gravedad.
- Cada hecho causal verificado recibe una sola penalización base: la de la
  consecuencia acreditada más grave de sus findings. Findings que describan
  facetas del mismo hecho deben estar en el mismo `factGroupRef`, validado por
  una regla causal versionada. No se permite dividir el hecho para acumular
  bases, ni agrupar hechos distintos solo porque compartan hostname, proveedor,
  finalidad supuesta o texto.
- Un finding que demuestre un incumplimiento legal conserva como mínimo
  gravedad `grave`. Si la evidencia acredita `critical`, prevalece `critical`;
  clasificarlo como legal no lo rebaja. Debe incluir su base legal y evidencia
  directa conforme a `legal-evidence-and-sanctions.md`.
- La distribución/exceso se valora como componente separado, acotado y
  versionado de un mismo grupo causal. Se calcula exclusivamente por el número
  de organizaciones receptoras distintas cuya identidad y recepción estén
  acreditadas con evidencia referenciada. Es un contador de organizaciones
  verificadas, no de hosts, IPs, endpoints, cookies, requests ni servicios.
- No se afirma venta de datos, propósito, identidad empresarial, jurisdicción
  o responsabilidad legal por una IP, nombre de host, marca o volumen de
  peticiones sin evidencia apropiada. La identidad de organización debe estar
  sustentada por evidencia atribuida y su procedencia registrada.
- Si una observación esencial para la nota está incompleta o falla, el score es
  `not_evaluable` con valor null y causas explícitas. Hallazgos acreditados
  conservados pueden seguir mostrándose, pero no se emite una cifra
  insuficientemente fundamentada.

## Fórmula y pesos iniciales

Versión inicial: `public-audit-rubric-v2`.

1. Partir de 100.
2. Para cada grupo causal acreditado, restar exactamente una base por su
   consecuencia más grave: `low` = 3, `moderate` = 8, `grave` = 50,
   `critical` = 61 puntos; `none` = 0.
3. En grupos de seguimiento o distribución con `scaleBasis:
   "tracking_or_data_distribution"`, restar 2 puntos por cada organización
   receptora distinta acreditada después de la primera, con un máximo de 30
   puntos de distribución por grupo. Una sola organización no añade componente
   de distribución. Varias cookies, endpoints, subdominios o requests
   atribuibles a la misma organización cuentan una sola vez.
4. Limitar el resultado a [0, 100]. Si existe cualquier finding acreditado de
   gravedad `grave`, el máximo global es 50. Si existe uno `critical`, el
   máximo global es 39; si concurren ambos, prevalece 39. La penalización
   numérica y el tope son efectos distintos: se registran ambos.

Los pesos 3/8/50/61 y 2 por organización adicional (máximo 30 por grupo) son
los valores iniciales acordados para el piloto. Solo una nueva versión de
rúbrica puede cambiarlos; el cambio no reinterpreta ni reescribe informes
históricos. El tope de distribución evita que el número de receptores anule
por sí solo la ponderación de gravedad. El tope legal grave/crítico se aplica
independientemente del subtotal.

## Identidad de hechos y receptores

Cada finding acreditado pertenece exactamente a un grupo causal validado.
Todos los `findingIds`, `factGroupRef`, `organizationRef` y `evidenceRefs` son
únicos en sus ámbitos. El grupo debe conservar referencias suficientes para
recalcular la nota sin consultar una explicación libre de Luna ni estado
mutable.

Una organización receptora solo cuenta si:

- la recepción está acreditada por evidencia directa de la ejecución y
  enlazada al hecho/grupo;
- una fuente admisible atribuye el servicio o receptor a una entidad concreta;
- la atribución incluye evidencia propia; no deriva solo de IP, DNS, hostname,
  CNAME, CDN, proveedor de alojamiento o semejanza de nombre;
- las referencias de identidad y recepción pertenecen al mismo informe y la
  misma observación causal.

Múltiples hosts, servicios, cookies o solicitudes de la misma organización se
deduplican por un `organizationRef` estable para ese grupo. Si la identidad no
se puede distinguir o atribuir, no se inventa una entidad: el receptor queda
sin acreditar y no aumenta el componente de distribución. Las regiones o
jurisdicciones requieren evidencia propia y no se infieren del país de una IP.

El límite de entrada es de 2.000 grupos por informe, findings y referencias de
evidencia por grupo, organizaciones verificadas por grupo y referencias de
evidencia por organización. Estos límites son estructurales del parser; no
cambian el cap de 30 puntos del componente de distribución. Se rechazan arrays
que excedan los límites antes de recorrer o materializar sus elementos.

La rúbrica no establece por sí sola que un grupo admita distribución. La regla
causal allowlisted debe autorizar `scaleBasis`, declarar la clave causal,
demostrar que los receptores pertenecen al mismo hecho y verificar cada
organización. Si la atribución o la relación causal no se puede validar, se
rechaza el componente de escala; si la relación cuestiona la acreditación del
finding, este permanece candidato.

## Ejemplos normativos

- Un hallazgo moderado de tracking hacia una organización acreditada resta 8:
  nota 92.
- El mismo hecho hacia veinte organizaciones distintas, todas atribuidas y
  enlazadas por evidencia, resta una base de 8 más el máximo de distribución
  de 30: nota 62. No se cobran veinte bases.
- Veinte hosts o cookies de una misma empresa cuentan como una organización;
  con la misma base moderada la nota sigue siendo 92.
- Muchas solicitudes o cookies que no demuestran más receptores ni un perjuicio
  adicional acreditado no producen por sí solas una penalización de volumen.
  Una política de exceso por tipo de dato requeriría una futura regla propia,
  umbrales publicados y evidencia que sustente el perjuicio; queda fuera de
  esta rúbrica V2.
- Findings duplicados del mismo hecho, por ejemplo una descripción de tracking
  y otra de distribución al mismo receptor, comparten grupo y reciben solo la
  base más grave. El receptor se cuenta una vez.
- Una infracción legal acreditada de gravedad `grave` limita la nota a 50; una
  infracción acreditada `critical` conserva `critical` y limita a 39. No se
  reduce una gravedad crítica por la etiqueta legal.
- Un `DS-NAV-01` que informa de cobertura técnica incompleta, sin finding de
  perjuicio acreditado, no entra en grupos ni altera la nota. Un perjuicio
  técnico distinto solo puede penalizar mediante un finding acreditado y una
  regla de dominio propia.

## Contrato de salida y compatibilidad

ReportV2 conserva `rubricVersion: "public-audit-rubric-v2"`, grupos
canónicos, penalización base, penalización de distribución, gravedad efectiva,
topes y score recalculables desde findings y evidencia saneada. La API y la
persistencia validan el mismo resultado canónico antes de publicarlo. El DTO
debe distinguir el número acreditado de organizaciones de los contadores de
requests/cookies, que no son una entrada de esta fórmula.

Los informes V1 se siguen leyendo con el parser y la rúbrica V1 sin cambios.
No se migran a V2, no se recalculan y no se reinterpretan por el nuevo
agrupador. El dispatch por versión en API/Web es estricto; un informe de
versión ausente, desconocida o incongruente se presenta con error explícito y
no con score recalculado bajo otra política.

## Criterios de aceptación antes de implementar

1. La rúbrica V2 vive en un módulo/contrato versionado separado. Pruebas
   demuestran que los fixtures históricos V1 siguen parseando idénticamente y
   que parsers V1 rechazan claves/versions V2.
2. Solo findings acreditados confirmados y con evidencia puntúan; candidates,
   certeza incierta, referencias cruzadas y hallazgos sin evidencia no descuentan
   ni activan topes.
3. Un grupo con varios findings del mismo hecho resta una base, la de la
   consecuencia acreditada más grave. Intentos de duplicar un finding,
   asignarlo a más de un grupo o eludir la regla causal son rechazados.
4. Un legal `grave` permanece grave; un legal `critical` permanece critical.
   Tests verifican bases, topes 50/39 y su concurrencia.
5. Un grupo de distribución con 1, 2, 20 y más de 16 organizaciones verificadas
   produce 0, 2, 30 y 30 puntos adicionales respectivamente; 16 MiB de captura
   no cambia los límites de conteo ni permite evidencia bruta en el informe.
   Se rechazan grupos con más de 2.000 organizaciones antes de recorrer sus
   elementos.
6. Varias referencias al mismo `organizationRef` son rechazadas o deduplicadas
   de forma canónica antes del cálculo, nunca cuentan varias veces. Distintos
   hosts de la misma organización suman una; una IP o hostname sin atribución
   suficiente suma cero.
7. El mismo finding con muchos requests/cookies pero el mismo receptor no
   recibe penalización por volumen en V2. Un recuento no probado de receptores
   no activa escala.
8. Cobertura esencial incompleta o fallida produce `not_evaluable` y causa
   explícita incluso si hay findings acreditados conservables.
9. Core y API recalculan el mismo score/tops desde ReportV2; cambios
   manipulados a `score`, penalizaciones, severidad, grupos o receptores se
   rechazan. Web presenta la nota ética como evaluación independiente, sin
   sello ni lenguaje de certificación.
10. Pruebas de integración preservan informes V1, historial por dominio,
    auditoría privada, sello/certificado y scheduler; ninguna migración
    reescribe históricos ni cambia reglas de certificación.
