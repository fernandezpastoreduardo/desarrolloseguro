# Lote P4: diagnóstico de fallos y lectores de datos

## Objetivo

Extraer tres responsabilidades técnicas pequeñas de Worker y Persistencia para
que se puedan comprender y probar sin cargar los orquestadores. No se cambian
resultados de auditoría, diagnósticos públicos, consultas ni versiones del catálogo.

## Alcance e invariantes

1. **Diagnóstico de fallos del job**: separar de `worker/src/scan-job-processor.ts`
   la obtención y validación de códigos allowlisted y diagnósticos posteriores a
   la ejecución en `scan-job-failure-diagnostics.ts`. El processor conserva la
   orquestación, registro y transiciones. Los códigos, etapas, fallbacks y límites
   de datos quedan idénticos; nunca se propagan mensajes arbitrarios.
2. **Lectura de evidencia documental de proveedores**: extraer solo la lectura y
   proyección de facts, receipts y documentos oficiales desde
   `worker/src/provider-documentation-assessment.ts` a
   `provider-documentation-evidence-reader.ts`. La evaluación legal, comparación,
   estados, evidencia resultante y merge permanecen en el módulo original.
   Conservar exigencia de receipt `fetched` y hash, correspondencia provider y
   document ID, orden actual de conflictos, excerpt máximo de 500 caracteres,
   receipts por proveedor hasta 50, allowlists y límites de entradas.
3. **Snapshot del catálogo de proveedores**: extraer de
   `persistence/src/provider-catalog-store.ts` la canonicalización, hash,
   parseo y validación JSON a `provider-catalog-snapshot.ts`. El store conserva
   todas las consultas, transacciones y decisiones de refresco. La fachada
   reexporta tipos y `computeProviderCatalogVersion` ya públicos. Conservar
   exactamente SHA-256, orden de arrays, orden de claves con
   `localeCompare(..., 'en')`, checksum, límites, receipts y rechazo de
   `createdAt` inválidos. No unificar `toMadridLocalDate` con el scheduler.

## Criterios de aceptación

- Cada módulo nuevo tiene pruebas unitarias independientes para contrato,
  límites y errores relevantes; las suites originales siguen cubriendo el uso
  integrado.
- Los archivos afectados no cambian payloads, reglas legales, efectos SQL,
  persistencia, permisos, hash/versionado ni estados.
- Las pruebas de navegador identifican tráfico externo por el origen de portal
  configurado, no por el puerto local fijo; la suite debe poder ejecutarse en un
  puerto temporal sin detener vistas de otras ramas, manteniendo el rechazo de
  cualquier origen externo.
- Se ejecutan las suites modulares por separado mientras se implementa el lote;
  al terminar las tres extracciones se corre una vez el conjunto integrado y los
  gates E2E/LAB-01/LAB-04, Sonar y Trivy sobre el árbol final.
- Sin dependencias nuevas, cambios de estilos o despliegue durante P4.
