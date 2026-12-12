# Transporte Docker streaming para executor Chromium V2

## Alcance

Esta feature conecta el Worker host al proceso executor Chromium V2 mediante
un stream binario Docker y el state machine existente
`public-audit-capture-executor-host-v2.ts`. Es un transporte dedicado al
protocolo V2; no cambia el protocolo V1, el runtime privado, ni los contratos
de sesión/API/persistencia.

El contrato de wire y sus schemas son exclusivamente
[`public-audit-capture-frame-codec-v2.md`](public-audit-capture-frame-codec-v2.md)
y
[`public-audit-capture-executor-protocol-v2.md`](public-audit-capture-executor-protocol-v2.md).
La máquina de estados, calendario, identidad, causas y resultado de cierre son
[`public-audit-capture-executor-host-v2.md`](public-audit-capture-executor-host-v2.md).
La cuota compartida de 16 MiB sigue la política ya fijada en
[`public-audit-capture-bridge-v2.md`](public-audit-capture-bridge-v2.md)
y el ledger C3 descrito en el protocolo executor.

El límite de esta entrega es el transporte host y su puente con el state
machine: spawn del comando Docker confiable, frames entrantes/salientes,
presupuesto y lifecycle del proceso. No se conecta a la sesión de producto ni
se presenta como captura completa hasta que exista y pase la integración
Chromium real descrita fuera de este alcance.

## Módulos y responsabilidad prevista

- Añadir un módulo pequeño de proceso duplex V2 para conservar stdin/stdout
  binarios, backpressure, EOF y terminación. No reutilizar
  `public-audit-capture-duplex-process-v1.ts`: ese transporte está limitado a
  líneas JSON V1.
- Añadir el puente de Docker executor V2 que codifica mensajes del Worker,
  decodifica y autoriza mensajes del executor y delega transiciones al
  state machine V2. Recibe identidad, URL, rama, proxy, deadline monotónico,
  ledger C3 y señal de cancelación desde el caller confiable.
- Añadir los contratos de spawn/proceso como seams inyectables para tests.
  Los argumentos Docker se construyen únicamente desde configuración validada;
  se ejecuta el binario con argv, nunca mediante shell.
- Mantener la preparación/eliminación de contenedor, proxy y red en el opener
  V2 existente. El puente no descubre recursos por nombre amplio ni elimina
  recursos ajenos. El opener solo recibe el resultado terminal cuando el
  proceso acaba limpio.

## Admisión previa al payload y contadores de frame

El codec V2 llama a `authorize(header, encodedHeaderBytes)` después de validar
la cabecera exacta y antes de asignar/copiar el payload. El puente deberá usar
esa llamada como única admisión del frame, con un token opaco, de un solo uso,
ligado a:

- header ya validado, identidad, secuencia, atribución, kind y longitud real
  UTF-8 de cabecera;
- la instancia y dirección del proceso que emitió el frame;
- el ordinal de frame y la decisión presupuestaria pendiente.

La admisión debe validar el estado/protocolo suficiente para rechazar una
cabecera inesperada antes de leer el payload, e incrementar una sola vez los
límites por análisis que corresponden: 140.000 frames en ambas direcciones,
65.536 solicitudes `budget_reserve` y 64 MiB de control headers. El tamaño
contado será el `encodedHeaderBytes` real del wire, no una reserialización.
Las cabeceras salientes del Worker se cuentan una vez antes de escribirse.

El state machine actual expone `receive(frame, encodedHeaderBytes)` y cuenta
el frame al recibir el objeto completo. La integración deberá separar
admisión/consumo de frame del procesamiento del payload o introducir un recibo
opaco equivalente: el host no vuelve a contar al consumir un frame
preautorizado, pero verifica que el recibo corresponda exactamente a ese
header. No se aceptará un booleano libre del caller ni una segunda ruta que
permita saltarse el contador. Admisión concurrente, token reutilizado,
header/frame no coincidente o remainder adelantado terminan en
`capture_protocol_failed`.

