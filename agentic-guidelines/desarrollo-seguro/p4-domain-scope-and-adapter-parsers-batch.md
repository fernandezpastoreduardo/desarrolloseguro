# Lote P4: scope de dominio y parsers de adaptadores

## Objetivo

Extraer tres validadores/parsers puros de las fachadas Core, API y Persistencia.
Cada módulo devuelve los mismos valores o errores; las fachadas conservan
orquestación, endpoints, consultas y transacciones.

## Alcance e invariantes

1. **Core · scope `domain-v5`**: mover `sanitizeDomainV5Scope`,
   `isSafeDomainV5TargetPath` y `hasAsciiControlCharacter` de
   `scan-ingestion-policy.ts` a `domain-v5-scope-policy.ts`. Conservar la
   aceptación de exactamente un string de hasta 2048 caracteres que comience
   con `/`, sin `//`, fragmento `#`, backslash ni controles ASCII; conservar el
   scope validado y el error `scan_scope_not_allowlisted`. No cambiar DTO,
   protocolo ni evidencia.
2. **API · parser de solicitudes del sello**: mover `readIssueBody`,
   `readVerifyBody`, `readRevokeBody` y `readBearerToken` de
   `report-badge.controller.ts` a `report-badge-request-policy.ts`. Conservar
   errores (`invalid_report_badge_request`,
   `invalid_report_badge_verification`, `invalid_report_badge_revocation`),
   filtrado a los campos aceptados y regla del prefijo exacto `Bearer ` con
   sufijo literal, incluso vacío. No cambiar endpoints, servicio, token ni
   allowlist.
3. **Persistencia · resultado de admisión**: mover `parseScanAdmission` de
   `scan-admission-store.ts` a `scan-admission-result-parser.ts`. Conservar
   `cached + entity_id`→`reportId`; `queued/running + entity_id`→`jobId`;
   `rate_limited/capacity_reached/unavailable`→solo `kind`; fila ausente lanza
   `scan_admission_result_missing`; combinaciones restantes lanzan
   `invalid_scan_admission_result`. No cambiar SQL, argumentos, transacciones ni
   `requestOnDemandTargetScan`.

## Criterios de aceptación

- Cada módulo tiene tests directos para todas las ramas, campos inválidos y
  límites; las suites de Core, API y Persistencia verifican la integración.
- No cambian errores, contratos HTTP, SQL emitido, decisiones de admisión,
  evidencia legal, informe, estado de jobs o puntuaciones.
- Sin dependencias nuevas, cambios de despliegue o alteraciones de datos.
- Ejecutar suites modulares por separado y una sola vuelta de gates integrados,
  E2E/LAB-01/LAB-04 y CI. Sin deploy durante P4.
