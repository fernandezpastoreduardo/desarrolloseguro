# Barrera de regresión de la auditoría privada durante la transición pública

## Alcance protegido

Esta especificación corresponde a T02 del plan de transición. Se fija antes de
retirar o cambiar código público compartido. La auditoría privada completa
permanece igual en sus contratos, rutas, autenticación, datos, dependencias,
diagnósticos y pruebas. Su alcance sigue limitado a `grumphya.com` en
`production`, bajo `agentic-guidelines/desarrollo-seguro/internal-audit-contract.md`.

La barrera cubre dos conexiones diferentes que no deben confundirse:

1. **Ejecución privada completa:** `internal-audit-entrypoint.ts` ejecuta D-08
   mediante `internal-audit-runtime.ts`, lector autenticado y rutas externas
   allowlisted, valida JWT EdDSA/respuestas firmadas y devuelve solo su resumen
   privado. Se conserva el aislamiento del servicio one-shot
   `development-security-internal-audit`, sus scopes, claves, ACL de egress y
   límites descritos en el contrato D-01.
2. **Resumen interno usado por informe público:** en el worker periódico, el
   canal de socket Unix del `processor-auditor` ofrece
   `read_processor_transparency` (protocolo v1) y
   `read_internal_audit_public_summary` (protocolo v2). La segunda operación
   llama al runner privado y entrega al worker exclusivamente la proyección
   allowlisted de 14 IDs/estados, nunca la evidencia original ni el score
   privado.

El segundo flujo tiene consumidores compartidos en
`ProcessorAuditorScanExecutor`, `ScanJobProcessor`, `PostgresScanReportWriter`,
`PostgresScanStore`, los lectores de informe, la API y el presentador
`InternalAuditSummary`. Se conserva solo para el hostname autorizado y no se
recalcula ni mezcla con la nota ética pública. El informe histórico conserva
sus campos y su interpretación versionados.

## Reglas de seguridad e invariantes

- Mantener host, ambiente, rutas, scopes, algoritmo, claims, límites y TTL
  descritos en el contrato D-01; no emitir `audit:ethics` ni ampliar
  `AUDIT_ALLOWED_NETWORKS`.
- No enviar cookies ni credenciales de usuario. No añadir destinos externos,
  métodos, rutas, scopes o datos a la auditoría privada.
- El socket valida propietarios/permisos, framing, correlación, tamaño,
  timeout y cancelación. Las operaciones y versiones de protocolo siguen
  allowlisted.
- La respuesta privada completa no cruza el socket del worker. Ese socket
  admite únicamente el resumen categórico versionado o un diagnóstico
  allowlisted de ejecución/transport.
- El worker solo solicita el resumen privado para `grumphya.com`; otros
  hostnames no pueden leer, persistir ni recibir campos de auditoría privada.
- Un fallo privado mantiene estado y diagnóstico explícitos, no fabrica
  cobertura ni reutiliza un resultado anterior. La proyección incompleta queda
  en revisión y no altera certificación, sello ni `externalScore`.
- `ds_complete_scan_with_internal_audit_public` mantiene su validación de
  catorce IDs únicos, estados permitidos, tamaño acotado y asociación exclusiva
  con `grumphya.com`. Los informes y migraciones históricos se conservan.
- Retención de evidencia privada (30 días) y retención de informes públicos
  continúan siendo políticas independientes.
- El perfil de la auditoría one-shot permanece desactivado por defecto y no
  recibe base de datos. No activar ni ejecutar una auditoría de producción como
  parte de esta barrera.

## Pruebas y recorrido de aceptación

Ejecutar pruebas aisladas de Core, Worker, API, Persistencia y Web que cubren
estos contratos, más las integraciones PostgreSQL con un cluster local
dedicado. El recorrido integrado aceptado es:

1. Un fixture de siete recursos permite al runtime privado construir evidencia
   sintética firmada y producir el informe privado completo con catorce
   criterios.
2. El servidor `processor-auditor` valida la solicitud de socket y responde
   con exactamente el resumen público categórico de catorce criterios.
3. El cliente valida operación, protocolo, ID de solicitud, tamaño y esquema;
   ante errores conserva causa de transporte/protocolo sin exponer datos.
4. `ProcessorAuditorScanExecutor` adjunta resumen/diagnóstico solo para
   `grumphya.com`, conservando la ejecución pública normal y la transparencia
   de procesadores.
5. El writer/función PostgreSQL valida y persiste el resumen junto al informe
   inmutable. El lector devuelve los mismos 14 estados para Grumphya y no lo
   devuelve para otro hostname.
