# Proyección pública del informe v1

## Alcance

Definir el objeto completo que recibirá el portal por
`GET /public-audit/v1/reports/:reportId`. Es una proyección pública del run, sus
hallazgos, rúbrica, fuentes y evidencias publicables. No sustituye a
`PublicAuditRunV1`, no incluye originales ni cambia el DTO legacy.

La respuesta permite explicar el resultado con copy local revisado; Luna no
devuelve texto libre que se publique directamente. `findingCode` y
`summaryCode` se resuelven mediante un catálogo versionado de presentación. Un
código desconocido se muestra como categoría no disponible, nunca como texto
arbitrario recibido del modelo.

## Forma del informe

El DTO `public-audit-published-report-v1` contiene:

- `reportId`, hostname pedido, destino final, `profileVersion`, versiones de
  reglas/rúbrica, estado terminal, inicio y fin UTC;
- `summaryCode` allowlisted, valor numérico o `null`, motivo codificado cuando
  no sea evaluable, resultado completo de rúbrica y topes acreditados;
- secuencia de etapas con estado y causa, consentimiento en las fases
  `before_consent`, `rejected`, `accepted`, `withdrawn`, redirecciones por
  hostname y respuestas HTTP sin rutas, query o credenciales;
- observaciones deterministas separadas de hallazgos interpretados. Cada
  hallazgo conserva categoría, fase, `candidate | accredited`, certeza,
  gravedad y referencias. Los candidatos y sospechas nunca se presentan como
  acreditados ni se penalizan;
- fuentes resolubles vinculadas al registro exacto usado, con emisor, título,
  URL HTTPS sin query/fragmento, jurisdicción, revisión/licencia y fechas. No
  incluye contenido íntegro de documentos;
- evidencia pública saneada tipada. Cada entrada contiene referencia UUID,
  tipo, fase/instante y códigos/valores allowlisted necesarios para respaldar
  el hallazgo. No puede incluir bytes, texto arbitrario, valores de cookies,
  cabeceras, formularios, payloads, secretos, direcciones IP ni mensajes de
  excepción;
- estado de observación de receptores (`observed`, `none_observed`, `unknown`)
  y filas de flujo con categoría de datos, fase, hostname destinatario,
  referencias de evidencia, certeza y atribuciones opcionales de servicio,
  empresa y jurisdicción. Cada atribución opcional exige evidencia/source refs
  explícitas. IP o hostname por sí solos solo acreditan el endpoint observado,
  nunca servicio, empresa o jurisdicción;
- consecuencias legales por hallazgo legal acreditado: conducta/código, norma
  y versión, precepto, clasificación, organismo competente, escala económica,
  condiciones de cuantía, fuentes primarias y fecha de revisión. No se asigna
  una consecuencia legal a un candidato ni se suman máximos de procedimientos
  distintos;
- cobertura completa, controles no observados con etapa/causa concretas y
  códigos de límites conocidos.

La cronología conserva el orden contractual de etapas. Solo presenta tiempos
por etapa si el productor los midió; no deriva duraciones a partir del tiempo
total. Las marcas ausentes permanecen ausentes. La fase observada por captura
`after_withdrawal` se mapea explícitamente a `withdrawn` al ensamblar el
informe.

El estado de un informe publicado es `complete` o `incomplete`. Un trabajo con
estado terminal `failed` no crea informe ni entrada de historial; la API de
estado del trabajo presenta su diagnóstico seguro por separado. Un informe
`incomplete` puede conservar etapas `failed`, cobertura esencial `failed` y
causas concretas, pero su score debe ser `not_evaluable` con valor `null`.

## Validación

El parser valida estrictamente el DTO completo y rechaza campos desconocidos,
URLs con query/fragmento, hosts no canónicos, timestamps no canónicos, refs
duplicadas/huérfanas, fuentes no incluidas, atribuciones sin evidencia,
consecuencias legales sin hallazgo acreditado y cualquier evidencia fuera de
las proyecciones públicas allowlisted.

