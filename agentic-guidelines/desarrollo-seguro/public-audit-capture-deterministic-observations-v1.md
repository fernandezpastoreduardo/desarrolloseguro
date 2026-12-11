# Observaciones deterministas de captura pública v1

## Propósito y límites

Define un contrato efímero y una proyección determinista para observaciones
DNS, TLS, HTTP/redirecciones y cabeceras obtenidas por la captura pública
Chromium/CDP y su proxy de egress. Su resultado describe únicamente hechos
allowlisted y cobertura. No asigna gravedad, no calcula nota ni certificación,
no declara legalidad y no llama a Luna.

El primer incremento implementa el contrato, un proyector puro y sus pruebas
con fixtures sintéticos que representan metadatos Chromium/CDP y del proxy. No
cambia el protocolo actual del bridge/sesión, no conecta el resultado al
Worker dispatch, no añade persistencia y no inicia una segunda consulta o ruta
de egress. El proyector recibe facts ya reducidos; no puede abrir sockets,
resolver DNS, llamar al proxy, inspeccionar páginas ni leer el repositorio.
Conectar los facts a la captura existente requiere un incremento posterior y
una revisión de su contrato de entrada.

Rutas previstas para ese primer incremento:

- `worker/src/public-audit-capture-deterministic-observations-contract-v1.ts`:
  tipos compartidos y constantes del contrato.
- `worker/src/public-audit-capture-deterministic-facts-validator-v1.ts`:
  validación estructural y semántica del input.
- `worker/src/public-audit-capture-deterministic-dns-projector-v1.ts`,
  `worker/src/public-audit-capture-deterministic-tls-projector-v1.ts`,
  `worker/src/public-audit-capture-deterministic-http-projector-v1.ts` y
  `worker/src/public-audit-capture-deterministic-headers-projector-v1.ts`:
  proyección pura e independiente por control.
- `worker/src/public-audit-capture-deterministic-observations-v1.ts`:
  agregación ordenada de fases, controles y cobertura.
- `worker/src/public-audit-capture-deterministic-observations-v1.spec.ts`:
  tests de contrato, cobertura, límites y fixtures sintéticos.

No se modifican en ese incremento los módulos de transporte privado, el
observer de red directo, el proxy, Chromium/CDP, los contratos de sesión/bridge,
las rutas del Worker ni la persistencia. Los fixtures modelan la forma
allowlisted que las fuentes de captura podrán producir; no demuestran todavía
la observación real del runtime Docker.

## Entrada y asociación de hechos

El proyector recibe un objeto exacto con versión de contrato, `requestId`, el
hostname DNS canónico introducido y una colección acotada de facts por fase.
Un hostname es un nombre DNS, no una dirección IP literal; se rechazan tanto
IPv4 como IPv6 en `requestedHostname`, events, DNS/TLS facts y destinos de
redirect. La comprobación de IPv4 sigue la canonización WHATWG para rechazar
también sus formas numéricas abreviadas, octales, hexadecimales y enteras
(por ejemplo `127.1`, `0177.0.0.1`, `0x7f000001` y `2130706433`); esta
canonización es local y no realiza conexiones. Las
únicas fases admitidas son `before_consent`, `rejected`, `accepted` y
`after_withdrawal`. La evidencia se asocia a la fase indicada por la captura;
no se replica un mismo evento entre fases ni se atribuye una respuesta a una
fase distinta de la que registró CDP.

Las cuatro fases conservan checkpoints explícitos sin convertirlos en fases de
consentimiento: `before_consent` contiene `initial`; `rejected` contiene
`after_action`; `accepted` y `after_withdrawal` contienen `after_action` y
`after_reload`. La cobertura informa qué checkpoint esperado falta o quedó
incompleto. `withdrawn` de la captura se proyecta como fase
`after_withdrawal`; el checkpoint `after_reload` se conserva aunque su fase
sea la misma que `after_action`.

Cada fase contiene observaciones para estos controles estables:

