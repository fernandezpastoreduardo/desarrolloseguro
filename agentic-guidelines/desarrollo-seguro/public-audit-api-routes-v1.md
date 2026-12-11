# Rutas HTTP de auditoría pública v1

## Alcance de T13-A

Este contrato define las rutas dedicadas para auditorías públicas solicitadas
por una persona. Solo se aplica al perfil `public-audit-v1`. No modifica el
contrato ni las respuestas legacy, los informes históricos, las rutas de sello,
la certificación o su scheduler, ni las rutas y el comportamiento de la
auditoría privada de Grumphya.

La implementación añade un controller/service y adaptadores dedicados bajo el
módulo API de Desarrollo Seguro. No cambia `PublicScanController`,
`PublicScanService`, `PublicScanRateLimitGuard` ni los parsers legacy para hacer
que acepten el DTO nuevo. Reutiliza el parser `PublicAuditPublishedReportV1` y
el store dedicado T12-B; no escribe ni lee `ds_scan_jobs` ni las filas legacy.
La cola y estados persistidos son los definidos por
[`public-audit-queue-contract-v1.md`](public-audit-queue-contract-v1.md).

## Prefijo y reglas comunes

Prefijo exacto: `/api/desarrollo-seguro/v1/public-audit`.

- Todas las rutas son públicas y no crean sesión ni reciben credenciales.
  `authorized: true` es una declaración explícita de quien solicita la
  navegación; no autentica ni concede acceso a infraestructura interna.
- Toda respuesta lleva `Cache-Control: no-store`; el cliente usa
  `credentials: omit`. Las respuestas de informe, historial y estado solo
  contienen DTOs allowlisted. Ninguna ruta devuelve evidencia original,
  bytes, valores de cookies, payloads, headers secretos, direcciones IP,
  excepciones, URL con query/fragmento ni progreso arbitrario.
- El hostname del path se normaliza con la política común existente y debe
  resolver al mismo hostname canónico del `targetUrl` admitido. Se devuelve y
  almacena el hostname solicitado como identidad del análisis, aunque la
  navegación posterior termine en otro host. La normalización no atribuye
  propiedad, empresa, servicio ni jurisdicción.
- Ningún parámetro permite escoger perfil, controles, proxy, límites,
  herramientas, modelo, política o destino de red. El perfil es siempre
  `public-audit-v1`.
- Aplicar limitación a estas rutas dedicadas con los límites existentes por
  origen, dominio, informe y globales. Un adaptador para estas rutas puede
  traducir sus códigos estables, pero no cambia el guard ni sus respuestas en
  las rutas legacy. Una ventana agotada responde `429 rate_limited` con
  `Retry-After`; la falta de capacidad de seguimiento del limitador o una cola
  temporalmente llena responde `503 public_audit_capacity_reached`.

## Rutas

### `POST /domains/:hostname/analysis-requests`

Acepta únicamente el objeto cerrado
`{ "authorized": true, "targetUrl": "https://<hostname>/" }`.
Rechaza campos adicionales, autorización ausente/falsa, hostname mal formado,
URL inválida o URL cuyo hostname normalizado no coincide con el path. La ruta
normaliza la URL de acuerdo con la política de destino existente; no admite
credenciales ni parámetros del capturador. No hace fetch de validación desde
el proceso API.

Al pasar la validación, solicita admisión a la función de cola dedicada. Para
un trabajo nuevo o un duplicado activo devuelve `202 Accepted`, `no-store` y
`{ "hostname", "jobId", "state": "queued" | "running" }`. Un duplicado
activo conserva el mismo `jobId`. La API no devuelve `capacity_reached` como si
el trabajo estuviera admitido.

La admisión puede registrar un hostname nuevo como `on_demand` si no existe,
sujeto al límite público vigente de 1000 dominios. Para un hostname ya
registrado y no excluido, admite el análisis sin cambiar su `enrollment`,
`profile_version`, certificación o trabajos legacy. Un hostname con baja
vigente responde como no disponible sin revelar su estado interno. La purga de
30 días por inactividad solo corresponde a dominios `on_demand`; todos los
informes nuevos conservan la purga general máxima de 90 días.

### `GET /domains/:hostname/analyses/:jobId`

El `jobId` debe ser UUID canónico. El lector devuelve solo un trabajo del
hostname solicitado, con este esquema cerrado:

```json
{
  "hostname": "example.org",
  "jobId": "00000000-0000-4000-8000-000000000001",
  "profileVersion": "public-audit-v1",
  "state": "queued",
  "queuedAt": "2026-01-02T03:04:05.000Z",
  "startedAt": null,
  "checkedAt": "2026-01-02T03:04:05.000Z",
  "progress": null,
  "reportId": null,
  "errorCode": null
}
```

`progress` es `null` salvo durante `running`; entonces contiene solo
`{ "stage", "code" }` de los valores allowlisted por el contrato de ejecución.
`reportId` solo aparece para `complete` o `incomplete` después de que el informe
validado esté persistido. `errorCode` solo aparece para `failed` y es un código
cerrado; no contiene mensajes ni trazas.

