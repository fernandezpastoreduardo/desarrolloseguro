# Puente efímero de capturas entre coordinador y worker v1

## Alcance

Permitir que el coordinador mantenga la autoridad Docker y ejecute Chromium,
mientras el worker conserva la clave de Luna y realiza las inferencias visuales
aprobadas. El coordinador transmite al worker, solo en memoria, capturas de UI
de consentimiento ya filtradas; el worker devuelve únicamente decisiones de
consentimiento admitidas por el protocolo de sesión existente.

Esta capacidad es pública y solo aplica a una sesión nueva de auditoría
pública. No modifica la ruta ni los contratos de la auditoría privada. No cambia
el protocolo genérico de `RuntimeCoordinatorExecutor`, cuyo límite de respuesta
sigue siendo 256 KiB. No monta el socket Docker en el worker ni en Chromium, no
guarda originales, no incorpora hallazgos, puntuación, persistencia, API o
informe y no habilita todavía producción.

## Decisiones de producto confirmadas

- Chromium y su red aislada viven bajo el coordinador con autoridad Docker.
- La clave `OPENAI_API_KEY` vive en la composición de confianza del worker. No
  se pasa al coordinador, al contenedor de Chromium ni a Luna desde el
  coordinador.
- La captura visual viaja al worker por un canal Unix privado y temporal.
  Ambas partes retienen bytes solo en RAM durante el turno y los descartan al
  completarlo, cancelarlo o fallar. No se escribe PNG, árbol accesible ni frame
  en volumen, filesystem temporal, base de datos, cola, informe o log.
- El máximo agregado del canal es **2 MiB por análisis**, sumando ambos
  sentidos e incluyendo encabezados y framing. Cada PNG conserva el máximo
  vigente de 512 KiB y el árbol semántico el máximo vigente de 16 KiB UTF-8.
  Si el presupuesto no basta, se declara cobertura incompleta; no se trunca ni
  se reintenta con un límite mayor.
- Luna se invoca únicamente desde el worker con el cliente Responses público
  vigente, `gpt-6-luna`, `store:false`, sin herramientas ni conversación
  persistente. Recibe solo el PNG enmascarado y el árbol allowlisted de esa
  captura. Una captura sigue siendo contenido de página no confiable y
  potencialmente sensible.

## Canal y framing

- Usar una sesión y un socket Unix dedicado al puente, dentro del límite de
  IPC protegido existente entre coordinador y worker, pero con endpoint distinto
  del socket/protocolo de una sola respuesta usado por
  `RuntimeCoordinatorExecutor`. Ese protocolo actual no admite frames múltiples
  ni 2 MiB. No ampliarlo ni reinterpretar su máximo de 256 KiB.
- El coordinador crea y elimina el nuevo endpoint en su directorio protegido
  compartido. El directorio pertenece al UID/GID configurado, no permite
  escritura de grupo ni acceso de otros; el socket pertenece a la identidad
  esperada, usa modo `0660` y no permite acceso de otros. El worker conserva el
  montaje del directorio en solo lectura y solo se conecta como cliente; no
  crea, reemplaza, enlaza ni elimina el socket ni necesita otro volumen. Antes de conectar valida
  `lstat`, tipo, UID/GID, permisos y seguridad del directorio. El coordinador
  acepta solo el cupo concurrente configurado; no se añade autenticación por
  token ni se expone puerto TCP.
- Codificar cada frame como longitud unsigned de 32 bits big-endian seguida de
  un byte de tipo y el payload exacto. Tipos permitidos: control JSON UTF-8
  (`0x01`) y bytes PNG (`0x02`). Rechazar longitud cero, overflow, tipo
  desconocido, JSON inválido, control superior a 64 KiB, PNG superior a 512
  KiB, frame truncado, bytes posteriores al mensaje terminal y cualquier
  acumulación que supere los 2 MiB por análisis. No asignar buffers según una
  longitud no validada.
- Control JSON es un objeto estricto con claves versionadas y sin claves
  adicionales. Debe ligar cada mensaje a `analysisId` (ID de job UUID),
  `runId` (UUID aleatorio de la sesión), `requestId`, `turnId` monotónico,
  `phase` allowlisted, `kind` y `frameId`. El worker verifica todos los vínculos
  contra el job reclamado y el estado de sesión; el coordinador verifica los
  mismos vínculos antes de aceptar una decisión.
- Un snapshot anuncia `screenshotBytes` y SHA-256 del PNG. Inmediatamente le
  sigue exactamente un frame PNG con el tamaño anunciado; no puede intercalarse
  otro control ni asociarse a más de un snapshot. Verificar tamaño, firma PNG,
  SHA-256, fase, turno, viewport y esquema de nodos antes de exponerlo a Luna.
  El hash solo correlaciona el frame en tránsito y no se persiste.
- Solo se admiten las fases públicas de consentimiento ya definidas por el
  protocolo de sesión: `before_consent`, `rejected`, `accepted`,
  `after_withdrawal` y `after_withdrawal_reload`, con los turnos y transiciones
  de ese protocolo. No crear navegación, fases, controles ni ciclos de decisión
  libres dentro del puente.
- Una decisión de vuelta al coordinador debe ser un comando de sesión validado
  y ligado al mismo snapshot (`requestId`, `runId`, `turnId`, `snapshotId`, fase
  y selección exacta). Reutilizar la política allowlist vigente para rechazo,
  aceptación o retirada. No aceptar URL, selector CSS/XPath, JavaScript, HTML,
  texto libre de herramienta ni orden generada por Luna.
