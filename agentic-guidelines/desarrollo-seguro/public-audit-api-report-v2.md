# Lectura pública de informes V1 históricos y V2

## Objetivo y límites

El endpoint público existente sirve tanto los informes históricos V1 como los
nuevos informes V2 de `public-audit-v1`. La versión del perfil de auditoría
(`profileVersion`) y la versión del contrato del informe (`policyVersion`) son
dimensiones distintas: el perfil público sigue siendo `public-audit-v1`; el
discriminador de lectura es `policyVersion` (`public-audit-published-report-v1`
o `public-audit-published-report-v2`). No se crea una ruta paralela ni se
acepta el informe V1 como fallback de nuevas publicaciones.

Este incremento modifica solo la lectura pública del informe y del historial.
No cambia la admisión de análisis, autenticación, guards/rate limits, API
privada, scheduler, sellos, certificados, ni las respuestas públicas V1 que ya
se hayan guardado. La ruta existente se mantiene:

- `GET /public-audit/reports/:reportId`
- `GET /public-audit/domains/:hostname/history`

Ambas continúan con `Cache-Control: no-store` y `PublicScanRateLimitGuard`.
Las lecturas conservan la política de retención vigente: por dominio se
devuelven como máximo 12 informes exact-host; no se reescriben ni purgan filas
por el cambio de formato.

## Dispatch de informe individual

El cliente Web limita el cuerpo HTTP decodificado antes de parsearlo: máximo
16 MiB para `GET /public-audit/reports/:reportId` y 64 KiB para el historial
(hasta 12 summaries). El límite se aplica a los bytes recibidos del stream,
con `Content-Length` presente, ausente o incorrecto; no se confía en esa
cabecera como control único. Al superar el límite, cancela la lectura y falla
la respuesta completa con el error estable de respuesta inválida. El máximo
es inclusivo: un cuerpo de exactamente el límite se puede procesar.

La respuesta se decodifica como UTF-8 estricto y luego se parsea como JSON.
UTF-8 inválido, JSON inválido o un stream ilegible falla de manera cerrada sin
mostrar el cuerpo. Los errores HTTP siguen conservando su status y no necesitan
parsear el cuerpo de error. Los límites no cambian rutas ni contratos del API.

`PublicAuditReportReader` recupera la fila pública por UUID. V1 permanece
validado con `parsePublicAuditPublishedReportV1` y sus bytes/forma de respuesta
no cambian. Para V2, Persistence valida la fila y el agregado privado completo
`{run, captureFacts, report}` conforme a
`public-audit-run-report-v2.md`, y entrega a la capa de servicio un resultado
interno tipado/discriminado que permita volver a validar la estructura pública
V2 sin repetir la regla causal que solo se puede evaluar al publicar. El
servicio selecciona estrictamente por `policyVersion`; una versión desconocida
o una combinación con discriminador/perfil equivocados falla cerrada y se
traduce al error estable existente `public_audit_storage_unavailable`.

La allowlist causal procede de un port confiable y versionado que la API pasa a
Persistence; nunca se calcula a partir de `factGroups` del informe. Mientras el
catálogo real de reglas del productor no esté conectado, el provider local
reconoce `public-audit-fact-grouping-v1` con allowlist vacía: esto mantiene
legibles los históricos V1 y permite V2 sin grupos, pero rechaza todo grupo V2
sin registro. Cualquier versión desconocida o ausencia del provider debe fallar
cerrada. El catálogo de reglas y sus identificadores fijos se conectarán cuando
la implementación C3 defina el conjunto versionado; no se inventan refs en la
API.

La respuesta HTTP de V2 contiene únicamente `report`, validado como
`PublicAuditPublishedReportV2`. No expone `run`, `captureFacts`, artefactos de
captura, datos de admisión, contexto de validadores, ni campos internos de la
fila. Los DTOs de respuesta V1 conservan su forma actual. Un sidecar V2 ausente,
incompleto, excesivo o incoherente no se sustituye por defaults ni se intenta
parsear como V1.

