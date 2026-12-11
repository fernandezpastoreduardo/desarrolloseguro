# Transporte de observaciones deterministas públicas v1

## Alcance

Define el incremento T12-C3-D para trasladar los hechos deterministas de DNS,
TLS, HTTP y cabeceras desde Worker hasta `PublicAuditRunV2`, la entrada
allowlisted de Luna y el informe público. Los registros describen mediciones;
no son hallazgos, gravedad, infracciones ni penalizaciones. RunV2 consume la
captura agregada `PublicAuditCaptureDeterministicFactsV2` definida en
[`public-audit-capture-deterministic-facts-v2.md`](public-audit-capture-deterministic-facts-v2.md);
el sufijo V1 de esta especificación identifica el contrato propio de mediciones,
no un permiso para pasarle hechos v1 sin timestamps.

La captura y sus proyectores siguen siendo deterministas y no dependen de Luna.
El piloto evalúa únicamente la URL solicitada y las navegaciones de documento
principal que Chromium observe durante esa navegación. No rastrea enlaces del
DOM. Una respuesta 404 se conserva como hecho HTTP; el capturador no la
convierte en error interno. Al acreditar que la URL solicitada no está
disponible, puede respaldar un perjuicio de disponibilidad/calidad penalizable
según rúbrica versionada. No acredita por sí sola infracción legal, engaño,
intención de indexación ni fallo de un enlace interno. Un enlace interno roto
no puede afirmarse mientras no exista rastreo de enlaces.

No modifica auditoría privada, scheduler, certificación, sello, reglas
históricas, admisión, persistencia C4, API o interfaz. No introduce
dependencias. Las observaciones viven en memoria en Worker y en el Run/informe
saneados que correspondan a ese análisis; nunca incluyen payloads, bytes de
respuesta, IP, URL completa, path, query, fragmento, cookies, valores de
almacenamiento, cabeceras arbitrarias ni identificadores CDP.

## Decisiones de producto vigentes

- Un fallo interno del auditor (timeout, DNS/TLS no observable, cleanup o
  protocolo) no es un perjuicio del sitio y no recibe penalización. Se muestra
  como cobertura incompleta o diagnóstico de captura con su causa.
- Los controles técnicos por sí solos no crean hallazgos ni penalizaciones.
  DNS, TLS, HTTP y cabeceras son datos de medición que Luna puede interpretar
  con el resto de la evidencia saneada; cualquier hallazgo puntuable debe
  satisfacer por separado la regla de perjuicio versionada y sus requisitos
  probatorios.
- La respuesta HTTP 404 de la URL solicitada se conserva y puede acreditar un
  perjuicio de disponibilidad/calidad de esa URL: el recurso solicitado no
  está disponible. La rúbrica versionada determina la penalización y gravedad
  por su alcance y consecuencia. No prueba por sí sola infracción legal,
  engaño, intención de indexación ni fallo de un enlace interno. El rastreo de
  enlaces queda aplazado y la sospecha de cebo SEO no se penaliza sin evidencia
  independiente suficiente.
- Una respuesta de sitio (incluido 4xx/5xx) es distinta de un fallo de
  observación del auditor. El estado HTTP nunca cambia retroactivamente la
  integridad de la captura.
- `after_withdrawal` se publica como fase `withdrawn`, conservando checkpoint,
  rama, secuencia y timestamp medidos. Los dos baselines `before_consent` de
  las ramas `reject` y `accept_withdraw` permanecen distinguibles.
- Toda transición de documento principal observada debe seguir asociada al
  hostname solicitado en el mismo análisis; `hostname` y `finalHostname`
  describen hosts, no identidades de servicio, empresa o jurisdicción.

## DTO versionado en Core

Core define un contrato independiente, por ejemplo
`PublicAuditDeterministicObservationV1`, compartido por Run, Worker, Luna y el
informe. No se debe reutilizar `PublicAuditRunV1.observations` para codificar
resultados técnicos con `severity` o `certainty`: esas propiedades pertenecen
a hallazgos interpretados y pueden sugerir una valoración que la medición no
ha realizado.

