# Proyección de sesión host para captura pública V2

## Alcance

Conectar la rama `reject` V2 por checkpoint con la sesión host y sus hechos
DNS, y convertir los frames saneados del executor en
`PublicAuditCaptureCheckpointResultV2`. El Worker host conserva la autoridad
sobre calendario, cuotas, Luna, atribución, proyección y publicación del
resultado.

Esta feature no conecta todavía el capturador al Worker productivo ni cambia
persistencia/API, informes, nota, certificación o scheduler. No modifica la
auditoría privada ni la semántica de aceptación y retirada. No añade
dependencias. El executor V1 y su protocolo permanecen intactos.

## Incrementos de implementación

Implementar y validar en estos bloques, sin adelantar el siguiente antes de
cerrar el actual:

1. **Completion y acción de consentimiento:** actualizar primero el codec/frame
   protocol, host state machine y causas permitidas para que cada checkpoint
   valide conteos y cobertura por fuente, y para que el hecho `consent` describa
   el resultado real del clic. El terminal `reject` acepta un checkpoint 0 real
   incompleto, ausencia explícita de índice 1 y cierre limpio; ese resultado no
   es puntuable. Añadir pruebas de contrato antes de cambiar el runtime.
2. **Reloj compartido:** unificar session, bridge, opener y executor en el reloj
   monótono absoluto acordado, derivado de `process.hrtime.bigint()/1e6` en el
   kernel compartido. No usar `performance.now()` como deadline entre procesos.
   Probar expiración y terminación desde host y proceso hijo.
3. **Proyección de fuentes existentes:** implementar schemas exactos para las
   fuentes que ya tienen destino en `PublicAuditCaptureCheckpointResultV2`
   (network, DNS, TLS, headers, navigation y consent). No aceptar ni consumir
   silenciosamente payload/cookie/storage/websocket/beacon/iframe/deferred_script/form
   hasta que sus contratos y campos versionados existan en Core/DTO.
4. **Sesión parcial:** actualizar la sesión para conservar solo checkpoints
   reales, detener la rama reject al no aplicarse el rechazo, completar la rama
   `accept_withdraw` según calendario actual y devolver un resultado
   `incomplete` sin llamar al agregador/scorer cuando falte cualquier checkpoint.
   Añadir regresiones de contrato/integración antes de cambiar callers.
5. **Evidencia lateral de comportamiento:** definir e implementar por fuente el
   sidecar versionado para acción de consentimiento, payload, cookies/storage,
   WebSocket/beacon, iframes/scripts diferidos y metadata de formularios. Cada
   fuente requiere schema Core, límites, cobertura, proyector y fixtures propios;
   no se amplían los parsers FactsV2 existentes con campos genéricos.
6. **Bundle, API e integración:** versionar el vínculo de los sidecars en el
   bundle/report antes de exponerlos; conectar host flow stateful con DNS,
   bridge, adapter y sesión; verificar cleanup real y recorrido integrado. Solo
   después documentar el comportamiento terminado en `doc/`.

Cada bloque conserva el alcance del mismo goal; el orden explicita contratos
propietarios y evita que una prueba aislada o un DTO parcial habilite score.

La implementación sigue los contratos de
[`public-audit-capture-executor-protocol-v2.md`](public-audit-capture-executor-protocol-v2.md),
[`public-audit-capture-executor-host-v2.md`](public-audit-capture-executor-host-v2.md),
[`public-audit-capture-reject-branch-runtime-v2.md`](public-audit-capture-reject-branch-runtime-v2.md),
[`public-audit-observation-expansion-v2.md`](public-audit-observation-expansion-v2.md) y
los contratos existentes de checkpoint y FactsV2. Si hay discrepancias, se
actualiza primero el contrato propietario; no se interpreta ni descarta un
frame para hacer pasar la composición.

## Módulos y contratos

### Flujo host por checkpoint

`PublicAuditCaptureRejectBranchHostFlowV2` es stateful y controla un único
bridge V2 durante toda la rama `reject`. Su API pública es:

```ts
type PublicAuditCaptureRejectBranchHostFlowV2 = {
  start(): Promise<void>;
  captureInitial(): Promise<PublicAuditCaptureRejectInitialResultV2>;
  captureAfterAction(): Promise<PublicAuditCaptureRejectAfterActionResultV2>;
  close(confirmRuntimeCleanup: () => Promise<boolean>): Promise<void>;
  abort(causeCode: PublicAuditCaptureExecutorAbortCauseV2): Promise<void>;
};

type PublicAuditCaptureRejectInitialResultV2 = {
  checkpoint: PublicAuditCaptureCheckpointResultV2;
  consentAction: PublicAuditCaptureConsentActionFactV2;
};
type PublicAuditCaptureRejectAfterActionResultV2 = {
  checkpoint: PublicAuditCaptureCheckpointResultV2;
};
```

