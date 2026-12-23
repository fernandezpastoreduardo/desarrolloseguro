# Nota provisional en informe incompleto con HTTP sin cifrar (T1)

## Alcance

Presentación, en el veredicto del informe V2, de la nota provisional cuando se cumplen a la vez:

1. la observación esencial del sitio está incompleta (`coverage.essentialObservationStatus` distinto de `complete`);
2. hay un hallazgo técnico acreditado `https_redirect_missing` de gravedad `grave` (variante A de `public-audit-v2-transport-findings.md`);
3. ese hallazgo está acreditado por una respuesta HTTP reproducible: la medición publicada contiene una fila `transport_http_homepage` con código 2xx.

Base jurídica: dictamen n.º 23 A. Literal aprobado (no se reescribe):

> Nota provisional. La evaluación global está limitada a un máximo de 50 sobre 100 por una deficiencia técnica acreditada, conforme a los criterios de evaluación de DesarrolloSeguro. La observación del sitio quedó incompleta y la nota podría cambiar si se completa el análisis.

No incluye: el tope de certificado caducado (regla propia pendiente de consulta al abogado), HSTS, variantes B y C, ni ninguna interfaz nueva.

## Límites

- Solo lectura del informe publicado. No se recalcula la nota ni se cambia el adaptador de puntuación.
- La nota no se muestra como ranking: queda excluida de rankings, comparativas, medias y afirmaciones de superioridad o equivalencia. El modelo de presentación expone `rankingEligible: false` cuando el aviso aplica.
- Sin sello de conformidad (ya lo impide `sealAllowed` en core cuando la observación es incompleta).
- Sin preceptos legales ni sanciones en el texto.
- Un hallazgo solo acredita si el informe lo publica como `accredited`. Un candidato, un hallazgo de gravedad moderada o un código parecido (p. ej. `https_redirect_missing_x`) no activan el aviso.

## Comportamiento

- `evaluatePublicAuditProvisionalHttpNoteV1` (core, pura) devuelve `true` solo si se cumplen las tres condiciones del alcance.
- La presentación (`selectVerdict`) añade `provisionalHttpNote`: el literal si aplica, `null` si no. `rankingEligible` vale `false` cuando hay aviso y `true` en otro caso.
- El literal se pinta con el componente de texto existente bajo la nota del veredicto (`VerdictScoreNotes`), también cuando la nota no tiene número.

## Decisión abierta (no implementada)

En core, `essentialObservation` incompleta produce `score: null` (`essential_observation_incomplete`). El dictamen dice «la nota global queda limitada a 50 aun con observación incompleta», lo que implica una nota numérica con observación incompleta. Eso cambia la metodología de puntuación y no lo decide esta tarea. Hasta que el desarrollador decida, el aviso se muestra sin número. Pendiente de decisión de producto.

## Criterios de aceptación

1. Core, válidos: observación incompleta + hallazgo `https_redirect_missing` acreditado grave + fila HTTP 2xx → aplica.
2. Core, negativos: observación `complete` → no aplica; candidato → no; moderado → no; código `https_redirect_missing_x` → no; sin fila HTTP o fila 3xx/4xx/5xx → no; `failed` aplica igual que `incomplete` (observación no completa).
3. Presentación: el modelo lleva el literal exacto y `rankingEligible: false`; sin condiciones, `provisionalHttpNote: null` y `rankingEligible: true`.
4. Recorrido: informe V2 publicado por el parser real (fixture) con esas condiciones → el veredicto muestra el literal; el mismo informe con observación completa no lo muestra.
5. Sin cambios en `scoreV3`, en el golden de V2 ni en `/app/`.
