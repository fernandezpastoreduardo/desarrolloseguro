# Validación causal del hallazgo de URL solicitada no disponible

## Alcance

Implementar el validador Core confiable para la regla versionada
`requested_url_unavailable_404_v1`. La regla acredita que la URL exacta
introducida para la auditoría termina en una respuesta documental HTTP 404,
directamente o tras las redirecciones HTTP/navegaciones documentales observadas.
Evalúa únicamente esa URL y no atribuye intención de engañar, SEO fraudulento,
ni evalúa otros enlaces.

## Correlación requerida

El hallazgo público y la medición HTTP de `RunV2` usan el mismo `evidenceRef`.
El validador causal exige además un contexto de admisión efímero y confiable:
`requestId`, URL canónica introducida y URL abierta en cada rama. Las dos URL
abiertas deben coincidir exactamente con la URL introducida; el contexto se
transporta solo en memoria hasta validar/publicar y se descarta, nunca se
incluye en RunV2, ReportV2, persistencia, logs o respuesta HTTP. C4 recibe ese
contexto como argumento transitorio bajo el lease, lo valida junto con el
agregado y no lo almacena.

Para cada rama `reject` y `accept_withdraw`, el validador resuelve la respuesta
documental terminal usando la navegación solicitada, la cadena HTTP y las
navegaciones documentales correlacionadas por `navigationId`. Si el terminal
es un 404 completo y la evidencia HTTP determinista coincide en rama, fase,
checkpoint, destino, secuencia y hora, esa referencia puede acreditar el
hallazgo. El hallazgo agrupa las refs válidas de ambas ramas como un único
hecho: la corroboración no duplica la penalización. Se mantiene la identidad
de la URL exacta mediante el contexto efímero de admisión, no solo el hostname.

La referencia debe identificar a la vez:

- evidencia publicada `network` con fase `before_consent`, destino terminal,
  tipo `document`, outcome `completed` y estado HTTP 404;
- medición determinista `http` de `RunV2` con la misma referencia, branch
  `reject` o `accept_withdraw`, checkpoint `initial`, fase `before_consent`,
  destino terminal, transición y secuencias coherentes con el último redirect
  o navegación documental (o `initial` si no hubo transición), tipo `document`,
  outcome `completed` y estado HTTP 404.

El validador solo acredita findings `technical`, `accredited`, certeza
`confirmed`, fase `before_consent` y con la evidencia correlacionada referida
por el finding y el grupo. La gravedad permanece sujeta a la rúbrica versionada;
este validador no eleva una observación técnica a incumplimiento legal ni añade
una penalización.

## Límites y fallos cerrados

- 404 de una navegación posterior a la navegación solicitada, un destino no
  correlacionado, otro `evidenceRef`, fase distinta, otro recurso, estado
  incompleto o HTTP diferente no acredita esta regla.
- Contexto ausente, alterado, con una URL distinta entre ramas, o una URL
  abierta que no coincida exactamente con la admitida no acredita la regla.
- C4 valida el contexto efímero antes de persistir y descarta el contexto; la
  lectura posterior del histórico valida referencias y estructura del informe
  sin reconstruir ni almacenar la URL completa introducida.
- Las referencias de otras reglas no se aceptan como prueba de esta relación.
- Una falla del validador devuelve `false`; un finding acreditado con relación
  causal no verificada hace que el parser de informe rechace el agregado.
- El catálogo de referencias sigue versionado en Core. El Worker solo consume
  la función del catálogo; el input del sitio y la respuesta Luna no pueden
  sustituirla.

## Aceptación y pruebas TDD

1. Positivos: 404 directo, tras HTTP redirect y tras navegación documental
   correlacionada; se prueban ambas ramas y el agrupamiento de ambas sin doble
   penalización.
2. Negativos: URL admitida distinta, URL abierta distinta en una rama, 404 en
   navegación no solicitada, transición/destino/secuencia/ref/hora incongruente,
   otra fase, recurso no documental, outcome fallido, finding candidato o
   finding no técnico no acreditan la regla.
3. Las pruebas verifican que un hallazgo no relacionado de tipo legal o de
   privacidad no se acredita ni recibe penalización por este validador.
4. Prueba de C4 que demuestra que el contexto se valida bajo lease y no se
   serializa en filas, columnas, logs ni lecturas históricas.
5. Build/typecheck/lint de Core, Worker y Persistencia; suites de contratos del
   informe V2 y la composición Worker; documentación humana en `doc/` y
   actualización del handoff.
