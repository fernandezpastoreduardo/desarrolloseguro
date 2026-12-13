# Hechos deterministas de captura pública v2

## Alcance y compatibilidad

Este contrato transporta los hechos allowlisted de captura de ambas ramas de
consentimiento hacia las mediciones del Run v2. Conserva el perfil de producto
`public-audit-v1`; la versión del perfil no se deriva de la versión de este
DTO. No cambia la interpretación de los hechos ni convierte mediciones en
hallazgos.

`PublicAuditCaptureDeterministicFactsV1` y su parser permanecen estrictos e
inalterados. Este contrato se implementa en Core como
`PublicAuditCaptureDeterministicFactsV2` con `contractVersion: 2`; el contrato
actual V1 y su parser son Worker-only. Ningún consumidor debe añadir campos a
V1 ni aceptar ambas formas en un único parser permisivo. Los adaptadores V1
existentes solo se usan donde una integración histórica los exija
expresamente. El ensamblador T12-C3 produce V2 y lo proyecta a `PublicAuditRunV2`.

La captura comparativa consta de dos sesiones Chromium independientes y
secuenciales, ya fijadas por
[`public-audit-capture-coordinator-worker-bridge-v1.md`](public-audit-capture-coordinator-worker-bridge-v1.md):
`reject` ejecuta la visita inicial y el rechazo; `accept_withdraw` ejecuta la
visita inicial, aceptación, recarga, retirada y recarga. Comparten los mismos
`analysisId`, `runId`, `requestId`, hostname solicitado y presupuesto agregado
por análisis. La sesión actual de navegador única no representa este contrato;
se debe adaptar el orquestador al protocolo de dos ramas antes de producir V2.

La fase interna `after_withdrawal` se mapea explícitamente a la fase de
consentimiento pública `withdrawn` de RunV2/ReportV2. La captura conserva su
nombre/checkpoints internos; no se renombran hechos ni timestamps. La fase
`after_withdrawal_reload` permanece como checkpoint de recarga según el
protocolo existente y también proyecta al estado de consentimiento `withdrawn`.

## Forma conceptual