`start()` inicia el bridge y espera `ready`. `captureInitial()` solicita solo el
índice 0, consume sus eventos hasta `checkpoint_complete(0)` y devuelve el
checkpoint real proyectado junto con el resultado tipado de consentimiento.
Invoca el coordinador Luna existente como máximo una vez para el prompt
correlacionado; el coordinador consume una única imagen y responde con una
decisión autorizante o `noAction`. Para una decisión autorizante, el
coordinador ejecuta el hook asíncrono `beforeDecision` después de validar la
salida y antes de enviar `consent_decision`. El host lo usa para cambiar el
contexto DNS a `rejected/after_action`. El hook no se ejecuta para `noAction`;
si falla, no se envía la decisión ni se permite el clic. El flujo no solicita
el índice 1 desde esta llamada.

`captureAfterAction()` solo puede solicitar el índice 1 después de que el
checkpoint 0 haya terminado, su hecho de acción diga `applied` y su proyección
sea válida. Reusa el mismo proceso duplex y la misma rama. Una llamada
prematura, repetida o posterior a una acción no aplicada falla cerrada.

El port de browser acepta un hook host-only en el contexto de la captura
inicial:

```ts
type PublicAuditCaptureRejectBoundaryV2 = {
  beforeConsentAction(): Promise<void>;
};
```

El adapter se lo pasa al flujo host, y el flujo al coordinador. La sesión/opener
implementa el hook con `dns.setContext("rejected", "after_action")`. El hook
solo se invoca tras la decisión Luna confirmada y validada, justo antes del
frame de autorización. Un noAction deja DNS en `before_consent/initial`.
`readFacts(attribution)` recupera el bucket etiquetado para esa atribución,
aunque el contexto actual del sidecar ya haya avanzado.

La secuencia DNS y de browser es:

1. `dns.setContext(before_consent, initial)`.
2. `captureInitial()` solicita 0, toma y emite la observación inicial, recibe
   prompt/imagen, consulta Luna y valida la decisión.
3. Si la decisión es autorizante, el hook cambia el contexto DNS a
   `rejected/after_action` antes de enviar la autorización al executor y del
   único clic. Si es noAction, no cambia el contexto.
4. El executor devuelve el resultado real de la acción y completa índice 0.
   `dns.readFacts(before_consent/initial)` y composición del DTO inicial usan
   el bucket inicial retenido por el sidecar.
5. Solo si el hecho de acción es `applied`, `captureAfterAction()` solicita
   índice 1; `dns.readFacts(rejected/after_action)` recoge el bucket posterior.
6. Composición del DTO posterior real. El `setContext` de la llamada externa
   para índice 1 es idempotente si el hook ya lo aplicó.

El flujo host no inicia otra Page, BrowserContext, sesión CDP o proceso entre
ambos checkpoints. No ejecuta navegación entre el clic y el checkpoint 1.

### Hecho tipado de resultado del consentimiento

Después de recibir la única `consent_decision` del Worker para el prompt del
checkpoint inicial reject, el executor emite exactamente un frame
`consent_action_result` antes de `checkpoint_complete(0)`. No lleva payload; la
metadata exacta del frame es `{promptId, requiredIntent, outcome, causeCode}`.
`promptId` y `requiredIntent` deben coincidir con el prompt pendiente, la
decisión autorizada y la atribución activa. Este frame es la única evidencia
wire de source `consent`; no se admite `checkpoint_fact` con source `consent`.
El Worker proyecta su metadata validada al DTO tipado de sesión:

```ts
type PublicAuditCaptureConsentActionFactV2 = {
  schemaVersion: "public-audit-capture-consent-action-v2";
  requiredIntent: "reject_all" | "reject_optional";
  outcome: "applied" | "not_applied" | "uncertain";
  causeCode: PublicAuditConsentActionCauseV2 | null;
};

type PublicAuditConsentActionCauseV2 =
  | "consent_capture_unavailable" | "consent_capture_budget_exceeded"
  | "consent_capture_image_invalid" | "consent_capture_ax_limit"
  | "consent_prompt_candidate_limit" | "consent_prompt_control_limit"
  | "consent_prompt_name_limit" | "consent_prompt_bytes_limit"
  | "consent_prompt_control_character" | "consent_decision_unavailable"
  | "consent_decision_unconfirmed" | "consent_decision_invalid"
  | "consent_control_stale" | "consent_control_not_actionable"
  | "consent_action_cancelled" | "consent_action_timeout"
  | "consent_action_outcome_uncertain" | "capture_budget_exceeded"
  | "capture_timeout" | "capture_observation_incomplete";
```

