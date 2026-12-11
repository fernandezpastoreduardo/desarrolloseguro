# Ejecución y ensamblaje del worker público (DTO v2)

## Alcance

Define el incremento T12-C3 para conectar, dentro de un processor público
aislado, los contratos de captura de consentimiento, rendezvous, observaciones
deterministas, fuentes y Luna. El perfil se mantiene como `public-audit-v1`;
el resultado de este incremento es un `PublicAuditRunV2` y un
`PublicAuditPublishedReportV2` validados en memoria,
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
- El protocolo bridge público que ejecuta dos sesiones Chromium independientes
  y secuenciales: `reject` y `accept_withdraw`. El driver Chromium actual abre
  una sesión/contexto y no implementa por sí solo ambas ramas. C3 debe
  orquestar dos invocaciones branch-scoped conforme a
  `public-audit-capture-coordinator-worker-bridge-v1.md`; no debe presentar el
  driver actual como una sesión comparativa ya integrada.
- `PublicAuditCaptureDeterministicFactsV1` y
  `projectPublicAuditCaptureDeterministicObservationsV1`.
- El contrato de salida agregado
  [`public-audit-capture-deterministic-facts-v2.md`](public-audit-capture-deterministic-facts-v2.md).
  Facts V1 y sus parsers permanecen intactos; el ensamblador produce facts V2
  desde los resultados validados de ambas ramas.
- `PublicAuditSourceRegistryV1`, los validadores de respuesta Luna y
  `createPublicAuditLunaInvestigationFlowV1`.
- Las interfaces de captura/protocolo v1 que producen evidencia interna. El
  ensamblador convierte su salida validada al contrato Run v2 y no publica
  directamente Run v1.
- `parsePublicAuditRunV2` y `parsePublicAuditPublishedReportV2`, que se crean
  en el incremento Core previo según
  [`public-audit-run-report-v2.md`](public-audit-run-report-v2.md). Los parsers
  v1 permanecen estrictos e inalterados para lectura histórica y contratos ya
  publicados.

## Versionado y compatibilidad

La versión del perfil de producto/API no fija la versión de sus DTOs. Run v2
añade `navigationEventsVersion` para redirecciones HTTP y navegaciones de
documento observadas, además de `deterministicMeasurements`. Report v2 conserva
la proyección verificada ligada al Run v2 y la versión de rúbrica aplicada.
La fase interna `after_withdrawal` y su checkpoint de recarga se proyectan
explícitamente al estado de consentimiento `withdrawn` de Run/Report,
preservando fase interna, rama, checkpoint y timestamp como procedencia.
Esta especificación no habilita todavía escritura persistente ni despacho
API/Web por versión. La migración se ejecuta en este orden, antes del corte
público:

1. **Contrato Core previo a C3:** especificar e implementar parsers/tipos
   estrictos RunV2 y ReportV2, y tests de compatibilidad que mantengan RunV1 y
   ReportV1 sin cambios. C3 depende de esos parsers; no se asume que ya existen.
2. **T12-C3:** el processor crea RunV2 y ReportV2 candidatos en memoria y
   valida solo con sus parsers V2. No cambia stores, migraciones, rutas ni UI.
3. **T12-C4:** mediante migración forward-only, persistencia conserva filas
   históricas V1 intactas, las lee con el parser V1 y lee informes nuevos con
   dispatch explícito. Solo nuevos análisis públicos escriben ReportV2; no se
   reinterpreta ni recalcula una fila histórica ni se modifica migration 086
   para cambiar su significado.
4. **T12-D:** API y Web hacen dispatch por la versión persistida y sirven/
   presentan cada DTO con su parser y vista compatibles. La ruta legacy y sus
   consumidores no cambian por este dispatch.
5. **T12-E/corte:** el recorrido PostgreSQL/LAB prueba escritura y lectura V2,
   lectura histórica V1, historial y presentación antes de dirigir solicitudes
   públicas al flujo nuevo.

## Resultado saneado de la sesión de captura

Hoy cada conexión branch-scoped del bridge devuelve snapshots visuales
saneados, pero no entrega los hechos de red agregados al caller terminal;
`PublicAuditCaptureBridgeSessionV1.close()` devuelve `void`. Los snapshots de
navegación completos permanecen en memoria del adaptador. Por ello se pierden
los hechos necesarios para construir facts. C3 debe cerrar esta brecha con un
resultado terminal explícito por rama y un agregado validado, separados del
protocolo de acciones de consentimiento.

