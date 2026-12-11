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
rechazada. No expone `reset`, `release` ni reserva por rama. El ledger vive en
el coordinator que posee el socket protegido V2 y es el árbitro único durante
ambas ramas, reintentos, empaquetado y retorno del bundle. Los procesos hijos
no crean ledgers locales ni pueden cambiar la cuota.

## Reserva V2 entre procesos

El hijo pide crédito al coordinator antes de retener o serializar cada chunk
con un mensaje de control de clave cerrada:

```ts
type BudgetReserveV2 = {
  protocolVersion: 2;
  kind: "budget_reserve";
  analysisId: string;
  runId: string;
  requestId: string;
  reservationId: string; // UUID nuevo por intento de materialización
  purpose: "captured_evidence" | "sanitized_bundle" | "retry_copy";
  scope:
    | { kind: "checkpoint"; branch: "reject" | "accept_withdraw";
        phase: "before_consent" | "rejected" | "accepted" | "after_withdrawal";
        checkpoint: "initial" | "after_action" | "after_reload" }
    | { kind: "analysis_bundle" };
  byteLength: number; // 1..524288, tamaño exacto que se materializará
};

type BudgetGrantV2 = {
  protocolVersion: 2;
  kind: "budget_grant";
  analysisId: string;
  runId: string;
  requestId: string;
  reservationId: string;
  chunkSequence: number;
  grantId: string | null; // UUID, presente solo en granted
  decision: "granted" | "rejected";
  byteLength: number | null; // igual a la solicitud solo en granted
  causeCode: "capture_budget_exceeded" | null;
};

type BudgetedChunkHeaderV2 = {
  protocolVersion: 2;
  kind: "budgeted_chunk";
  analysisId: string;
  runId: string;
  requestId: string;
  grantId: string;
  reservationId: string;
  chunkSequence: number;
  byteLength: number;
};

type BudgetChunkAckV2 = {
  protocolVersion: 2;
  kind: "budget_chunk_ack";
  analysisId: string;
  runId: string;
  requestId: string;
  grantId: string;
  reservationId: string;
  chunkSequence: number;
  status: "accepted" | "rejected";
  causeCode: "capture_budget_exceeded" | "capture_protocol_failed" | null;
};

type CaptureTerminalV2 = {
  protocolVersion: 2;
  kind: "capture_terminal";
  analysisId: string;
  runId: string;
  requestId: string;
  outcome: "incomplete" | "failed";
  causeCode: "capture_budget_exceeded" | "capture_protocol_failed" | "capture_timeout"
    | "capture_cleanup_failed";
};
```

El coordinator valida identidad activa, scope permitido, límite por chunk,
cardinalidad y cuota restante; carga `byteLength` en el ledger atómicamente
antes de emitir `granted`. Una reserva rechazada no cambia el total, envía el
código allowlisted `capture_budget_exceeded` y aborta/cierra la sesión. Cada
grant queda asociado a analysis/run/request, reservation, propósito, scope y
longitud; asigna en el propio grant `chunkSequence`, un contador global
monótono por análisis que empieza en 1. El hijo no envía secuencia al reservar:
así captura y serialización comparten el mismo orden aunque ejecuten en
procesos distintos. Un reintento idéntico de reserva pendiente recibe el mismo
grant y secuencia. Solo autoriza un chunk de exactamente esos bytes una vez.
El header y ack repiten esa secuencia. No hay
settle, devolución, expiración que libere bytes ni refund en errores.

Al pasar bytes por el socket, `BudgetedChunkHeaderV2` precede al payload binario
y declara su longitud. El coordinator exige match exacto, consume el grant una
vez y reserva del mismo ledger los bytes adicionales antes de copiarlos a
buffers retenidos o construir otra representación. Ack positivo solo después
de esa reserva y aceptación; hasta entonces el hijo conserva como máximo un
chunk en vuelo y espera con backpressure. El siguiente chunk no empieza hasta
el ack.
Si se pierde un ack de grant, repetir una petición `budget_reserve` idéntica con el
mismo `reservationId` devuelve el mismo grant sin cargarlo de nuevo; mismo ID
con otros campos aborta. Un grant usado nunca se vuelve a emitir. Reintentar
materializando o serializando de nuevo requiere `reservationId` nuevo y vuelve
a consumir cuota, aunque el contenido sea idéntico. Cada representación nueva
retenida se carga por separado; referencias sin copia no se vuelven a cargar.
Si se pierde el ack del chunk, reenviar el mismo header y payload exactos es
idempotente: el coordinator devuelve el ack ya guardado sin volver a retener ni
cargar el chunk. Mismo grant/secuencia con cualquier byte distinto aborta.