```ts
type PublicAuditCaptureDeterministicFactsV2 = {
  contractVersion: 2;
  analysisId: string;
  runId: string;
  requestId: string;
  requestedHostname: string;
  captureComplete: boolean;
  captureCauseCode: PublicAuditCaptureCaptureCauseV2 | null;
  branches: [
    PublicAuditCaptureBranchFactsV2<"reject">,
    PublicAuditCaptureBranchFactsV2<"accept_withdraw">
  ];
};

// Core owns these V2 types and imports no Worker modules or DTOs. Cause-code
// string literals intentionally match the worker protocol's allowlist.
type PublicAuditCaptureCaptureCauseV2 =
  | "capture_observation_incomplete"
  | "capture_timeout"
  | "capture_protocol_failed"
  | "capture_budget_exceeded";

type PublicAuditCaptureSourceCauseV2 = PublicAuditCaptureCaptureCauseV2
  | "dns_metadata_unavailable"
  | "dns_observation_limit_exceeded"
  | "dns_resolution_blocked"
  | "tls_metadata_unavailable"
  | "tls_validation_failed"
  | "http_metadata_unavailable"
  | "redirect_metadata_inconsistent"
  | "headers_metadata_unavailable";

type PublicAuditCaptureBranchFactsV2<B extends "reject" | "accept_withdraw"> = {
  branch: B;
  phases: PublicAuditCapturePhaseFactsV2[];
};

type PublicAuditCapturePhaseFactsV2 = {
  phase: "before_consent" | "rejected" | "accepted" | "after_withdrawal";
  checkpoints: Array<{
    checkpoint: "initial" | "after_action" | "after_reload";
    status: "complete" | "incomplete";
    observedAt: string | null;
    causeCode: PublicAuditCaptureCaptureCauseV2 | null;
    // Per-source cause at this checkpoint; null means that source completed.
    sourceCauses: Record<"network" | "dns" | "tls" | "headers", PublicAuditCaptureSourceCauseV2 | null>;
  }>;
  sources: Record<"network" | "dns" | "tls" | "headers", "complete" | "incomplete">;
  causes: Record<"network" | "dns" | "tls" | "headers", PublicAuditCaptureSourceCauseV2 | null>;
  events: PublicAuditCaptureNetworkFactV2[];
  dnsResolutions: PublicAuditCaptureDnsFactV2[];
  tlsConnections: PublicAuditCaptureTlsFactV2[];
};

type PublicAuditCaptureNetworkFactV2 = {
  branch: "reject" | "accept_withdraw";
  sequence: number; // 1..400, strictly increasing within (branch, phase, checkpoint)
  documentSequence: number | null; // document ordinals use the same local scope
  connectionSequence: number | null; // connection ordinals use the same local scope
  phaseAtStart: "before_consent" | "rejected" | "accepted" | "after_withdrawal";
  checkpoint: "initial" | "after_action" | "after_reload";
  responsePhase: "before_consent" | "rejected" | "accepted" | "after_withdrawal" | null;
  hostname: string;
  scheme: "http" | "https";
  method: "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS" | "OTHER";
  resourceType: "document" | "stylesheet" | "image" | "media" | "font" | "script"
    | "texttrack" | "xhr" | "fetch" | "eventsource" | "websocket" | "manifest" | "other";
  isMainDocument: boolean;
  outcome: "completed" | "failed" | "blocked" | "pending";
  statusCode: number | null;
  redirect: null | { toHostname: string; toScheme: "http" | "https"; followed: boolean };
  securityHeaders: null | {
    hsts: boolean; nosniff: boolean; frameProtection: boolean;
    referrerPolicy: boolean; csp: boolean;
  };
  observedAt: string;
};

type PublicAuditCaptureDnsFactV2 = {
  branch: "reject" | "accept_withdraw";
  sequence: number; // 1..400, strictly increasing within (branch, phase, checkpoint)
  checkpoint: "initial" | "after_action" | "after_reload";
  hostname: string;
  status: "resolved" | "resolution_failed";
  aRecordCount: number | null; // 0..32
  aaaaRecordCount: number | null; // 0..32
  addressClass: "all_public" | "contains_non_public" | "unknown";
  authorization: "authorized" | "blocked" | "unknown";
  observedAt: string;
};

type PublicAuditCaptureTlsFactV2 = {
  branch: "reject" | "accept_withdraw";
  connectionSequence: number; // 1..400, strictly increasing within (branch, phase, checkpoint)
  hostname: string;
  observedPhase: "before_consent" | "rejected" | "accepted" | "after_withdrawal";
  checkpoint: "initial" | "after_action" | "after_reload";
  protocol: "TLSv1" | "TLSv1.1" | "TLSv1.2" | "TLSv1.3" | "other" | null;
  certificate: "valid" | "invalid" | "unknown";
  hostnameMatch: "match" | "mismatch" | "unknown";
  observedAt: string;
};
```

Each phase allows at most 400 network events and 400 DNS results; each source
is capped at 400 facts per branch across all phases/checkpoints. Sequences are
local to `(branch, phase, checkpoint)`, strictly increasing and unique within
that attribution; each `documentSequence` and `connectionSequence` reference
is likewise interpreted locally there. The cap remains 400 facts per source
per branch, not 400 per checkpoint. DNS answer counts
are null on resolution failure; on success each family count is 0–32 and their
sum is at least one. Integer status codes are 100–599. The method is a
normalized HTTP verb from the closed public-report enum; valid extension/unknown
verbs map to `OTHER`. The raw method is discarded by CDP and never enters facts,
errors or logs. A missing or malformed method marks network observation
incomplete and does not fabricate a verb. No IP or address string is part of
these V2 evidence objects.

`checkpoint.sourceCauses` conserva el estado causal de network, DNS, TLS y
headers en ese checkpoint: `null` significa que la observación de esa fuente
completó; un código concreto significa incompleta y se conserva aunque otra
observación de la misma fase tenga un código distinto. `phase.sources` es
`complete` solo si todos sus checkpoints tienen `sourceCauses[source] === null`.
`phase.causes` repite el código cuando todas las causas incompletas coinciden;
si hay códigos diferentes, usa únicamente el resumen genérico
`capture_observation_incomplete`. No sustituye ni elimina los códigos
concretos que siguen guardados por checkpoint. La combinación de cobertura
completa con causa, o incompleta sin causa, es inválida.

