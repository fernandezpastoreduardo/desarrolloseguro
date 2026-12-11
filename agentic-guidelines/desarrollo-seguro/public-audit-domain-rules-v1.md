# Reglas de perjuicio acreditado para auditorías públicas v1

## Alcance

Este catálogo versión `public-audit-domain-rules-v1` define reglas de dominio
que transforman evidencia tipada y directa en findings. Es separado del
catálogo de causalidad `public-audit-fact-grouping-v1` y de la rúbrica
aritmética `public-audit-rubric-v1`. Luna puede proponer findings, pero el host
solo acredita los que satisfacen estas condiciones. No hay fallback semántico
genérico.

No modifica comprobaciones técnicas deterministas, auditoría privada,
certificación, sello, scheduler ni los parsers/históricos V1.

## `requested_url_final_http_404_v1`

### Afirmación permitida

La URL exacta solicitada al auditor no está disponible en una navegación
pública observada: su respuesta terminal es HTTP 404. Esto acredita un
perjuicio de disponibilidad/calidad del recurso pedido. No acredita por sí
solo infracción legal, engaño, intención de indexación ni fallo de enlaces
internos.

### Evidencia requerida

- Procedencia de la solicitud inicial `before_consent:initial` y hostname
  introducido, ligados al mismo `requestId`, Run y navegación.
- Contexto de admisión de confianza que conserva el `targetUrl` HTTP(S)
  canónico validado para ese `requestId`, y atestación bridge de que ambas
  ramas abrieron esa URL exacta. La correlación puede resolverse en memoria a
  partir de la solicitud/bridge; no se añade path, query ni URL completa a
  FactsV2, navegación, Run, evidencia publicada ni logs. Igualar solo el
  hostname no basta: sin esa procedencia de URL exacta, la regla no se acredita.
- Una respuesta terminal 404 de esa navegación, observada directamente como
  `requestedDocumentStatusCode`, `destinationStatusCode` de su último redirect
  HTTP o `responseStatusCode` de su última navegación de documento observada.
  La resolución es determinista: sin transiciones se usa
  `requestedDocumentStatusCode`; con transiciones se usa el status de la
  transición de mayor `sequence` (`responseStatusCode` para navegación de
  documento o `destinationStatusCode` para redirect HTTP). Status o timestamp
  terminal ausente/nulo deja el resultado indeterminado. Una respuesta 404
  anterior seguida de otra navegación observada no satisface la regla.
- La continuidad completa de cada salto hasta esa respuesta 404 y sus marcas
  temporales saneadas; no se acepta que una respuesta intermedia 404 se
  presente como resultado terminal si existe después una respuesta observada.
- Al menos una rama basal completa. Si la otra rama basal esencial falta,
  diverge en destino o no puede determinar su estado terminal, el finding
  confirmado de la rama observada se conserva, pero la nota
  global permanece `not_evaluable` por cobertura esencial incompleta.

Una respuesta 404 observada en cualquiera de las dos ramas basales puede
acreditar el hecho de disponibilidad; una segunda observación de 404 lo
corrobora y no crea otra penalización. Si ambas ramas responden sin 404, esta
regla no aplica. Si hay observación parcial que no permite distinguir el
resultado terminal, el finding queda como candidato, sin penalización.

### Finding y puntuación

- `findingCode: "requested_url_unavailable_404"`.
- `classification: "technical"`, `status: "accredited"`, `certainty:
  "confirmed"`, `severity: "moderate"`; sin `legalBasisRefs`.
- Se incorpora a un único grupo causal por URL solicitada y análisis mediante
  `causalRuleRef: "requested_url_unavailable_404_v1"`. Las dos ramas son
  corroboración del mismo hecho y reciben una sola penalización base.
- La base moderada resta 8 puntos conforme a `public-audit-rubric-v1`; no hay
  penalización por multiplicidad o scale para la repetición entre ramas.
- Si otro finding del mismo grupo tiene consecuencia acreditada mayor,
  prevalece una sola vez la penalización más grave según la rúbrica.

El resultado no afirma que la persona usuaria escribiera mal la URL: la
entrada ya fue validada como el objetivo solicitado. Si el recurso se
restablece posteriormente, esa observación nueva pertenece a otro análisis y
no reescribe el informe histórico.

## Aplazamientos

No se evalúan enlaces `<a>` internos, no se rastrean rutas, no se atribuye
intención de cebo/SEO y no se penaliza una sospecha basada únicamente en una
navegación JavaScript. El rastreo de enlaces sigue aplazado según
[`../../wanna-bes.md`](../../wanna-bes.md). Una URL interna 404 requiere su
propia fase de producto y evidencia; no se reutiliza esta regla.

## Aceptación

1. Tests prueban un 404 solicitado sin redirects, terminal 404 tras redirect
   HTTP y terminal 404 tras navegación de documento observada.
2. Tests rechazan 404 intermedio seguido de respuesta terminal no-404,
   referencias/continuidad/tiempo cruzados y atribuciones a enlaces internos.
3. Las dos ramas con 404 producen un solo grupo y una sola base de 8 puntos.
4. Una sola rama con 404 acredita el hecho observado; una rama esencial
   incompleta/divergente deja el score global no evaluable.
5. Un estado no-404 en ambas ramas no crea el finding. El finding no es legal
   ni aplica topes grave/crítico.
6. La regla y el cálculo se validan en host; texto de Luna no puede crearla
   sin evidencia que satisfaga estos predicados.
