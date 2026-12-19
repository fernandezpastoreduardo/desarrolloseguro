# V2: diseño del consentimiento y varios CMP simultáneos

Estado: **especificación, no implementada** (2026-12-19). Pendiente de aprobación del desarrollador. Ninguna tarea de la sección
«Troceo» se implementa hasta que el desarrollador indique cuál abordar (norma 17 de `AGENTS.md`).

Fuentes de decisión: entrevista de requisitos del 2026-12-19 (12 respuestas, una pregunta por turno), decisiones del 2026-12-18 sobre
cubbe.es y dictamen #3 del abogado sobre diseño del consentimiento (2026-12-18). Esta spec describe el comportamiento; no fija
textos legales ni cuantías.

Relación con otras guías: continúa el paso de rechazo de [`public-audit-v2-consent-reject-observation.md`](public-audit-v2-consent-reject-observation.md),
que hoy devuelve `control_ambiguous` cuando hay dos controles de rechazo distintos y no pulsa ninguno. Esta línea sustituye ese comportamiento
para el caso de varios CMP. No cambia `/app/`, la auditoría privada (`internal-audit-*`, `processor-auditor-*`) ni V1.

## Alcance y fuera de alcance

Dentro de alcance:

- Detección de varios controles de consentimiento simultáneos en la página auditada.
- Tres estados de prueba sobre esos controles (sección «Los tres estados»).
- Acción de rechazo controlada, uno a uno, con registro de cada paso.
- Presentación en el informe público de los hechos y del aviso «Varios controles de consentimiento simultáneos».
- Hechos de diseño del consentimiento (igualdad de opciones, enlace a la política, contraste) tratados como datos o desviaciones según el nivel
  que fija el dictamen #3.
- Capturas de pantalla de uso interno (sección «Capturas»).

Fuera de alcance:

- **Prácticas abusivas** (paywall, socios, interés legítimo, scripts ocultos y similares). Es una línea aparte con su propia entrevista. Esta
  spec no las define ni las implementa.
- Aceptar analíticas: el usuario ha indicado que, por ahora, que aceptar analíticas genere problemas «no es nuestro problema». Los tres
  estados no incluyen una acción de aceptación.
- Otras normas de consentimiento (premarcadas, cookie walls, igualdad estética). No están en V2 y requieren dictamen propio.
- Publicar capturas de pantalla, cambiar `/app/`, tocar la auditoría privada o cambiar V1.
- Cualquier criterio automático de infracción basado en superficie, color o relleno.

## Decisiones del usuario

Las doce respuestas de la entrevista, tal cual se dieron. Las marcas entre corchetes indican lo que sigue abierto.

1. **Alcance (Q1): C.** Las prácticas abusivas van en línea aparte, con su propia entrevista. Esta línea es solo diseño del banner.
2. **Detección de varios CMP (Q2): B.** Por estructura de la página (varios diálogos o contenedores visibles). Riesgo de falsos positivos.
   Qué es un «control visible»: decisión complementaria 1 más abajo.
3. **Acción en estados 2 y 3 (Q3): A.** Pulsar el rechazo de cada control por separado, en orden fijo, registrando el estado tras cada paso.
   Criterio de orden fijo: orden de aparición en el árbol de accesibilidad de la captura (orden del DOM), entre los controles de rechazo visibles. Decidido por delegación del usuario 2026-12-19, revisable. La pregunta sobre qué hacer si el botón no se identifica quedó cerrada por Q9.