Los tipos de evidencia conservan las propiedades allowlisted de sus homólogos
V1 y llevan `observedAt` UTC. Su valor por defecto es la hora del host que
Worker asigna al recibir el snapshot/checkpoint ya correlacionado; todos los
hechos acreditados por ese snapshot comparten esa hora. Solo se permite una
hora individual distinta si la fuente de captura posee un reloj confiable en
la frontera real de observación y conserva su correlación end-to-end con el
hecho; no se inventa una hora al proyectar. `phase` y `checkpoint` identifican
el contexto medido; `branch` se fija desde la conexión validada, no desde texto
de página o Luna. Los hechos de red, DNS y TLS conservan sus ordinales dentro
de `(branch, phase, checkpoint)`; las referencias a documento/conexión también
usan ese contexto. Los ordinales pueden reiniciarse en el checkpoint siguiente.
La combinación
`branch + phase + checkpoint + sequence` debe ser única en el análisis; los
ordinales de documento/conexión también se interpretan en ese ámbito. La
agregación de checkpoints conserva estos ordinales locales para mantener la
correlación con NavigationFacts; cualquier ordinal global derivado, si se
necesita, se añade en otro campo explícito y no sustituye al original.

Los eventos observados llevan timestamp obligatorio, igual al checkpoint que
los acredita salvo que exista el reloj confiable de captura individual. Hechos
no observados se representan por fuente/checkpoint incompleto y causa
allowlisted, sin timestamp fabricado. Varios hechos del mismo snapshot pueden
tener timestamps iguales; el orden temporal es no decreciente. Un snapshot
terminal o de error no recibe la hora de cierre como si fuera la hora de cada
evento. Los timestamps de navegador, servidor auditado y Luna no se aceptan.

`phaseAtStart` atribuye la solicitud a la fase en que comenzó. `responsePhase`
puede ser esa misma fase o una fase posterior de la misma rama si la respuesta
llega tras un cambio de consentimiento; no puede señalar una fase anterior ni
una fase que no exista en la rama (`rejected` en `reject`; `accepted` y
`after_withdrawal` en `accept_withdraw`). La captura conserva ese cruce como
evidencia incompleta para los controles afectados, según el protocolo de
observaciones. La relación entre `outcome` y `statusCode` se limita al contrato
de observaciones vigente: `responsePhase=null` exige status, redirect y
cabeceras nulos; un status exige `responsePhase`; `pending` exige fuente de red
incompleta. No se deducen reglas adicionales entre `completed`, `failed`,
`blocked` y la presencia de status.

## Cardinalidad de ramas, fases y checkpoints

- `branches` contiene exactamente dos entradas en orden fijo: `reject`, luego
  `accept_withdraw`; no se permite rama duplicada, omitida o adicional.
- `reject` contiene `before_consent` y `rejected`. Su visita basal lleva solo
  el checkpoint `initial`; rechazo lleva `after_action`.
- `accept_withdraw` contiene `before_consent`, `accepted` y
  `after_withdrawal`. Su visita basal lleva solo `initial`; aceptación lleva
  `after_action` y `after_reload`; retirada lleva `after_action` y
  `after_reload`.
- No se incluyen placeholders de fases de la otra rama. Por tanto, la fase
  `rejected` de la primera rama no se confunde con una observación ausente de
  aceptación/retirada, y viceversa.
- La cobertura basal agregada requiere los dos checkpoints `initial`. Su
  estado es completo solo cuando ambos están completos. La marca agregada de
  una observación basal corresponde al instante posterior de ambas marcas
  medidas, según `public-audit-capture-checkpoint-times-v1.md`; las dos
  evidencias conservan sus instantes individuales.
- La cuota única de 16 MiB por análisis y el deadline total del análisis se
  comparten entre las ramas, y nunca se reinician al abrir la segunda sesión.
  No existe una cuota de 16 MiB adicional por ejecución o rama. Si la primera
  rama falla de forma terminal, la política existente de bridge determina si
  la segunda puede comenzar; no se inventa una rama ni se declara cobertura
  completa. La causa agregada y las fuentes/checkpoints identifican el hueco.

Las secuencias no se renumeran destruyendo su origen. El agregador puede
producir orden determinista para la serialización usando rama, fase,
checkpoint y secuencia; cualquier ordinal global derivado, si se necesita,
debe ser otro campo explícito y no reemplazar las secuencias capturadas.

## Validación y proyección