No procesar un segundo frame ni los bytes `remainder` del codec hasta completar
la validación/aceptación del frame actual. El remainder es una vista del chunk;
no copiarlo ni mantenerlo acumulado junto con frames anteriores. EOF solo vale
en un límite entre frames.

## Presupuesto monotónico de payload y filas

- En la admisión del header entrante, validar identidad, secuencia, atribución,
  kind/estado y tamaño declarado antes de permitir al codec reservar memoria
  para el payload. Respetar el máximo de 512 KiB por frame.
- Para kinds con payload que representan evidencia, reservar primero el tamaño
  declarado en el ledger C3 compartido antes de leer/copiar bytes. Tras recibir
  el frame, reservar de nuevo los bytes de la nueva representación antes de
  parsear/materializar JSON. La reserva se consume aunque una etapa posterior
  rechace el contenido; no se devuelve cuota.
- Los payloads de prompt/imagen/fact solo se entregan a su validador/sanitizador
  después de confirmar el recibo de admisión, atribución activa y grant
  concordante. El tamaño del payload no reemplaza el tamaño UTF-8 real de
  cabecera. Los frames de control y `budget_grant` cuentan para límites de
  protocolo pero no para el ledger de evidencia, según el protocolo V2.
- Ante falta de cuota, rechazar el payload antes de copiarlo, contestar la
  reserva con denegación si corresponde, terminar la rama con
  `capture_budget_exceeded` y ejecutar cleanup. No truncar evidencia ni
  continuar con frames tardíos.
- El presupuesto de filas de navigation, network, DNS y TLS se comparte a
  través del mismo `PublicAuditCaptureExecutorHostTransportBudgetV2` para
  ambas ramas. El puente no crea un contador por proceso. Si
  `receive` informa `discarded_row_limit`, no serializar ni conservar la fila:
  emitir el resultado incompleto permitido por el state machine con
  `capture_budget_exceeded`.

## Escritura, lectura y ciclo del proceso

- Escribir cada frame del Worker mediante
  `encodePublicAuditCaptureFrameV2`; respetar el callback/backpressure de
  stdin, sin asumir que `write` aceptó todos los bytes.
- Leer stdout en chunks binarios y pasarlos al decoder V2 incremental. No
  decodificar stdout como UTF-8 global ni acumular una salida completa. Los
  frames válidos nunca se imprimen ni se escriben a logs, disco o Docker logs.
- Secuencia del transporte: emitir `start`, aceptar `ready`, conducir
  checkpoints/decisiones/grants usando el state machine, emitir `close`,
  aceptar `closed`, y esperar EOF en frontera y exit code cero.
- Deadline monotónico y timeout de turno se aplican a spawn, write, read y
  exit con el mismo reloj inyectado. Cancelación, lease perdida, timeout,
  incumplimiento de protocolo, error de stream, límite excedido o cierre no
  limpio abortan y matan el hijo con terminación acotada.
- El puente informa a `completeProcess` el EOF en frontera, exit code y la
  confirmación disponible del lifecycle del proceso. El caller/open runtime
  confirma por separado la eliminación de contenedor, proxy y red. No declarar
  limpieza completa solo porque el proceso local salió.
- Una rama solo termina con éxito cuando hay `closed`, EOF exacto, exit code
  cero y cleanup confirmado; cualquier estado distinto es fallo/incompleto
  según la taxonomía vigente. No devolver resultados parciales como completos.

## Diagnósticos y seguridad

- Mantener stderr acotado y no interpretar su contenido como evidencia. Solo
  clasificar códigos allowlisted; no exponer stdout binario, stderr raw, URL,
  argumentos Docker, texto de página, payload, headers, secretos, stack ni
  mensajes arbitrarios de excepción en diagnóstico externo.
- La entrada del proceso Docker usa binario y argv fijo/construido por la
  aplicación; no shell, selectores, scripts, URLs o redes elegidas por página o
  Luna. Nunca pasar OPENAI_API_KEY al executor.