El protocolo aprobado tiene dos contextos Chromium secuenciales e
independientes: `reject` y `accept_withdraw`. Ambos visitan la página antes del
consentimiento, por lo que hay dos baselines `before_consent`. El agregado
conserva ambos con su rama; no los deduplica ni descarta uno para ajustarse al
esquema. El driver actual que mantiene una sola sesión por llamada puede ser
reutilizado únicamente como implementación interna de una rama, tras adaptar
su interfaz y asegurar que cada rama abre y limpia su propio contexto.

El resultado terminal incluye como mínimo:

```ts
type PublicAuditCaptureSessionResultV2 = {
  contractVersion: 2;
  analysisId: string;
  runId: string;
  requestId: string;
  requestedHostname: string;
  deterministicFacts: PublicAuditCaptureDeterministicFactsV2;
  captureComplete: boolean;
  captureCauseCode: PublicAuditCaptureCaptureCauseV1 | null;
};
```

Cada conexión Chromium devuelve primero un resultado interno branch-scoped con
los mismos identificadores y su `branch`. Sus hechos solo acreditan las fases y
checkpoints de esa rama; no se fabrican placeholders para la otra rama. El
agregador valida las dos respuestas y construye el
`PublicAuditCaptureSessionResultV2` terminal según
`public-audit-capture-deterministic-facts-v2.md`. La cuota, el deadline y la
correlación se mantienen a nivel de análisis durante ambas conexiones.

La interfaz debe separar la finalización que entrega hechos del cierre
cancelado/de descarte (por ejemplo, `finish(): Promise<Result>` y
`close(): Promise<void>`). `finish()` detiene el observador, toma su snapshot
allowlisted, cierra driver/Chromium y devuelve el resultado solo cuando el
cleanup terminó con éxito. `close()` sin `finish()` descarta las referencias y
no produce resultado publicable. Un fallo de cleanup hace fallar `finish()`;
no se reporta captura completa. Se cumplen además estas reglas:

- El resultado se produce una sola vez, después del cierre y cleanup de ambas
  sesiones. El caller no puede observar un resultado exitoso antes de que el
  driver, Chromium y el observador de red de ambas ramas hayan terminado de
  cerrar.
- `analysisId`, `runId`, `requestId` y `requestedHostname` deben coincidir con
  los valores inmutables de la solicitud reclamada. El parser rechaza
  correlaciones cruzadas, versiones inesperadas, claves adicionales y hechos
  malformados.
- Las fases y checkpoints de cada rama siguen
  `PUBLIC_AUDIT_CAPTURE_EXPECTED_CHECKPOINTS_V1` y el desglose de V2 facts. La
  observación agregada `before_consent` requiere ambos checkpoints `initial`;
  cada uno conserva su propio timestamp y hechos. Los eventos, DNS y TLS
  mantienen sus secuencias originales dentro de la rama; la serialización se
  ordena determinísticamente sin sobreescribirlas. Un checkpoint no observado
  queda incompleto con causa, nunca se fabrica como vacío/completo.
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

Facts V1 no contiene timestamps por evento, DNS o TLS. Facts V2 añade timestamps
UTC medidos por el host a cada hecho observado y conserva los timestamps de los
checkpoints; sus reglas exactas y parser independiente están en
`public-audit-capture-deterministic-facts-v2.md`. El assembler nunca sintetiza
una hora a partir de `startedAt`, `completedAt`, navegador, página o Luna.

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
5. Construir el `PublicAuditRunV2` saneado con las etapas medidas, cadena de
   redirecciones, estados de consentimiento, fuentes y observaciones. Validar
   el objeto con `parsePublicAuditRunV2` antes de Luna.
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
   `parsePublicAuditPublishedReportV2`. Entregarlo al límite C4 junto con la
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
  identifica la interacción del transporte/captura. El processor asigna
  `reportId` al construir y validar el candidato ReportV2; C4 persiste ese UUID
  sin reemplazarlo ni derivarlo. Ningún ID se deriva de otro ni del hostname.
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