`applied` significa que el executor revalidó el único control, ejecutó un clic y
completó la observación posterior necesaria. `not_applied` y `uncertain` nunca
autorizan el checkpoint 1. `causeCode` es obligatorio como propiedad; vale
`null` únicamente con `applied`. En otros resultados contiene un código estable
de la lista versionada de causas de consentimiento. La lista se deriva de las
causas existentes de captura visual, proyección de controles y acción; no
contiene mensajes de excepción, texto de página ni resultado libre de Luna.
El enum anterior es el allowlist de esta versión. Los fallos del coordinador
Luna se proyectan a `consent_decision_unavailable` o
`consent_decision_unconfirmed`; no se envía el mensaje ni el código del
proveedor.

El enum de causas de acción es el allowlist de este frame y del DTO de sesión:
`consent_capture_unavailable`, `consent_capture_budget_exceeded`,
`consent_capture_image_invalid`, `consent_capture_ax_limit`,
`consent_prompt_candidate_limit`, `consent_prompt_control_limit`,
`consent_prompt_name_limit`, `consent_prompt_bytes_limit`,
`consent_prompt_control_character`, `consent_decision_unavailable`,
`consent_decision_unconfirmed`, `consent_decision_invalid`,
`consent_control_stale`, `consent_control_not_actionable`,
`consent_action_cancelled`, `consent_action_timeout`,
`consent_action_outcome_uncertain`, `capture_budget_exceeded`, `capture_timeout`
o `capture_observation_incomplete`. No se añaden causas libres ni texto de
excepción.

El host acepta este frame solo después de haber emitido la decisión de ese
prompt y antes del terminal del mismo checkpoint. Rechaza promptId/intención o
atribución cruzados, resultado duplicado, resultado sin decisión, una decisión
pendiente al llegar `checkpoint_complete`, y `applied` tras una decisión que no
autorizaba el clic. `applied` exige `causeCode:null`; `not_applied` y
`uncertain` exigen causa no nula. El resultado aceptado cuenta como la única
fila de `consent` en `counts` aunque no lleve payload. Su cobertura es completa
solo para `applied`; para los demás resultados queda incompleta con la misma
causa. Si no hubo prompt/decisión ni frame de resultado, `counts.consent` es 0
y la cobertura debe indicar incompleta con causa allowlisted. Toda incoherencia
es `capture_protocol_failed` y cierra la rama sin checkpoint 1.

El Worker valida claves exactas, schema, atribución, secuencia y enum. El DTO
de sesión no incluye `promptId`, screenshot, nombre de control, selector, texto
UI, respuesta original de Luna ni información personal. El Worker no interpreta
`consent_decision` enviado como autorización suficiente: solo el frame de
resultado correlacionado confirma el desenlace del clic.

Para `not_applied` o `uncertain`, el estado de host registra source `consent`
incompleta y detiene la rama `reject` después del checkpoint 0. Se permite
`close` normal solo tras aceptar y proyectar ese hecho y el terminal del
checkpoint 0. No se envía checkpoint 1. Para `applied`, el estado host habilita
el índice 1 únicamente tras validar y completar el índice 0.

### DTO de facts y proyector

Cada `checkpoint_fact` contiene un único DTO de fila con schema versionado y
correspondiente a `metadata.source`. El contrato de filas por fuente es exacto;
los objetos admiten solo las propiedades de la fuente y checkpoint vigentes.
No se aceptan objetos JSON genéricos, claves extra, valores raw o frames cuya
atribución contradiga `capture_checkpoint`.

El DTO actual solo representa la evidencia base ya versionada:

- `network`, `tls` y headers seleccionadas en `PublicAuditCaptureProducerSnapshotV2`;
- `navigation` en `PublicAuditNavigationFactsV2`;
- `dns` exclusivamente desde el contexto DNS host, nunca desde Chromium.