- `DS-DNS-01`: resoluciones de cada hostname de destino observado, con recuentos A
  y AAAA, clasificación de seguridad de las respuestas y estado categórico de
  autorización del proxy. No incluye IPs.
- `DS-TLS-01`: hechos TLS para cada hostname HTTPS observado, incluidos
  redirects seguidos y subrecursos: validación del certificado y coincidencia
  del hostname cuando estén demostradas, y
  protocolo negociado allowlisted. La ausencia de datos exactos no se
  interpreta como éxito.
- `DS-HTTP-01`: protocolo, status y cadena de redirecciones de la navegación
  del documento principal. Cada salto contiene solo hostname origen/destino,
  esquema origen/destino y status observado. No conserva URL, path, query,
  fragmento ni cabeceras `Location` crudas.
- `DS-HDR-01`: cinco conclusiones booleanas calculadas sobre respuestas del
  documento principal: HSTS, `nosniff`, protección de frames, política de
  referer y CSP. No conserva nombres/valores crudos de otras cabeceras.

Los datos de subrecursos pueden aparecer en DNS/TLS asociados a su hostname;
no se presentan como status, redirecciones o cabeceras del documento principal.
No se infieren empresa, servicio, jurisdicción, identidad del operador ni
causalidad a partir de hostname o IP.

## Salida allowlisted

El resultado contiene:

- `policyVersion`, igual a `public-audit-capture-deterministic-observations-v1`.
- `requestId` y el hostname canónico solicitado.
- Una entrada por cada una de las cuatro fases, en orden fijo, con controles
  `DS-DNS-01`, `DS-TLS-01`, `DS-HTTP-01`, `DS-HDR-01` también en orden fijo.
- Para cada control: `status`, objeto `evidence` allowlisted, `causeCode` y
  lista exacta `missingFields`.
- Cobertura por fase/control y una cobertura global completa solo si los
  cuatro controles de las cuatro fases se observaron con evidencia suficiente.
- Ningún score, severidad, conclusión legal ni texto de sitio.

## Orden reproducible

La proyección no depende del orden de iteración de `Set` o del locale del host.
Las listas de nombres DNS y `missingFields` se ordenan con un comparador
explícito basado en `String.localeCompare` y locale fijo `en`; las secuencias
numéricas conservan orden numérico y fases/controles su orden contractual. No
se usa el `.sort()` por defecto para listas derivadas de evidencia.

Los estados son:

- `observed`: los hechos requeridos de ese control se validaron desde facts
  completos y coherentes.
- `unknown`: la fuente no entregó un hecho requerido, la captura fue parcial,
  se bloqueó una conexión sin información suficiente para caracterizarla o
  ocurrió una causa de transporte/captura categórica. `unknown` no equivale a
  una respuesta negativa.
- `failed`: el proyector recibió facts malformados, campos extra, límites
  inválidos o contradicciones que impiden confiar en la observación. No incluye
  contenido de excepción.

Un booleano `false` solo es evidencia observada cuando la fuente lo calculó a
partir de una respuesta disponible y válida. No se usa `false` para reemplazar
un valor ausente. Si un control no tiene todos sus campos mínimos, su evidencia
puede conservar los campos válidos, pero el status es `unknown` y
`missingFields` enumera lo que falta. Si el contrato o una relación es inválida,
status `failed`, `observer_result_invalid` y evidencia vacía para ese control.

## Contrato exacto, asociaciones y cardinalidad

El primer proyector valida exactamente el siguiente input. Las fases deben
aparecer una sola vez en el orden fijo. Se rechazan claves extra, URLs, IPs,
cabeceras crudas, cuerpos, valores de cookies, stacks y texto de página.

