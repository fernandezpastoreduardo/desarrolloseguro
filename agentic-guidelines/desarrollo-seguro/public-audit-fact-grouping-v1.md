# Agrupación causal para la rúbrica pública v1

## Alcance

Define cómo preparar la entrada de `calculatePublicAuditRubricV1` para que dos
hallazgos de una misma conducta no resten dos penalizaciones base y para que la
repetición o distribución independiente pueda contarse como escala. La rúbrica
calcula sobre grupos; este contrato rige cómo se forma y acredita cada grupo.
No modifica la auditoría privada, certificación, sello ni escaneos programados.

## Regla de identidad causal

`factGroupRef` es un identificador opaco asignado por el host. No expresa por sí
mismo que dos hallazgos compartan causa. Cada grupo incluye un `causalRuleRef`
de un catálogo versionado y allowlisted de reglas de agrupación, los
`findingIds` relacionados y `evidenceRefs` de la misma ejecución. Luna puede
proponer una relación y referencias, pero no asigna la identidad final ni la
penalización. Un validador del host acepta el grupo solo cuando la regla
registrada puede verificar la relación causal a partir de la evidencia tipada.

Esta especificación define el contrato de identidad y el gate de validación,
no inventa reglas de dominio para todos los códigos posibles. Core valida
`causalRuleRef` y recibe un verificador obligatorio del catálogo activo; no
hay una regla genérica por defecto. Antes de que Worker C3 acredite o puntúe
hallazgos, una especificación de dominio separada debe enumerar cada regla
activa con sus códigos de hallazgo, tipos de evidencia permitidos, clave causal
normalizada, criterio de misma conducta/acto independiente y prueba de
atribución de receptores. Una referencia desconocida o una relación sin regla
verificada permanece `candidate` y no se incluye en una penalización. La
implementación de C3 debe cubrir al menos el perjuicio de disponibilidad de la
URL solicitada que responde 404 y la diferencia entre un receptor y veinte
organizaciones atribuidas por evidencia; el 404 no prueba por sí solo engaño o
infracción legal.
La afirmación, evidencia terminal y gravedad del 404 de la URL solicitada se
definen en [`public-audit-domain-rules-v1.md`](public-audit-domain-rules-v1.md);
no se extiende esa regla a enlaces del DOM ni rutas internas.

## Registro versionado de referencias

Core publica el registro allowlisted para que Worker y API validen contra la
misma versión de agrupación. Para `public-audit-fact-grouping-v1`, el registro
actual contiene únicamente `requested_url_unavailable_404_v1`, definido en
`public-audit-domain-rules-v1.md`. La lista y el registro se exponen como datos
inmutables; una versión no registrada falla cerrada. Añadir otra referencia
requiere primero su regla de dominio y pruebas de acreditación propias.

La allowlist compartida solo verifica que una referencia existe para esa
versión. No demuestra que un grupo concreto satisfaga la regla ni su relación
causal: Worker debe validar la evidencia tipada mediante el verificador de
dominio antes de marcar findings como acreditados. El API revalida el DTO
persistido contra la misma allowlist y rechaza reglas o versiones desconocidas;
no sustituye la verificación del productor ni vuelve a acreditar evidencia.

La regla de agrupación declara de forma determinista:

- qué clases de hallazgo, fase, tipos de evidencia y referencias causales
  pueden pertenecer al mismo grupo;
- qué valores observados identifican el mismo acto o consecuencia causal y
  cuáles prueban actos independientes;
- cuándo una relación es insuficiente y debe quedarse como hallazgo candidato;
- si admite escala y qué evidencia de receptor permite atribuir cada
  organización distinta.

No basta compartir hostname, dominio solicitado, IP, cookie, servicio,
organización, fase, texto, `findingCode` o evidencia genérica para acreditar
identidad causal. La regla debe enlazar el mismo acto o consecuencia concreta
mediante refs tipadas, o una relación causal explícita que el proyector
determinista haya emitido. No se agrupan por similitud semántica libre ni se
divide un mismo acto para inflar la penalización base.

## Decisión de penalización

- Cada hallazgo acreditado pertenece exactamente a un `factGroupRef`; los IDs
  y refs son únicos. Hallazgos duplicados del mismo acto que la regla de
  agrupación valide comparten grupo y reciben una única penalización base, la
  de la consecuencia acreditada de mayor gravedad.
- Consecuencias independientes solo usan grupos distintos cuando evidencia y
  reglas versionadas prueban actos independientes. Si no puede resolverse la
  relación causal con certeza suficiente, la interpretación queda candidata y
  no se convierte en penalización acreditada.
- En conducta de seguimiento/distribución, los receptores se cuentan como
  organizaciones distintas solo con atribución respaldada por evidencia.
  Varios hostnames, endpoints o cookies de una misma empresa cuentan una vez;
  veinte organizaciones verificadas pueden añadir escala dentro del límite
  versionado, sin multiplicar la base del mismo hecho.
- Un `verifiedOrganization` requiere al menos una ref de evidencia atribuida
  por una regla registrada. Luna no puede convertir un host o una IP en
  identidad empresarial o jurisdiccional.
- Una incertidumbre sobre un grupo no se resuelve creando grupos separados ni
  seleccionando el resultado que produzca la nota más baja. Se conserva como
  candidato con cobertura/causa; el resto de grupos acreditados puede seguir
  puntuándose conforme al gate de observación esencial.