6. API, historial y portal presentan como mucho día y resultado global (desde el 2026-12-26,
   [`public-audit-v2-private-review.md`](public-audit-v2-private-review.md)), sin
   filtrar criterios, diagnóstico, score, evidencia, razón privada, JWT, firma, URL ni contenido bruto.
7. El recorrido de informes antiguos, programación de certificación, sello y
   retención conserva sus resultados y reglas.

Las pruebas existentes candidatas a ejecutar y reconciliar son:

- Core: `internal-audit-contract`, `internal-audit-auth`,
  `internal-audit-access`, `internal-audit-evidence-envelope`,
  `internal-audit-signal-envelope`, `internal-audit-reader`,
  `internal-audit-runner`, `internal-audit-projection`,
  `internal-audit-report`, `internal-audit-score`,
  `internal-audit-public-summary` y `internal-audit-diagnostic`.
- Worker: `internal-audit-runtime`, `internal-audit-entrypoint`,
  `processor-auditor-transport`, `processor-auditor-client`,
  `processor-auditor-socket`, `processor-auditor-internal-audit-result`,
  `processor-auditor-scan-executor`, `worker-composition`, y
  `internal-audit-postgres.integration.postgres.spec.ts`.
- Persistencia: `scan-report-writer`, parser/fachada/readers y
  `scan-store.postgres.spec.ts`, incluidos el resumen, dominio, historial,
  certificación, sello y schedulers.
- API: `public-scan.service`, `public-scan.controller` e integración de API.
- Web: `internal-audit-summary`, `public-scan-report-policy` y composición del
  portal.
- Infraestructura: política del Compose de producción, perfil privado y reglas
  de identidad/egress; tests de migraciones y de preflight de auditoría.

## Criterios de aceptación de T02

- Los contratos privados y el mapa de sus dependencias quedan revisados antes
  de tocar componentes compartidos.
- Las pruebas unitarias y de contrato pasan en cada paquete afectado.
- El recorrido con socket real y PostgreSQL aislado produce exactamente los
  datos privados y la proyección pública definidos, incluyendo fallo, cancelación
  y hostname no autorizado.
- La lectura del informe por API/portal y la regresión de históricos,
  certificación y sello quedan cubiertas con evidencia local.
- No se ha modificado la auditoría privada, sus dependencias, contratos,
  autenticación, rutas o datos para adaptar el motor público.
- Los diagnósticos de la corrida identifican por separado fallo de entrada,
  runtime privado, socket, integración, persistencia y presentación.

## Estado

T02 queda aceptada en la punta `3e8676585f1dd71541067decbc9cef51e11c5ae6`.
Se restauraron únicamente las versiones ya fijadas en `pnpm-lock.yaml` y se
ejecutaron estas regresiones localmente:

- Core: 44 archivos, 652 pruebas aprobadas.
- Worker: 106 archivos, 983 pruebas aprobadas y 2 omitidas por sus condiciones
  de suite; los 17 contratos del laboratorio público también aprobaron.
- Persistencia: 27 archivos, 303 pruebas aprobadas y 211 casos PostgreSQL
  omitidos durante la ejecución unitaria; luego 4 archivos PostgreSQL, 216
  pruebas aprobadas en un contenedor dedicado efímero PostgreSQL 19/pgvector
  0.8.7.
- Worker PostgreSQL: 2 archivos, 2 pruebas aprobadas en el mismo clúster
  dedicado, incluyendo la integración de auditoría privada.
- API: 14 archivos, 199 pruebas aprobadas, incluidas 4 integraciones HTTP
  locales.
- Web: 38 archivos, 262 pruebas aprobadas; pasaron las políticas de páginas
  estáticas y emisor del sello.
- Playwright: recorrido del portal con Chromium, 7 de 7 pruebas aprobadas.
- Registro de migraciones: 85 migraciones reconocidas por el registro.
- SonarQube Community local está disponible (`UP`, versión
  `26.10.0.133078`). Lighthouse de la página actual: escritorio y móvil con
  100 en rendimiento, accesibilidad y buenas prácticas; SEO informativo 60.

La primera ejecución de Worker y API dentro del sandbox no pudo abrir sockets
locales (`EPERM`); las suites completas se repitieron fuera del sandbox y
pasaron. Las verificaciones no se conectaron a producción ni ejecutaron una
auditoría real. Los recorridos de API y portal usan fixtures; el canal Worker y
persistencia sí se recorrió en el clúster PostgreSQL aislado. Esta barrera fija
el punto de regresión; cada cambio futuro en componentes compartidos debe
repetir las pruebas afectadas y el flujo integrado correspondiente.