4. **Inconsistencia de políticas entre CMP (Q4): B.** Candidato con título neutro y sin cuantía (nivel C del dictamen #3).
   [Pendiente de dictamen del abogado (pregunta abierta 1).]
5. **Igualdad Aceptar/Rechazar (Q5): B.** Hechos de acceso (capa, número de clics, visibilidad simultánea) más hechos visuales medidos
   (tamaño, contraste, posición), presentados solo como datos. Nunca son infracción por sí solos.
6. **Enlace a la política en el banner (Q6): B.** Desviación acreditada (nivel B), sin precepto ni cuantía. Solo si el enlace no aparece en
   ninguna capa del banner ni en un lugar visible de la página. Riesgo de falso negativo de la detección.
7. **Contraste WCAG 2.2 (Q7): C.** Dato medido, más una indicación de accesibilidad bajo WCAG (puede afectar a la accesibilidad), más un
   candidato de diseño condicionante cuando el contraste de «Rechazar» es mucho peor que el de «Aceptar».
   Umbral del candidato: decisión complementaria 3 más abajo. [Pendiente de dictamen del abogado sobre el candidato (pregunta abierta 2).]
8. **Aviso de mala práctica con varios CMP (Q8): B.** Bloque propio destacado, con el título neutro «Varios controles de consentimiento
   simultáneos», los CMP detectados y el resultado de los tres estados. Sin peso en la puntuación.
9. **Botón de rechazo no identificado (Q9): A.** Ese control queda «no evaluable», se continúa con los demás y se publican solo los estados
   comprobados. Cierra el pendiente de Q3.
10. **Evidencias de captura (Q10): C.** Capturas de escritorio y móvil guardadas solo para revisión interna o rectificación, sin publicarlas.
    En el informe, solo métricas. Revisión de privacidad: decisión complementaria 4 más abajo.
11. **Retención de capturas internas (Q11): A.** 30 días desde el análisis. Se conservan hasta cerrar si hay una reclamación abierta sobre
    ese informe.
12. **«No evaluable» (Q12): A.** Estado visible en la sección de consentimiento, con el motivo concreto. Nunca se marca como «incumplido».

Decisiones complementarias del 2026-12-19 (respuestas del desarrollador a los pendientes anteriores):

1. **Control visible.** Un control es un diálogo o contenedor distinto, con su propio botón, visible a la vez en la misma carga de página,
   con superficie mínima en pantalla y procedente de orígenes o scripts distintos. Varias capas del mismo proveedor cuentan como un único
   control. Cierra el pendiente de Q2 («qué es un control visible») y la pregunta sobre su definición.
2. **Estado 2.** Una sesión por control de rechazo, partiendo del estado 1, solo si el presupuesto de observación lo permite. Si no lo
   permite, el estado 2 queda «no evaluable» con el motivo «presupuesto de observación insuficiente». Cierra el pendiente de Q2 sobre la
   comprobación del estado 2.
3. **Umbral de contraste («mucho peor»).** El candidato de diseño condicionante por contraste (Q7) es candidato cuando el botón «Rechazar»
   queda por debajo de WCAG 2.2 (4,5:1 en texto normal, 3:1 en texto grande) y el botón «Aceptar» lo cumple. Sigue pendiente de dictamen
   del abogado antes de publicarse.
4. **Privacidad de las capturas (Q10).** Revisión técnica propia, sin abogado, con estas medidas: recorte de la captura al banner, acceso
   restringido, borrado automático a los 30 días (Q11) y documentación en `doc/` antes de activar la función.

## Los tres estados

Se evalúan tres estados sobre la misma página, en una sesión por estado. Los tres deben ser conformes a la ley (decisión del desarrollador de
2026-12-18). Aceptar analíticas no forma parte de ninguno de ellos.

| Estado | Descripción | Acción |
|---|---|---|
| 1. Sin interactuar | Ningún consentimiento respondido. | Ninguna. Se observa la página tal como carga. |
| 2. Rechazar con cualquiera | Tras rechazar con uno de los controles de rechazo detectados. | Una sesión por control de rechazo, partiendo del estado 1 (decisión complementaria 2). Si el presupuesto de observación no lo permite, «no evaluable». |
| 3. Rechazar con los dos | Tras rechazar con todos los controles de rechazo detectados. | Pulsar el rechazo de cada control en orden fijo, registrando el estado tras cada paso. |

Reglas:

- El estado 1 se obtiene con la observación `before_consent` ya existente. No requiere clic.
- Los estados 2 y 3 reutilizan el paso de rechazo de V2: un clic por control, sin reintentos, timeout 5 s por clic.
- Estado 2: una sesión por control de rechazo, partiendo del estado 1, solo si el presupuesto de observación lo permite. Si no lo permite,
  el estado 2 queda «no evaluable» con el motivo «presupuesto de observación insuficiente».
- Un estado que no se puede comprobar se marca como «no evaluable» con su motivo. No se extrapola a partir de otro estado.
- El informe solo publica los estados comprobados (Q9).

## Detección por estructura de la página

- Se considera «varios controles simultáneos» cuando hay **dos o más diálogos o contenedores de consentimiento visibles a la vez**
  en la página principal o en el mismo documento, cada uno con su propio botón de rechazo (decisión complementaria 1).
- La detección es estructural: no depende del texto del banner ni de un único proveedor de CMP. Los CMP detectados se identifican
  por su marca pública cuando sea posible; si no, se etiquetan como «CMP no identificado».
- Control visible (decisión complementaria 1): un diálogo o contenedor distinto, con su propio botón, visible a la vez en la misma carga,
  con superficie mínima en pantalla y procedente de orígenes o scripts distintos. Varias capas del mismo proveedor cuentan como un único control.
- Riesgo declarado: falsos positivos (un widget de chat o un aviso de cookies no relacionado puede parecer un segundo CMP) y falsos
  negativos (un banner oculto o dentro de un iframe). Ningún falso positivo debe convertirse en hallazgo sin prueba de los estados
  (ver Q2 y «Presentación»).
- Los diálogos dentro de iframes se marcan «no evaluable» con el motivo «dentro de iframe» (Q12). Nunca se marcan «incumplido».

Responsabilidades separadas (norma 3 de `AGENTS.md`): detectar controles, ordenar los controles, ejecutar cada clic, registrar cada estado y
presentar el resultado son módulos distintos, con pruebas propias.

## Acción de rechazo

- Un clic por control, en el orden fijo de Q3 (decidido por delegación del usuario 2026-12-19, revisable). La lista se calcula una sola
  vez, desde la captura previa al primer clic, con los controles de rechazo visibles en orden de aparición en el árbol de accesibilidad
  (orden del DOM). No se vuelve a buscar tras cada clic: un control que ya no está visible queda «no comprobado» con motivo. En el estado 2
  cada control se prueba en su propia sesión desde el estado 1, así que el orden solo afecta al estado 3. Antes de cada clic se vuelve a verificar que el control sigue visible y que su nombre
  accesible coincide con el capturado.
- Tras cada clic se registra: estado de cookies, almacenamiento y peticiones de terceros, con el mismo contrato que `afterReject`.
- Si un botón de rechazo **no se identifica con claridad**, ese control queda «no evaluable» y el motor continúa con los demás (Q9).
  «Identificar con claridad» se define como el paso de localización de V2 (lista cerrada de nombres e identificadores DOM); no se añaden
  heurísticas nuevas en esta línea sin especificación previa.
- Si un clic no produce efecto verificable, el estado se marca como no comprobado, con motivo. No se interpreta como incumplimiento.
- Nunca se pulsan controles de aceptación en esta línea.

## Presentación en el informe

- **Bloque propio** «Varios controles de consentimiento simultáneos» (Q8). Título neutro. Contiene:
  - Número de controles detectados y CMP identificados (si los hay).
  - Resultado de cada uno de los tres estados: comprobado, no evaluable (con motivo) o no comprobado.
- **Sin peso en la puntuación.** Es informativo; solo puntúa si la conducta tiene consecuencias legales, de accesibilidad o de rendimiento
  (decisión del desarrollador de 2026-12-18), y no se suma a otros hallazgos para formar la puntuación.
- **Hechos de igualdad (nivel A, Q5).** Acceso (capa, número de clics, visibilidad simultánea) y datos visuales medidos (tamaño, contraste,
  posición). Se presentan como datos. Un dato visual distinto no es infracción por sí solo.
- **Enlace a la política (nivel B, Q6).** Desviación acreditada solo si el enlace no aparece en ninguna capa del banner ni en un lugar visible
  de la página. Sin precepto y sin cuantía. La detección del enlace debe comprobar que existe, que funciona y su accesibilidad previa
  (dictamen #3).
- **Contraste (nivel C, Q7).** Dato medido más indicación de accesibilidad bajo WCAG 2.2 (4,5:1 texto normal, 3:1 texto grande, como referencia
  técnica y no como umbral sancionador). El candidato «Diseño del consentimiento potencialmente condicionante» se activa cuando el botón
  «Rechazar» queda por debajo de WCAG 2.2 y el botón «Aceptar» lo cumple (decisión complementaria 3). [Pendiente de dictamen del abogado
  sobre el candidato (pregunta abierta 2).]
- **Candidato de inconsistencia entre políticas (nivel C, Q4).** Título neutro, sin cuantía. [Pendiente de dictamen del abogado (pregunta abierta 1).]
- **Prohibiciones heredadas del dictamen #3.** No se usan reglas automáticas del tipo «superficie mayor del 20 % = infracción» ni «color o
  relleno distinto = infracción». La IA, si se usa, solo puede dar una valoración contextual, nunca la única base de un hallazgo. No se
  muestran multas RGPD automáticas. No se suman máximos de una misma conducta (art. 83.3 RGPD).

## Capturas

- Se guardan capturas de escritorio y de móvil **solo para revisión interna y rectificación** (Q10). No se publican.
- El informe público incluye solo métricas, nunca la imagen.
- Retención: 30 días desde el análisis; se conservan hasta cerrar si hay una reclamación abierta sobre ese informe (Q11).
- Requisitos de medición que debe registrar la captura (dictamen #3): dimensiones y coordenadas del banner, CSS efectivos (opacidad y colores),
  contraste texto/fondo y frente al entorno, visibilidad y superposiciones, número de interacciones para aceptar frente a rechazar,
  comprobación funcional, correlación con las evidencias de almacenamiento, verificación de enlaces, versión de la metodología, y evidencias
  reproducibles y anonimizadas.
- Revisión de privacidad (decisión complementaria 4): revisión técnica propia, sin abogado. Antes de activar la función: recorte de la
  captura al banner, acceso restringido, borrado automático a los 30 días y documentación en `doc/`.

## Criterios de aceptación

Pruebas de módulo:

1. Detector: dos diálogos visibles, con botón propio y de orígenes o scripts distintos, producen dos controles; uno oculto o dentro de un iframe no cuenta como visible (el iframe da «no evaluable»).
2. Detector: un solo banner no activa el bloque de varios controles. Dos capas del mismo proveedor cuentan como un único control y tampoco lo activan.
3. Ordenador: el orden de clic es fijo y reproducible para la misma entrada.
4. Acción: antes de cada clic se revalida el control; si el control ya no está visible, ese paso queda no comprobado con motivo.
5. Botón no identificado: el control queda «no evaluable» y los demás se siguen evaluando (Q9).
6. Registro: cada paso produce un registro con el mismo contrato que `afterReject`; sin valores ni textos de la página.
7. Enlace a política: presencia en capa o lugar visible impide la desviación de nivel B; ausencia en ambos produce nivel B sin precepto ni cuantía.
8. Contraste: el candidato de nivel C aparece solo cuando el botón «Rechazar» queda por debajo de 4,5:1 (texto normal) o 3:1 (texto grande) y el botón «Aceptar» cumple ese mismo umbral (decisión complementaria 3). Su publicación sigue sujeta al dictamen (pregunta abierta 2).
9. Presentación: el bloque «Varios controles de consentimiento simultáneos» no modifica la puntuación.
10. Estado 2: una sesión por control desde el estado 1 cuando el presupuesto de observación lo permite; si no lo permite, queda «no evaluable» con el motivo «presupuesto de observación insuficiente». Estados 2 y 3 no se publican si no están comprobados; no aparece «incumplido» en ningún estado de iframe o de control no identificado.

Pruebas integradas:

11. Chromium real con dos banners de prueba (uno con «Rechazar» y otro con «Reject all»): los tres estados producen resultados comprobados y el informe contiene el bloque con los dos CMP.
12. Chromium real con un banner dentro de iframe: queda «no evaluable» con motivo y sin «incumplido».
13. Chromium real con un botón de rechazo sin nombre reconocible: «no evaluable» para ese control, el resto se evalúa.
14. La salida serializada no contiene valores, textos de la página, URL completas ni identificadores DOM (test con Chromium real).
15. Capturas: se guardan recortadas al banner en almacenamiento interno con acceso restringido, no aparecen en el informe público y se eliminan a los 30 días salvo reclamación abierta. La función no se activa hasta que `doc/` documente estas medidas (decisión complementaria 4).
16. `/app/`, la auditoría privada y V1 no cambian (verificado por diff y pruebas de regresión).

## Troceo propuesto

Cada tarea es un cambio revisable por separado. Ninguna se implementa sin que el desarrollador indique cuál abordar (norma 17 de `AGENTS.md`).

1. **Spec (este documento).** Pendiente de aprobación del desarrollador.
2. **Motor multi-CMP.** Detección por estructura, orden fijo y estados 1-3 con resultados comprobados o «no evaluables». Sin publicar nada.
   No está bloqueada por preguntas abiertas: sus definiciones están en las decisiones complementarias 1 y 2.
3. **Aviso.** Bloque «Varios controles de consentimiento simultáneos» con los CMP y el resultado de cada estado. Sin peso en la puntuación.
4. **Igualdad de opciones, nivel A.** Hechos de acceso y datos visuales medidos, presentados solo como datos.
5. **Niveles B y C.** Enlace a la política (nivel B) y candidatos de nivel C (inconsistencia entre políticas; contraste). Los candidatos de nivel C
   requieren dictamen antes de publicarse.
6. **Contraste y enlace.** Medición del contraste con referencia WCAG 2.2 y verificación del enlace a política.
7. **Capturas y retención.** Almacenamiento interno con recorte al banner y acceso restringido, retención de 30 días, reclamación abierta y
   revisión técnica propia de privacidad (decisión complementaria 4).

Dependencias: la tarea 2 depende de la 1. La 3 depende de la 2. La 4 y la 5 dependen de la 2 y, en la 5, del dictamen para sus candidatos.
La 6 depende de la 4. La 7 puede hacerse después de la 2, pero no se activa ninguna captura antes de documentar sus medidas de privacidad en `doc/`.

## Preguntas abiertas

Pendientes que bloquean solo la publicación de los candidatos de nivel C en la tarea 5. Las demás preguntas de la entrevista quedaron resueltas
(ver «Decisiones del usuario» y «Decisiones complementarias del 2026-12-19»).

1. **Dictamen del abogado sobre el candidato de inconsistencia entre políticas** (Q4, nivel C, título neutro, sin cuantía). Bloquea la publicación
   del candidato en la tarea 5.
2. **Dictamen del abogado sobre el candidato de diseño condicionante por contraste** (Q7, nivel C, umbral WCAG 2.2 de la decisión complementaria 3).
   Bloquea la publicación del candidato en la tarea 5.