La serialización V2 es schema-specific sobre el bundle ya parseado. Antes de
medir, el agregador congela recursivamente el objeto validado para que no pueda
mutar mientras espera grants/acks; el serializer comprueba plain-object,
acíclico y readonly schema antes de empezar. Una pasada de medición recorre
las claves, arrays, números y strings existentes y calcula
la longitud JSON UTF-8 exacta sin `JSON.stringify`, `Buffer.from`, cadenas
escapadas ni buffers de salida. Los parsers garantizan que todo string del DTO
sea ASCII de catálogo o hostname normalizado; la medición rechaza quotes,
backslash, controles, strings no ASCII, números no finitos/fuera de rango,
prototipos no planos, claves extra y profundidad/cardinalidad excedida. Suma
directamente bytes de sintaxis JSON, nombres de claves, string ASCII y dígitos
decimales. La forma/orden de claves usa la lista estática del schema; arrays
mantienen orden. La escritura repite ese recorrido y escribe directamente al
buffer preasignado, sin construir el JSON completo ni crear copias de string.

Con la longitud medida, el serializador divide la salida en chunks UTF-8
exactos de hasta 512 KiB. Para cada chunk solicita primero crédito por su
longitud exacta, espera grant, y solo entonces asigna `Buffer.alloc(length)` y
escribe directamente el segmento; verifica que el cursor termine exactamente
en el tamaño reservado. Espera ack y descarta el chunk antes de pedir el
siguiente. No se crea una cadena JSON completa ni se usa `Buffer.concat` para
reunir chunks. Un frame de red recibido se procesa en chunks acotados; el
reader reserva su buffer de retención antes de concatenar o copiar, no antes de
inspeccionar el header fijo. El header, los mensajes
`budget_reserve`/`budget_grant`/ack y un único terminal de fallo usan un canal
de control estrictamente acotado (máximo 4 KiB por mensaje) y no consumen cuota
de evidencia para evitar una reserva recursiva. Son estructuras transitorias
procesadas directamente, nunca buffers de cola. Cada frame de control se limita
a 512 bytes; el coordinator rechaza excedentes antes de parsearlos. `CaptureTerminalV2` es el
único terminal permitido sin cuota y solo transporta identidad y causa de
catálogo; no incluye resumen, contenido ni bytes de evidencia. El control
impone un máximo fijo de 8.192 grants por análisis. El máximo cubre las
cardinalidades permitidas (hasta 2.400 filas deterministas de red/DNS/TLS,
400 eventos de navegación), hasta 1.024 chunks de captura, 1.024 copias de
retry de 16 KiB y hasta 32 chunks de bundle, con margen para
contenedores/headers estructurales.
El límite de cardinalidad de hechos prevalece; excedentes producen cobertura
incompleta. Las reservas pueden corresponder a filas individuales pequeñas;
el serializador agrupa campos en chunks de 16–512 KiB salvo el último. No
incluye datos brutos en mensajes de control.

El hijo pide crédito antes de cualquier chunk local que vaya a conservar o
serializar. Chromium puede materializar transitoriamente un frame WebSocket
individual grande antes de notificarlo al capturador; la excepción ya aceptada
no autoriza retenerlo después de un rechazo. Node también entrega al callback
el buffer de socket ya creado. El reader V2 procesa ese buffer en el sitio,
reserva antes de encolarlo/copyarlo/concatenarlo y elige una estrategia de
lectura que demuestre un máximo para cada buffer transitorio de socket, no mayor
que el chunk configurado. La prueba de integración verifica el high-watermark
real del runtime; si no se puede demostrar, el bridge no satisface este gate y
no debe conectarse a C3. Las asignaciones transitorias inevitables se distinguen
de la memoria retenida y no amplían la cuota de bytes de evidencia.

## Reserva al capturar y retener evidencia

La misma cuota global empieza en la captura raw/browser; el bridge no mantiene
una segunda cuota para los DTO ni deja que el capturador acumule ramas para
contarlas al final. Cada response/frame/payload que se vaya a retener se limita
antes en chunks de máximo 512 KiB: reserva `captured_evidence` por el número
exacto de bytes antes de copiar o añadir el chunk a cualquier colección. Para
un body sin longitud conocida, solo se permite una API de streaming que pueda
pedir crédito por chunk; una API que primero materialice el body entero queda
prohibida y la cobertura afectada se marca incompleta. Si el crédito se niega,
la fila/chunk no se inserta, se aborta la captura y se limpian browser y bridge.
No se clonan primero los snapshots V1 ni se retiene un DTO completo fuera del
ledger para contar sus bytes después.

