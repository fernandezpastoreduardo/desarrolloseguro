# Encuentro productivo del bridge de captura pública v1

## Alcance

Especificar el primer incremento de integración productiva del bridge de
captura pública. El coordinador crea un socket Unix persistente y permite al
worker abrir sesiones temporales solo mientras exista una solicitud pública
activa del mismo job y hostname.

Este incremento no inicia Chromium, no crea contenedores de navegador, no
captura ni persiste evidencia y no conecta Luna. Tampoco sustituye todavía el
executor público ni altera el recorrido de la auditoría privada. El transporte
genérico conserva framing NDJSON, límite de solicitud de 4 KiB y límite
agregado de respuesta de 256 KiB.

La referencia de los contratos de frames, presupuesto y acciones sigue siendo
[`public-audit-capture-coordinator-worker-bridge-v1.md`](public-audit-capture-coordinator-worker-bridge-v1.md).

## Arquitectura y correlación

El worker es quien conoce el lease reclamado. Al ejecutar una ruta pública,
envía al coordinador genérico una extensión opcional y estricta del request
validado:

```ts
type TransportV1ExecutorRequest = {
  protocolVersion: 1;
  requestId: string;
  hostname: string;
  profileVersion: ScanProfileVersion;
  targetUrl?: string;
  /** Present only when the trusted worker dispatches an explicitly public audit. */
  publicAuditAnalysisId?: string; // UUID === ClaimedScanJob.id
};
```

La extensión es opcional para conservar compatibilidad con solicitudes
históricas. Su presencia identifica que el worker está despachando una
auditoría pública y habilita un único rendezvous bridge. La identidad proviene
del `ClaimedScanJob` que `ScanJobProcessor` acaba de reclamar. El worker no
añade este campo a una ruta privada ni a una operación del auditor interno.
El request se mantiene por debajo del límite existente de 4 KiB. No se añade
`analysisId` al stdout del runner, a solicitudes de red, mensajes del broker,
entrada de Chromium, respuesta de `ScanRunInput` ni resultado persistido. El
evento de control `ready` sobre el socket Unix genérico protegido sí lo lleva
para correlacionar el bridge del Worker con el rendezvous registrado.

`RuntimeCoordinatorServer` valida el request y registra sincrónicamente un
contexto efímero antes de invocar el runner:

```ts
type PublicAuditCaptureRendezvousV1 = {
  analysisId: string;
  hostname: string;
  genericRequestId: string;
  state: "active" | "bridge_active" | "bridge_complete" | "aborted" | "expired";
  genericRequestComplete: boolean;
  signal: AbortSignal;
  deadlineAt: number;
};
```

Como existe un máximo de un job activo en el coordinador, solo puede haber un
rendezvous activo. `analysisId`, hostname y `genericRequestId` se fijan juntos
al aceptar la solicitud y no se reemplazan durante su vida. El coordinador
confía en la identidad de job proporcionada por el worker porque el socket
genérico está protegido por UID/GID y solo el worker tiene acceso. El
coordinador no consulta PostgreSQL ni pretende verificar por sí mismo el token
del lease.

Después de registrar el contexto, el servidor emite una sola señal de
disponibilidad dentro del mismo stream genérico:

```ts
{
  protocolVersion: 1,
  requestId: string, // genericRequestId
  publicAuditCaptureReady: {
    analysisId: string
  }
}
```

El worker acepta esta señal solo si `analysisId` y `requestId` coinciden con el
job y request que mantiene localmente. La señal es una extensión compatible del
mensaje NDJSON existente: no cambia su framing, los parsers de mensajes
históricos siguen funcionando y el contador de respuesta continúa incluyendo
todos los bytes dentro del límite de 256 KiB. Se rechazan claves adicionales,
señales repetidas y señales en requests sin `publicAuditAnalysisId`.

El worker no abre el socket bridge hasta recibir `publicAuditCaptureReady`.
Esto evita una carrera entre dos conexiones Unix. `RuntimeCoordinatorExecutor`
añade un callback interno dedicado para la señal; no la convierte en progreso
de producto ni la persiste.