```ts
type PhaseV1 = "before_consent" | "rejected" | "accepted" | "after_withdrawal";
type CheckpointV1 = "initial" | "after_action" | "after_reload";
type SchemeV1 = "http" | "https";
type ProtocolV1 = "TLSv1" | "TLSv1.1" | "TLSv1.2" | "TLSv1.3" | "other";
type SourceStatusV1 = "complete" | "incomplete";
type CaptureCauseV1 = "capture_observation_incomplete" | "capture_timeout" | "capture_protocol_failed" | "capture_budget_exceeded";
type SourceCauseV1 =
  | "capture_observation_incomplete" | "capture_timeout" | "capture_protocol_failed"
  | "capture_budget_exceeded" | "dns_metadata_unavailable" | "dns_resolution_blocked"
  | "dns_observation_limit_exceeded"
  | "tls_metadata_unavailable" | "tls_validation_failed" | "http_metadata_unavailable"
  | "redirect_metadata_inconsistent" | "headers_metadata_unavailable";

type FactsV1 = {
  contractVersion: 1;
  requestId: string; // UUID
  requestedHostname: string; // canónico, normalizado, sin punto final, máximo 253 chars
  captureComplete: boolean;
  captureCauseCode: CaptureCauseV1 | null;
  phases: PhaseFactsV1[]; // exactamente cuatro fases, en el orden indicado
  tlsConnections: TlsFactV1[]; // hechos globales, únicos por connectionSequence + hostname
};
type PhaseFactsV1 = {
  phase: PhaseV1;
  checkpoints: Array<{ checkpoint: CheckpointV1; status: "complete" | "incomplete"; causeCode: CaptureCauseV1 | null }>;
  sources: { network: SourceStatusV1; dns: SourceStatusV1; tls: SourceStatusV1; headers: SourceStatusV1 };
  causes: { network: SourceCauseV1 | null; dns: SourceCauseV1 | null; tls: SourceCauseV1 | null; headers: SourceCauseV1 | null };
  events: NetworkFactV1[];
  dnsResolutions: DnsFactV1[];
};
type NetworkFactV1 = {
  sequence: number; // único y creciente en análisis: 1–400
  documentSequence: number | null; // ID sintético 1–400 por navegación principal
  connectionSequence: number | null; // ID sintético 1–400 para HTTPS; compartido por requests reutilizados
  phaseAtStart: PhaseV1; // igual a la fase contenedora
  checkpoint: CheckpointV1; // checkpoint en que se inició/observó la request
  responsePhase: PhaseV1 | null;
  hostname: string; // normalizado; documento, redirect o subrecurso
  scheme: SchemeV1;
  resourceType: "document" | "stylesheet" | "image" | "media" | "font" | "script"
    | "texttrack" | "xhr" | "fetch" | "eventsource" | "websocket" | "manifest" | "other";
  isMainDocument: boolean;
  outcome: "completed" | "failed" | "blocked" | "pending";
  statusCode: number | null; // null si no hubo respuesta; si no, entero 100–599
  redirect: null | { toHostname: string; toScheme: SchemeV1; followed: boolean };
  securityHeaders: null | {
    hsts: boolean; nosniff: boolean; frameProtection: boolean;
    referrerPolicy: boolean; csp: boolean;
  }; // solo respuesta HTTPS válida del documento principal
};
type DnsFactV1 = {
  sequence: number; // único y creciente entre DNS facts: 1–400
  checkpoint: CheckpointV1;
  hostname: string; // destino observado en events
  status: "resolved" | "resolution_failed";
  aRecordCount: number | null; // entero 0–32 cuando status=resolved
  aaaaRecordCount: number | null; // entero 0–32 cuando status=resolved
  addressClass: "all_public" | "contains_non_public" | "unknown";
  authorization: "authorized" | "blocked" | "unknown"; // decisión observada del proxy
};
type TlsFactV1 = {
  connectionSequence: number; // identifica la conexión física TLS; compartido por requests reutilizados
  hostname: string; // hostname de destino validado sobre esa conexión
  observedPhase: PhaseV1;
  checkpoint: CheckpointV1; // checkpoint del handshake observado
  protocol: ProtocolV1 | null;
  certificate: "valid" | "invalid" | "unknown";
  hostnameMatch: "match" | "mismatch" | "unknown";
};
```

