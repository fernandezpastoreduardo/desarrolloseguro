# Nota provisional en informe incompleto con HTTP sin cifrar (T1)

## Alcance

Presentación, en el veredicto del informe V2, de la nota provisional cuando se cumplen a la vez:

1. la observación esencial del sitio está incompleta (`coverage.essentialObservationStatus` distinto de `complete`);
2. hay un hallazgo técnico acreditado `https_redirect_missing` de gravedad `grave` (variante A de `public-audit-v2-transport-findings.md`);
3. ese hallazgo está acreditado por una respuesta HTTP reproducible (contenido real servido por HTTP; no si es solo sospechado). Condición aprobada en el dictamen 23 A. La regla de activación actual (código **200**) es una implementación provisional; ver «Decisión abierta» más abajo.

Base jurídica: dictamen n.º 23 A, dictamen complementario n.º 25 y dictamen n.º 38 (2026-12-24), punto 6. Literal vigente: el del dictamen 38, que sustituye al del dictamen 25 («…por un hallazgo acreditado…») por instrucción expresa del abogado (norma 32: decidido por el abogado, sustituye a la decisión previa). No se reescribe:

> Nota provisional no disponible. La evaluación global está limitada a un máximo de 50 sobre 100 por una deficiencia técnica acreditada. La observación quedó incompleta y no permite calcular una nota numérica completa.

No incluye: el tope de certificado caducado (regla propia pendiente de consulta al abogado), HSTS, variantes B y C, ni ninguna interfaz nueva.

## Límites

- Solo lectura del informe publicado. No se recalcula la nota ni se cambia el adaptador de puntuación.
- La nota no se muestra como ranking: queda excluida de rankings, comparativas, medias y afirmaciones de superioridad o equivalencia. El modelo de presentación expone `rankingEligible: false` cuando el aviso aplica.
- Sin sello de conformidad (ya lo impide `sealAllowed` en core cuando la observación es incompleta).
- Sin preceptos legales ni sanciones en el texto.
- Un hallazgo solo acredita si el informe lo publica como `accredited`. Un candidato, un hallazgo de gravedad moderada o un código parecido (p. ej. `https_redirect_missing_x`) no activan el aviso.

## Evidencia de contenido (lo que falta)

La fila publicada `transport_http_homepage` lleva solo `hostname`, `scheme` y `statusCode`: «Sin cuerpo ni cabeceras». El hecho de origen (`public-audit-transport-http-homepage-v2`) tampoco guarda tamaño ni indicador de cuerpo, y la sonda DS-HTTP-01 solo mide el código. Por tanto **ningún dato publicado prueba que hubiera contenido**. Decisión (fail-closed):

- Solo `200` cuenta como respuesta que sirvió contenido. `204` y `205` no llevan contenido por definición; `201`, `202`, `203` y `206` no se tratan como prueba: ante la duda, no se activa.
- Laguna residual, documentada: un `200` con cuerpo vacío no se distingue de uno con contenido. Cerrarla exige un campo de evidencia (p. ej. tamaño o indicador de cuerpo observado) en la sonda, el hecho y la fila publicada. **Ampliar el contrato queda para después**; no se hace en esta tarea.
- El hallazgo `https_redirect_missing` de core sigue acreditándose con cualquier 2xx (no cambia el scoring ni el tope). Por eso el aviso es más estricto que el hallazgo: un 204 acredita el hallazgo, pero no activa el aviso.

## Comportamiento

- `evaluatePublicAuditProvisionalHttpNoteV1` (core, pura) devuelve `true` solo si se cumplen las tres condiciones del alcance.
- `evaluatePublicAuditProvisionalHttpNoteForReportV1` (core) aplica la misma regla a un informe publicado: lee solo las filas `transport_http_homepage`. La usan la presentación web (`selectVerdict`) y la API (historial).
- La presentación (`selectVerdict`) añade `provisionalHttpNote`: el literal si aplica, `null` si no. `rankingEligible` vale `false` cuando hay aviso y `true` en otro caso.
- El literal se pinta con el componente de texto existente bajo la nota del veredicto (`VerdictScoreNotes`), también cuando la nota no tiene número.
- Historial: la entrada de la API lleva `provisionalHttpNote` (booleano). Si el aviso aplica, **no se muestra cifra** (dictamen 25, «decidido por el abogado»; sustituye a la decisión previa): la entrada muestra el literal «Nota provisional no disponible», tenga o no nota numérica en core. Sin aviso, el texto de la nota no cambia.
- Recorrido: el informe de prueba se construye con los helpers reales de core (`evaluatePublicAuditHttpsMissingFindingV2`, `parseTransportHttpHomepageEvidenceV2`) y se valida una sola vez con `parsePublicAuditPublicReportV2`. No se muta el DTO después de validarlo. Un informe con observación incompleta y hallazgo acreditado usa resumen `accredited_findings` (el parser lo exige).

## Decisión pendiente: activación con 200 de cuerpo vacío (no decidida)

La regla implementada solo exige código 200. Un 200 sin cuerpo activa el aviso aunque no haya contenido servido, y la condición aprobada exige contenido real. Los datos publicados no pueden probarlo («Sin cuerpo ni cabeceras»). Este texto deja la regla tal como está y la marca como decisión pendiente del desarrollador/abogado. No se cambia en esta tarea: o se acepta la laguna, o se amplía el contrato de evidencia (sonda, hecho y fila publicada) para comprobar el cuerpo.

## Decisión abierta (no implementada)

En core, `essentialObservation` incompleta produce `score: null` (`essential_observation_incomplete`). El dictamen dice «la nota global queda limitada a 50 aun con observación incompleta», lo que implica una nota numérica con observación incompleta. Eso cambia la metodología de puntuación y no lo decide esta tarea. Hasta que el desarrollador decida, el aviso se muestra sin número. Pendiente de decisión de producto.

## Criterios de aceptación

1. Core, válidos: observación incompleta + hallazgo `https_redirect_missing` acreditado grave + fila HTTP 200 → aplica.
2. Core, negativos: observación `complete` → no aplica; candidato → no; moderado → no; código `https_redirect_missing_x` → no; sin fila HTTP, fila 3xx/4xx/5xx → no; 204, 205, 201, 202, 203, 206 → no; `failed` aplica igual que `incomplete` (observación no completa).
3. Presentación: el modelo lleva el literal exacto y `rankingEligible: false`; sin condiciones, `provisionalHttpNote: null` y `rankingEligible: true`.
4. Recorrido: informe V2 construido y validado por `parsePublicAuditPublicReportV2` con esas condiciones → el veredicto muestra el literal; el mismo informe con observación completa no lo muestra; con 204 no lo muestra.
5. Historial: la entrada con aviso muestra el literal «Nota provisional no disponible» y ninguna cifra, con nota numérica o sin ella; sin aviso, el texto no cambia.
6. Sin cambios en `scoreV3`, en el golden de V2 ni en `/app/`.

## Presentación sin cifra (dictamen 25)

Decidido por el abogado, sustituye a la decisión previa: cuando aplica el aviso, la cifra no se muestra ni en el anillo ni en el título del veredicto, ni en el historial («Evaluación global: N de 100» no se pinta). El historial muestra el literal «Nota provisional no disponible». Siguen visibles el estado «Provisional», la cobertura, la ausencia de sello y la exclusión de comparativas. La API conserva la nota numérica; solo cambia la presentación.

**Pendiente de consulta al abogado:** la instrucción «nunca sin nota» no aparece en las normas ni en las especificaciones del repositorio. Si se refiere a una regla general que choca con mostrar el aviso sin cifra, no se cambia nada hasta consultarlo.
