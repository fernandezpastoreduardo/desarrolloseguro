# Estados HTTP y redirección de la navegación solicitada v1

## Alcance

Define un incremento TDD para conservar en la auditoría pública el resultado
HTTP de la URL solicitada y el destino efectivo observado si la página cambia
de navegación, incluidas las navegaciones iniciadas por JavaScript que Chromium
revele mediante CDP.

Este contrato se limita a cada navegación de documento principal iniciada por
el navegador de captura en `https://<hostname>/` y a los cambios de documento
que Chromium observe en los checkpoints existentes de los cuatro estados de
consentimiento: `before_consent`, `rejected`, `accepted` y
`after_withdrawal`. El contrato de captura vigente asigna a estos estados los
checkpoints `initial`, `after_action` y `after_reload` aplicables a cada rama.
Cada evento se atribuye a la rama, fase y checkpoint exactos en los que
Chromium lo observó; no se infiere su fase desde la navegación anterior. Esto
no añade checkpoints ni amplía la ventana de observación. No rastrea enlaces
del DOM, no hace clic en enlaces de contenido ni visita otras páginas. El
rastreo de enlaces DOM queda aplazado.

No modifica rutas de admisión, aislamiento, reglas de certificación, scheduler,
auditoría privada ni retención. No añade dependencias. Los facts viven solo en
memoria, se sanea la salida y no se conserva HTML, cuerpo, URL completa, path,
query, fragmento, cabeceras arbitrarias ni stack de CDP.

## Hechos que se deben conservar

El productor de navegación mantiene una secuencia por rama, fase y checkpoint
con los eventos del documento principal que Chromium observó:

- solicitud inicial exacta al hostname solicitado;
- respuesta HTTP de cada documento, incluido cualquier status `400–599` como
  `404`, sin convertirlo en error del capturador;
- redirects HTTP con status, hostname de origen y destino, esquema y la
  relación `redirectResponse` de CDP;
- una navegación posterior del frame principal como evento separado, aun
  cuando no proceda de un redirect HTTP;
- hostname y esquema finales efectivos de Chromium al cerrar el checkpoint de
  observación.

Para correlacionar sin publicar datos crudos, el adaptador puede usar durante
la sesión `requestId`, `frameId`, `loaderId`, secuencia sintética y orden de
eventos de CDP. La proyección pública conserva solo referencias sintéticas y
campos allowlisted: fase/checkpoint, secuencia de documento, status, host,
esquema, tipo de transición, iniciador categórico allowlisted y hora UTC
medida. Los identificadores CDP crudos son efímeros y nunca salen del proceso
capturador.

El DTO nuevo publica la navegación inicial de cada rama de `before_consent` y
cualquier nueva navegación principal iniciada dentro de los checkpoints de
captura de las cuatro fases; así no fusiona los dos baselines independientes.
Cada intento queda asociado al hostname solicitado, rama, fase y checkpoint
dentro del mismo informe. Los eventos de una navegación posterior conservan
además la fase/checkpoint en que fueron observados. La cronología usa una
colección versionada `documentNavigations` para transiciones de
documento que no son redirects HTTP y `redirectChain` exclusivamente para
saltos HTTP 3xx. Ambas conservan el orden observado sin publicar una URL con
path/query ni atribuir el hostname final a una empresa o servicio. La
presentación puede agrupar saltos habituales conforme a
`public-audit-report-presentation-v1.md`, pero no los elimina de los datos
validados del informe.

Cada `navigationId` es un UUIDv4 asignado por el host para un intento dentro
del análisis; nunca reutiliza un ID CDP. Las colecciones admiten como máximo
400 intentos, 400 redirects y 400 navegaciones de documento por análisis.
`sequence` es un entero positivo de hasta 400, único y creciente dentro de
cada `navigationId` al combinar ambas colecciones. El parser reconstruye solo
las claves permitidas y rechaza IDs/refs duplicados y cardinalidad superior.

## Distinguir redirects HTTP de navegación JavaScript

