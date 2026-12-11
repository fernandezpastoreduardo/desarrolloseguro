# Ejecución y ensamblaje del worker público v1

## Alcance

Define el incremento T12-C3 para conectar, dentro de un processor público
aislado, los contratos de captura de consentimiento, rendezvous, observaciones
deterministas, fuentes y Luna. El resultado de este incremento es un
`PublicAuditRunV1` y un `PublicAuditPublishedReportV1` validados en memoria,
listos para el límite de persistencia T12-C4.

El trabajo se aplica solo al perfil `public-audit-v1`. No activa el perfil en
producción, no cambia admisión/enqueue ni URLs, no reinterpreta informes
históricos, no modifica scheduler/certificación ni cambia la auditoría privada.
No modifica store, migraciones, rutas ni UI. La persistencia terminal bajo
lease pertenece a T12-C4.

La referencia de estados, límites y comportamiento de captura es
[`public-audit-execution-admission-v1.md`](public-audit-execution-admission-v1.md).
Las interfaces actuales a integrar son:

- `PublicAuditCaptureBridgeSessionV1` y
  `openPublicAuditCaptureBridgeSessionAdapterV1`.
- `PublicAuditCaptureSessionDriverV1`, que mantiene una sola sesión de
  navegador para `before_consent`, `rejected`, `accepted` y
  `after_withdrawal`/recarga.
- `PublicAuditCaptureDeterministicFactsV1` y
  `projectPublicAuditCaptureDeterministicObservationsV1`.
- `PublicAuditSourceRegistryV1`, los validadores de respuesta Luna y
  `createPublicAuditLunaInvestigationFlowV1`.
- `parsePublicAuditRunV1` y
  `parsePublicAuditPublishedReportV1`.

## Resultado saneado de la sesión de captura

Hoy el bridge devuelve la vista y captura visual saneadas por snapshot, pero el
adaptador guarda el snapshot completo de navegación solo en memoria y
`PublicAuditCaptureBridgeSessionV1.close()` devuelve `void`. Por ello se
pierden los hechos de red necesarios para producir el contrato ya existente
`PublicAuditCaptureDeterministicFactsV1`. C3 debe cerrar esta brecha con
resultados explícitos por rama y un resultado terminal agregado, separados del
protocolo de acciones de consentimiento.

El flujo tiene dos contextos Chromium secuenciales e independientes: `reject`
y `accept_withdraw`. Ambos visitan la página antes del consentimiento, por lo
que hay dos baselines `before_consent`. El agregado conserva ambos con su rama;
no los deduplica ni descarta uno para ajustarse al esquema.

El resultado terminal incluye como mínimo:

```ts
type PublicAuditCaptureSessionResultV1 = {
  contractVersion: 1;
  analysisId: string;
  runId: string;
  requestId: string;
  requestedHostname: string;
  deterministicFacts: PublicAuditCaptureDeterministicFactsV1;
  captureComplete: boolean;
  captureCauseCode: PublicAuditCaptureCaptureCauseV1 | null;
};
```

La conexión Chromium devuelve primero un resultado interno por rama con los
mismos identificadores más `branch: "reject" | "accept_withdraw"`. Sus hechos
solo acreditan los checkpoints de esa rama; los placeholders de otras fases
no se interpretan como evidencia. El agregador valida ambos resultados y
construye el `PublicAuditCaptureSessionResultV1` terminal. Los metadatos de red
incluyen `branch` para conservar los dos baselines `before_consent` y
atribuirlos sin ambigüedad.

La interfaz debe separar la finalización que entrega hechos del cierre
cancelado/de descarte (por ejemplo, `finish(): Promise<Result>` y
`close(): Promise<void>`). `finish()` detiene el observador, toma su snapshot
allowlisted, cierra driver/Chromium y devuelve el resultado solo cuando el
cleanup terminó con éxito. `close()` sin `finish()` descarta las referencias y
no produce resultado publicable. Un fallo de cleanup hace fallar `finish()`;
no se reporta captura completa. Se cumplen además estas reglas:

- El resultado se produce una sola vez, después del cierre y cleanup de la
  sesión. El caller no puede observar un resultado exitoso antes de que el
  driver, Chromium y el observador de red hayan terminado de cerrar.
- `analysisId`, `runId`, `requestId` y `requestedHostname` deben coincidir con
  los valores inmutables de la solicitud reclamada. El parser rechaza
  correlaciones cruzadas, versiones inesperadas, claves adicionales y hechos
  malformados.
- Las cuatro fases llevan checkpoints según
  `PUBLIC_AUDIT_CAPTURE_EXPECTED_CHECKPOINTS_V1`: captura inicial; resultado
  tras rechazo; resultado y recarga tras aceptación; resultado y recarga tras
  retirada. `before_consent:initial` representa dos observaciones, una por
  rama, y solo es completo si ambas terminaron. Cada evento, resolución DNS y
  conexión TLS conserva `branch` (`reject` o `accept_withdraw`). El agregador
  valida la secuencia, renumera eventos/conexiones de forma estable y no
  colapsa las dos visitas. Un checkpoint no observado queda incompleto con
  causa, nunca se fabrica como vacío/completo.
- La captura proyecta solo metadatos allowlisted del observador: hostname,
  esquema, tipo de recurso, secuencia, estado HTTP, destino de redirección,
  cabeceras de seguridad resumidas, resultados/cantidades/clases de DNS y
  metadatos TLS. No devuelve URL completa, query, fragmento, dirección IP,
  cookie, nombre/valor de almacenamiento, cabeceras arbitrarias, cuerpos,
  formularios, frame WebSocket ni bytes de respuesta.
- Los hechos permanecen efímeros. No se escriben en disco, logs, DB ni Luna
  como originales. El límite de 16 MiB por análisis se aplica a la captura
  agregada de las cuatro fases; al agotarse se cierra la sesión y la cobertura
  queda incompleta con `capture_budget_exceeded`.
- La ausencia de eventos no significa ausencia de tráfico si el observador o
  checkpoint está incompleto. Fuentes `network`, `dns`, `tls` y `headers`
  informan su estado y causa individualmente.
- Redirects solo se siguen cuando la autorización de destino para cada salto
  lo permite. El resultado conserva una cadena comprobable desde hostname
  solicitado hasta destino final. La API y el informe vinculan el resultado al
  dominio solicitado; no elevan una IP a empresa, servicio o jurisdicción.
- La secuencia de consentimiento se limita a las acciones explícitas y
  revalidadas del protocolo existente. No se envían formularios, altas,
  pagos, mensajes, suscripciones ni operaciones destructivas. Si una futura
  comprobación requiere introducir datos sintéticos, será un contrato separado
  con límites y acción revalidada; C3 no inventa interacciones genéricas.

El productor de este resultado adapta los snapshots de navegación observados
por la sesión al contrato de hechos existente; no cambia el significado de los
proyectores ni permite que Luna calcule DNS/TLS/HTTP/cabeceras. Los proyectores
se ejecutan después de validar los hechos. Una violación del contrato produce
`failed` con causa de protocolo; un hecho ausente permitido produce
`incomplete`/`unknown` y diagnóstico seguro.

El contrato de hechos deterministas actual no contiene timestamps de pared por
evento, DNS, TLS o checkpoint. El assembler no puede asignarles `startedAt`,
`completedAt`, la hora final ni una hora estimada. Antes de ensamblar
observaciones publicables, el productor debe extenderse aditivamente para
conservar instantes UTC realmente medidos por evento/checkpoint, validarlos y
mantener su correlación con la evidencia saneada. La especificación de esa
extensión precede a su código y conserva compatibilidad solo dentro del
contrato nuevo versionado.

