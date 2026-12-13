# Validación causal del hallazgo de URL solicitada no disponible

## Alcance

Implementar el validador Core confiable para la regla versionada
`requested_url_unavailable_404_v1`. La regla acredita únicamente que la URL
introducida para la auditoría respondió 404 en la navegación documental inicial.
No atribuye intención de engañar, SEO fraudulento, ni evalúa otros enlaces.

## Correlación requerida

El hallazgo público y la medición HTTP de `RunV2` usan el mismo `evidenceRef`.
Para acreditar el hecho, el validador exige que esa referencia identifique a la
vez:

- evidencia publicada `network` con fase `before_consent`, hostname solicitado,
  tipo `document`, outcome `completed` y estado HTTP 404;
- medición determinista `http` de `RunV2` con la misma referencia, branch
  `reject`, checkpoint `initial`, fase `before_consent`, hostname solicitado,
  transición `initial`, `documentSequence: 1`, `requestSequence: 1`, tipo
  `document`, outcome `completed` y estado HTTP 404.

El validador solo acredita findings `technical`, `accredited`, certeza
`confirmed`, fase `before_consent` y con la evidencia correlacionada referida
por el finding y el grupo. La gravedad permanece sujeta a la rúbrica versionada;
este validador no eleva una observación técnica a incumplimiento legal ni añade
una penalización.

## Límites y fallos cerrados

- 404 de una navegación posterior, otro host, otro `evidenceRef`, fase distinta,
  otro recurso, estado incompleto o HTTP diferente no acredita esta regla.
- Las referencias de otras reglas no se aceptan como prueba de esta relación.
- Una falla del validador devuelve `false`; un finding acreditado con relación
  causal no verificada hace que el parser de informe rechace el agregado.
- El catálogo de referencias sigue versionado en Core. El Worker solo consume
  la función del catálogo; el input del sitio y la respuesta Luna no pueden
  sustituirla.

## Aceptación y pruebas TDD

1. Positivo: evidencia pública y medición determinista correlacionadas por el
   mismo UUID acreditan el 404 de la URL solicitada.
2. Negativos: la misma respuesta 404 en `document_navigation` posterior, un
   redirect destination, otro hostname, otra fase, recurso no documental,
   outcome fallido, ref distinta, finding candidato o finding no técnico no
   acreditan la regla.
3. Las pruebas verifican que un hallazgo no relacionado de tipo legal o de
   privacidad no se acredita ni recibe penalización por este validador.
4. Build/typecheck/lint de Core, Worker y Persistencia; suites de contratos del
   informe V2 y la composición Worker; documentación humana en `doc/` y
   actualización del handoff.