El servidor bridge valida `analysisId` y hostname contra el rendezvous activo
antes de autorizar DNS o crear recursos. La firma de la validación interna
recibe ambos valores, por ejemplo `isActivePublicAudit(analysisId, hostname)`;
no basta con comprobar que el UUID tenga sintaxis válida. Los `runId` y
`requestId` de cada sesión bridge siguen siendo UUID nuevos e independientes.

## Estados y lifecycle

El rendezvous y el socket siguen este lifecycle:

1. **Socket disponible.** Al iniciar `runtime-coordinator-entrypoint`, el
   coordinador prepara el directorio compartido y abre tanto el socket genérico
   existente como un socket bridge en ruta distinta.
2. **Request público validado.** Al parsear un request con
   `publicAuditAnalysisId`, el coordinador registra el rendezvous en estado
   `active`, asigna el deadline y emite la señal `publicAuditCaptureReady`.
3. **Sesión bridge.** Solo el mismo par analysisId/hostname puede cambiar el
   estado a `bridge_active`. Se permite una sesión bridge activa para ese
   análisis. El socket bridge ejecuta la secuencia ya especificada y puede
   recibir las ramas secuenciales del mismo análisis.
4. **Cierre de sesión.** Tras cierre terminal, resultado terminal, EOF o error,
   el server bridge espera el cleanup de la sesión antes de liberar el cupo.
   La pérdida del socket antes del estado terminal marca el rendezvous como
   `aborted` y aborta el contexto asociado.
5. **Finalización.** El registro se elimina cuando la request genérica terminó
   y el bridge llegó a estado terminal, o inmediatamente al abortar/fallar
   cleanup. El contexto nunca se reutiliza por un job posterior.
6. **Expiración.** Un deadline único, menor o igual al máximo aprobado para el
   análisis, cubre espera del bridge y sesiones. Expirar aborta el contexto,
   rechaza nuevas conexiones para ese analysisId y descarta el registro.
7. **Shutdown.** En `SIGINT`/`SIGTERM`, el coordinador primero impide nuevas
   conexiones, aborta requests y sesiones activas, espera sus cleanup y luego
   cierra ambos servidores. Cada listener elimina solo el socket cuya identidad
   (device/inode) creó. No se borran otros sockets del volumen.

La finalización genérica no debe liberar un rendezvous si aún queda una sesión
bridge activa. A la inversa, terminar el bridge no cancela un runner genérico
que aún está terminando. El abort de lease desde el worker cierra la conexión
bridge y el socket genérico; ambos lados propagan cancelación y hacen cleanup.

## Configuración y permisos

Reutilizar exclusivamente el volumen existente `development-security-runtime`
en `compose.production.yaml`; no añadir volumen ni endpoint TCP. La ruta
bridge, ruta de socket genérico y UID/GID se configuran por separado para evitar
colisión. Los nombres concretos serán constantes documentadas o variables
`DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_SOCKET`,
`DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_UID` y
`DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_GID`; rutas absolutas y UID/GID no negativos
son obligatorios.

- El directorio sigue perteneciendo a UID `0`, GID `1000`, modo `2750`.
- El coordinador crea el socket bridge como UID `0`, GID `1000`, modo `0660`.
- El worker monta el volumen en solo lectura y valida `lstat`, tipo socket,
  UID/GID, permisos y seguridad del directorio antes de conectar.
- El worker no crea, reemplaza, enlaza ni elimina el socket. El coordinador
  elimina únicamente su socket al cerrar.
- El servicio del coordinador conserva `network_mode: none` y es el único que
  monta `/var/run/docker.sock`. Este incremento no cambia ese privilegio.
- No se añade secreto OpenAI ni otro secreto a coordinador, bridge server,
  volumen compartido o Chromium. No se requiere todavía egress de Luna.

Si falta configuración, el socket bridge no es confiable o su setup falla, el
coordinador no anuncia readiness de captura. El servicio coordinador debe poder
seguir atendiendo solicitudes legacy que no incluyan
`publicAuditAnalysisId`, preservando sus contratos actuales. Una solicitud que
sí requiere el bridge falla cerrada con un diagnóstico categórico antes de
ejecutar el runner; no se procesa en silencio como si la captura estuviera
disponible. Un fallo del listener bridge no debe impedir el entrypoint privado
ni el socket genérico que ese entrypoint usa.