- En el límite del capturador, un redirect HTTP se acredita únicamente cuando
  CDP lo representa como
  `redirectResponse` de la solicitud previa y la solicitud siguiente
  corresponde al destino observado. Se conserva status y continuidad host /
  esquema en `redirectChain`; cada salto tiene una secuencia y hora de
  observación medidas.
- En el límite del capturador, una navegación atribuida a JavaScript requiere
  una nueva solicitud de documento
  principal para el mismo `frameId`, correlacionada con un nuevo `loaderId` y
  una respuesta posterior dentro del checkpoint. Si CDP expone
  `Network.Initiator.type`, solo se conserva el valor categórico allowlisted
  (por ejemplo `script`); no se conserva stack, código, función ni URL del
  iniciador. Se añade a `documentNavigations`, nunca a `redirectChain`.
- El nuevo documento no se etiqueta como redirect HTTP. Si falta el iniciador
  o no puede probarse la correlación, se informa una navegación posterior
  observada con causa/iniciador `unknown`; no se infiere que JavaScript la
  causó.
- Solo se afirma el destino efectivo que Chromium observó antes del cierre del
  checkpoint. Una navegación que podría ocurrir después queda fuera de
  cobertura; no se afirma que no exista.
- Una respuesta `404` seguida por otro documento conserva ambos hechos y su
  orden. La sola sucesión no prueba intención de engañar, indexación en Google
  ni “cebo”; esos términos no se presentan como hechos acreditados a partir de
  status, iniciador script o cambio de host por sí solos.

## Separación de observación y perjuicio

El status, transición, iniciador categórico y destino son hechos técnicos. Un
`404` real de la URL solicitada no es un fallo interno del auditor: el
capturador debe conservarlo como respuesta observada y distinguirlo de timeout,
DNS/TLS fallido, protocolo inválido o cleanup fallido. Un fallo de observación
del auditor permanece `unknown`/incompleto con su causa y no se convierte en
una conclusión sobre el sitio.

Un `404` del documento solicitado puede acreditar un perjuicio de disponibilidad
o experiencia para quien abre ese dominio; una respuesta 404 no acredita por
sí sola infracción legal ni intención de conseguir indexación para redirigir
después. Una redirección JavaScript observada es un segundo hecho, no una
intención. Solo se convierte en hallazgo puntuable cuando una regla
versionada de perjuicio evalúa esos hechos correlacionados y su consecuencia
con evidencia suficiente. La sospecha de cebo SEO permanece como candidata y
no penaliza. No se asigna gravedad legal ni se menciona una infracción legal
sin evidencia y fuente jurídica específicas.

Si una misma secuencia acredita perjuicio de disponibilidad y una consecuencia
más grave por redirección engañosa, se agrupan como el mismo hecho causal y se
aplica una sola penalización base, la de la consecuencia acreditada más grave.
Una repetición o distribución adicional solo puede activar la penalización de
escala si hay evidencia separada y cumple la regla de escala vigente; no se
cuenta un mismo destino/redirección dos veces.

## Contrato de salida y compatibilidad

La implementación crea `PublicAuditRunV2` y
`PublicAuditPublishedReportV2`, con `navigationEventsVersion:
"public-audit-navigation-events-v1"`, y sus parsers estrictos. Los parsers v1
permanecen sin cambios para leer informes existentes; no se reescriben ni se
reinterpretan. La API/perfil público nuevo debe servir el DTO versionado que
corresponda sin hacer que un informe v1 parezca v2. No se altera el contrato
legacy. Los facts de captura y la proyección determinista también se versionan
aditivamente. Deben conservar una entrada `requestedNavigations` para cada
inicio de navegación principal observado, incluidas las dos entradas basales
`before_consent:initial` (`reject` y `accept_withdraw`), y las dos colecciones
de transición separadas. Un checkpoint que no inicia una navegación nueva no
crea un intento ficticio; los eventos observados en ese checkpoint conservan
su fase/checkpoint y se enlazan al intento activo de la misma rama.