En `DnsFactV1`, con `resolution_failed`, ambos recuentos son `null`,
`addressClass` es `unknown` y `authorization` no puede ser `authorized`. Con
`resolved`, los recuentos son enteros 0–32 y suman 1–32. `all_public` solo
significa que la fuente clasificó todos los answers como públicos;
`contains_non_public` indica al menos una respuesta no pública. No se deduce
la clasificación de la IP elegida para conectar. Si el proxy recibe más de 32
answers A+AAAA en una resolución y no puede expresarlas exactamente, no publica
un fact truncado: la fuente DNS pasa a `incomplete` con
`dns_observation_limit_exceeded`.

En `FactsV1`, `captureComplete=true` exige `captureCauseCode=null`; si es
`false`, debe incluir una causa. Cada fase debe tener todas las claves
`phase`, `checkpoints`, `sources`, `causes`, `events` y `dnsResolutions`, aunque
las listas estén vacías. `checkpoints` enumera checkpoints realmente
observados, en orden temporal y sin duplicados; la omisión de uno esperado es
un checkpoint ausente, no un error de forma. Un checkpoint presente con estado
`complete` exige `causeCode=null`; `incomplete` exige una causa global. Una
fuente `complete` exige causa `null`; una fuente
`incomplete` exige una causa de su categoría. `responsePhase` y todos los
status, esquemas, protocolos y hostnames deben cumplir sus uniones y rangos.
`sources.*` describe la integridad del stream de esa fuente durante los
checkpoints observados de la fase; no sustituye la cobertura de checkpoints.
La lista permitida es exacta: `before_consent=[initial]`,
`rejected=[after_action]`, `accepted=[after_action, after_reload]` y
`after_withdrawal=[after_action, after_reload]`. Una fila `incomplete` o un
checkpoint esperado ausente hace que los controles de esa fase queden
`unknown`; no se fabrican facts para completarlo.
`connectionSequence` solo aplica a HTTPS: HTTP exige `null`. HTTPS con una
conexión identificada referencia su secuencia sintética, que se reutiliza para
todas las requests multiplexadas. HTTPS bloqueado/fallido antes de establecer
conexión puede llevar `null`; en ese caso `sources.tls` debe ser `incomplete`
con causa TLS y el control TLS no puede ser `observed`.
`responsePhase=null` exige `statusCode=null`, `redirect=null` y
`securityHeaders=null`; cualquier status HTTP exige una `responsePhase`. A un
evento `pending` se le aplica `network=incomplete` en esa fase. El
`checkpoint` de cada evento debe ser uno de los checkpoints de su fase y debe
aparecer como `complete` para permitir una observación `observed`.
`securityHeaders` solo puede ser objeto cuando `isMainDocument=true`,
`scheme="https"` y `statusCode` no es `null`. Un `redirect` requiere status
301, 302, 303, 307 o 308. Si `followed=true`, debe existir después globalmente
un evento `isMainDocument` con el mismo `documentSequence`, cuyo hostname y
esquema coincidan con el destino. Si el response cruza fase, el evento destino
debe iniciar en `responsePhase` y en un checkpoint admisible de dicha fase; el
cruce queda incompleto y deja HTTP `unknown` si no puede verificarse
continuidad. `isMainDocument=true` exige `resourceType="document"` y
`documentSequence` de 1–400, único por navegación (compartido por sus hops);
para todo otro evento es `null`. Una secuencia compartida entre eventos de
documento principal debe formar una cadena continua: cada evento anterior debe
ser un redirect `followed=true` cuyo destino coincida con el hostname y
esquema del siguiente evento. Reutilizar la secuencia entre cargas
independientes, incluidos `after_action` y `after_reload`, es una contradicción
semántica y hace que HTTP quede `failed` con `observer_result_invalid`; no se
fusionan sus respuestas. Un evento redirect con `followed=false` es terminal para su
`documentSequence`; cualquier evento main-document posterior con esa misma
secuencia es contradicción semántica y hace que HTTP quede `failed` con
`observer_result_invalid`. Ningún dato de query/path se usa para vincularlos.
El checkpoint `initial` debe incluir una sola navegación de documento principal
y su primer hop debe tener hostname igual a `requestedHostname`. Se permiten
varios hops de redirect del mismo `documentSequence`. Si no existe esa
navegación, empieza por otro hostname o aparecen varias navegaciones
principales iniciales, HTTP queda `unknown` con `required_evidence_missing`, se
informa el campo faltante y la cobertura global no puede ser completa. Un
evento main-document con `resourceType` distinto de `document` invalida la
estructura y se rechaza antes de proyectar. `captureComplete=true`
requiere las cuatro fuentes completas y todos los checkpoints esperados
presentes y completos en las cuatro fases, y prohíbe cualquier causa `capture_*`
en raíz, fase o checkpoint; `false` exige una causa global. Las causas `dns_*`, `tls_*`, `http_*` y `headers_*` solo se
admiten, respectivamente, en la fuente de esa categoría; las causas
`capture_*` pueden aparecer en cualquier fuente o en la raíz.