El processor fija una sola marca UTC `startedAt` para el intento antes de
iniciar resolución/captura y la reutiliza en su Run previo a Luna y en el Run
final. Cada Run recibe un `completedAt` nuevo, medido justo antes de validarlo;
el timestamp de cada observación y etapa debe quedar dentro de ese intervalo.
Un Run previo a Luna termina antes de invocar el modelo, mientras que el Run
final termina después. No se asigna `startedAt` al ensamblar si eso lo situaría
después de los checkpoints de captura.

Los ensambladores reciben el resultado tipado de
`PublicAuditLunaInvestigationFlowV1`, no `unknown`. Solo se incorporan
propuestas que ya pasaron sus parsers y validación de referencias contra el
run/registro; los resultados de herramientas (incluida inspección visual de
consentimiento) no se convierten en hechos si no aportan evidencia tipada y
correlacionada.

El processor posee el asignador de IDs del intento. Genera un `reportId`
UUIDv4 cuando construye el candidato y ese mismo ID queda en el informe que C4
valida y persiste atómicamente. C4 no reemplaza ni deriva el identificador.
Cada referencia de evidencia y hallazgo se genera de forma única y el
assembler valida que no queden referencias huérfanas.

Los controles deterministas DNS/TLS/HTTP/cabeceras reportan observaciones
técnicas con sus estados, evidencia y causa, pero no producen por sí solos un
hallazgo ni una penalización. En particular, un `fail` aislado no afecta la
nota: el informe conserva el dato técnico y la causa. Solo una regla separada,
versionada y respaldada por evidencia suficiente puede convertir una conducta
observada en hallazgo puntuable. Un problema del capturador o de la fuente se
representa como `unknown`/incompleto con su causa, nunca como `fail` del
dominio. Un incumplimiento legal requiere evidencia y fuentes jurídicas según
el contrato legal; no se infiere de un fallo técnico.

El estado HTTP observado de la URL solicitada (incluido `404`) y cada salto
medido se conservan como hechos potencialmente relevantes; no hay una exclusión
general de perjuicio para los 4xx/5xx. La captura del piloto no rastrea enlaces
`<a>` del DOM: la relación entre un enlace interno y su destino 404, así como la
evaluación sistemática de redirecciones JavaScript desde esos enlaces, quedan
pospuestas en `wanna-bes.md`. Si la URL solicitada o una navegación observada
responde `404` y después navega por JavaScript, el informe debe conservar ambos
hechos correlacionados. Puede describir perjuicio de navegación con evidencia
directa; no afirma intención de cebo de indexación sin contexto adicional.

## Processor público y composición

La composición construye un processor, store de jobs, runtime de captura,
fuentes registradas, Luna y ensamblador públicos dedicados. No reutiliza
`ScanJobProcessor`, `CatalogAwareScanExecutor`,
`ProcessorAuditorScanExecutor`, `sanitizeScanObservations`, `evaluateVerdict`,
`completeScan` ni el store legacy para ejecutar o finalizar un perfil público.
No selecciona ruta por hostname: incluso `grumphya.com` en perfil público
permanece separado de la auditoría privada.

El processor recibe una claim pública con `analysisId`, hostname canónico,
target admitido, perfil y token de lease opaco. Crea un `runId` nuevo por
intento y un `requestId` nuevo para la captura. El contexto inmutable de
ejecución conserva la tupla `(analysisId, runId, requestId, hostname)` hasta
terminar. No copia el token a navegador, Luna, informe, logs o diagnósticos.

Secuencia obligatoria:

1. Validar la claim y registrar `target_resolution`; normalizar el hostname
   inicial y resolverlo con el componente restringido antes de conectar. La
   resolución inicial no sigue redirects ni predice el destino del navegador.
   La política de egress valida cada hostname de destino dentro del proxy antes
   de permitir la petición redirigida.
