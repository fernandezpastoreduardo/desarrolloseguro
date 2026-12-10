# Señal interna de disponibilidad de captura pública v1

## Alcance

Este incremento define la correlación y el mensaje interno que permite al
worker esperar a que el coordinador registre un rendezvous público antes de
iniciar el socket bridge. No crea ni configura el listener bridge, no conecta
worker-composition o el entrypoint de producción, no inicia Chromium y no
agrega evidencia. La conexión del rendezvous al socket persistente se define
en `public-audit-capture-bridge-production-rendezvous-v1.md` como tarea
posterior.

El framing NDJSON, las cuotas de 4 KiB por request y 256 KiB por respuesta y
las rutas históricas permanecen sin cambios.

## Request y correlación

El request genérico admite un campo opcional:

```ts
publicAuditAnalysisId?: string; // UUID canónico de ClaimedScanJob.id
```

Solo una composición explícitamente pública puede proporcionarlo. Requests
anteriores que no incluyan el campo conservan el comportamiento exacto. Una
composición privada no lo añade. El coordinador valida UUID, hostname
canónico y tamaño antes de registrar el rendezvous; nunca copia este campo a
la respuesta de scan ni a payloads del runtime.

## Señal

Para un request con `publicAuditAnalysisId`, el coordinador registra primero
una solicitud activa mediante una dependencia inyectada y después escribe
una sola línea NDJSON:

```json
{
  "protocolVersion": 1,
  "requestId": "<requestId del request genérico>",
  "publicAuditCaptureReady": {
    "analysisId": "<publicAuditAnalysisId del request>"
  }
}
```

Si no puede registrar el rendezvous, no emite la señal ni invoca el runner; la
request pública termina con fallo categórico. Los requests sin el campo no
emiten señal y siguen el runner actual.

El worker parsea la señal como un mensaje distinto de `PublicAuditProgressEvent`
y del resultado final. Acepta exactamente una señal dentro del intercambio
activo; el `requestId` del sobre y `analysisId` deben coincidir con la request
que el método público inició. Una señal repetida, inesperada, malformada o
descorrelacionada falla cerrada y cancela el intercambio. El worker entrega
esta señal a un callback dedicado; no la persiste ni la comunica como avance
visible del producto.

## Límites

- Esta tarea no invoca `runPublicAuditCaptureBridgeAnalysisV1`; el callback
  solo confirma el contrato y el punto seguro para empezar el socket en el
  siguiente incremento.
- No se añade estado a `ScanRunInput`, informes, telemetría ni almacenamiento.
- No se cambia el entrypoint privado, el auditor interno, scopes, rutas,
  autenticación o resultados privados.
- El coordinador debe poder atender requests históricos/privados aunque el
  callback de rendezvous no esté configurado. Un request que explícitamente
  exige la señal falla cerrado si esa dependencia no está disponible.
- No se instala ninguna dependencia.

## Aceptación y pruebas

1. El parser acepta requests históricos, admite el UUID público opcional y
   rechaza UUID no canónico, host no normalizado, claves extra y tamaño sobre
   4 KiB.
2. Pruebas de contrato del servidor comprueban que registra antes de emitir la
   señal, emite una sola señal correlacionada y no llama al runner si el
   registro falla o falta para una request pública.
3. Pruebas del cliente cubren request histórica sin señal, request pública con
   callback, duplicación, señal inesperada, análisis/requestId discordante,
   cancelación y límite de respuesta de 256 KiB.
4. Una regresión demuestra que una request sin `publicAuditAnalysisId` mantiene
   el mismo resultado privado/histórico y no recibe callback.
5. Se ejecutan las pruebas de módulo y recorrido con ambos lados simulados,
   typecheck, lint y `git diff --check` local antes de CI.