El parser V2 valida claves exactas, UUID/correlación, hostname canónico,
orden/cardinalidad fija, matriz rama-fase-checkpoint, límites existentes por
análisis, timestamps UTC canónicos y orden temporal dentro del Run. Rechaza
timestamps ausentes en eventos que se declaran observados, secuencias
duplicadas en su ámbito, hechos que contradicen la rama o checkpoint, refs
cruzadas, y toda clave/dato sensible prohibido por
`public-audit-capture-deterministic-observations-v1.md`.

Los proyectores DNS/TLS/HTTP/cabeceras siguen siendo deterministas. Se ejecutan
por rama y se agregan en Worker sin colapsar las dos visitas basales. El Run v2
lleva mediciones con referencias a hechos de esta captura. `observedAt` de una
observación multi-checkpoint corresponde al último checkpoint requerido; si
falta uno, la observación queda `unknown`/incompleta con causa. Ningún fallo de
captura se transforma en un fallo del dominio.

## Aceptación documental para implementación

### Adaptador Worker de ramas V1 a captura agregada V2

Mientras el bridge de captura aún emita resultados terminales por rama V1,
Worker puede usar un adaptador explícito como frontera de compatibilidad para
producir FactsV2. La entrada es una tupla ordenada de exactamente dos
`PublicAuditCaptureSessionBranchResultV1`: primero `reject`, luego
`accept_withdraw`. Se validan ambas ramas, identidad compartida
(`analysisId`, `runId`, `requestId`, hostname), presupuesto DNS agregado y el
resultado terminal V1 con sus validadores existentes; el adaptador proyecta
los hechos desde los resultados originales por rama y no desde el agregado
V1, porque este renumera eventos y colapsa su procedencia de rama.

El adaptador incluye solo las fases admitidas por cada rama y sus checkpoints
reales; no crea placeholders para fases ajenas. Elimina `branch` de cada
checkpoint y conserva las secuencias originales de eventos HTTP, DNS y TLS
dentro de cada rama. Los códigos de causa y el estado de cada fuente se
copian sin traducir a un resultado del dominio. `captureComplete` solo puede
ser `true` si el resultado V1 agregado declara captura completa; si no, se
conserva su causa, o se usa la causa cerrada
`capture_observation_incomplete` cuando falta una causa específica.

Los eventos de red y resoluciones DNS V1 no incluyen hora individual. En V2
se les asigna exclusivamente el `observedAt` del checkpoint exacto con el
mismo `branch + phase + checkpoint`; si ese checkpoint no tiene hora no se
fabrica evidencia con `completedAt` y la entrada se rechaza. Las conexiones
TLS existentes usan el timestamp del checkpoint exacto de su `observedPhase`.
Una fuente TLS incompleta con cero hechos se conserva incompleta con su causa;
el adaptador no declara TLS completo ni inventa conexiones para suplirlas.

Las pruebas validan ambas baselines sin deduplicarlas, secuencias conservadas
por rama, tiempos copiados de checkpoint, proyección de fases y causas, TLS
incompleto, y rechazo de rama/orden/identidad/hostname/shape/correlación
incorrectos. La salida completa se vuelve a validar con el parser Core
`parsePublicAuditCaptureDeterministicFactsV2`; los contratos V1 permanecen
estrictos e inalterados.

1. Core ofrece tipos y parser V2 separados de los parsers estrictos V1, con
   fixtures válidos de las dos ramas, ambos baselines y timestamps de hechos
   ligados a su snapshot correlacionado (compartidos salvo un reloj confiable
   de captura individual).
2. Pruebas rechazan rama omitida/duplicada, fase/checkpoint no permitido,
   secuencia duplicada dentro de su ámbito, timestamp de sitio/modelo, fecha
   no canónica, causalidad temporal inválida y correlación cruzada.
3. Pruebas de cuota confirman acumulación entre contextos y que la segunda
   sesión no renueva el presupuesto.
4. Compatibilidad histórica comprueba lectura V1 sin reescritura ni aceptación
   de claves v2 en parsers v1.
5. La proyección V2→RunV2→Luna→ReportV2 conserva timestamps/referencias y no
   cambia hechos técnicos a gravedad, certeza o penalización.

Esta especificación no altera captura privada, política de egress, secuencia de
acciones de consentimiento, puntuación, retención ni persistencia. Los límites
funcionales adicionales deben aprobarse en su propia decisión/spec.