El proyector valida máximo **400 eventos, 400 resoluciones DNS y 400
observaciones TLS agregados por análisis**, con máximo 400 facts por fase y por
hostname además de ese límite global. El máximo de hostnames distintos es 400
por análisis y por fase. `sequence` es único y creciente en su familia en todo
el análisis; `connectionSequence` identifica una conexión TLS sin exponer el
ID crudo de CDP. Los arrays vienen en orden ascendente; `tlsConnections` se
ordena por `connectionSequence` y después por hostname, y permite repetir la
secuencia solo con hostname distinto. Hay como máximo un
redirect y un grupo de cinco flags de cabecera por evento. Cada DNS fact debe
pertenecer a una fase/checkpoint declarada; cada TLS fact global se asocia a
eventos por pareja de conexión y hostname. DNS y TLS cubren los destinos
observados, incluidos hostname introducido,
redirects seguidos y subrecursos; no se inventan facts para un destino que no
aparezca en la captura. Si un host se resuelve varias veces, se conserva cada
medición por sequence sin colapsarlas.

Un evento cuyo `responsePhase` difiera de `phaseAtStart` cruza una frontera de
fase: no se duplica entre fases y los controles afectados quedan `unknown` con
`capture_observation_incomplete`. La continuidad de redirects se valida
globalmente por `documentSequence`; el destino debe empezar en la fase indicada
por `responsePhase`. `withdrawn` se proyecta como `after_withdrawal`; los
hechos `after_action` y `after_reload` permanecen diferenciados por checkpoint
dentro de esa fase. Una fuente marcada `incomplete` tampoco permite inferir
que sus arrays sean exhaustivos.

Cuando un hostname observado en eventos no tiene DNS fact observado, se añade
una entrada a `unresolvedDestinations` para ese hostname con
`dns_metadata_unavailable`, aunque la fuente DNS esté completa. La lista se
deduplica por hostname, ordena lexicográficamente y admite hasta 400 destinos;
cada hostname debe estar normalizado con las mismas reglas que `NetworkFactV1`.
El control DNS es `unknown` si esa lista no está vacía. Esta evidencia
diagnóstica no afirma que se haya hecho una consulta DNS. La fuente describe
completitud del stream DNS del proxy, no
la resolución por destino HTTP. Una fuente `complete` significa que el proxy
capturó todos los eventos DNS que ocurrieron en esa fase/checkpoint; no implica
una consulta por cada hostname HTTP. Varias consultas DNS para un mismo
hostname se mantienen separadas. `connectionSequence` agrupa requests HTTPS que CDP identifica como
reutilización de la misma conexión; no se crea un handshake por request. Una
conexión HTTP/2 puede servir varios hostnames mediante connection coalescing.
Por eso la unicidad del fact TLS es la pareja
`connectionSequence + hostname`: hay como máximo un fact por hostname distinto
asociado a una conexión, no uno por request. Si la misma conexión física sirve
tres hostnames observados, se permiten tres facts con igual
`connectionSequence`, cada uno con el resultado de validar el certificado para
su hostname. No se repite el fact por requests multiplexadas del mismo
hostname. Cuando `sources.tls="complete"`, cada request HTTPS con conexión
identificada debe referenciar exactamente un fact global para la pareja de su
secuencia y hostname. El fact puede observarse en una fase/checkpoint anterior
si CDP demuestra que se reutilizó esa conexión; `observedPhase` y `checkpoint`
conservan cuándo ocurrió el handshake. Un missing fact hace que TLS sea
`unknown`. CDP no demostrable para un hostname se mantiene como `unknown`, sin
inferir coincidencia o validez.