`consent` requiere un contrato lateral de acción efectiva: no forma parte del
FactsV2 actual y no puede sustituirse por la decisión de Luna. El resultado
host `PublicAuditCaptureRejectInitialResultV2` conserva este hecho tipado hasta
que el siguiente contrato de bundle/informe lo incorpore explícitamente.

`payload`, `cookie`, `storage`, `websocket`, `beacon`, `iframe`,
`deferred_script` y `form` tampoco tienen campo en el checkpoint, bundle ni
FactsV2 actual. No se añaden como propiedades genéricas ni se presentan como
evidencia publicada. Requieren un sidecar de comportamiento con schema/version,
parser, límites, causas y vínculo de identidad/atribución propios, y después
una versión explícita del bundle/API/informe. Mientras ese contrato no exista,
el runtime de este incremento no emite esas fuentes; si recibe una fila de una
fuente sin destino, el host falla cerrado en vez de descartarla. Se implementan
en incrementos posteriores siguiendo
[`public-audit-observation-expansion-v2.md`](public-audit-observation-expansion-v2.md).

`checkpoint_complete` incluye la cobertura y causa de cada source de transporte
en un mapa exacto `sourceCoverage`; cada valor es
`{status: "complete"|"incomplete", causeCode: <código allowlisted>|null}`.
Los códigos se versionan primero en los contratos propietarios y no aceptan
strings arbitrarios. Cuenta solo filas en `counts`; una cobertura sin filas
sigue representada explícitamente. El estado total `complete` requiere todas
las fuentes que este runtime declara requeridas completas y
`causeCode:null`. Un estado `incomplete` requiere causa no nula. Las catorce
fuentes del contrato son requeridas para declarar captura completa; una fuente
todavía no implementada se declara `incomplete` con
`capture_observation_incomplete`, nunca `complete` por ausencia de filas. El
codec y la máquina host validan correspondencia entre conteos, facts realmente
aceptados, cobertura y consentimiento. El runtime rechaza source no
implementada para esta versión aunque el transporte común ya reconozca su
nombre.

El proyector puro se expone como:

```ts
projectPublicAuditCaptureCheckpointV2({
  identity,
  attribution,
  facts,
  completion,
  dnsFacts,
  reserve,
  allocate,
}): PublicAuditCaptureCheckpointResultV2
```

Valida que cada fact sea JSON estricto con claves únicas, schema, source,
secuencia, identidad y atribución vigentes; verifica `counts` y cobertura; y
produce el checkpoint DTO sin conservar los frames, el PNG ni buffers del
protocolo. Combina los datos del browser con `dnsFacts` leídos por el host para
la misma atribución. Debe conservar fechas/orden según sus contratos
existentes, validar límites antes de copiar o parsear, reservar toda
representación nueva en el ledger compartido y fallar con causa estable si
cualquier parte no puede proyectarse.

La cobertura de `consent` refleja el hecho de acción, no la decisión de Luna.
La cobertura de navegación u otra fuente ausente no equivale a una lista vacía
completa. La fuente incompleta conserva su causa allowlisted, sin inferir un
resultado negativo.

## Sesión parcial sin checkpoints fabricados

El port de sesión comunica el resultado de cada llamada como unión discriminada:

```ts
type PublicAuditCaptureSessionStepV2 =
  | { status: "captured"; checkpoint: PublicAuditCaptureCheckpointResultV2 }
  | {
      status: "branch_stopped";
      checkpoint: PublicAuditCaptureCheckpointResultV2 | null;
      missingAttributions: readonly PublicAuditCaptureAttributionV2[];
      stage: "consent" | "checkpoint" | "projection" | "cleanup";
      causeCode: PublicAuditCaptureSessionCauseV2;
    };
```

`checkpoint` solo contiene un DTO realmente capturado y validado; nunca se
construye un objeto para el checkpoint 1 ausente. Si el initial fue proyectado,
se conserva como checkpoint real aunque la acción no se aplicara. La lista de
`missingAttributions` nombra la atribución `reject/rejected/after_action` que no
se observó. Si falla antes de tener checkpoint 0 válido, `checkpoint` es null.

`createPublicAuditCaptureSessionV2` acumula solo los DTOs reales. Un rechazo no
aplicado/incierto detiene solo la rama `reject`; la rama `accept_withdraw`
conserva su calendario y comportamiento actuales. La sesión devuelve una unión
de resultado:

