# Captura pública correlacionada V2

## Objetivo y límites

Definir la nueva frontera de captura de C3 para el processor público V2. La
sesión produce conjuntamente hechos deterministas y de navegación desde las
dos ramas de consentimiento. No cambia el productor, parser, bridge,
consumidores ni fixtures V1; no se adapta V1 para fingir que contiene hechos
que no transporta. El processor privado, sus contratos, persistencia,
autenticación, rutas y pruebas no forman parte de esta capacidad.

La captura de página conserva red, DNS, TLS, consentimiento y observaciones
según los contratos existentes. Chromium/CDP correlaciona request/frame/loader
IDs y URL solo en memoria. Antes de cruzar la frontera de captura, los hechos
se validan y se reducen a los DTOs Core V2 allowlisted. No pasan IDs CDP,
direcciones IP, URL/path/query/fragmento, texto/HTML, cuerpos, cookies,
almacenamiento, tokens ni cabeceras arbitrarias.

## Contrato de salida

La sesión terminal V2 entrega un objeto exacto:

```ts
type PublicAuditCaptureBundleV2 = {
  contractVersion: 2;
  analysisId: string;
  runId: string;
  requestId: string;
  requestedHostname: string;
  deterministicFacts: PublicAuditCaptureDeterministicFactsV2;
  navigationFacts: PublicAuditNavigationFactsV2;
};
```

Los dos DTO internos repiten la misma identidad y deben pasar el parser Core
de FactsV2 y el parser estricto Worker de NavigationFactsV2.
El agregador rechaza cualquier discrepancia de ID, hostname, rama, fase,
checkpoint o atribución. No admite ramas duplicadas, faltantes o fuera de
orden, ni combina resultados de sesiones distintas. `finish` no devuelve el
bundle hasta que `reject` y `accept_withdraw` sean terminales y Chromium y el
bridge estén cerrados. Fallos de cleanup impiden resultado publicable.

`PublicAuditNavigationFactsV2` contiene exactamente las siete coberturas
definidas por su contrato. Sus eventos se generan en la frontera CDP con
correlación de documentos top-level, redirects HTTP y navegaciones documentales
JS; el bridge no deriva eventos de `PublicAuditCaptureDeterministicFactsV1/V2`.
La cobertura incompleta y sus causas se conservan; no se inventan transiciones
ni resultados negativos. Para DNS/TLS/HTTP/cabeceras se usan solo hechos
deterministas observados, no predicciones de Luna.

## Transporte y compatibilidad

El capturador/bridge V2 es una frontera pública independiente y versionada.
Sus mensajes de entrada, ready/result y terminal usan `contractVersion: 2`,
claves cerradas, correlación por `analysisId/runId/requestId` y el esquema
allowlisted del bundle. El protocolo V1 continúa aceptando y emitiendo
exclusivamente V1. No se relaja su parser ni se añaden campos opcionales.

El port de Processor C3 recibe el bundle V2 validado. No abre Chromium,
Docker, sockets ni red. `aggregatePublicAuditCaptureSessionBranchResultsV2`
puede seguir para pruebas/adaptación determinista de compatibilidad; no es el
capturador de producción ni proveedor de `navigationFacts`.

El nuevo bridge puede reutilizar primitivas internas neutrales (por ejemplo,
lectura de líneas, ciclo de vida de proceso y coordinación de cancelación)
solo si las pruebas demuestran aislamiento de contrato: V1 conserva el mismo
comportamiento y los consumidores privados no se importan ni se invocan. Si
compartir runtime altera el grafo privado o sus estados, mantener runtime V2
independiente hasta demostrar lo contrario.

## Presupuesto global

El máximo aprobado es **16 MiB por análisis para la captura efímera completa**.
Es un único presupuesto compartido por ambas ramas, checkpoints, evidencias
deterministas, navegación, buffers retenidos y serialización/transporte del
bundle. No son 16 MiB para Facts y otros 16 MiB para Navigation, ni se
reinicia el contador al cambiar de rama o reintentar un envío. Un ledger único
de la sesión se crea antes de la primera rama y se pasa a cada componente que
retenga o serialice evidencia; la reserva se hace antes de añadir al buffer.
La API del ledger es `createPublicAuditCaptureBudgetLedgerV2(analysisId)` y
`reserve(byteLength)`: acepta enteros seguros no negativos, permite exactamente
16 MiB, y al primer byte que excede lanza un error tipado con
`code: "capture_budget_exceeded"`. El total no cambia ante una reserva
rechazada. No expone `reset`, `release` ni reserva por rama; todos los
consumidores reciben la misma instancia de análisis. El caller debe reservar
antes de materializar/copyar bytes retenidos. Para serializar, el port siguiente
debe producir chunks acotados y reservar cada chunk antes de incorporarlo al
buffer de transporte; no debe crear primero una copia completa para calcular
su tamaño. Cualquier retry que vuelva a materializar/serializar bytes reserva
ese nuevo consumo en el mismo ledger.
Al agotarlo, se aborta la captura de forma controlada, se marca cobertura
incompleta con `capture_budget_exceeded`, se limpian bridge y Chromium y no se
devuelve evidencia parcial como completa. La materialización transitoria por
Chromium de un frame WebSocket individual antes de que el capturador aplique
el límite sigue siendo la limitación previamente aceptada; no amplía la cuota
ni autoriza persistencia.

No se almacenan originales en disco, DB, logs o telemetría. El permiso de
16 MiB no autoriza guardar tráfico bruto; la retención de originales sigue
desactivada.

## Aceptación TDD

1. Tests unitarios del agregador aceptan solo DTOs Core parseados y verifican
   identidad idéntica, orden de ramas y las siete atribuciones concordantes.
   Rechazan IDs, hostname, rama, fase, checkpoint o cardinalidad cruzados.
2. Tests de contrato del bridge prueban start/ready/result/finish V2,
   correlación de análisis/ejecución/solicitud, mensajes duplicados, tardíos,
   truncados y desconocidos; nunca admiten payload V1 como V2.
3. Pruebas Chromium locales producen desde los mismos checkpoints DNS/TLS/
   HTTP/cabeceras y navegación allowlisted; prueban documento superior,
   iframe/OOPIF excluido, redirect enlazado, navegación JS enlazada, URL
   inicial incorrecta e incompletitud ante una respuesta/destino no observado.
   El payload de salida no contiene URL, IP, cuerpo ni ID CDP.
4. Tests de presupuesto con ramas combinadas demuestran que un total inferior
   a 16 MiB pasa, 16 MiB es el límite y el byte adicional termina incompleto;
   no se concede una cuota adicional a cada DTO, rama, retry ni herramienta.
   El contador reserva antes de buffering y cleanup ocurre en agotamiento.
5. Tests de ciclo de vida cubren cancelación, deadline, fallo de protocolo,
   error/timeout de Chromium y fallo de cleanup. Ninguno entrega un bundle
   publicable si una etapa no terminó correctamente.
6. Ejecutar regresiones del productor/bridge/protocolo V1 y del processor
   privado (`scan-job-processor.spec.ts`) antes del corte. Si cualquier
   runtime neutral se comparte, comprobar también sus contratos privados
   asociados y demostrar que ningún mensaje/resultado público V2 alcanza ese
   consumidor. No modificar código privado.

## Entrega

La especificación precede a la implementación. La implementación requiere
TDD, módulos pequeños, integración de Chromium, typecheck/build/lint y
documentación humana en `doc/` tras completar el comportamiento. No añadir
dependencias. No conectar aún loop/lease productivo ni cambiar dispatch: eso
pertenece a un incremento posterior y al corte explícitamente validado.
