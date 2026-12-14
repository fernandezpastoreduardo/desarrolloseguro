# Lote P4: diagnósticos de runtime y presentación de informe

## Objetivo

Separar tres responsabilidades deterministas que hoy comparten archivos grandes:
clasificación de errores seguros de runtime, copia/etiquetas de criterios y
formato de evidencias técnicas. La orquestación del runtime y la evaluación del
informe permanecen en sus módulos actuales.

## Alcance e invariantes

1. **Worker · diagnósticos del runtime Docker**: mover
   `classifyBrokerStartupStderr`, `classifyDockerCommandFailure`,
   `createLabPrivacyObservationDiagnostic` y
   `createLabDockerFailureDiagnostic` de
   `docker-runtime-coordinator-runner.ts` a `runtime-docker-diagnostics.ts`.
   Conservar literalmente códigos, prioridad/orden de clasificación, allowlists,
   redacción de URL, límite de 500 caracteres y campos seguros. El runner
   conserva cuándo ejecuta y registra cada diagnóstico.
2. **Web · copia y etiquetas de criterios**: mover
   `getCheckStatusLabel`, `getCriterionPriority`, `getCriterionOutcome`,
   `getCriterionDisplayLabel`, `getControlLabel`, `getCriterionControlIds`,
   `CRITERION_EXPLANATIONS` y `CRITERION_FAIL_MEANINGS` a
   `report-criterion-copy.ts`. Conservar todas las cadenas, fallbacks,
   decisiones por estado y prioridades fail→unknown→pass→resto.
3. **Web · etiquetas y formato de evidencia**: mover `EVIDENCE_LABELS`,
   `formatByteCount`, `getEvidenceLabel` y `formatEvidenceValue` a
   `report-evidence-format.ts`. Conservar formato `es-ES`, byte decimal/kB, CLS,
   unidades, máscaras y fallback de etiqueta/valor exactamente como está.
   `formatEvidenceValue` mantiene el fallback raw existente para strings no
   incluidos en su tabla; el resumen de rendimiento conserva aparte sus
   diagnósticos legibles.

## Criterios de aceptación

- Cada módulo tiene pruebas directas de ramas conocidas, desconocidas, límites y
  fallbacks; las suites de Worker y del portal conservan integración.
- No cambian el inventario de diagnósticos, textos visibles, criterios, estados,
  puntuaciones, reglas legales, contratos o errores observables.
- No se modifican CSS/SCSS, dependencias, rutas de ejecución ni persistencia.
- Ejecutar módulos en paralelo y, tras integrarlos, una sola vuelta de gates
  completos, E2E/LAB-01/LAB-04 y CI. Sin deploy durante P4.
