# Lote P4: transformaciones independientes de diagnóstico de rendimiento

## Objetivo

Separar tres transformaciones puras de rendimiento en sus capas actuales para
probarlas y mantenerlas de forma independiente. Aunque las tres hablan de
rendimiento, no comparten contrato: Core proyecta evidencia segura, Worker
determina la completitud de la observación de privacidad y Web presenta métricas
recibidas. No se combinan sus reglas.

## Alcance e invariantes

1. **Core · diagnósticos seguros de rendimiento**: mover
   `PERFORMANCE_DIAGNOSTIC_FIELDS`, sus etiquetas y
   `getPerformanceDiagnosticSummaries` de
   `core/src/scan-ingestion-policy.ts` a `scan-performance-diagnostics.ts`.
   Conservar orden móvil→escritorio, máscara de métricas, textos/fallbacks y
   filtrado de mensajes crudos. No tocar `deriveSafeStatus`, criterios, payload
   ni puntuación.
2. **Worker · completitud de observación de privacidad**: mover
   `resolvePrivacyObservationStatus` de
   `worker/src/privacy-browser-observer.ts` a
   `privacy-observation-status.ts`. Conservar la condición completa: recuento
   seguro no negativo, los tres flujos evaluados/no-aplica, sin agotamiento de
   presupuesto/desbordamiento y con flags opcionales no falsos; parcial si hay
   solicitudes; desconocido si no las hay. No cambiar navegación, captura,
   errores ni inventarios.
3. **Web · resumen de puntuación de rendimiento**: mover
   `getPerformanceScore`, `getPerformanceProfileScore`,
   `getPerformanceProfileEvidenceSummary` y `getPerformanceScoreLabel` de
   `web/src/public-scan-portal/public-scan-portal.tsx` a
   `performance-report-summary.ts`. Conservar la exigencia de métricas completas
   en ambos perfiles para la nota global, la misma media redondeada, el orden,
   etiquetas, formato, diagnósticos y presentación de datos parciales por perfil.
   No alterar DTO ni marcado del informe.

## Criterios de aceptación

- Cada módulo tiene pruebas propias para todos los códigos/estados, máscaras,
  orden, campos ausentes y métricas parciales/completas pertinentes.
- Las suites Core, Worker y Web confirman integración; no cambia el informe
  visible, estados, criterios, payloads, reglas legales ni puntuaciones.
- Los tres módulos pueden desarrollarse en paralelo en archivos separados; al
  integrarlos se ejecutan juntos los gates y una sola vuelta E2E/LAB-01/LAB-04,
  Sonar y Trivy sobre imágenes del árbol final.
- Sin dependencias nuevas ni deploy durante P4.