```ts
type PublicAuditDeterministicObservationV1 = {
  policyVersion: "public-audit-deterministic-observation-v1";
  observationRef: string; // UUID asignado por el host, nunca derivado de Luna
  controlId: "DS-DNS-01" | "DS-TLS-01" | "DS-HTTP-01" | "DS-HDR-01";
  phase: "before_consent" | "rejected" | "accepted" | "withdrawn";
  status: "observed" | "unknown" | "failed";
  outcome: "observed" | "inconclusive" | "not_observed";
  causeCode: DeterministicCauseCode | null; // catálogo cerrado de captura
  observedAt: string | null; // UTC canónico, asignado por el host
  evidenceRefs: string[];   // UUID de registros de evidencia tipados
};

type PublicAuditDeterministicMeasurementsV1 = {
  policyVersion: "public-audit-deterministic-measurements-v1";
  requestId: string; // correlacionado con la captura terminal
  observations: PublicAuditDeterministicObservationV1[];
  evidence: PublicAuditDeterministicEvidenceV1[];
};

type PublicAuditDeterministicEvidenceV1 =
  | { evidenceRef: string; kind: "dns"; phase: Phase; observedAt: string;
      branch: "reject" | "accept_withdraw"; checkpoint: Checkpoint;
      hostname: string; status: "resolved" | "resolution_failed";
      aRecordCount: number | null; aaaaRecordCount: number | null;
      addressClass: "all_public" | "contains_non_public" | "unknown";
      authorization: "authorized" | "blocked" | "unknown" }
  | { evidenceRef: string; kind: "tls"; phase: Phase; observedAt: string;
      branch: "reject" | "accept_withdraw"; checkpoint: Checkpoint;
      hostname: string; protocol: TlsProtocol | null;
      certificate: "valid" | "invalid" | "unknown";
      hostnameMatch: "match" | "mismatch" | "unknown" }
  | { evidenceRef: string; kind: "http"; phase: Phase; observedAt: string;
      branch: "reject" | "accept_withdraw"; checkpoint: Checkpoint;
      documentSequence: number; requestSequence: number; hostname: string;
      scheme: "http" | "https"; resourceType: ResourceType;
      responseOutcome: "completed" | "failed" | "blocked" | "pending";
      statusCode: number | null;
      transition: "initial" | "http_redirect" | "redirect_destination" | "document_navigation";
      redirectSourceSequence: number | null;
      toHostname: string | null; toScheme: "http" | "https" | null;
      initiator: "script" | "unknown" | null }
  | { evidenceRef: string; kind: "headers"; phase: Phase; observedAt: string;
      branch: "reject" | "accept_withdraw"; checkpoint: Checkpoint;
      requestSequence: number; hostname: string; statusCode: number;
      hsts: boolean; nosniff: boolean; frameProtection: boolean;
      referrerPolicy: boolean; csp: boolean };
```

Los nombres `Phase`, `Checkpoint`, `TlsProtocol`, `ResourceType` y
`DeterministicCauseCode` referencian enumeraciones cerradas compartidas con
Core/el contrato de captura; el DTO real no admite propiedades desconocidas.
Los checkpoints se correlacionan por fase, rama, nombre, secuencia y timestamp
medido; no se inventan refs de checkpoint que el capturador no produzca.
Si un campo de evidencia no fue observado,
se expresa mediante el estado/código de causa y el campo nullable permitido; no
se sustituye por `false`, cero, host solicitado ni `completedAt`.

El Run v2 agrega `deterministicMeasurements` versionado, con `requestId` igual
al de la captura que produjo los datos. Luna recibe el mismo objeto tipado y
saneado, validado junto con el Run v2; no recibe los originales. El informe
público nuevo es `PublicAuditPublishedReportV2` y conserva este DTO (o una
proyección equivalente que preserve exactamente todos sus campos y
referencias) ligado al Run v2. No se publica evidencia que no supere el parser.
Los informes legacy se leen sin esta propiedad mediante sus parsers v1
actuales; estos parsers siguen estrictos y no aceptan claves nuevas.

La medición se proyecta desde hechos V2: cada DNS, TLS y evento de red
observado conserva su `observedAt` del host, además de la rama y checkpoint de
origen. Los dos registros `before_consent:initial` permanecen distinguibles
por rama; una observación basal agregada solo es completa si ambos checkpoints
lo son. Un parser de medición no inventa la segunda rama, ni agrega un timestamp
de evento a partir del instante de un checkpoint. Run/Report V2 y sus parsers
son prerequisito Core definido en
[`public-audit-run-report-v2.md`](public-audit-run-report-v2.md); V1 histórico
permanece sin cambios.

