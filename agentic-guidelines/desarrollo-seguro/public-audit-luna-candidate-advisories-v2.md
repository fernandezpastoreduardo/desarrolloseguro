# Pistas de Luna no puntuables en ReportV2

## Alcance

Este contrato permite que el informe muestre interpretaciones candidatas de
Luna sin convertirlas en hallazgos acreditados ni puntuables. Resuelve la
frontera entre `PublicAuditLunaAdvisoryV2` y `PublicAuditPublishedReportV2`.
No modifica evidencia determinista, atribución de organizaciones, reglas de
dominio, causalidad, rúbrica, auditoría privada, certificación o informes
históricos. No añade dependencias.

El procesador solo puede publicar las candidaturas del advisory terminal
`candidate_report` validado de Luna V2. Un terminal que pide fuente/recheck,
una llamada fallida o un resultado cancelado no se transforma en candidaturas.
Cuando una herramienta produce un advisory terminal final válido, solo ese
terminal final aporta candidaturas. Si Luna no devuelve un terminal de informe,
el informe conserva la causa/etapa correspondiente sin inventar ni reutilizar
candidaturas del terminal de solicitud.

## Forma publicada

`PublicAuditPublishedReportV2` añade un array de claves cerradas
`modelAdvisories` bajo la versión explícita del informe, con estos campos por elemento:

```ts
{
  advisoryRef: string; // UUID generado por el processor, único por informe
  category: "tracking_after_rejection" | "consent_state_change" |
    "destination_identity" | "technical_behavior" | "other_candidate";
  summaryCode: "external_request_after_rejection" | "storage_after_rejection" |
    "consent_signal_inconsistent" | "destination_requires_review" |
    "technical_result_requires_review" | "evidence_needs_context";
  evidenceRefs: string[];
  sourceRefs: string[];
}
```

Los nuevos informes siempre escriben el array, aunque esté vacío. Para preservar
informes V2 históricos, los lectores aceptan que falte la propiedad y la
normalizan a `[]`; si la propiedad está presente pero malformada, el parser
falla cerrado. El parser verifica que las referencias existan en `evidence` y
`sources`, no haya duplicados, y los límites estructurales coincidan con el
máximo de 100 candidaturas de Luna. El informe no copia texto libre, certeza o
gravedad del modelo, ni añade referencias huérfanas. La traducción a texto
humano usa un catálogo estático versionado del producto; no usa contenido
arbitrario de la página ni del modelo.

## Evaluación

- Estas pistas aparecen en una sección visual separada de hallazgos
  acreditados, titulada como interpretación pendiente de verificación. La vista
  explica que no determina incumplimiento y no afecta a la nota.
- `modelAdvisories` nunca se convierte a `PublicAuditFindingV1`, `FactGroupV2`,
  consecuencias legales, data flows verificados, organizaciones receptoras ni
  entradas de rúbrica.
- Solo una regla determinista versionada puede acreditar un perjuicio. Las
  identidades de servicios/empresas/jurisdicción requieren fuentes y evidencia
  admitidas; Luna no las acredita por sí sola ni por una IP/hostname.
- La ausencia de candidaturas no afirma que no exista perjuicio. La cobertura,
  causas y límites del Run siguen visibles y controlan si el score puede
  calcularse.
- Los lectores desconocidos, malformados o con claves adicionales fallan
  cerrados. Solo se normaliza a `[]` la propiedad ausente en informes históricos
  V2; no hay fallback a V1 ni se omite silenciosamente un array inválido.

## Aceptación

1. Core valida referencias, unicidad, catálogo de categorías/códigos, máximo de
   100 y claves exactas; el parser de lectura, el parser de almacenamiento y
   el parser causal conservan y comparan `modelAdvisories`; verifican también
   la lectura histórica sin la propiedad.
2. El assembler solo proyecta candidaturas de un advisory final terminal
   `candidate_report`; no reutiliza la petición inicial si se solicitó una
   herramienta ni eleva candidatos a hallazgos.
3. Las pruebas confirman que cambiar o añadir candidaturas no modifica score,
   rúbrica, penalizaciones, grupos causales ni topes.
4. El catálogo de copia explica en lenguaje claro que se trata de pistas no
   puntuables. UI muestra fuentes/evidencia enlazadas sin publicar bytes ni
   contenido bruto sensible.
5. Se cubren candidatos duplicados, referencia inexistente, salida de Luna
   malformada, solicitud de herramienta, follow-up unavailable/cancelled,
   cero candidatos, cobertura incompleta y lectura de informes históricos.
