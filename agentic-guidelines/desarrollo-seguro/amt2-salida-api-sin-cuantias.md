# AMT2 · La API no sirve cuantías ni clasificación sancionadora

Continuación de AMT1 (`amt1-retirada-cuantias-sancionadoras.md`). AMT1 retiró los textos publicados de la web. Los
datos generados y almacenados siguen llevando cuantías y artículos sancionadores, y la API puede servirlos. Esta
especificación define el filtrado en la salida de la API.

Fuente jurídica: dictamen 37 §6 (prevalece según la norma 32; copia en `legal-dictamen-37-2026-12-24.md`). Sustituye
a la decisión previa de mantener `sanction` y `articles` completos en la salida.

## 1. Qué no debe servir la API

Ningún endpoint público (v1 y v2, informes, historial, exportaciones y JSON público) puede devolver:

- **Cuantías**: `sanction.maximum`, `sanction.maximumAmount`, `sanction.minimumAmount`, `sanction.percentageOfTurnover`,
  `sanction.alternatives[].amount|percentage`, y cualquier cifra en euros o porcentaje de facturación de escalas sancionadoras.
- **Artículos sancionadores**: LSSI 38.4.g, 39.1.c, 43.1; RGPD 83 y 84 (escala de multas). Artículos de deber
  (LSSI 22.2, RGPD 5, 13) sí se sirven.
- **Clasificación sancionadora**: `infringementClass` (leve), `classification` de la provisión (`infringement`,
  `administrative_offence`) y `sanction` completo.

No se sirve «infracción leve»; sí se sirve «Incumplimiento legal acreditado», el estado aprobado, y el organismo
competente (AMT1 y dictamen 37 §6).

## 2. Inventario de campos (dónde sale cada dato)

| Origen | Campo | Salida actual | Decisión |
|---|---|---|---|
| `core/src/legal-cookie-findings.ts` | `legalCookieFindings[].articles` (38.4.g, 39.1.c, 43.1 y 22.2) | v1 `reports/:id`, historial | Filtrar: queda solo 22.2 |
| idem | `legalCookieFindings[].infringementClass`, `.sanction` | idem | Eliminar |
| `core/src/provider-documentation-contradictions.ts:97,495`; `core/src/provider-legal-rules.ts:93,116` | `publicServiceComparison.providerDocumentation[].comparisons[].legalFinding.sanction` (20 M€, 4 %) | v1 | Eliminar `sanction`; quitar artículos RGPD 83/84 |
| `worker/src/provider-catalog-refresh.ts:192` | Extrae la cifra del art. 83(5) RGPD («multas administrativas de») del texto oficial. Alimenta el `sanction` anterior | Indirecta, vía lo anterior | Cubierto por el filtro de salida. El dato sigue almacenado (ver §5) |
| `core/src/public-audit-published-report-legal-v1.ts`, `public-audit-published-report-v2.ts` | `legalConsequences[].provisions[]` con `sanction` (`maximumAmount`), `classification`, `article` sancionador | v2 `reports/:id` | **NO implementado** (ver §4) |

## 3. Diseño (implementado en esta entrega, solo v1)

1. **Core, pura y testeable**, en `legal-cookie-findings.ts`:
   - `toPublicLegalCookieFindings(findings)` devuelve la forma pública: sin `sanction` ni `infringementClass`, con
     `articles` reducido a LSSI 22.2.
   - `parsePublicLegalCookieFindings(value)` valida la forma pública. Rechaza cualquier objeto que traiga `sanction`
     o `infringementClass`, o un artículo sancionador.
   - El validador de almacenamiento `parseLegalCookieFindings` no cambia: sigue exigiendo la forma completa de la BD.
2. **Core**, en `sanction-free-output-v1.ts`: `toPublicServiceComparisonWithoutSanctions(comparison)` quita de
   `legalFinding` los campos `sanction`, `classification` y `nationalClassification` (esta última es la clasificación
   nacional de la infracción), y los artículos RGPD 83 y 84 (también «83(5)(b)», por prefijo). Conserva el resto.
   - `parsePublicServiceComparison(value, { publicOutput: true })` y `parseProviderDocumentationContradiction(value,
     { publicOutput: true })` validan esa forma. Sin la opción, el validador de almacenamiento sigue exigiendo la
     forma completa. La opción no se usa al guardar.
3. **API** (`public-scan.service.ts`, `toPublicReport`): aplica (1) y (2) a `legalCookieFindings` y
   `publicServiceComparison` antes de devolver nada. Historial y `reports/:id` usan `toPublicReport`, así que quedan cubiertos.
4. **Web**: `public-scan-report-policy.ts` acepta la forma pública **o** la completa
   (`parseLegalCookieFindings(x) ?? parsePublicLegalCookieFindings(x)`). La comparativa se valida con
   `{ publicOutput: true }`. El modelo (`public-scan-wire-model-policy.ts`) hace `sanction` opcional y usa
   `PublicLegalCookieFinding`.
5. **Cobertura de respuestas**: el test de la API (`public-scan.service.spec.ts`, «does not serve sanction amounts…»)
   serializa `reports/:id`, el estado del dominio (`lastReport`) y el historial, y comprueba que ninguno contenga
   cuantías ni referencias sancionadoras.