La forma versionada mínima es:

```ts
type PublicAuditNavigationEventsV1 = {
  navigationEventsVersion: "public-audit-navigation-events-v1";
  requestedNavigations: Array<{
    navigationId: string; // referencia sintética efímera, no ID CDP
    branch: "reject" | "accept_withdraw";
    phase: "before_consent" | "rejected" | "accepted" | "after_withdrawal";
    checkpoint: "initial" | "after_action" | "after_reload";
    requestedDocumentHostname: string;
    requestedDocumentStatusCode: number | null;
    requestedDocumentObservedAt: string | null;
    requestedDocumentScheme: "http" | "https";
    finalHostname: string | null;
    finalScheme: "http" | "https" | null;
  }>;
  redirectChain: Array<{
    navigationId: string;
    branch: "reject" | "accept_withdraw";
    phase: "before_consent" | "rejected" | "accepted" | "after_withdrawal";
    checkpoint: "initial" | "after_action" | "after_reload";
    sequence: number;
    observedAt: string;
    fromHostname: string;
    fromScheme: "http" | "https";
    toHostname: string;
    toScheme: "http" | "https";
    statusCode: number; // HTTP 300–399, respaldado por redirectResponse
    destinationStatusCode: number | null;
    destinationObservedAt: string | null;
  }>;
  documentNavigations: Array<{
    navigationId: string;
    branch: "reject" | "accept_withdraw";
    phase: "before_consent" | "rejected" | "accepted" | "after_withdrawal";
    checkpoint: "initial" | "after_action" | "after_reload";
    sequence: number;
    observedAt: string; // requestWillBeSent de una nueva navegación principal
    responseObservedAt: string | null;
    fromHostname: string;
    fromScheme: "http" | "https";
    toHostname: string;
    toScheme: "http" | "https";
    responseStatusCode: number | null;
    initiatorType: "script" | "parser" | "other" | "unknown";
  }>;
};
```

`requestedNavigations` conserva los dos baselines independientes y los
intentos de documento principal iniciados en checkpoints posteriores; nunca
deduplica ramas ni fases. Cada `navigationId` identifica un intento de
navegación principal y no una página adicional explorada por el auditor.
Las combinaciones permitidas de rama/fase/checkpoint son exactamente las del
contrato de captura actual: ambas ramas usan `before_consent:initial`; la rama
`reject` usa `rejected:after_action`; `accept_withdraw` usa
`accepted:after_action`, `accepted:after_reload`,
`after_withdrawal:after_action` y `after_withdrawal:after_reload`. No se admite
un checkpoint que no exista en la captura ligada.
En los intentos iniciales `before_consent:initial`,
`requestedDocumentHostname` debe ser exactamente el hostname introducido y
`requestedDocumentScheme` es `https`. En checkpoints posteriores, esos campos
describen el host/esquema de la solicitud de documento que inició el intento,
sin exponer path ni query. `requestedDocumentStatusCode` y
`requestedDocumentObservedAt` son
ambos null solo si no hubo respuesta; una ausencia de respuesta no se
representa como 404. Para un intento completo, la primera respuesta y el
hostname/esquema final deben estar observados. Los dos intentos iniciales
`before_consent:initial` son obligatorios y permanecen independientes. El
`finalHostname`/`finalScheme` top-level del Run y Report v2 representa el
resultado de esos dos intentos iniciales, no una navegación posterior a una
acción de consentimiento. Solo puede ser no-null si ambos baselines completos
concuerdan; si no concuerdan o la observación esencial de uno falta, queda
null, el estado es `incomplete` y el score es no evaluable. Los parsers v2
incorporan esta forma dentro de Run y Report, y el parser de Report compara la
colección exactamente con la del Run ligado.

## Validación de continuidad en Run y Report

La colección es una proyección independiente del `timeline` de etapas: las
etapas `navigation`, `capture` y `consent` son estados agregados y no contienen
orden, endpoint ni transición suficiente para probar continuidad del
documento. Ningún parser debe usar el timeline de etapas como sustituto.