```ts
type PublicAuditCaptureSessionResultV2 =
  | { status: "complete"; bundle: PublicAuditCaptureBundleV2 }
  | {
      status: "incomplete";
      checkpoints: readonly PublicAuditCaptureCheckpointResultV2[];
      missingAttributions: readonly PublicAuditCaptureAttributionV2[];
      stage: "consent" | "checkpoint" | "projection" | "cleanup";
      causeCode: PublicAuditCaptureSessionCauseV2;
    };
```

El agregador estricto de siete checkpoints se invoca solo si existen los siete
DTOs reales, válidos y correlacionados. Si falta uno, la sesión devuelve
`status:"incomplete"` sin bundle ni llamada al agregador/scorer. Si hay siete
DTOs reales pero el bundle determina `captureComplete:false`, la sesión devuelve
`status:"incomplete"` con checkpoints y causa; no entrega el bundle a ningún
scorer. Solo un bundle con `captureComplete:true` se devuelve como
`status:"complete"`. Ningún caller puede emitir o persistir una nota con un
resultado incompleto. La API y la persistencia de informes parciales quedan
fuera de esta feature.

Un checkpoint real puede estar presente con cobertura incompleta; eso no crea
las atribuciones ausentes. Si una interrupción de usuario, pérdida de lease,
deadline, cuota, error de protocolo o cleanup impide terminar, la unión parcial
incluye etapa y causa estable. Los errores esperados no se sustituyen por
`status:"complete"`, defaults ni checkpoints vacíos.

## Transiciones y cleanup

| Estado | Entrada | Resultado/estado siguiente |
| --- | --- | --- |
| No iniciado | `start` válido | Abrir una Page/contexto/CDP; después `ready`. |
| Ready, reject | solicitud host checkpoint 0 | Activar atribución inicial; emitir hechos iniciales; recibir prompt/imágen/decisión; emitir hecho tipado de acción y completion 0. |
| Esperando prompt | prompt con imagen disponible | Correlación exacta; Luna una vez; una decisión estructurada; el executor valida acción local. |
| Esperando prompt | imagen no disponible o decisión no autorizante | `noAction`; emitir resultado consentimiento incompleto; completar 0 incompleto; detener rama, nunca 1. |
| Checkpoint 0 completo | hecho consentimiento `applied` y cobertura requerida completa | Permitir que el host, después de la composición/DNS inicial, solicite índice 1. |
| Checkpoint 0 completo | hecho consentimiento `not_applied` o `uncertain` | Marcar `consent` incompleto; cierre normal tras cleanup; índice 1 prohibido. |
| Esperando checkpoint 1 | solicitud índice 1 con acción aplicada | Actualizar contexto DNS `rejected/after_action`; emitir snapshot posterior retenido, hechos y completion 1. No navegar ni reabrir Page. |
| Cualquier estado no terminal | abort/error/deadline/cuota/protocolo | Descartar resultados tardíos y limpiar; no emitir checkpoint posterior. |
| Rama reject detenida tras un índice 0 real e incompleto, sin reserva/prompt pendiente | close | Cleanup real; permitir `closed` y EOF limpio, con el índice 1 ausente explícito y resultado de sesión incompleto/no puntuable. |
| Todos los checkpoints requeridos de la rama | close | Detach CDP, cerrar Page/context/browser y proceso, confirmar recursos Docker, después `closed` y EOF limpio. |

Un error de proyección o cleanup no se transforma en una observación vacía.
Cleanup tiene propietarios explícitos:

- runtime executor: detach CDP, cerrar Page y BrowserContext;
- entrypoint executor: cerrar el Browser de Playwright, pipes y handler de
  señal; espera la promesa de cleanup antes de salir;
- adapter host: cierre/abort duplex idempotente y validación de EOF/exit;
- opener host: DNS y recursos Docker creados para el run, retirados por nombres
  y labels de la ejecución.

El cierre del adapter es idempotente. Después de abort/terminación no vuelve a
solicitar un `close` normal ni declara `closed`; espera el proceso terminado y
permite al opener completar la eliminación de recursos. La confirmación
entregada a `bridge.close` verifica cleanup real; no usa `true` constante. La
eliminación posterior duplicada del mismo recurso por el opener solo se acepta
cuando confirma que ya no existe el recurso exacto de esta ejecución.

## Seguridad, límites y exclusiones

- Un solo proceso de navegador y Page por rama; una sola reserva pendiente a la
  vez; ledger de 16 MiB por análisis y presupuestos de filas compartidos.
- Todo payload se sanea y valida antes de la proyección host. No se conservan
  imágenes, DOM, texto raw, cookies con valor, headers completos, URLs con
  query/fragment ni secretos.