Para el ejemplo de consentimiento, si una misma acción aceptada permite
tracking de un servicio externo, la regla acredita un grupo y aplica su
penalización base. Si la misma conducta distribuye datos a veinte empresas
distintas que se han atribuido con evidencia, ese grupo mantiene una sola base
y puede añadir el componente de escala de la rúbrica. La hipótesis de que un
destinatario vende datos no se acredita sin evidencia propia.

## Forma de entrada rubricada

El ReportV2 incluye los campos necesarios para reconstruir esta entrada sin
consultar texto Luna ni estado mutable:

```ts
type PublicAuditFactGroupV2 = {
  factGroupRef: string;
  causalRuleRef: string;
  findingIds: string[];
  evidenceRefs: string[];
  scaleBasis?: "tracking_or_data_distribution";
  verifiedOrganizations?: Array<{
    organizationRef: string;
    evidenceRefs: string[];
  }>;
};

// Core's existing arithmetic input: causalRuleRef was validated separately.
type PublicAuditFactGroupV1 = Omit<PublicAuditFactGroupV2, "causalRuleRef">;

type PublicAuditRubricInputV1 = {
  essentialObservationStatus: "complete" | "incomplete" | "failed";
  findings: PublicAuditFindingV1[];
  factGroups: PublicAuditFactGroupV1[];
  evidenceRefs: string[];
  sourceRefs: string[];
};
```

ReportV2 versiona sus grupos con
`causalGroupingVersion: "public-audit-fact-grouping-v1"`. El constructor
valida cada `causalRuleRef` y relación antes del cálculo. Luego proyecta cada
`PublicAuditFactGroupV2` a la entrada existente `PublicAuditFactGroupV1`,
omitiendo `causalRuleRef` porque no cambia la aritmética de
`calculatePublicAuditRubricV1`. Los parsers del informe reconstruyen esa
entrada allowlisted y verifican en forma canónica score, consecuencia, escala,
topes 50/39 y grupos. El parser rechaza grupos o reglas desconocidos, IDs
duplicados, hallazgos acreditados sin grupo, refs huérfanas, escala fuera de
su base o atribuciones sin evidencia.

La dependencia de Core tiene un puerto tipado `PublicAuditCausalGroupValidatorV1`:
recibe un grupo estructuralmente parseado, sus hallazgos y las evidencias del
Run; solo devuelve `verified` si una regla de dominio registrada acredita la
relación y las refs. La composición C3 debe proporcionar este validador antes
de ensamblar un ReportV2. Si no está disponible o devuelve `unresolved`, la
composición deja los hallazgos correspondientes como candidatos antes de
invocar la rúbrica. El parser nunca omite reglas desconocidas ni asume que una
coincidencia de refs, host o código basta para aprobarlas.

## Aceptación TDD

### Parser estructural V2 (incremento aislado de Core)

El parser estructural recibe explícitamente los `findingIds` y `evidenceRefs`
existentes en el informe y el catálogo de `causalRuleRef` activo. Rechaza
claves desconocidas, objetos no planos, cardinalidades fuera de límites,
referencias mal formadas o huérfanas, grupos repetidos, IDs de finding
repetidos entre grupos y grupos vacíos. Un finding acreditado debe aparecer en
exactamente un grupo. No determina si la regla registrada prueba la relación
causal: esa decisión pertenece al validador de dominio obligatorio del
constructor C3. El parser estructural por sí solo no autoriza a marcar findings
como acreditados ni a calcular/publicar una nota.

Los datos de escala son una pareja opcional: si aparecen, `scaleBasis` debe ser
`tracking_or_data_distribution` y debe haber al menos una organización
verificada y al menos un finding acreditado de privacidad en el grupo.
`organizationRef` es opaco, único dentro del grupo y no contiene identidad
inferida; cada organización necesita al menos una ref de evidencia
existente dentro de las refs del grupo. Los IDs de findings y de evidencia son
únicos en sus listas y limitados por cardinalidad.

1. Dos interpretaciones del mismo acto y evidencia causal comparten un grupo;
   la rúbrica cobra una sola base y usa la consecuencia más grave.
2. Un acto independiente con evidencia causal distinta solo forma otro grupo
   cuando una regla registrada lo acredita.
3. Evidencia ambigua o coincidencia solo por hostname/IP/cookie queda candidata
   y no crea una penalización duplicada.
4. Un servicio externo frente a veinte organizaciones atribuidas produce una
   base idéntica y escala distinta, acotada; varios endpoints de una empresa
   no se cuentan como organizaciones múltiples.
5. Se rechazan `causalRuleRef` inexistente, un finding acreditado en varios
   grupos, hallazgo acreditado sin grupo, evidencia no enlazada y organización
   sin refs de atribución.
6. La aritmética permanece determinista; Luna no elige pesos, severidad,
   certeza, evidencia ni nota final. C3 añade reglas de dominio concretas
   antes de marcar findings como acreditados; no existe un fallback genérico.
7. El catálogo compartido registra exactamente `requested_url_unavailable_404_v1`
   para `public-audit-fact-grouping-v1`, devuelve referencias inmutables y
   rechaza versiones desconocidas; registrar una ref no acredita por sí solo
   ningún grupo.