La validación se divide en dos límites. Antes de descartar los eventos CDP, el
capturador comprueba `requestId`, `frameId`, `loaderId`, `redirectResponse`,
correspondencia de solicitud/respuesta y fase/checkpoint contra el snapshot
que recibió; solo después proyecta campos saneados. Core no recibe ni pretende
validar evidencia CDP cruda. Los parsers Core de Run v2 y Report v2 validan
campos allowlisted, coherencia, referencias y continuidad de la proyección
saneada; el parser de informe compara esa proyección exactamente con el Run
ligado. No concatena los dos baselines ni mezcla una secuencia de una rama con
la otra:

1. Asocia cada transición a exactamente un `navigationId` de
   `requestedNavigations`; rechaza refs huérfanas, duplicadas o de otra rama.
   Cada intento declara rama, fase y checkpoint iniciales válidos. Cada evento
   declara rama, fase y checkpoint de observación válidos para esa rama y debe
   enlazarse a un checkpoint presente en la captura. El primer intento de
   cada rama en `before_consent:initial` empieza en el hostname y esquema
   solicitados por el navegador. En intentos posteriores, comienza en el
   `requestedDocumentHostname`/`requestedDocumentScheme` saneado de ese
   intento. Su final es el hostname/esquema observado en ese intento.
2. Une `redirectChain` y `documentNavigations` de un mismo `navigationId` por
   `sequence`. Las secuencias son enteros positivos, únicas en ese conjunto y
   estrictamente crecientes en el orden serializado; los timestamps son UTC
   canónicos, quedan dentro del intervalo del run y no retroceden al aumentar
   `sequence`.
3. Inicializa el host/esquema actual con los valores del documento inicial del
   intento. Cada evento debe tener `fromHostname` y `fromScheme` iguales a los
   actuales, y entonces avanza a `toHostname` y `toScheme`. El host/esquema
   final del último evento debe coincidir con los valores finales observados
   en ese intento. Si no hay transiciones, esos valores deben coincidir con el
   documento inicial. No se inventa ni publica continuidad de path.
4. Cada elemento de `redirectChain` exige status HTTP 300–399 y una atestación
   saneada emitida únicamente después de la validación CDP en el capturador.
   Allí se exige `redirectResponse` más solicitud siguiente al mismo
   `toHostname` y `toScheme`. `destinationStatusCode`/`destinationObservedAt`
   describen la respuesta del documento destino sin confundirla con el status
   del salto;
   si el destino se observa y es otro redirect, el status debe coincidir con
   el siguiente salto. Un status 404 nunca ocupa el `statusCode` de
   `redirectChain`, pero sí puede ser el `destinationStatusCode`.
5. Cada elemento de `documentNavigations` exige una atestación saneada de nueva
   carga principal que el capturador correlacionó por frame/loader/request
   dentro del mismo checkpoint, sin `redirectResponse` HTTP que ya describa
   ese salto. Un iniciador desconocido se conserva como `unknown`; no se eleva
   a `script`.
   `responseStatusCode` puede ser 404 u otro status HTTP observado.
6. `requestedDocumentStatusCode` pertenece a la primera respuesta de cada
   baseline y no es una transición. Puede ser 404 y no afecta a la
   continuidad de las dos colecciones.
7. La secuencia no necesita ser contigua porque facts de subrecursos pueden
   ocupar secuencias de captura intermedias; sí debe ser única y estrictamente
   creciente en ambas colecciones combinadas. No se admiten huecos que
   contradigan la continuidad de host probada por los eventos.
8. El parser del informe aplica las mismas reglas saneadas que el parser de
   Run y exige igualdad exacta del host/esquema inicial/final, fases,
   checkpoints, secuencias, eventos y marcas
   temporales con el Run saneado al que está ligado. Se rechazan eventos
   duplicados, ciclos no observados, saltos discontinuos, orden temporal
   invertido y campos extra.