Al proyectar un hecho sanitizado, el capturador toma de la fuente solo los
escalares allowlisted, calcula el tamaño JSON UTF-8 lógico exacto de la fila
sin crear strings escapadas o buffers, pide crédito `sanitized_bundle` por la
fila más el separador/coma que añade a su padre, y solo después construye e
inserta el objeto en array/map. La creación de cada contenedor reserva primero
su `{}`, `[]`, claves, comas y dos puntos fijos; insertar un hijo reserva el
JSON de ese hijo una sola vez dentro de esa representación. La cardinalidad
está fijada por el contrato: siete atribuciones, hasta los máximos ya definidos
por hechos deterministas/navegación y hasta 8.192 grants por análisis. Una
reserva rechazada deja inalterados arrays/objetos; no hay objetos ya acumulados
sin crédito. El bundle final se vuelve a cargar por su nueva representación
serializada, por separado del DTO retenido, y sus buffers de chunk siguen la
regla RPC anterior.

La captura de payloads usa una fuente que entrega chunks con longitud conocida;
antes de copiar/retener cada chunk, pide crédito `captured_evidence` exacto.
Una API que materialice primero un body completo no se usa en C3 V2. Si falta
un payload que no pueda capturarse streaming, se registra cobertura/cause
incompleta, sin fabricar evidencia.

En C3 V2 no se captura ni retiene screenshot: la rama de visión de Luna sigue
desactivada hasta que se validen sus gates independientes de crop, masking,
presupuesto y deadline. Los productores V2 no invocan `page.screenshot()` y el
bundle no lleva imágenes. El productor V1 actual llama a `page.screenshot()` y
solo comprueba el límite de 512 KiB después de recibir el Buffer; ese
post-check no prueba reserva previa y el capturador V2 no lo reutiliza. Una
decisión futura para reactivar imágenes requerirá especificar una captura
`clip` con escala CSS y dimensiones máximas, justificar un límite PNG antes de
la asignación y pruebas de masking/crop antes de habilitar captura o visión.

La materialización transitoria por Chromium de un frame WebSocket individual
que exceda la cuota antes de poder reservar sigue siendo la excepción aceptada;
se descarta inmediatamente al superar el límite y nunca se añade a una
colección.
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
   El contador reserva antes de buffering y cleanup ocurre en agotamiento;
   el máximo de 8.192 grants permite las cardinalidades V2 válidas y el test
   alcanza ese límite sin provocar incompletitud accidental.
5. Tests del RPC prueban grant/ack con identidad, reservationId, grantId,
   longitud y secuencia correlacionados; ack perdido reintenta idempotentemente
   sin doble cargo, mientras grant usado, ID conflictivo, identidad cruzada y
   replay de chunk con contenido distinto se rechazan. El emisor no
   serializa/retiene ni envía chunk
   antes de recibir grant, el receptor no concatena antes de reservar su copia,
   y no hay más de un chunk en vuelo.
6. Tests del serializador comparan su sizing pass con una oracle de
   `Buffer.byteLength(JSON.stringify(validParsedBundle), "utf8")` solo en tests;
   cubren arrays vacíos, límites exactos de chunk, último chunk, todas las
   formas de strings/números admitidas, rechazo previo al grant de strings
   que necesitarían escaping y que el orden observado es
   `measure → grant → alloc → write → ack → next grant`. Demuestran que sizing
   no llama a allocadores de salida ni retiene token/string generado, que el
   bundle queda frozen sin clonar bytes, y que el writer no retiene chunks
   previos.
7. Tests de acumulación inyectan reserva fallida para cada raw response/frame,
   fila fact, contenedor y copy de transporte; prueban que
   `push/set/concat` no ocurre tras denegación y que se limpian proceso,
   listeners, socket y browser sin devolver cuota. Bodies sin stream acotado se
   omiten como incompletos sin llamar a una API de materialización completa;
   un spy demuestra que V2 no llama a `page.screenshot()` ni retiene imagen.
8. Tests de ciclo de vida cubren cancelación, deadline, fallo de protocolo,
   error/timeout de Chromium y fallo de cleanup. Ninguno entrega un bundle
   publicable si una etapa no terminó correctamente.
9. Ejecutar regresiones del productor/bridge/protocolo V1 y del processor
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