- Conservar la red interna/proxy único, usuario no root, filesystem read-only,
  capacidades eliminadas, no-new-privileges, cuotas de memoria/CPU/PIDs,
  `--log-driver none` y la política TLS normal que impone el opener/imagen.
- El executor no recibe Docker socket, mounts del host ni acceso de egress
  directo. El stream de Docker CLI se mantiene solo en memoria del Worker y no
  se adjunta a logs/progreso.
- Al fallar el adapter, devolver códigos estables allowlisted del contrato.
  Nunca ocultar un cierre inesperado como resultado vacío/observado.

## Exclusiones expresas

- No crear todavía `public-audit-capture-session-executor-entrypoint-v2.ts`
  ni simular un executor real con un stub de producción.
- No implementar captura Playwright/CDP, estados de consentimiento, acciones de
  rechazo/aceptación/retirada, screenshot, llamadas a Luna, FactsV2,
  determinísticos, productor/agregador o extracción de tráfico.
- No cambiar `docker-public-audit-capture-session-opener-v2.ts`, argumentos de
  contenedor, imágenes/Dockerfile, NSS shim, configuraciones LAB, Worker loop ni
  API para conectar producción en esta entrega.
- No reutilizar ni modificar protocolos, rutas, salida, certificados o
  autenticación de la auditoría privada o captura V1.
- No incorporar dependencias externas.
- No ampliar la cuota aprobada de 16 MiB ni persistir tráfico bruto.

El siguiente incremento deberá especificar e implementar el entrypoint
Chromium V2, su observador/consentimiento y NSS LAB en un cambio separado. El
Worker productivo no conecta con un entrypoint V2 hasta que el LAB real pruebe
el proceso, TLS y el flujo de captura.

## Aceptación y pruebas TDD

Antes de código, tests contractuales del adapter cubren:

1. Spawn exacto de Docker binario+argv, pipes separados, ningún shell y ningún
   secreto en argumentos/environment.
2. Round-trip de frames emitidos por el Worker, y lectura fragmentada de
   prefijo, header y payload con varios frames en el mismo chunk pero procesados
   uno por uno después de aceptar el anterior.
3. Authorization pre-payload: cabecera malformada, secuencia/identidad/
   atribución/kind/estado no permitido, frame-count/header-byte/reserve limit o
   falta de ledger rechazan antes de asignar/copyar payload.
4. Contador exactly-once: se cobra el header real una vez; el recibo opaco no
   admite duplicado, sustitución de header, proceso o dirección; el método de
   recepción no vuelve a sumar el mismo frame.
5. Payload budget: reserva previa a la lectura/copia y reserva de nueva
   representación antes de parseo; denegación no materializa ni conserva
   payload. Frames de control no cobran ledger de evidencia.
6. Filas repetidas o sobre cuota usan el ledger compartido de análisis y
   producen solo `discarded_row_limit`/coverage incompleta donde se permite;
   no reinician por rama ni checkpoint.
7. Backpressure, writes fallidos, abort durante read/write/reserva, deadline
   monotónico, timeout de turno, límite de stderr, EOF entre frames, truncado,
   exit code no cero, ausencia de `closed` y grace-period/kill de proceso.
8. Cleanup y `completeProcess` diferencian exit del proceso de limpieza de los
   recursos Docker que le corresponde confirmar al opener.
9. Ningún test registra bytes, frames, stderr raw, URL, secreto o excepción
   original. Las salidas observables son solo códigos allowlisted.

Ejecutar pruebas unitarias/contractuales del codec y state machine junto con
tests nuevos del adapter; luego toda la suite Worker, typecheck, lint y
`git diff --check`. El LAB de captura V1 se conserva como regresión sin
modificar. La aceptación no afirma que exista captura real ni autoriza conectar
esta pieza al Worker productivo: eso requiere el siguiente incremento de
entrypoint Chromium V2 y su LAB V2.