La salida contiene `policyVersion`, `requestId`, `requestedHostname`, las
cuatro `phases` ordenadas y `coverage`. Cada fase tiene la forma
`{ phase, checkpoints, controls }`; `checkpoints` enumera todos los checkpoints
esperados, con `status: observed | unknown` y `causeCode`;
los checkpoints ausentes en input se emiten como `unknown` y aparecen en
`coverage.missingCheckpoints`. Después incluye la tupla ordenada de
controles `DS-DNS-01`, `DS-TLS-01`, `DS-HTTP-01`, `DS-HDR-01`; cada control
tiene `status: observed | unknown | failed`, `evidence`, `causeCode` de la
lista fija o `null`, y `missingFields: string[]` ordenados lexicográficamente.
`coverage` tiene la forma
`{ complete: boolean; incompletePhases: PhaseV1[]; missingCheckpoints: Array<{ phase: PhaseV1; checkpoint: CheckpointV1 }>; causeCodes: CauseCodeV1[] }`, y
`causeCodes` únicos en orden de primera aparición. Es completa solo si no
faltan checkpoints y todos los controles de todas las fases están observados.
No incluye conformidad, score, severidad ni conclusión legal.

La forma exacta de cada `evidence` es:

```ts
type DnsEvidenceV1 = {
  resolutions: DnsFactV1[];
  unresolvedDestinations: Array<{ hostname: string; causeCode: "dns_metadata_unavailable" }>;
};
type TlsEvidenceV1 = { connections: TlsFactV1[] };
type HttpEvidenceV1 = {
  documents: Array<{
    documentSequence: number;
    responses: Array<{
      requestSequence: number; hostname: string; scheme: SchemeV1;
      outcome: "completed" | "failed" | "blocked" | "pending";
      statusCode: number | null;
      redirect: null | {
        toHostname: string; toScheme: SchemeV1; statusCode: number; followed: boolean;
      };
    }>;
    finalHostname: string | null;
    finalScheme: SchemeV1 | null;
  }>;
};
type HeaderEvidenceV1 = {
  documentResponses: Array<{
    documentSequence: number; requestSequence: number; hostname: string;
    scheme: "https"; statusCode: number;
    hsts: boolean; nosniff: boolean; frameProtection: boolean;
    referrerPolicy: boolean; csp: boolean;
  }>;
};
type CauseCodeV1 = SourceCauseV1 | "required_evidence_missing" | "observer_result_invalid";
type ControlIdV1 = "DS-DNS-01" | "DS-TLS-01" | "DS-HTTP-01" | "DS-HDR-01";
type PhaseOutputV1 = {
  phase: PhaseV1;
  checkpoints: Array<{ checkpoint: CheckpointV1; status: "observed" | "unknown"; causeCode: CauseCodeV1 | null }>;
  controls: Array<{ controlId: ControlIdV1; status: "observed" | "unknown" | "failed"; evidence: DnsEvidenceV1 | TlsEvidenceV1 | HttpEvidenceV1 | HeaderEvidenceV1; causeCode: CauseCodeV1 | null; missingFields: string[] }>;
};
type CoverageV1 = {
  complete: boolean;
  incompletePhases: PhaseV1[];
  missingCheckpoints: Array<{ phase: PhaseV1; checkpoint: CheckpointV1 }>;
  causeCodes: CauseCodeV1[];
};
```

HTTP y cabeceras incluyen solo eventos `isMainDocument`. El HTTP redirect usa
el `statusCode` de su evento y el hostname/esquema de destino ya normalizados;
no incluye URL ni path. Las cabeceras se incluyen solo si el evento tiene
respuesta HTTPS, status válido y las cinco flags; si no, el control queda
`unknown` con los paths ausentes. Un array vacío es `observed` solo cuando su
fuente de esa fase está `complete` y confirma que no hubo eventos aplicables.