2. Abrir la captura aislada con deadline y señal combinada de cancelación por
   expiración y pérdida de lease. Correlacionar la señal de readiness del
   rendezvous una vez con `analysisId` y el requestId esperado.
3. Completar la sesión de consentimiento y solicitar su resultado terminal;
   esperar cleanup. Validar toda la tupla de correlación, fases, checkpoints,
   presupuestos y cobertura.
4. Proyectar DNS, TLS, HTTP y cabeceras en código determinista. No llamar a
   Luna para rellenar esas observaciones. Conservar causas por etapa/control.
5. Construir el `PublicAuditRunV1` saneado con las etapas medidas, cadena de
   redirecciones, estados de consentimiento, fuentes y observaciones. Validar
   el objeto con `parsePublicAuditRunV1` antes de Luna.
6. Si la cobertura permite interpretación, formar la entrada Luna con la
   proyección allowlisted existente y ejecutar
   `createPublicAuditLunaInvestigationFlowV1` usando el único modelo de
   producción configurado para Luna. El broker solo puede recuperar fuentes
   registradas, pedir una comprobación/re-evaluación permitida o inspeccionar
   consentimiento mediante controles cerrados. No amplía permisos de red.
7. Validar la respuesta estructurada, referencias, fase, certeza, entidades y
   catálogos con los parsers existentes. Usar Luna como propuesta de
   interpretación, no como prueba ni como texto publicable arbitrario. La
   identidad de host/servicio/empresa/jurisdicción requiere evidencia atribuida
   y fuentes compatibles; una IP o texto del sitio por sí solos no la acreditan.
8. Ensamblar candidato de informe a partir de run validado, observaciones,
   propuestas Luna validadas, evidencias saneadas y fuentes; pasar
   `parsePublicAuditPublishedReportV1`. Entregarlo al límite C4 junto con la
   tupla y lease vigente; no escribir ni finalizar directamente desde C3.

Los módulos separan al menos: ciclo de vida/lease, invocación de captura,
proyección determinista, interpretación Luna y ensamblaje DTO. Cada uno tiene
contrato ejecutable por separado; la composición no reproduce las reglas
internas de cada módulo.

## Cancelación, correlación y estados

- El plazo total del intento está limitado a `RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS`
  (435 s), no al sublímite de captura de 120 s. El límite total no puede
  superar los 600 s máximos de lease; la captura y cada llamada Luna conservan
  sus propios sublímites. El processor renueva la lease cada 10 s como máximo
  con una sola renovación en vuelo. El deadline se combina con cancelación
  externa y pérdida de lease; cada causa conserva un diagnóstico cerrado.
  Tras abortar, cleanup no hereda esa señal: el processor espera hasta 5 s,
  usando el margen entre el timeout del coordinador y su timeout de cliente.
  Una sesión o lease que no cierre o rechace en ese margen produce un
  diagnóstico de cleanup y nunca un DTO publicable.
- Solo una lease vigente inicia captura. Renovación periódica y cancelación
  usan el store público dedicado. Si falla la renovación, el processor aborta
  captura y Luna, espera cleanup y no entrega un resultado publicable ni
  termina la lease perdida.
- `analysisId` identifica el job; `runId` identifica un intento; `requestId`
  identifica la interacción del transporte/captura; `reportId` se asigna al
  resultado terminal en C4. Ningún ID se deriva de otro ni del hostname.
- Readiness duplicado, señal tardía, frame/snapshot/acción duplicada o IDs
  cruzados fallan cerrado con `capture_protocol_failed`. La sesión no se
  reutiliza en otro job ni se reintenta con IDs anteriores.
- `complete` requiere todos los controles esenciales completos, run y DTO
  válidos, interpretación requerida validada y transferencia exitosa al límite
  C4. `incomplete` se permite si existe un informe válido que explique etapa,
  causa y cobertura faltante; no lleva cifra cuando falta observación esencial.
  `failed` se reserva para un error que impide construir un informe válido.