## 4. v2 (`legalConsequences`): implementado en esta entrega

Cambio de contrato en dos pasos, en este orden:

1. **Parsers (core y web) aceptan la ausencia de `legalConsequences`** en V2. El tipo lo declara opcional. Los
   informes antiguos con `sanction` siguen siendo válidos y se devuelven intactos al parsearlos. El parser V1 se
   llama con `legalConsequencesOmitted` solo desde V2: sin esa opción, su comportamiento no cambia.
2. **La API v2 deja de servirlo**: `getReport` quita `legalConsequences` al servir (`toServedReportV2`). La BD no
   cambia, no hay migración ni recálculo. Si falta, las tarjetas no muestran preceptos ni conducta, pero «Normativa y procedimiento» (bloque común, sin
   cuantías, y vía de rectificación) se sigue pintando cuando hay hallazgos jurídicos acreditados (INFORME6).

   INFORME6 (2026-12-26) sustituye en este apartado la frase anterior «La web muestra el informe sin normativa ni
   procedimiento si falta». Lo demás de §4 sigue igual: la API no sirve `legalConsequences` y la sección no muestra
   cuantías ni clasificación sancionadora.

Pruebas: `core/src/public-audit-published-report-v2-legal-omitted.spec.ts` (ausencia aceptada, antiguo intacto),
`api/src/public-audit-read-v2/public-audit-v2-read.service.spec.ts` («AMT2: la API v2 no sirve…», con
`expectNoSanctionData` de `api/src/sanction-free-expectations.ts`), `web/.../blocks/legal-omitted-presenters.spec.ts`.

Alcance de «clasificación sancionadora» en la v2: se retira `legalConsequences` completo (provisiones,
`classification`, `sanction`, artículos). La `classification` de los hallazgos (`legal`, `privacy`) es la categoría
del hallazgo y se sigue sirviendo.

La generación de informes nuevos sigue igual (§5): los informes nuevos siguen guardando `legalConsequences` en BD.

## 5. Generación de informes nuevos (punto 2): no se cambia sin migración

Las migraciones `043_legal_cookie_findings.sql:17-27` y `061_legal_cookie_blocked_request_evidence.sql:18-28` fijan en
BD `infringementClass = 'minor'`, `sanction.maximum = '30000'`, `articles` de longitud 4 y el conjunto de artículos.
Un informe nuevo sin esos campos o con otra forma **falla la restricción**. Cambiarlo exige una migración nueva
(no se editan las existentes) y un cambio de versión de la regla `lssi-cookie-*`. **No se hace en AMT2.**

Además, `provider-catalog-refresh.ts:192` y `provider-legal-rules.ts` siguen generando la cifra del RGPD. Dejar de
extraerla es un cambio del catálogo de proveedores y necesita decisión del desarrollador. Mientras tanto, el filtro
de salida impide que se sirva.

## 6. Orden de despliegue

1. **Core y web** (`core/src/legal-cookie-findings.ts`, `sanction-free-output-v1.ts`, web). La web acepta ambas formas,
   así que funciona con la API antigua y con la nueva.
2. **API** (`public-scan.service.ts`). Desde aquí la v1 deja de servir cuantías y artículos sancionadores.
3. **v2 (§4)**: primero core y web (parsers que aceptan la ausencia), después la API v2 (filtro al servir).
   Puede ir en el mismo despliegue que el paso 2, siempre con core y web antes que la API.

Revertir la API no rompe la web (acepta la forma completa y la ausente). Revertir la web antes que la API sí rompe,
porque la forma pública no estaría aceptada. Por eso la web va primero.

**Rollback.** Revertir la API devuelve `legalConsequences` y `sanction` a la salida; no toca la BD ni los informes.
Revertir core o web solo después de revertir la API. No hay migración que deshacer.

## 7. Criterios de aceptación

- [ ] `toPublicLegalCookieFindings` no contiene `sanction`, `infringementClass`, ni 38.4.g / 39.1.c / 43.1; conserva 22.2.
- [ ] `parsePublicLegalCookieFindings` acepta la forma pública y rechaza la completa.
- [ ] `toPublicServiceComparisonWithoutSanctions` no contiene `legalFinding.sanction` ni RGPD 83/84.
- [ ] `PublicScanService.getReport` no sirve cuantías ni artículos sancionadores en `legalCookieFindings` ni en `publicServiceComparison`.
- [ ] La web acepta la forma pública y la completa.
- [ ] No se editan migraciones existentes ni se recalculan informes almacenados.
- [x] v2: los parsers aceptan la ausencia de `legalConsequences` y la API v2 no la sirve (§4).
- [x] Ninguna respuesta v2 de `reports/:id` ni del historial contiene cuantías, artículos sancionadores ni clasificación
  sancionadora (`expectNoSanctionData`).

## 8. Conflicto resuelto

La norma 19 de `AGENTS.md` pedía «multa prevista». El dictamen 37 §6 la elimina. Prevalece el dictamen (norma 32).
Decidido por el abogado, sustituye a la decisión previa. La norma 19 no se modifica en este cambio.