Una nota numérica exige cobertura esencial completa y resultado de rúbrica
válido. La ausencia de receptores observados no se convierte en `none_observed`
si la fase o la captura correspondiente fue incompleta. La gravedad permanece
separada de la certeza. Cada hecho se penaliza una vez; el grupo de escala
penaliza la multiplicidad acreditada; los topes aplican grave ≤ 50 y crítico ≤
39. La nota ética no se presenta como certificación.

La comparación de la rúbrica recalculada usa JSON canónico: los nombres de
propiedades de objetos se ordenan recursivamente con `String.localeCompare` y
locale fijo `en`, mientras que el orden de elementos de cada array se conserva.
Así la igualdad no depende del orden de inserción de las propiedades ni del
locale configurado en la máquina.

La composición del resumen exige que toda infracción legal acreditada y
confirmada use `summaryCode: "confirmed_legal_violation"`; el resumen genérico
`accredited_findings` no puede ocultarla. Esta precedencia deriva de la política
de nombrar las infracciones legales demostradas y no depende del texto libre
del modelo.

También se aplica esta prioridad: si no existe infracción legal acreditada y
confirmada, cualquier hallazgo acreditado exige `accredited_findings`; los
resúmenes `audit_complete`, `audit_incomplete` y `audit_failed` solo son válidos
si no hay hallazgos acreditados.

El informe publica los grupos de hechos y el resultado rubricado completo,
incluidos `consequencePenalty`, `scalePenalty`, `factGroupRef`, `findingIds` y
`caps`. El parser reconstruye la entrada de `calculatePublicAuditRubricV1` a
partir de los hallazgos y sus referencias del informe, recalcula la rúbrica y
exige igualdad con el score y cada grupo publicados. Un valor 100 no es válido
si omite una penalización o el grupo de escala. Hechos repetidos en un grupo
reciben la penalización individual una sola vez; la penalización de escala
representa la acumulación acreditada aparte.

Las organizaciones verificadas se relacionan explícitamente con atribuciones
de destinatario de clase `organization` acreditadas. Cada relación exige el
mismo ID estable de organización y refs de evidencia y fuente que resuelvan a
la atribución correspondiente. No se aceptan entidades o IDs que no puedan
verificarse desde el propio informe. La política de escala para organizaciones
solo puede usar esta identidad verificable; si el contrato de rúbrica no define
un ID auditable, la composición debe rechazarse y el contrato de rúbrica se
actualiza antes de implementar esa relación.

La divisa de multas conserva el código ISO 4217 de tres letras en mayúsculas,
sin conversión. Toda escala de sanción lleva al menos una condición de cuantía;
cuando la fuente no permite especificarla se usa
`not_specified_in_source`. Los nombres de organización, servicio y jurisdicción
rechazan caracteres de formato Cc/Cf y controles bidireccionales.

## Aceptación previa a persistencia/API

1. TDD cubre un informe válido mínimo, informe incompleto sin cifra,
   redirecciones, las cuatro fases, fuentes, evidencia pública, flujo a host
   externo y consecuencia legal con precepto/autoridad/multa.
2. Pruebas adversariales rechazan sospechas publicadas como hechos, empresa
   inferida por IP, receptor atribuido sin soporte, refs inexistentes,
   datos sensibles/raw, sanción sin base legal acreditada, cifra con cobertura
   esencial incompleta y marcas temporales inventadas.
3. La fuente y evidencia resolubles permanecen asociadas al mismo reportId y
   no se guardan bytes originales. API e historial usarán este parser exacto.
4. Persistencia y portal no empiezan hasta que el parser y el catálogo de copy
   pasen sus pruebas; después se documenta el comportamiento terminado en
   `doc/`.
5. Se rechazan scores publicados que difieran del recálculo de rúbrica,
   grupos de hechos incompletos, relaciones no acreditadas entre empresa
   verificada y flujo, resúmenes que oculten cualquier hecho acreditado, moneda
   distinta de ISO 4217 y nombres con controles Cc/Cf/bidi.