## Contratos de rechazo y seguridad

- `publicAuditAnalysisId` debe ser UUID canónico y coincidir con
  `ClaimedScanJob.id`; se rechaza el campo en cualquier composición privada.
- El hostname del request genérico debe ser canónico. El `start` bridge debe
  presentar exactamente el mismo hostname y `analysisId` del rendezvous.
- Hostname distinto, análisis ausente, expirado, abortado, ya terminado o con
  sesión concurrente se rechaza antes de DNS, Chromium o creación de recursos.
- Para el host coincidente, el preflight existente
  `createEgressDestinationAuthorizer` resuelve A/AAAA, rechaza IP no públicas y
  permite solo puertos 80/443. El bridge de este incremento solo valida el
  hostname inicial; no amplía la autorización a redirecciones ni terceros.
  Redirects y destinos externos requieren una política y runner posterior.
- El contenido de la request no se copia al runner de red o al contenedor. El
  coordinador elimina `publicAuditAnalysisId` al construir cualquier payload
  que salga del proceso supervisor; solo el registro interno y la señal
  privada `publicAuditCaptureReady` conocen ese identificador.
- Diagnósticos contienen etapa y causa allowlisted, sin hostname, job UUID,
  lease token, URL, frames ni payloads.
- Cancelar, perder lease, cerrar abruptamente el worker, agotar deadline,
  rechazar el host o fallar el cleanup invalida el rendezvous. No se permite
  reintento implícito de sesión o reuso de sus IDs.

## Pruebas y aceptación

1. **Parser/compatibilidad:** requests legacy sin `publicAuditAnalysisId`
   siguen pasando; requests públicos con UUID canónico pasan; UUID inválido,
   clave extra, tamaño sobre 4 KiB o campo inesperado fallan. El límite de
   request/respuesta genérico no cambia.
2. **Señal de readiness:** para un request público validado se registra el
   rendezvous antes de emitir exactamente un evento con el mismo requestId e
   analysisId. Requests legacy no reciben el evento. El cliente valida ambas
   correlaciones y no lo confunde con `PublicAuditProgressEvent`.
3. **Correlación del bridge:** acepta únicamente analysisId y hostname del
   rendezvous activo. Job inexistente, hostname distinto, análisis expirado,
   segundo análisis concurrente, escenario fuera de orden y reconexión después
   de terminal se rechazan antes de llamar `authorizeHostname` o crear sesión.
4. **Estados/lifecycle:** pruebas unitarias cubren `active → bridge_active →
   bridge_complete`, request completada antes/después del bridge, desconexión,
   cancelación, expiración y doble cleanup; ninguna transición suelta recursos
   antes de que `session.close()` termine.
5. **Socket real:** integración con directorio temporal verifica socket
   persistente, modo `0660`, propietarios esperados, validación worker de
   socket/directorio, aceptación de la conexión del worker, rechazo de socket
   o directorio falsos y eliminación exacta en shutdown.
6. **Lease y shutdown:** cancelar la señal de request y detener el coordinador
   durante bridge aborta las conexiones, termina las tareas y elimina el socket
   propio; no queda rendezvous activo ni se borran endpoints no relacionados.
7. **Aislamiento privado:** prueba de regresión demuestra que una request sin
   `publicAuditAnalysisId` usa su comportamiento actual, no obtiene readiness y
   no puede abrir el bridge. `internal-audit-entrypoint`, scopes, rutas,
   autenticación, DTOs y datos privados permanecen sin cambios.
8. **Puertas:** typecheck, lint, build y pruebas de módulo, contrato e
   integración del worker pasan localmente antes de CI. No se instala ninguna
   dependencia. Documentar el resultado terminado en `doc/` tras implementar.

## Límites

Este incremento solo registra una solicitud pública activa y habilita el
encuentro seguro entre sockets. No ejecuta Chromium, no crea contenedores de
navegador, no captura PNG ni árbol accesible, no transmite frames, no llama a
Luna y no construye una observación persistible. La salida del bridge no se
agrega a `ScanRunInput` en esta fase. La ruta productiva completa sigue
deshabilitada hasta completar los incrementos de runner aislado, captura,
Luna, agregación/persistencia y pruebas end-to-end.