Errores externos conservan el contrato existente: UUID mal formado produce
`invalid_public_audit_id`; fila inexistente produce `public_audit_report_not_found`;
fallo de almacenamiento, versión no soportada o fila inválida produce
`public_audit_storage_unavailable`. Nunca se devuelve contenido parcial ante
un error de parseo.

## Dispatch de historial

El store consulta por hostname exacto y límite máximo 12 con orden descendente
por `completed_at`. Cada fila se valida según su discriminador: V1 mediante el
parser V1; V2 mediante el agregado y su validación estructural V2. La API
proyecta cada resultado a la forma summary existente, sin incluir informe,
RunV2 ni FactsV2:

```ts
type PublicAuditHistoryEntry = {
  reportId: string;
  hostname: string;
  profileVersion: "public-audit-v1";
  status: "complete" | "incomplete" | "failed";
  completedAt: string;
  score: number | null;
};
```

El orden, hostname exacto, límite 12 y campos son iguales para historial V1 o
mixto V1/V2. `score` procede de `report.score.value`; los errores de identidad,
perfil, estado, timestamp, puntuación, sidecar o versión invalidan la lectura
completa mediante `public_audit_storage_unavailable`, sin omitir silenciosamente
una fila defectuosa.

## Retención y separación

La ruta V2 es solo para análisis públicos bajo la API dedicada existente. La
API privada y sus rutas, contratos, credenciales, datos, dependencias y pruebas
no participan en el dispatch. La API nunca accede a originales de red ni
concede ese acceso a Luna. Los sidecars privados de validación solo se retienen
con la fila de informe y siguen las mismas purgas/inactividad y límites que
Reports V2; su presencia no crea un endpoint de evidencia ni una política de
retención nueva.

## Criterios de aceptación

1. Las pruebas de servicio cubren lectura V1 histórica y lectura V2 por
discriminador, rechazo de versión desconocida, sidecar/contexto inválido y
correlaciones de ID/host/perfil/estado/score/timestamp.
2. Pruebas HTTP de contrato comprueban las rutas existentes, status/error codes,
`Cache-Control: no-store`, guard/rate limit y que V2 retorna solo el DTO report
sin `run`, `captureFacts` ni metadatos de fila. Un caso V2 de lectura individual
debe recorrer el `PostgresPublicAuditReportReaderAdapter` real con un store de
lectura falso y comprobar que el store recibe el `reportId` y las referencias
causales versionadas, mientras HTTP devuelve exactamente el ReportV2 público
sin sidecars y con `no-store`.
3. Las pruebas de historial mezclan V1 y V2, mantienen orden de fecha, hostname
exacto, máximo 12 y la forma summary; una fila corrupta falla la respuesta
completa de manera estable.
   Al menos un caso de integración HTTP sin base de datos debe recorrer el
   `PostgresPublicAuditReportReaderAdapter` real, un store de lectura falso que
   devuelve el agregado V2 interno, el servicio y el controller. Debe solicitar
   un hostname con mayúsculas/punto final y comprobar que el store recibe el
   hostname normalizado, límite 12 y referencias causales versionadas; la
   respuesta HTTP debe conservar `no-store` y ser exactamente el summary
   público, sin RunV2, FactsV2 ni sidecars.
4. Pruebas de PostgreSQL cubren lectura individual e historial de V1 intactos
y V2, incluyendo sidecar ausente/corrupto, opt-out y purga en la retención
actual.
5. Regresiones verifican que admisión, análisis en curso, API privada,
certificación, scheduler, sellos, certificados y formato de filas V1 no cambian.
6. Pruebas del cliente cubren longitudes conocidas/desconocidas, cuerpo exacto
al máximo y máximo más un byte, cancelación al exceder, UTF-8/JSON inválidos,
y preservación del status HTTP; las lecturas de informe e historial usan sus
límites respectivos.

## Documentación humana

Después de implementar y verificar el incremento, documentar en `doc/` que el
endpoint único conserva informes V1 históricos y sirve ReportV2 para informes
nuevos, junto con la forma de historial y los errores observables. No describir
el agregado interno ni exponer los sidecars como API.