`missingFields` usa rutas exactas del input, como
`dnsResolutions[sequence=2].aRecordCount`,
`tlsConnections[connectionSequence=4,hostname=cdn.example].protocol`,
`events[sequence=6].statusCode` o `events[sequence=6].securityHeaders`;
cuando falta el conjunto que la fuente debía producir, usa la ruta de colección
`dnsResolutions`, `tlsConnections` o `events`. Los checkpoints ausentes se
reportan como `{phase,checkpoint}` y no como `missingFields`. Una forma raíz/estructura con
claves, tipos o cardinalidades inválidas se rechaza con
`public_audit_capture_deterministic_facts_invalid` y no produce un resultado.
Una contradicción semántica entre facts bien formados devuelve `failed` para el
control afectado, `observer_result_invalid` y evidencia vacía.

Un booleano TLS no se deriva del `statusCode`: `certificate="invalid"` o
`hostnameMatch="mismatch"` solo se admite si CDP/browser aporta ese hecho
explícito. Las conexiones HTTPS fallidas sin detalle quedan `unknown`.
`TLSv1` y `TLSv1.1` pueden tener `status="observed"` como dato de protocolo;
el status mide disponibilidad de evidencia, no conformidad.

`TLSv1` y `TLSv1.1` se conservan como hechos observados; el contrato no les
asigna conformidad ni los describe como seguros. El proyector no produce un
campo `compliant`. La observación de TLS se aplica a todos los hostnames HTTPS
de la fase, incluidos redirects y subrecursos, no solo al dominio introducido.

## Hechos por control

### DNS

Los datos admitidos son `aRecordCount`, `aaaaRecordCount`,
`addressClass: all_public | contains_non_public | unknown` y autorización
`authorized | blocked | unknown`. `resolved` requiere recuentos A y AAAA de
0–32, con suma de 1–32. `resolution_failed` requiere ambos recuentos `null` y
`addressClass="unknown"`; no puede indicar `authorized`. Si la fuente solo
conoce la IP IPv4 elegida para conectar, reporta `unknown`: eso no demuestra
los recuentos de todos los answers. `authorization` conserva la decisión real
del proxy y no se usa como sustituto de la clase DNS. No se relaja ni reemplaza
la política de autorización existente del proxy.

### TLS

`protocol` puede ser `TLSv1`, `TLSv1.1`, `TLSv1.2`, `TLSv1.3`, `other` o
`null` si faltó el dato; no se copia texto libre. El proyector puede publicar
`certificate="valid"` y `hostnameMatch="match"` solo si el navegador usó
validación normal de certificado/hostname y CDP asoció los detalles a la
respuesta HTTPS observada. `invalid`/`mismatch` exige evidencia explícita; un
error de navegación sin detalles suficientes queda `unknown`, no se deduce
solo de su status. TLS 1.0/1.1 son hechos observables, nunca una afirmación de
conformidad.

### HTTP y redirecciones

Status debe ser entero HTTP 100–599. Los esquemas admitidos son `http` y
`https`. La cadena debe preservar orden y continuidad: el destino de un salto
coincide con el origen del siguiente y el último destino coincide con el
hostname/esquema final documentado. Se permiten saltos entre hosts siempre que
CDP los haya observado; no se inventan saltos omitidos. Los datos se reducen a
hostnames normalizados, esquemas y status. URLs crudas y query strings se
rechazan como entrada del proyector.

### Cabeceras

Los facts contienen solo las cinco conclusiones booleanas citadas. La fuente
debe calcularlas con el evaluador de cabeceras existente sobre la respuesta
principal HTTPS validada. Si el status no es HTTPS válido o la respuesta no
corresponde al documento principal, esos hechos no se atribuyen al control de
cabeceras. No se presentan valores crudos de CSP, HSTS, `Location`, cookies ni
ninguna otra cabecera.