`startedAt` es nulo antes del primer claim; después conserva el timestamp del
primer claim incluso si un lease vencido devuelve el job a `queued`.
`checkedAt` lo genera el API en el instante de lectura; no se deriva de
`finishedAt`.

Transiciones admitidas: `queued -> running`; `running -> queued` al recuperar
un intento reintentable, conservando el `startedAt` del primer claim; `running
-> complete | incomplete | failed` al terminar. Los estados terminales son
inmutables. Una etapa esencial incompleta
produce `incomplete`, sin cifra insuficientemente fundamentada. La API no
convierte `failed` en un informe sintético ni presenta un informe anterior
como si perteneciera a este job.

El API obtiene este DTO mediante un lector de job dedicado con filtro conjunto
por hostname y UUID. No lee la tabla ni `progress_json` directamente. El lector
solo proyecta los campos de arriba después de validar la etapa/código; no
devuelve el URL de destino, token de lease, intentos, metadatos de red ni la
fila completa.

### `GET /reports/:reportId`

`reportId` debe ser UUID canónico. Devuelve únicamente el resultado de
`parsePublicAuditPublishedReportV1` almacenado en T12-B, con `no-store`. El
hostname pedido y el destino final forman parte del mismo `reportId`; el parser
debe mantener esa relación. No se convierte desde `PublicReport`, no se
combina con filas legacy y no agrega campos derivados de certificación,
insignias ni auditoría privada. UUID inexistente o informe no visible responde
`404 public_audit_report_not_found` sin revelar cuál condición ocurrió. Un UUID
con formato incorrecto responde `400 invalid_public_audit_id`.

### `GET /domains/:hostname/history`

Devuelve una lista, posiblemente vacía, de hasta 12 informes
`public-audit-v1` ligados al hostname exacto, ordenados por `completedAt`
descendente. Cada elemento es un resumen allowlisted con `reportId`,
`hostname`, `profileVersion`, `status`, `completedAt` y `score` nullable.
No se resuelven alias a otro hostname y no se mezclan perfiles, informes
legacy, sellos o estados de certificación. Un dominio excluido no revela su
historial.

## Errores HTTP estables

Las respuestas de error contienen un código estable allowlisted y no exponen
excepciones de framework, SQL o proveedor:

| HTTP | Código | Condición |
| --- | --- | --- |
| `400` | `invalid_hostname` | Hostname del path no normalizable. |
| `400` | `invalid_public_audit_request` | Body no cerrado, autorización no afirmativa o campos inválidos. |
| `400` | `invalid_public_audit_id` | UUID de informe o job con formato no canónico. |
| `400` | `public_audit_target_hostname_mismatch` | `targetUrl` no pertenece al hostname normalizado del path. |
| `404` | `public_audit_job_not_found` | UUID de trabajo desconocido, hostname distinto o dominio excluido. |
| `404` | `public_audit_report_not_found` | UUID de informe desconocido o no visible. |
| `429` | `rate_limited` | Se agotó una ventana pública; incluye `Retry-After`. |
| `503` | `public_audit_capacity_reached` | Capacidad de admisión, cola o limitador no disponible. |
| `503` | `public_audit_storage_unavailable` | Store de cola o informe no disponible. |

La API registra diagnósticos internos allowlisted para fallos de storage, pero
no los copia a la respuesta. Errores inesperados de validación/parsing no se
convierten en resultados vacíos ni en un `failed` generado por el API.

## Criterios de aceptación T13-A

1. Pruebas de controller confirman los cuatro métodos/rutas dedicados, el
   prefijo exacto, `202` para admisión, los guards y `Cache-Control: no-store`.
   Las rutas legacy mantienen metadata, guard y schemas sin cambios.
2. Pruebas del service validan body cerrado, autorización, host/path/URL,
   deduplicación del job activo, estados y respuestas de capacidad/storage.
   Las lecturas de job comprueban que hostname y UUID coinciden.
   Pruebas PostgreSQL verifican registro acotado de hostname nuevo, rechazo de
   dominio excluido y admisión de un dominio existente sin mutar sus metadatos.
3. Pruebas de contrato API→persistencia verifican que el store nuevo se usa
   para informes/historial, hasta 12 resultados exact-host, y que solo
   `parsePublicAuditPublishedReportV1` valida el DTO del informe. Ningún acceso
   API consulta `ds_scan_jobs`, `ds_scan_runs` ni concede `SELECT` directo a
   `report_json`. El lector de estado filtra hostname+job UUID y proyecta solo
   campos de respuesta saneados, sin acceso directo a la tabla nueva.
4. Pruebas de integración HTTP ejercitan solicitud → estado queued/running →
   informe completo/incompleto persistido → lectura del informe → historial;
   también prueban reintento, fallo terminal, body adversarial, aislamiento por
   hostname, límites de tasa/capacidad y `no-store` en todas las rutas.
5. Se ejecutan las regresiones API legacy, persistencia PostgreSQL y las
   barreras de auditoría privada. Se comprueba expresamente que scheduler,
   certificación y sello continúan leyendo y escribiendo solo sus contratos
   legacy.
6. La UI legacy todavía no cambia en este incremento. La conexión del portal
   consume este contrato en el incremento posterior, con parser/cliente nuevos;
   no se amplían los validadores legacy para admitir el DTO nuevo.