## Significado de estado y resultado

- `status: observed` significa que el auditor obtuvo evidencia técnica
  suficiente para ese control y fase; `outcome: observed`, `causeCode: null`,
  timestamp UTC y al menos una `evidenceRef` son obligatorios.
- `status: unknown` significa que no hay conclusión completa; `outcome` es
  `inconclusive` o `not_observed`, requiere causa cerrada y no tiene timestamp
  agregado si no existe un checkpoint válido que cierre esa observación. Puede
  referir evidencia parcial solo si el tipo declara con claridad qué se midió.
- `status: failed` se reserva para un fallo del mecanismo de observación o
  violación de protocolo. Su `outcome` no puede ser `observed`; exige causa y
  no significa que el sitio haya fallado.
- Un hecho del sitio como HTTP 404 se representa con `status: observed`,
  `outcome: observed` y `statusCode: 404`. `failed` de transporte/captura no
  puede usar un status HTTP inventado.
- `observedAt` y timestamps de evidencias proceden del reloj UTC inyectable del
  host al recibir el evento/checkpoint, conforme a
  [`public-audit-capture-checkpoint-times-v1.md`](public-audit-capture-checkpoint-times-v1.md)
  y al facts v2. No se derivan de tiempos de Luna, página, navegador, inicio ni
  fin del Run. Los timestamps de eventos vienen de la captura facts v2; los de
  checkpoints, de la marca del host al recibir el snapshot.

## Integridad y referencias

El parser de Core valida versión exacta, claves exactas, enumeraciones,
cardinalidad y límites de cada registro; canonicalidad hostname/UTC y UUID;
unicidad de referencias; correlación de fase, rama, checkpoint y secuencias;
orden temporal dentro del Run; y que cada referencia de observación resuelva a
un checkpoint/evidencia de la misma captura. Una referencia no puede cruzar
`requestId`, Run, hostname solicitado, fase o rama.

- Todo checkpoint/evidencia `observed` debe tener `observedAt` UTC válido
  dentro de `startedAt..completedAt`. Un checkpoint incompleto puede carecer de
  hora y conserva su causa; no recibe hora inferida.
- Los dos checkpoints iniciales de `before_consent` son distintos. La
  observación agregada de esa fase solo queda `observed` al completar las dos
  ramas; su hora es la posterior de ambas, y sus referencias incluyen ambas.
- `accepted` conserva los checkpoints posteriores a la acción y recarga;
  `withdrawn` conserva los checkpoints posteriores a retirada y recarga. Una
  observación de fase que requiere varios checkpoints no puede completarse si
  falta uno.
- El HTTP principal inicial debe corresponder al hostname solicitado. Un
  redirect HTTP necesita status 3xx, continuidad de host/esquema y correlación
  verificable con la siguiente solicitud. Una navegación posterior no se
  etiqueta como redirect salvo que CDP acredite `redirectResponse`; si no se
  puede distinguir, queda desconocida o como navegación observada con
  iniciador `unknown`, según
  [`public-audit-requested-navigation-http-outcomes-v1.md`](public-audit-requested-navigation-http-outcomes-v1.md).
- La respuesta HTTP del destino de un redirect se representa como un registro
  `http` independiente con `transition: "redirect_destination"` y
  `redirectSourceSequence` igual a la secuencia del hecho 3xx precedente. El
  parser exige que ambos hechos sean del mismo branch, fase, checkpoint y
  `documentSequence`, que el hecho fuente sea una respuesta del documento
  principal completada con estado 3xx y redirect seguido hacia el hostname y
  esquema exactos del hecho destino, y que el destino sea una respuesta
  completada del documento principal con estado correlacionado. La secuencia
  del destino debe ser mayor que la fuente. En todas las demás transiciones,
  `redirectSourceSequence` es `null`. Esta referencia expresa la relación
  exacta entre dos hechos de captura con secuencias globales por rama; no se
  deduce por proximidad temporal ni por hostname solamente.
- Un 404 de la URL solicitada permanece visible como respuesta y puede
  respaldar el perjuicio de disponibilidad/calidad puntuado por la rúbrica;
  no se afirma que proceda de un enlace interno. No hay crawl, extracción de
  enlaces ni clicks sobre enlaces en esta versión.
