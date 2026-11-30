# Lote P4: políticas de solicitud API y escape de SQL

## Objetivo

Separar tres helpers de validación/escape con pruebas directas y contratos
pequeños. La API y Persistencia conservan sus responsabilidades de orquestación
y ejecución. Este lote no cambia comportamiento funcional, SQL emitido ni
respuestas HTTP.

## Alcance e invariantes

1. **Core · evidencia de redirección `www`**: mover
   `validateHostnameRedirectEvidence` e `isExactWwwAliasPair` de
   `scan-ingestion-policy.ts` a un módulo enfocado. Conservar la allowlist del
   hostname auditado y su alias literal `www`, códigos HTTP admitidos y la
   canonicalización permanente limitada a 301/308. La fachada mantiene sus
   llamadas y salidas actuales.
2. **API · política de solicitud pública**: mover
   `normalizeTargetUrl`, `normalizeJobId`, `normalizeRequestHostname`,
   `isAuthorizedAnalysisRequest` e `isRecord` de `public-scan.service.ts` a
   `public-scan-request-policy.ts`. Conservar normalización y errores Nest
   (`invalid_hostname`, `invalid_scan_target_url`,
   `scan_target_hostname_mismatch`, `invalid_scan_job_id`); autorización solo
   con el body exacto de dos claves, `authorized === true` y `targetUrl`
   presente. No cambiar endpoints, DTO, cuerpos de respuesta ni admisión.
3. **Persistencia · escape de SQL de provisioning**: eliminar la duplicación de
   `quoteIdentifier` y `quoteLiteral` de `production-provision-database.ts` y
   `provision-database.ts`, y compartirlas desde un módulo pequeño. Mantener el
   escape de comillas dobles/simples y el patrón de nombres seguros
   `/^[a-z][a-z0-9_]{0,62}$/u`. No alterar plantillas SQL, orden, transacciones,
   permisos ni flujo de provisioning.

## Criterios de aceptación

- Cada módulo tiene pruebas propias para entradas válidas, inválidas y bordes
  de comillas/identificadores.
- Las suites API, Core y Persistencia conservan los recorridos integrados y
  todas sus respuestas y valores observables existentes.
- Sin cambios en evaluación legal, puntuaciones, informe público, dependencias
  o configuración de producción.
- Validar las suites modulares por separado; después ejecutar una sola vez los
  gates integrados del lote, E2E/LAB-01/LAB-04 y CI. Sin deploy en P4.