- Solo puede existir un snapshot pendiente de respuesta. Después de cada
  decisión el coordinador confirma el resultado del click/recarga según el
  protocolo existente y envía el siguiente snapshot permitido. Una segunda
  inferencia solo es admisible cuando la secuencia pública existente la
  autoriza; no crear un bucle de herramientas.

## Confianza, cancelación y diagnóstico

- La composición del worker valida que el socket, directorio y UID/GID del
  coordinador corresponden a su configuración de confianza. Chromium no ve el
  socket, la clave de Luna, el canal, credenciales ni el socket Docker.
- Solo el worker puede abrir `https://api.openai.com/v1/responses`. El
  coordinador recibe como máximo una decisión estructurada allowlisted; no
  recibe headers, API keys, cuerpo HTTP, respuesta del proveedor, reasoning ni
  excepción de Luna.
- En timeout, cancelación, pérdida de lease, cierre de proceso, limpieza
  fallida, hash/tamaño incorrecto, fase/turno/request no coincidente o
  presupuesto agotado: abortar la sesión, cerrar el socket, descartar buffers,
  terminar Chromium y limpiar los recursos exactos del run. Nunca devolver
  resultado publicable ni reintentar una llamada facturable. La observación
  fallida debe conservar etapa y causa categóricas para el diagnóstico integral.
- Logs y telemetría solo pueden contener tipo de evento, etapa allowlisted,
  causa, contadores y duración. No incluir contenido JSON completo, PNG, hash
  correlacionable de captura, etiqueta UI, host/URL, cookies/storage, tráfico,
  credenciales ni cuerpos de Luna.
- Un error al exceder el límite produce una causa explícita de cobertura
  incompleta. No convertir ausencia de captura, respuesta parcial, Luna fallida
  o diagnóstico de transporte en “sin hallazgos”.

## Contratos que se deben implementar

El módulo de transporte del worker acepta un socket prevalidado ya creado por
el coordinador y una sesión `AbortSignal`; el módulo del coordinador conserva
Chromium, Docker y sus recursos. `RuntimeCoordinatorExecutor` y el protocolo
genérico siguen produciendo solo la respuesta agregada existente. El puente no
devuelve snapshots a través de `ScanRunInput`/`ScanExecutorResult`, no recibe
credenciales ni autoridad Docker y no cambia los contratos de la auditoría
privada.

```ts
type PublicAuditCaptureBridgeSnapshotV1 = {
  protocolVersion: 1;
  kind: "snapshot";
  analysisId: string;
  runId: string;
  requestId: string;
  turnId: number;
  snapshotId: string;
  phase: "before_consent" | "rejected" | "accepted" | "after_withdrawal" | "after_withdrawal_reload";
  viewport: { width: number; height: number };
  nodes: Array<{ role: string; text: string; states: Record<string, boolean> }>;
  screenshotBytes: number;
  screenshotSha256: string;
};

type PublicAuditCaptureBridgeDecisionV1 = {
  protocolVersion: 1;
  kind: "decision" | "close";
  analysisId: string;
  runId: string;
  requestId: string;
  turnId: number;
  snapshotId: string;
  phase: string;
  // `decision` carries exactly one existing, validated consent command;
  // `close` carries no selection and ends the session.
};
```

El tipo final debe ser una unión discriminada estricta, no el comentario
placeholder de `phase: string`. Parsers de ambos lados deben rechazar propiedades
adicionales, selecciones duplicadas, estados imposibles y cualquier campo de
captura en una respuesta. No introducir una dependencia externa para framing,
hash, sockets o validación.

## Aceptación TDD

1. Tests de contrato del framing cubren fragmentación del stream, varios frames
   por lectura, longitud/overflow, límite de 2 MiB agregado, máximo PNG 512 KiB,
   texto UTF-8, firma/hash, truncamiento, frame extra y claves desconocidas.
2. Tests del worker rechazan peer/socket/directorio no confiable, request/run/
   analysis/turn/fase no coincidentes, snapshot duplicado, respuesta fuera de
   orden y decisión que no corresponde al snapshot; verifican que Luna recibe
   solo el PNG y árbol saneados y que la clave nunca se serializa.
3. Tests del coordinador demuestran que solo acepta comandos de consentimiento
   existentes, una decisión por snapshot, sin selector/URL/script/libre texto,
   con fase y acción validadas y cleanup en cada salida.
4. Tests de integración con fixtures recorren aceptación y retirada/recarga
   reales en Chromium a través del puente; verifican estado terminal, bytes
   agregados medidos, y que un canary binario no aparece en logs, telemetría,
   informe ni almacenamiento. No se llama a OpenAI real.
5. Tests cubren timeout, cancelación, pérdida de lease, disconnect abrupto,
   frame malformado, presupuesto excedido, error de Luna y fallo de cleanup.
   Todos descartan el resultado y eliminan los recursos de su run.
6. La prueba privada existente cubre la ruta privada hasta su resultado
   terminal. No cambian rutas, autenticación, DTOs, grants, datos, dependencias
   ni resultado privado.
7. Typecheck, lint, build, pruebas de módulo/contrato/integración, suite completa
   del worker y puerta local de Sonar pasan. No se instala ninguna dependencia.
   Tras verificar la implementación, completar `doc/` para operadores y
   desarrolladores antes de integrar el puente en la composición productiva.

## Límites

Este puente no persiste evidencia original ni es una bóveda. El resultado de
Luna no acredita por sí solo un hecho ni modifica una nota. El límite de 2 MiB
puede dejar la cobertura incompleta si las capturas múltiples no caben; no se
amplía automáticamente. El canal no reemplaza el límite de 16 MiB de captura
efímera de tráfico, que permanece independiente. Este incremento tampoco
conecta la cola, catálogo histórico, informe ni API y no habilita deploy.
