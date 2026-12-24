# Lote P4: proyecciones de observaciones de privacidad

## Objetivo

Separar tres responsabilidades deterministas que hoy están concentradas en
`worker/src/privacy-assessment-builder.ts`: coincidencia de señales, proyección
de evidencia pública/auditoría de cookies e inventario de servicios observados.
El builder seguirá evaluando los criterios y componiendo `PrivacyAssessment`.

## Alcance

1. Crear `privacy-observation-matching.ts` para los matchers y normalizadores
   compartidos: coincidencia de cookies y hosts, hosts corroborantes por fase,
   detección de terceros, validación/normalización de hostname y texto, y
   predicados de coincidencia confirmada/consentimiento.
2. Crear `privacy-evidence-projection.ts` para construir las proyecciones
   públicas `cookieNames`, `providers`, `domains` y `cookieAudit`, incluido el
   catálogo acotado de reglas que sustenta las cookies de cada fase.
3. Crear `privacy-observed-services.ts` para proyectar destinos observados a la
   lista pública de `{ providerId, domain }`, incluyendo destinos atribuibles y
   no atribuidos.

## Invariantes

- `assessPrivacyObservation` mantiene todos los evaluadores de criterios y la
  llamada a `assessPrivacy`; solo consume las proyecciones nuevas.
- Las funciones trasladadas conservan comportamiento, ordenamiento, límites,
  deduplicación, normalización, filtrado y shape de datos.
- No cambian criterios legales, reglas de catálogo, severidades, confianza,
  estados, puntuaciones, evidencia persistida, presentación, contratos de API ni
  consumo por `docker-runtime-coordinator-runner.ts`.
- Las funciones puras no realizan I/O, no reciben datos nuevos y no amplían el
  alcance de observación del navegador.
- El nombre del archivo o módulo no debe insinuar certificación ni conclusión
  legal: son proyecciones de evidencia observada.
- `isSafeHostname` acepta un hostname DNS de hasta 253 caracteres cuyas etiquetas
  son alfanuméricas o con guion interno, de 1 a 63 caracteres cada una (incluye
  punycode `xn--`, dígitos, mayúsculas y un punto inicial o final opcional). Rechaza
  etiquetas vacías (`a..b`), etiquetas que empiezan o acaban en guion, etiquetas de
  más de 63 caracteres y guion bajo.

## Criterios de aceptación

- Cada módulo tiene pruebas propias para entradas vacías, duplicados, límites,
  orden estable y entradas incompletas pertinentes a su contrato.
- Antes y después de la extracción, fixtures representativos generan igualdad
  profunda exacta para evidencia, auditoría por fases e inventario de servicios.
- Las suites existentes de evaluación, evidencia legal y runtime siguen pasando.
- `pnpm ci:verify quality`, `pnpm ci:verify postgres`, `pnpm ci:verify audit`,
  Playwright, LAB-04, Lighthouse de laboratorio, SonarQube y Trivy se validan
  localmente antes del push. Si un gate requiere una dependencia o permiso local,
  se resuelve en el laboratorio antes de considerar la comprobación satisfecha.
- Solo tras validación local integral se hace push y se monitoriza CI. No se hace
  deploy durante P4.

## Pruebas y recorrido integrado

- Unitarias existentes y nuevas en Worker: `privacy-assessment-builder.spec.ts`,
  `privacy-browser-observation.spec.ts`, `privacy-browser-observer.spec.ts`,
  `privacy-legal-cookie-findings.spec.ts` y pruebas directas de cada proyección.
- Runtime: `docker-runtime-coordinator-runner.spec.ts`, que consume el inventario
  de servicios.
- Integración final: `pnpm test:e2e`, `pnpm test:postgres` y
  `bash scripts/run-development-security-public-audit-lab-04.sh`; verificar que
  la observación, las tres proyecciones, la evaluación, persistencia y vista del
  informe llegan al estado terminal esperado.
