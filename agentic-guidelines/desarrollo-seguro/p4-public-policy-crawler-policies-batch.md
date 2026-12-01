# P4 · políticas puras del crawler de documentos públicos

## Objetivo

Reducir la concentración de responsabilidades en
`worker/src/public-policy-crawler.ts` extrayendo sus decisiones de respuesta,
presupuesto y resultado final a módulos puros comprobables por separado. El
crawler seguirá siendo responsable de recorrer enlaces, solicitar documentos,
acumular evidencia y coordinar las políticas.

## Alcance

1. `public-policy-response-policy.ts`: validar la forma y los límites del
   `PublicPolicyDocumentResponse`, y clasificar respuestas para los dos
   consumidores actuales: recorrido de políticas del sitio y recibos de
   documentos explícitos de proveedores.
2. `public-policy-crawl-budget.ts`: normalizar/clamp de presupuestos recibidos y
   decisiones puras de admisión por tiempo, páginas, solicitudes y bytes.
3. `public-policy-outcome-policy.ts`: resolver el estado y `reasonCode` global
   a partir de los contadores y señales ya acumulados.

`collectPublicPolicyEvidence` mantiene la secuencia de crawling, mutación de
contadores y construcción de evidencia. No se extrae su transporte de red, el
clasificador, el extractor de enlaces ni el ensamblador de evidencia existente.

## Contratos que deben preservarse

- Respuesta válida: solo las siete claves actualmente permitidas; códigos de
  estado entre 100 y 599; content type hasta 128 caracteres; HTML string; los
  contadores dentro de los máximos actuales; `failureCode` en la lista cerrada.
- Las respuestas de `audited_site_policy` y los recibos de `provider_document`
  mantienen sus diferencias actuales. En particular, los estados de páginas
  explícitas no incrementan `accessDeniedPages` ni `unavailablePages` ni alteran
  el resultado global.
- El presupuesto ausente adopta los límites actuales. Valores inválidos siguen
  produciendo `public_policy_budget_invalid`; valores válidos se limitan a los
  máximos actuales y las páginas conservan el máximo fijo.
- Preservar el conteo de `fetchAttempts` compartido entre ambas fases, la
  precondición `>=` antes de fetch, el exceso `>` después de sumar respuesta, el
  timeout por tiempo transcurrido y la condición de agotamiento cuando el número
  de enlaces y páginas inspeccionadas alcanza el máximo.
- La precedencia top-level permanece: `access_denied` →
  `policy_page_unavailable` → `budget_exhausted` → `auditor_error` (incluido
  aborto del llamador) → `disclosure_found` si hay proveedores y todos tienen
  propósito → `disclosure_missing`.
- No cambian versión, payload, hashes, clasificación legal, límites de red,
  estados, puntuaciones ni reglas de atribución.

## Criterios de aceptación

- Cada módulo tiene pruebas directas de fronteras y combinaciones relevantes:
  claves/códigos/contadores inválidos; request/byte/page/time budgets justo en
  `>=` y `>`; presupuesto cero y limitado; abortos; precedencia con señales
  simultáneas; resultados completos e incompletos.
- Las pruebas existentes de crawler, fetcher, clasificador, ensamblador,
  transporte observado y documento explícito siguen pasando con salidas
  equivalentes.
- Tras las extracciones pasan suite Worker, suites de calidad, PostgreSQL,
  Playwright, LAB-04, Lighthouse móvil/escritorio, Sonar y Trivy. Los gates se
  pueden ejecutar en paralelo cuando no compartan recursos; LAB-04 se ejecuta en
  aislamiento.
- CI debe quedar verde antes de avanzar al siguiente corte. No se despliega
  durante P4.

## Riesgos explícitos

Las reglas de presupuesto y validación se parecen entre ambas rutas de fetch,
pero las consecuencias de respuestas denegadas, no disponibles y errores de
transporte son distintas. No se deben unificar decisiones solo para reutilizar
código. Las salidas se comparan contra la implementación previa y los tests de
integración recorren tanto una página de política como un documento explícito.