- Las causas son códigos cerrados ligados a etapa. Errores de cada observador,
  fuente, Luna, parser o cleanup se conservan sin sustituirlos por valores por
  defecto. Diagnósticos/logs no contienen lease, URL, IP, cookie, cabecera,
  cuerpo, prompt, excepción textual ni frames.
- Captura, herramienta de fuentes y Luna reciben solo su mínimo de datos. No
  hay lectura de secrets del sitio ni envío real de formularios. La salida del
  modelo, HTML/DOM no confiable y fuentes externas se tratan como entrada no
  confiable; prompt injection no puede cambiar instrucciones, herramientas,
  scopes, destinos ni acciones.

## Aceptación TDD

1. El parser del resultado por rama acepta solo su escenario y
   fases/checkpoints válidos o incompletos. El agregador requiere exactamente
   `reject` seguido de `accept_withdraw`, correlaciona análisis/run/request/
   hostname, conserva ambos baselines y rechaza replay, tercera conexión,
   secuencia fuera de orden, claves extra y fases/checkpoints cruzados. El
   processor recibe solo el resultado agregado.
2. Pruebas del bridge demuestran que los hechos terminales contienen solo
   campos allowlisted y que redacción excluye URLs con query/fragment, IP,
   cookies, almacenamiento, cabeceras arbitrarias, cuerpos y frames. No se
   devuelve éxito antes de concluir cleanup.
3. Fixtures de las cuatro fases producen observaciones deterministas iguales
   para DNS/TLS/HTTP/cabeceras; cada checkpoint o fuente ausente conserva su
   causa y produce cobertura incompleta, no una conclusión negativa.
4. Integración de consentimientos valida before/reject/accept/reload/withdraw/
   reload en una sesión y navegador; errores o acciones inciertas no inventan
   estados aplicados. No se hace submit de formularios ni acciones reales.
5. Prueba del processor recorre claim → lease → readiness → captura →
   proyectores → fuentes/Luna (fixture) → run → DTO → entrega a C4. El mismo
   caso verifica que ningún componente privado/legacy se invoca para perfiles
   públicos incluidos `grumphya.com` y `desarrolloseguro.org`.
   Comprueba además que el `startedAt` único se toma antes de resolver el
   destino y abrir captura, y se reutiliza sin cambios en el Run pre-Luna y el
   Run final. Ambos `completedAt` se miden por separado inmediatamente antes
   de validar cada Run; el pre-Luna valida antes de invocar Luna y el final
   después.
6. Pruebas adversariales cubren doble readiness, IDs cruzados, fase/checkpoint
   fuera de orden, respuesta Luna con referencias o entidades no sustentadas,
   host/IP interna tras redirect, prompt injection en texto de página/fuente,
   deadline, pérdida de lease, cleanup fallido y cuota de 16 MiB agotada.
   En todos los casos se verifica diagnóstico y estado final de cada etapa.
7. El recorrido reporta `incomplete` con causa concreta y sin score cuando
   falla una observación esencial; una falla que imposibilita DTO válido queda
   `failed` sin reportId. No se persiste ni imprime evidencia bruta.
8. Suite Worker, typecheck, lint, build, contratos, integración bridge,
   PostgreSQL C4, laboratorio de captura privado y revisión local Sonar pasan.
   Lighthouse aplica cuando C3 cambie una vista de producto. No se añade
   dependencia.

## Límites

C3 no conecta la ruta HTTP de admisión, no elige ni normaliza query/fragment,
no crea persistencia terminal, no cambia el API/UI, no migra informes, no
activa solicitudes públicas en producción, no configura nuevas credenciales de
producción y no modifica la auditoría privada ni scheduler/certificación.
Implementación de C4 y recorrido C5 deben verificar transacción/idempotencia,
ACL, retención, historial y resultados terminales de extremo a extremo antes
del corte.