El parser v1 conserva sus invariantes actuales: su `redirectChain` antigua
debe bastar para comenzar en el hostname solicitado y terminar en
`finalHostname`. Si la navegación JS cambia `finalHostname`, ese objeto v1 es
inválido; nunca se fuerza ese resultado dentro del shape antiguo. Los redirects
habituales pueden plegarse solo en la vista, según el contrato de presentación,
con acceso a la secuencia completa saneada.

## Aceptación TDD

1. Tests del adaptador CDP prueban en el límite del capturador el caso HTTPS
   200 sin transición, 404 inicial,
   redirect HTTP 301/302 con `redirectResponse`, navegación secundaria de
   frame principal con iniciador `script`, y la secuencia 404 → nueva
   navegación. El 404 se conserva con transporte complete.
2. Tests del adaptador CDP prueban que timeout, DNS/TLS, respuesta ausente, evento CDP
   malformado, evento duplicado, loader/frame cruzado y fallo de cleanup no se
   presentan como status 404 ni como éxito. Los diagnósticos son códigos
   allowlisted.
3. Tests del adaptador verifican la correlación de
   `requestId`/`frameId`/`loaderId` dentro del capturador, la continuidad de
   redirects HTTP y el orden temporal de
   respuestas/documentos. Si falta la evidencia para asociar eventos, la
   transición queda unknown/incompleta, no inferida.
4. Tests de parsers Run v2 y Report v2 verifican la atribución válida a todas
   las combinaciones rama/fase/checkpoint de captura, rechazan eventos cuya
   atribución no coincide con su checkpoint, validan esquemas en cada
   transición, y verifican `redirectChain` HTTP-only,
   `documentNavigations` no-HTTP, secuencias únicas/estrictas por
   `navigationId`, timestamps monotónicos, continuidad combinada desde el
   hostname solicitado a `finalHostname` por cada rama, consenso de hostname
   final entre baselines, asociación exacta report/run y rechazo de un objeto
   v1 cuyo hostname final solo se alcance por JavaScript.
5. Tests con canarios confirman que URL completa, path, query, fragmento,
   cabeceras arbitrarias/Location, body, stack, IDs CDP internos, HTML y
   secretos no aparecen en informe, logs, errores, fixtures publicados ni
   mensajes a Luna. El informe muestra el hostname final del mismo análisis.
6. Tests de scoring: un 404 de la URL solicitada acredita que ese recurso no
   está disponible y puede activar una penalización versionada de
   disponibilidad/calidad; por sí solo no prueba una infracción legal ni una
   afirmación de “cebo”. Candidato/sospecha sobre intención SEO no penaliza;
   el mismo hecho correlacionado aplica solo la consecuencia más grave y la
   escala solo cuenta redundancia independiente acreditada.
7. El recorrido integrado cubre redirects y navegaciones observadas en los
   checkpoints disponibles de `before_consent`, `rejected`, `accepted` y
   `after_withdrawal`, sin inventar navegación cuando no la hubo. Chromium
   fixture HTTPS → CDP → captura saneada →
   facts deterministas → Run v2/Report v2 verifica el status 404 y la
   navegación secundaria en el mismo informe para el hostname solicitado,
   valida la continuidad combinada y no usa timeline de stages como prueba; no
   realiza DOM crawl ni clics. La prueba cubre el límite temporal de
   observación y conserva un diagnóstico si el destino no se alcanza.
8. Typecheck, lint, pruebas del módulo, contrato, integración y laboratorio
   completo pasan; la auditoría privada, scheduler, certificación y las rutas
   legacy conservan sus suites y comportamiento.

## Límites declarados

Esta entrega no detecta enlaces internos rotos, no determina si Google indexó
una URL, no simula un crawler de buscador y no acredita intención. Esas
capacidades quedan fuera mientras siga aplazado el rastreo de enlaces DOM.
Puede demostrar la respuesta —incluida la indisponibilidad HTTP 404— de la URL
solicitada y una navegación de documento posterior que Chromium alcanzó dentro
de la captura acotada.
