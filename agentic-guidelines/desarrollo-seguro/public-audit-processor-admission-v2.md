# Admisión pura de Processor público V2

## Alcance

`createPublicAuditProcessorAdmissionV2` implementa únicamente la frontera local
de admisión de una claim V2. No inicia navegación, captura, red, lookup DNS ni
consulta persistencia. No resuelve redirecciones ni afirma que el destino
resuelva a una dirección pública. Tampoco conecta ni habilita el runtime.

## Contrato

Entrada: `{ claim, requestId, signal, deadlineAt, markCleanupRequired }`, con
la claim exacta `jobId`, `analysisId`, `hostname`, `profileVersion`, `targetUrl`
y `leaseToken` del contrato Worker V2.

El adapter valida claim de perfil `public-audit-v1`, IDs UUIDv4 correlacionados,
hostname canónico y `targetUrl` HTTPS canónica según `parseScanTargetUrl`, cuyo
hostname sea idéntico al de la claim. La URL inicial sigue siendo HTTPS por el
contrato Core actual; `authorizePrivacyTarget` acepta también HTTP en otros usos
existentes, pero no amplía este contrato. `requestId` debe ser UUIDv4. `signal` debe satisfacer la interfaz de
AbortSignal y estar activa. `deadlineAt` debe ser finito, positivo y posterior
al reloj monotónico inyectado; el reloj se inyecta para evitar I/O y hacer las
pruebas reproducibles.

Después de validar la URL canónica, llama una sola vez a
`authorizePrivacyTarget(targetUrl)`. Esa función existente aplica política de
scheme/port/host e IP literal. La admisión no hace DNS ni declara la política
DNS satisfecha. Si falla cualquier validación o autorización, lanza el código
estable `public_audit_processor_admission_v2_rejected`, sin devolver ni incluir
URL, host, IP, lease ni detalles del error.

Resultado: `{ requestedUrl404Context: { requestId, targetUrl,
openedTargetUrls: { reject: targetUrl, accept_withdraw: targetUrl } } }`.
`targetUrl` es el valor canónico exacto de la claim. Las dos ramas se enlazan a
esa misma URL inicial; aún no existe decisión ni prueba de redirects.

La admisión no llama `markCleanupRequired`: este adapter no abre recursos.
La señal y deadline solo se validan; se pasan intactos por el Processor a los
puertos posteriores. No se modifica la auditoría privada, persistencia,
políticas DNS, entrypoint o runtime.

## Aceptación TDD

- URL/hostname HTTPS canónicos y requestId válidos producen contexto con ambos
  destinos de rama idénticos al target original.
- Hostname cruzado, URL no canónica, target con credenciales, IP literal,
  host reservado, esquema HTTP/FTP inicial o puerto explícito no soportado se
  rechazan.
- UUID inválido, señal con shape inválido o cancelada, deadline no finito,
  vencido o igual al reloj se rechazan.
- `jobId`, `analysisId` y `leaseToken` deben ser strings primitivos; objetos
  `String` u otros valores coercibles no satisfacen el contrato UUID.
- El adapter llama solo a `authorizePrivacyTarget`; no efectúa red ni DNS.
- El error es allowlisted y no filtra valores de entrada.