- Nunca se accede a Luna desde el contenedor. El host envía a Luna solo el
  prompt e imagen saneados aprobados por el coordinador existente.
- No se altera el algoritmo de captura ni la autorización local del clic de
  `createPublicAuditCaptureRejectBranchRuntimeV2`.
- No se altera `accept_withdraw`, el executor V1, la auditoría privada, la API,
  persistencia, certificación, sello o scheduler.
- No conectar este flujo a procesamiento productivo hasta que pasen las
  pruebas contractuales y el laboratorio Chromium V2 propietario.

## Aceptación TDD e integración

### Contratos y proyector

- Cada source acepta solamente su DTO exacto; se rechazan claves desconocidas,
  JSON con claves duplicadas, payloads raw, source/atribución incorrecta,
  sequence duplicada, causa no permitida y cobertura ausente.
- La cobertura vacía se representa explícitamente como complete/incomplete;
  una lista sin filas nunca define por sí sola cobertura completa.
- Frames, `counts`, cobertura, consentimiento y DTO proyectado coinciden fila
  por fila. Datos DNS se asocian al mismo checkpoint y nunca se duplican.
- Límites de JSON, rows, dimensiones y ledger se aplican antes de asignar
  copias, parsear o reservar objetos host. Exhaustion produce incompleto/error
  estable y cleanup.
- Round-trip fixtures cubren filas válidas de cada source que el DTO V2 expone,
  filas límite, orden de secuencia, fuente vacía, causa de cobertura y source
  no soportada; ningún dato no mapable se descarta silenciosamente.

### Orquestación host/session

- Prueba con bridge falso y reloj inyectado que confirma orden exacto:
  contexto DNS initial → capture index 0 → prompt/image correlacionados → Luna
  simulada una vez → decisión → consent action fact → completion 0 → DNS
  rejected → solicitud index 1 solo si outcome=applied → completion 1.
- Imagen ausente, `noAction`, Luna incierta/no disponible, control stale,
  acción no aplicada/incierta, prompt duplicado o atribución mismatched nunca
  solicitan índice 1.
- Confirma que el flujo reusa un proceso, Page, BrowserContext y sesión CDP;
  el capturador DNS recibe `setContext` y `readFacts` por checkpoint en el orden
  indicado.
- Prueba de sesión completa permite invocar el agregador solo con siete
  checkpoints reales. Prueba parcial de rechazo conserva solo checkpoint 0
  real, registra checkpoint 1 ausente, ejecuta sin cambios la rama
  `accept_withdraw`, devuelve `status:"incomplete"` y no llama agregador ni
  scorer. No hay DTO sintético para la atribución ausente.
- Siete DTOs reales con cualquier fuente esencial incompleta producen el
  resultado de sesión `incomplete`; ningún caller recibe un bundle completo ni
  llega a score.
- Timeout durante Luna/frame/DNS, cancelación, pérdida de lease, agotamiento de
  cuota, EOF truncado, fallo de proyección y cleanup fallido comprueban etapa,
  causa, no acción tardía, no checkpoint 1 y cleanup idempotente. Cleanup
  fallido reemplaza el resultado como causa primaria de cierre.
- Cleanup normal espera detach, Page/Context/Browser, proceso y recursos Docker;
  aborto no finge el acknowledgement normal `closed`.
- El opener inyecta el mismo `now()` monótono en sesión, bridge y cliente de
  proceso. El default de producción usa `Number(process.hrtime.bigint() /
  1_000_000n)` en el Worker Linux que comparte kernel con el contenedor. No se
  compara un `performance.now()` de un proceso con el deadline absoluto del otro.

### Puertas y documentación

- Pruebas unitarias de DTO/coordinador/bridge, pruebas de contrato de frames,
  integración Worker sesión→adapter→bridge, typecheck, lint y
  `git diff --check` pasan.
- Ejecutar localmente antes de CI. Las pruebas de chromium LAB posteriores
  validan una página sintética, una acción inequívoca, caso sin acción, DNS
  atribuido a los dos checkpoints y cleanup. No invocar la API real de Luna.
- Documentar el contrato y comportamiento terminado para personas en `doc/` y
  retirar de `wanna-bes.md` solo las ideas que este incremento implemente.
- Esta feature define e integra host/session projection; por sí sola no acredita
  la captura de browser end-to-end ni permite despliegue. El entrypoint V2 y el
  LAB final son puertas separadas del plan.
