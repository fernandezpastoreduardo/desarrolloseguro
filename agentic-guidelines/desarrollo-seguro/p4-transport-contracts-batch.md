# Lote P4 · contratos de perfiles y fallos de probes

## Objetivo

Separar de `transport-v1-executor.ts` los contratos que el protocolo IPC y el
diagnóstico necesitan sin depender del ejecutor completo. El lote mantiene las
versiones de perfil y las listas de fallos que se aceptan hoy.

## Alcance

1. Crear `scan-profile-contract.ts` con `ScanProfileVersion`, la lista inmutable
   de perfiles admitidos y su validador. El ejecutor y el parser del protocolo
   importarán el mismo contrato. La fachada del ejecutor mantendrá la
   reexportación de tipo que usan sus consumidores actuales.
2. Crear `transport-v1-probe-failure-contract.ts` con los tipos de operación y
   fallo, sus listas admitidas, la validación de fallos únicos y
   `NetworkObservationUnavailableError`. El ejecutor, el parser IPC y
   `runtime-diagnostics.ts` importarán el contrato directamente. El ejecutor
   conservará las reexportaciones que necesiten sus consumidores actuales.
3. Añadir pruebas directas de ambos contratos y mantener las suites existentes
   como integración del ejecutor, el parser, el diagnóstico y el transporte IPC.

## Límites e invariantes

- No cambiar el conjunto de perfiles admitidos:
  `transport-v1`, `domain-v1` a `domain-v5`.
- No consolidar ni cambiar las tablas de versiones de scanner/fixtures, versiones
  especiales de transparencia pública, cantidades de comprobaciones, budgets,
  forma de payload, mensajes/códigos de error, resultado, evidencias ni
  puntuaciones. El productor y el parser conservan las tablas que tienen hoy,
  aunque representen versiones distintas por compatibilidad histórica.
- Mantener `NetworkObservationUnavailableError.name`, `.message` y
  `probeFailures`; conservar el límite de cinco operaciones, listas no vacías,
  códigos admitidos y una sola entrada por operación.
- Sin dependencias nuevas ni cambios en adquisición, crawler, criterios o
  análisis legal.

## Criterios de aceptación

- Pruebas unitarias directas verifican perfiles admitidos/no admitidos, listas de
  fallos válidas, vacías, demasiado largas, duplicadas y con operación o código
  inválidos; también el contrato del error.
- Suites del ejecutor, parser del protocolo, diagnóstico y socket IPC cubren la
  integración completa con las mismas entradas y salidas que antes.
- Validar localmente primero suites focalizadas; luego Worker completo,
  `ci:verify quality`, PostgreSQL, audit, E2E, Lighthouse, coverage, Sonar,
  Trivy, LAB-01 y LAB-04 sobre el árbol final. Resolver los fallos localmente
  antes del push.
- Push y CI verde en PR; no merge ni deploy durante P4.