## Causas y cobertura

`causeCode` pertenece exactamente a esta lista fija:

- `dns_metadata_unavailable`, `dns_resolution_blocked`
- `tls_metadata_unavailable`, `tls_validation_failed`
- `http_metadata_unavailable`, `redirect_metadata_inconsistent`
- `headers_metadata_unavailable`
- `capture_observation_incomplete`, `capture_timeout`,
  `capture_protocol_failed`, `capture_budget_exceeded`
- `required_evidence_missing`, `observer_result_invalid`

Los fallos de fuente con causa categórica producen `unknown`; una estructura
malformada o una contradicción producida dentro de facts se trata como
`failed`. Se prohíbe copiar mensajes de excepción, stacks, IPs, direcciones,
URLs o contenido de página a `causeCode`.

`coverage.complete` es verdadero solo si todos los controles de todas las
fases están `observed`, sus facts son coherentes y la captura declaró cobertura
completa. Un límite de requests, metadatos, tiempo o bytes deja incompleta la
fase afectada y cobertura global falsa; no se rellenan valores por defecto.

## Cuota y egress

El resultado no crea un contador ni una reserva de bytes propios. La captura
continúa usando la misma instancia de `PublicAuditCaptureBridgeByteBudgetV1`
compartida por las ramas. Se mantienen los 16 MiB agregados y el reparto actual
entre tráfico contado por proxy, stdout/duplex y frames; las observaciones
derivadas no pueden restablecer ni ampliar el presupuesto. Una cuota agotada o
una estadística final del proxy ausente/inválida impide declarar cobertura
completa.

El contador del proxy mide bytes de respuesta reenviados al navegador —cuerpo
HTTP o datos recibidos desde el servidor por un túnel HTTPS—; no cuenta
cabeceras, requests ni bytes enviados por el navegador. CDP puede entregar un
chunk ya materializado antes de cobrarlo; el proxy también puede recibir un
fragmento upstream antes de recortarlo. Los 16 MiB son el límite de bytes
observables/contabilizados, no una garantía de máximo instantáneo de RAM. La
integración no debe introducir llamadas directas de `TransportV1`, un segundo
proxy, navegación sin proxy ni otra ruta egress.

## Pruebas y aceptación del primer incremento

- Tests de contrato verifican versiones, claves exactas, orden de fases y
  controles, tipos, rangos, hostname canónico, límites de arrays y causas
  admitidas.
- Fixtures sintéticos Chromium/CDP cubren HTTP, HTTPS, cadena de redirecciones
  de varios hosts, status y respuestas del documento principal; los fixtures
  de proxy cubren A/AAAA, all-public, mixed, bloqueo, metadata ausente y
  estadísticas inválidas. No realizan conexiones externas.
- Tests por control prueban hechos completos, booleanos falsos observados,
  campos ausentes, estado `unknown`, estructura inválida `failed`, DNS mixto,
  TLS sin detalles, varios hostnames coalescidos sobre la misma conexión sin
  duplicar facts por request, redirect discontinuo y cabeceras incompletas.
- Tests por fase prueban que facts de antes del consentimiento, rechazo,
  aceptación y retirada no se mezclan ni se duplican; cobertura solo es
  completa con los cuatro controles completos en las cuatro fases.
- Tests adversariales intentan inyectar IP, URL, path/query, valores crudos de
  cabecera/cookie, HTML, payload, claves desconocidas y mensajes de error. El
  resultado serializado no contiene ninguno de esos valores.
- La interfaz no importa ni invoca `TransportV1ObservationSource`, DNS/network
  clients, Docker, Playwright, APIs del Worker, Luna ni persistencia. Tests de
  contrato verifican estas fronteras y la reutilización conceptual del
  presupuesto compartido, sin cablear el resultado a un caller.
- Typecheck, lint y diff-check del incremento pasan. La conexión real a
  Chromium/CDP/proxy, su prueba Docker integrada y el dispatch del resultado
  quedan fuera de este primer incremento y requieren una especificación de
  integración revisada.