- Los hechos DNS no publican direcciones IP. `addressClass` no demuestra quién
  opera un host ni su jurisdicción. La identidad necesita evidencia de
  atribución independiente y fuentes registradas.
- Solo se incluye `headers` para una respuesta HTTPS cuya secuencia y status
  correspondan a la respuesta medida. Ausencia de cabecera es un dato de esa
  respuesta; ausencia de respuesta es desconocida, no cinco valores `false`.
- Cualquier fallo de parser invalida el DTO de C3; no se elimina la evidencia
  inválida ni se reemplaza silenciosamente por una lista vacía. El diagnóstico
  usa código allowlisted, sin incluir valores no confiables.

## Entrada allowlisted de Luna

El adaptador construye la entrada Luna a partir del Run ya parseado y de los
registros deterministas ya parseados. La entrada contiene únicamente
`observationRef`, `controlId`, fase, estado, resultado, causa cerrada,
timestamp medido, referencias y los campos tipados anteriores. Excluye
payloads, rutas/queries, IPs, cookies, headers arbitrarios, URLs completas,
stack o excepciones.

Luna no puede sustituir ni completar un control determinista, añadir evidencia,
cambiar estados/códigos/horas, inferir entidad desde IP, ni convertir una
medición técnica en hallazgo puntuable por sí sola. Las propuestas Luna deben
referenciar evidencia existente y pasar sus validadores; una interpretación
con referencias inexistentes se rechaza. Los hallazgos acreditados y las
penalizaciones requieren reglas de perjuicio y corroboración propias, según
`public-audit-findings-v1.md`, `legal-evidence-and-sanctions.md` y la rúbrica
versionada. La incertidumbre de la observación no se eleva por la certeza del
modelo.

## Aceptación TDD

1. Core añade parser/tipos versionados y pruebas válidas para DNS/TLS/HTTP/
   cabeceras, con evidencia completa, parcial y no observada; rechaza claves
   adicionales, versión desconocida, cardinalidad excesiva, hostname inválido,
   timestamp no UTC, UUID repetidos y referencia huérfana/cruzada.
2. Pruebas de estados verifican: `observed` requiere resultado, hora y refs;
   `unknown`/`failed` requieren causas y no pueden afirmar resultado observado;
   fallo interno no se interpreta como fallo del sitio.
3. Pruebas de fase preservan ambas ramas basales, timestamps por checkpoint,
   aceptación y retirada con recarga; la omisión de una rama/checkpoint deja
   cobertura desconocida con su causa.
4. Fixtures HTTP prueban 200, 404, 5xx, 3xx y navegación de documento, además
   de la respuesta terminal de destino ligada al 3xx mediante
   `redirectSourceSequence`; se rechazan referencias a otro documento, rama,
   fase, checkpoint, host/esquema, respuesta no seguida o estado no completado. El 404
   solicitado sigue siendo un hecho completo y puede acreditar
   indisponibilidad de la URL solicitada para una regla de perjuicio; no se
   denomina enlace interno roto ni infracción legal automáticamente. No hay
   rastreo de enlaces.
5. Pruebas de cabeceras separan respuesta HTTPS medida con ausencia de una
   cabecera de falta/desconocimiento de respuesta. Pruebas DNS no exponen IP ni
   atribuyen empresa o jurisdicción. Pruebas TLS conservan `unknown` ante
   evidencia insuficiente.
6. El test de proyección Worker→Run→entrada Luna→informe compara exactamente
   valores allowlisted, horas, fases y refs, y verifica que ningún paso cambie
   hechos técnicos a severidad, certeza, hallazgo o penalización.
7. Tests adversariales intentan inyectar status, headers, host, referencias,
   entidad y causa desde texto Luna/sitio; nada se incorpora sin evidencia
   determinista o fuente registrada compatible. Canarios de payload, IP, URL,
   cookies, storage y headers arbitrarios no aparecen en Luna, Run, informe,
   logs ni errores.
8. Las suites históricas y privadas leen/escriben sus contratos sin cambio;
   no se migra ni se recalcula informe antiguo, sello o certificación.

## Límites

Esta especificación define observación y transporte, no el catálogo de daños,
deduplicación, gravedad, penalizaciones, atribución de receptores ni textos de
hallazgos. No habilita crawl de enlaces, navegación a páginas adicionales,
acciones reales de formularios ni persistencia de originales. Esas capacidades
requieren una especificación y autorización propias antes de implementarse.
