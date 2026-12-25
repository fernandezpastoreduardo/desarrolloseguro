# V2: diseño del consentimiento y varios CMP simultáneos

Estado: **especificación, no implementada** (2026-12-19; actualizada tras el dictamen #5 del mismo día). Tareas 3 a 9 del troceo
aplazadas a `wanna-bes.md` por decisión del desarrollador (2026-12-19); la tarea 2 figura como fusionada (PR #234). Ninguna tarea de la sección «Troceo» se implementa hasta que el desarrollador indique cuál abordar (norma 17 de `AGENTS.md`).

Fuentes de decisión: entrevista de requisitos del 2026-12-19 (12 respuestas, una pregunta por turno), decisiones del 2026-12-18 sobre
cubbe.es, dictamen #3 del abogado sobre diseño del consentimiento (2026-12-18) y dictamen #5 del abogado sobre varios CMP (2026-12-19).
Esta spec describe el comportamiento y fija los textos de publicación aprobados por el dictamen #5 (sección «Textos de publicación
aprobados»). No fija cuantías.

Relación con otras guías: continúa el paso de rechazo de [`public-audit-v2-consent-reject-observation.md`](public-audit-v2-consent-reject-observation.md),
que hoy devuelve `control_ambiguous` cuando hay dos controles de rechazo distintos y no pulsa ninguno. Esta línea sustituye ese comportamiento
para el caso de varios CMP. No cambia `/app/`, la auditoría privada (`internal-audit-*`, `processor-auditor-*`) ni V1.

## Alcance y fuera de alcance

Dentro de alcance:

- Detección de varios controles de consentimiento simultáneos en la página auditada.
- Cuatro escenarios independientes de prueba sobre esos controles (sección «Los cuatro escenarios»).
- Acción de rechazo controlada, uno a uno, con registro de cada paso.
- Presentación en el informe público de los hechos y del aviso «Varios controles de consentimiento simultáneos».
- Hechos de diseño del consentimiento (igualdad de opciones, enlace a la política, contraste) tratados como datos o desviaciones según el nivel
  que fijan los dictámenes #3 y #5.
- Capturas de pantalla de uso interno (sección «Capturas»).

Fuera de alcance:

- **Prácticas abusivas** (paywall, socios, interés legítimo, scripts ocultos y similares). Es una línea aparte con su propia entrevista. Esta
  spec no las define ni las implementa.
- Aceptar analíticas: el usuario ha indicado que, por ahora, que aceptar analíticas genere problemas «no es nuestro problema». Los escenarios
  no incluyen una acción de aceptación.
- Otras normas de consentimiento (premarcadas, cookie walls, igualdad estética). No están en V2 y requieren dictamen propio.
- Publicar capturas de pantalla, cambiar `/app/`, tocar la auditoría privada o cambiar V1.
- Cualquier criterio automático de infracción basado en superficie, color o relleno.

## Decisiones del usuario

Las doce respuestas de la entrevista, tal cual se dieron. Las marcas entre corchetes indican lo que cambió después.

1. **Alcance (Q1): C.** Las prácticas abusivas van en línea aparte, con su propia entrevista. Esta línea es solo diseño del banner.
2. **Detección de varios CMP (Q2): B.** Por estructura de la página (varios diálogos o contenedores visibles). Riesgo de falsos positivos.
   Qué es un «control visible»: decisión complementaria 1 más abajo.
3. **Acción en estados 2 y 3 (Q3): A.** Pulsar el rechazo de cada control por separado, en orden fijo, registrando el estado tras cada paso.
   Criterio de orden fijo: orden de aparición en el árbol de accesibilidad de la captura (orden del DOM), entre los controles de rechazo visibles. Decidido por delegación del usuario 2026-12-19, revisable. La pregunta sobre qué hacer si el botón no se identifica quedó cerrada por Q9.
   [Reformulada por el dictamen #5: los estados 2 y 3 son ahora los escenarios 2 a 4. El orden fijo se mantiene.]
4. **Inconsistencia de políticas entre CMP (Q4): B.** Candidato con título neutro y sin cuantía (nivel C del dictamen #3).
   [Texto de publicación aprobado por el dictamen #5: ver «Textos de publicación aprobados», A. Pregunta abierta 1 resuelta.]
5. **Igualdad Aceptar/Rechazar (Q5): B.** Hechos de acceso (capa, número de clics, visibilidad simultánea) más hechos visuales medidos
   (tamaño, contraste, posición), presentados solo como datos. Nunca son infracción por sí solos.
6. **Enlace a la política en el banner (Q6): B.** Desviación acreditada (nivel B), sin precepto ni cuantía. Solo si el enlace no aparece en
   ninguna capa del banner ni en un lugar visible de la página. Riesgo de falso negativo de la detección.
   [Sustituida por el dictamen #5: ver «Textos de publicación aprobados», C (tabla de casos e inspecciones mínimas).]
7. **Contraste WCAG 2.2 (Q7): C.** Dato medido, más una indicación de accesibilidad bajo WCAG (puede afectar a la accesibilidad), más un
   candidato de diseño condicionante cuando el contraste de «Rechazar» es mucho peor que el de «Aceptar».
   Umbral del candidato: decisión complementaria 3 más abajo.
   [Texto de publicación, tabla de resultados y umbral aprobados por el dictamen #5: ver «Textos de publicación aprobados», B. Pregunta abierta 2 resuelta.]
8. **Aviso de mala práctica con varios CMP (Q8): B.** Bloque propio destacado, con el título neutro «Varios controles de consentimiento
   simultáneos», los CMP detectados y el resultado de los escenarios 1 a 4. Sin peso en la puntuación.
   [Texto aprobado por el dictamen #5: ver «Textos de publicación aprobados», D.]
9. **Botón de rechazo no identificado (Q9): A.** Ese control queda «no evaluable», se continúa con los demás y se publican solo los escenarios
   comprobados. Cierra el pendiente de Q3.
10. **Evidencias de captura (Q10): C.** Capturas de escritorio y móvil guardadas solo para revisión interna o rectificación, sin publicarlas.
    En el informe, solo métricas. Revisión de privacidad: decisión complementaria 4 más abajo.
11. **Retención de capturas internas (Q11): A.** 30 días desde el análisis. Se conservan hasta cerrar si hay una reclamación abierta sobre
    ese informe.
12. **«No evaluable» (Q12): A.** Estado visible en la sección de consentimiento, con el motivo concreto. Nunca se marca como «incumplido».

Decisiones complementarias del 2026-12-19 (respuestas del desarrollador a los pendientes anteriores):

1. **Control visible.** Un control es un diálogo o contenedor distinto, con su propio botón, visible a la vez en la misma carga de página,
   visible en pantalla con la visibilidad mínima de «Detección por estructura de la página» (decidido por el usuario 2026-12-19, basado en
   mínimos UX/UI) y procedente de orígenes o scripts distintos. Varias capas del mismo proveedor cuentan como un único
   control. Cierra el pendiente de Q2 («qué es un control visible») y la pregunta sobre su definición.
2. **Escenarios 2 a 4 (reformulada por el dictamen #5).** Una sesión por escenario de un solo control (escenarios 2 y 3), y una sesión por
   orden en el escenario 4, cada una en contexto limpio, solo si el presupuesto de observación lo permite. Si no lo permite, el escenario
   queda «no evaluado» con el motivo «presupuesto de observación insuficiente». Cierra el pendiente de Q2 sobre la comprobación de estos
   escenarios. Sustituye el «estado 2» de la versión anterior de esta spec.
3. **Umbral de contraste («mucho peor»).** El candidato de diseño condicionante por contraste (Q7) se activa cuando el botón «Rechazar»
   queda por debajo de WCAG 2.2 y el botón «Aceptar» lo cumple. Umbrales del dictamen #5: 4,5:1 en texto normal; 3:1 en texto grande
   (18 pt, o 14 pt en negrita). Las condiciones de medición y los resultados están en «Textos de publicación aprobados», B.
4. **Privacidad de las capturas (Q10).** Revisión técnica propia, sin abogado, con estas medidas: recorte de la captura al banner, acceso
   restringido, borrado automático a los 30 días (Q11) y documentación en `doc/` antes de activar la función.

Actualización con el dictamen #5 aprobada por el usuario 2026-12-19 («el abogado manda»).

## Dictamen #5 del abogado (2026-12-19)

Premisa del dictamen: usar varios CMP no es infracción por sí mismo. Reglas que incorpora esta spec:

1. **Distinción de botones de rechazo.**
   - «Rechazar todo»: rechazo global del CMP.
   - «Rechazar»: rechazo de un servicio o finalidad concreta.
   - «Rechazar cookies»: rechazo de cookies. No equivale a oponerse al interés legítimo.
2. **Rechazo aparentemente global.** Un «Rechazar todo» que obliga a rechazar también en un segundo CMP es una posible deficiencia relevante.
3. **Un segundo CMP no justifica tecnologías no exentas.** Usar varios CMP no permite cargar tecnologías no exentas sin consentimiento válido.
   Ese hallazgo legal se mantiene con independencia de los escenarios.
4. **Mismo tratamiento.** Una discrepancia entre CMP solo cuenta como contradicción cuando recae sobre el mismo tratamiento (ver A).
5. **Sin cuantías automáticas.** El régimen aplicable ya está definido en el dictamen (art. 22.2 y 38.4.g LSSI; RGPD según el caso).
   Ningún escenario ni candidato genera una cuantía.

## Los cuatro escenarios

Cada escenario se evalúa sobre la misma página en un **contexto de navegador limpio e independiente**: sin cookies, almacenamiento ni
estado de los escenarios anteriores. Se mantiene la decisión de una sesión por control y el presupuesto de observación (decisión
complementaria 2; Q15). Aceptar analíticas no forma parte de ningún escenario.

Se llama A y B a los dos primeros controles de rechazo visibles, en orden de DOM (Q3). Para más de dos controles, ver «Preguntas abiertas».

| Escenario | Descripción | Acción | Sesiones |
|---|---|---|---|
| 1. Sin interactuar | Ningún control pulsado. | Ninguna. Se observa la página tal como carga (observación `before_consent` existente). | 1 |
| 2. Solo en A | Rechazo únicamente en el control A. | Un clic de rechazo en A. | 1 |
| 3. Solo en B | Rechazo únicamente en el control B. | Un clic de rechazo en B. | 1 |
| 4. En ambos | Rechazo en A y en B. | A→B (orden DOM, obligatorio si hay presupuesto) y, cuando el presupuesto lo permita, B→A. | 1 por orden |

Reglas:

- **No se eliminan banners ni se tocan preferencias por JS.** Solo se pulsan controles de rechazo visibles, como lo haría una persona.
- **Evidencia por escenario y por paso:** estado de cookies, estado de almacenamiento, peticiones de red de terceros, cambios de
  preferencias observados tras cada clic y persistencia tras recargar la página.
- **Escenario 4, orden B→A:** si el presupuesto no lo permite, ese orden queda «no evaluado» con el motivo «presupuesto de observación
  insuficiente». El orden A→B se publica si está comprobado.
- **Un CMP bloquea al otro.** Si la acción sobre un control queda impedida por el otro (por ejemplo, el segundo control no puede pulsarse),
  el escenario o el orden afectado queda «no evaluado» con su motivo concreto.
- Un escenario que no se puede comprobar se marca «no evaluado» con su motivo. No se extrapola a partir de otro escenario.
- El informe solo publica los escenarios comprobados (Q9, Q12).

## Detección por estructura de la página

- Se considera «varios controles simultáneos» cuando hay **dos o más diálogos o contenedores de consentimiento visibles a la vez**
  en la página principal o en el mismo documento, cada uno con su propio botón de rechazo (decisión complementaria 1).
- La detección es estructural: no depende del texto del banner ni de un único proveedor de CMP. Los CMP detectados se identifican
  por su marca pública cuando sea posible; si no, se etiquetan como «CMP no identificado».
- Control visible (decisión complementaria 1): un diálogo o contenedor distinto, con su propio botón, visible a la vez en la misma carga,
  y procedente de orígenes o scripts distintos. Varias capas del mismo proveedor cuentan como un único control.
- **Visibilidad mínima de un control** (decidido por el usuario 2026-12-19, basado en mínimos UX/UI). Un control cuenta como visible solo si
  se cumplen **todas** estas condiciones:
  - su caja renderizada intersecta el viewport;
  - tiene opacidad > 0;
  - tiene `visibility` visible;
  - no está oculto por otro elemento en su punto central;
  - mide al menos 24×24 píxeles CSS (mínimo de tamaño de objetivo de WCAG 2.2, criterio 2.5.8, usado como referencia técnica de UX).
- **Simultaneidad acreditada.** Los controles deben estar visibles y operativos. Que se carguen librerías de dos CMP no basta.
- Riesgo declarado: falsos positivos (un widget de chat o un aviso de cookies no relacionado puede parecer un segundo CMP) y falsos
  negativos (un banner oculto o dentro de un iframe). Ningún falso positivo debe convertirse en hallazgo sin prueba de los escenarios
  (ver Q2 y «Presentación»).
- Los diálogos dentro de iframes se marcan «no evaluable» con el motivo «dentro de iframe» (Q12). Nunca se marcan «incumplido».

Responsabilidades separadas (norma 3 de `AGENTS.md`): detectar controles, ordenar los controles, ejecutar cada clic, registrar cada paso,
ejecutar los escenarios y presentar el resultado son módulos distintos, con pruebas propias.

## Acción de rechazo

- Un clic por control, en el orden fijo de Q3 (decidido por delegación del usuario 2026-12-19, revisable). La lista se calcula una sola
  vez, desde la captura previa al primer clic, con los controles de rechazo visibles en orden de aparición en el árbol de accesibilidad
  (orden del DOM). No se vuelve a buscar tras cada clic: un control que ya no está visible queda «no comprobado» con motivo.
  En los escenarios 2 y 3 cada control se prueba en su propia sesión, así que el orden solo afecta al escenario 4. Antes de cada clic se
  vuelve a verificar que el control sigue visible y que su nombre accesible coincide con el capturado.
- Tras cada clic se registra la evidencia del escenario (cookies, almacenamiento, peticiones de terceros, cambios de preferencias y
  persistencia tras recargar), con el mismo contrato que `afterReject`.
- Si un botón de rechazo **no se identifica con claridad**, ese control queda «no evaluable» y el motor continúa con los demás (Q9).
  «Identificar con claridad» se define como el paso de localización de V2 (lista cerrada de nombres e identificadores DOM); no se añaden
  heurísticas nuevas en esta línea sin especificación previa. Ver «Limitaciones técnicas conocidas».
- Si un clic no produce efecto verificable, el paso se marca como no comprobado, con motivo. No se interpreta como incumplimiento.
- Nunca se pulsan controles de aceptación en esta línea.

## Textos de publicación aprobados

Textos aprobados literalmente por el dictamen #5 (2026-12-19). Son los únicos textos de publicación de estos candidatos y bloques. Cada uno
se publica solo cuando se cumplen sus condiciones. Ninguno afirma infracción legal.

### A. Información contradictoria entre gestores de consentimiento (candidato, nivel C)

**Título:** «Información contradictoria entre gestores de consentimiento»

**Texto:** «Se han observado declaraciones incompatibles entre los mecanismos de gestión del consentimiento del sitio respecto de una misma
tecnología, finalidad o condición de tratamiento. Esta discrepancia puede dificultar que el usuario adopte una decisión informada. No se
atribuye todavía una infracción legal.»

Condiciones:

- Contradicción no es omisión ni diferencia terminológica. Hace falta que ambos CMP se refieran al mismo tratamiento (misma tecnología,
  finalidad o condición de tratamiento).
- Evidencia mínima: ambos CMP identificados; texto literal de cada declaración; capturas; URL, fecha y hora; tratamiento afectado; estado
  del consentimiento al observarla; comprobación de ámbito, finalidad y responsable; reproducción de la observación si el contenido es dinámico.
- Mismo tratamiento para ambos CMP: sin esa correspondencia no hay candidato.
- Se conserva el contexto completo internamente y se publican solo los fragmentos necesarios (ver «Capturas»).
- La IA, si se usa, solo genera candidatos. Nunca es la base única de un hallazgo.
- Fundamento citado en el dictamen (uso interno): art. 22.2 LSSI; RGPD arts. 5.1.a, 12.1, 13.1.c y 13.2.a; WP260 ap. 35.

### B. Diseño del consentimiento potencialmente condicionante: contraste insuficiente del rechazo (candidato, nivel C)

**Título:** «Diseño del consentimiento potencialmente condicionante: contraste insuficiente del rechazo»

**Texto:** «El contraste del texto de la opción de rechazo no alcanza el umbral técnico establecido por WCAG 2.2, mientras que la opción de
aceptación sí lo alcanza. Esta diferencia puede dificultar la identificación o lectura de la opción de rechazo. No se atribuye todavía una
infracción legal.»

Referencia técnica: WCAG 1.4.3 (nivel AA). 4,5:1 para texto normal; 3:1 para texto grande (18 pt, o 14 pt en negrita). No hay otras
condiciones de tamaño o posición.

Condiciones de medición:

- Las dos opciones deben ser equivalentes en la decisión que ofrecen, estar operativas y mostrarse en el mismo contexto.
- Se miden los colores efectivamente renderizados, no los declarados en CSS.
- El umbral se aplica según el tamaño y el peso del texto.
- Se tienen en cuenta transparencias y fondos reales.
- Si el fondo es indeterminable, el resultado es «no evaluado».

Tabla de resultados:

| Aceptar | Rechazar | Resultado |
|---|---|---|
| Cumple | No cumple | Candidato (si el rechazo es casi ilegible, con alta confianza) |
| No cumple | No cumple | «Deficiencia de contraste» (texto de publicación pendiente; ver «Preguntas abiertas») |
| Cumple | Cumple | Sin candidato. No prueba una prominencia equivalente |
| Fondo indeterminable | Cualquiera | No evaluado |

Notas:

- WCAG se usa como referencia técnica y no como umbral sancionador. Nunca es una infracción automática.
- Fundamento interpretativo citado en el dictamen (uso interno): guía de la AEPD (p. 21) y directrices del CEPD sobre banners (17-1-2023,
  ap. 6 D y E).
- Este texto sustituye la condición pendiente de la decisión complementaria 3 y de la pregunta abierta 2 de la versión anterior.

### C. Ausencia de acceso visible a la información detallada sobre cookies (desviación acreditada, nivel B)

**Título:** «Ausencia de acceso visible a la información detallada sobre cookies»

**Texto:** «Durante la auditoría se ha comprobado que el mecanismo de consentimiento presenta información por capas sin ofrecer un acceso
visible y funcional a la información detallada sobre las cookies. Las capas y zonas de navegación previstas en la metodología han sido
inspeccionadas. Esta configuración se aparta de los criterios de accesibilidad informativa de la Agencia Española de Protección de Datos.»

Regla: la desviación se acredita **solo** con información por capas que no tiene acceso visible y funcional a la información detallada.
No hay obligación de enlace literal. Sustituye la regla de Q6.

Tabla de casos:

| Caso | Resultado |
|---|---|
| Sin enlace, pero la información completa está directamente en el mecanismo | No es desviación |
| «Más información» (o equivalente) que lleva a la información detallada | Válido. No es desviación |
| Enlace solo en el pie de página | Evaluar |
| Capas con información por capas y sin acceso visible y funcional | Desviación acreditada |
| Solo tecnologías exentas de consentimiento | No se exige |
| Inspección incompleta | No evaluado |

Inspecciones mínimas: primera capa; panel; desplegables; enlaces y botones equivalentes; pie de página; iframes y Shadow DOM accesibles;
destino real de cada enlace; contenido directo; carga asíncrona. Las zonas inspeccionadas se registran en el informe.

Condiciones: la inspección incompleta da «no evaluado», nunca desviación. Sin precepto sancionador ni cuantía en el texto.
Fundamento citado en el dictamen (uso interno): art. 22.2 LSSI; arts. 12 y 13 RGPD; art. 11 LOPDGDD.

### D. Varios controles de consentimiento simultáneos (aviso informativo)

**Título:** «Varios controles de consentimiento simultáneos»

**Texto:** «Durante la auditoría se han identificado varios mecanismos de gestión del consentimiento activos simultáneamente en la página
analizada. Se han realizado comprobaciones independientes para observar el comportamiento del sitio ante las distintas opciones de rechazo.
La presencia de varios mecanismos no constituye por sí misma una infracción legal.»

Condiciones:

- Simultaneidad acreditada: los controles están visibles y son operativos (ver «Detección por estructura de la página»).
- Proveedores nombrables solo si la atribución es fiable. Si no, «CMP no identificado».
- Se publican los escenarios 1 a 4 comprobados, cada uno con su resultado o su motivo de «no evaluado».
- Informativo y sin peso en la puntuación (ver «Presentación en el informe»).

## Presentación en el informe

- **Bloque propio** «Varios controles de consentimiento simultáneos» (texto D). Contiene:
  - Número de controles detectados y CMP identificados (si los hay).
  - Resultado de cada escenario (1 a 4, incluido el orden B→A del escenario 4): comprobado, no evaluado (con motivo) o no comprobado.
- **Sin peso en la puntuación.** Es informativo; solo puntúa si la conducta tiene consecuencias legales, de accesibilidad o de rendimiento
  (decisión del desarrollador de 2026-12-18), y no se suma a otros hallazgos para formar la puntuación.
- **Hechos de igualdad (nivel A, Q5).** Acceso (capa, número de clics, visibilidad simultánea) y datos visuales medidos (tamaño, contraste,
  posición). Se presentan como datos. Un dato visual distinto no es infracción por sí solo.
- **Enlace a la política (nivel B).** Texto C, con su tabla de casos. Sin precepto y sin cuantía en el informe.
- **Contraste (nivel C).** Dato medido más indicación de accesibilidad bajo WCAG 2.2, y el candidato del texto B cuando se cumplen sus
  condiciones.
- **Candidato de inconsistencia entre políticas (nivel C).** Texto A, cuando se cumplen sus condiciones.
- **Distinción de botones.** Cada botón se presenta según su tipo («Rechazar todo», «Rechazar» o «Rechazar cookies», dictamen #5, punto 1).
  Un rechazo aparentemente global que obliga a rechazar en un segundo CMP se presenta como posible deficiencia relevante. Un segundo
  CMP nunca justifica tecnologías no exentas sin consentimiento válido: ese hallazgo se mantiene.
- **Evidencia contextual interna.** El informe público publica solo los fragmentos necesarios de cada evidencia (ver «Capturas»).
- **Prohibiciones heredadas del dictamen #3.** No se usan reglas automáticas del tipo «superficie mayor del 20 % = infracción» ni «color o
  relleno distinto = infracción». La IA, si se usa, solo puede dar una valoración contextual, nunca la única base de un hallazgo. No se
  muestran multas RGPD automáticas. No se suman máximos de una misma conducta (art. 83.3 RGPD).

## Limitaciones técnicas conocidas

Limitaciones del código actual que la implementación debe tratar. No se corrigen en esta spec.

- `apps/desarrollo-seguro/worker/src/public-audit-v2-consent-reject-locator.ts` devuelve `ambiguous` cuando hay más de un candidato. Con
  varios CMP hay que diferenciar los candidatos por mecanismo (a qué CMP pertenecen) antes de devolver el resultado. No se añaden
  heurísticas nuevas sin especificación previa.
- `apps/desarrollo-seguro/worker/src/public-audit-consent-ui-capture-v1.ts` enmascara iframes, por lo que impide medir el contraste de un
  CMP dentro de un iframe. **No se quita esa protección.** La medición de contraste en iframes se hace con una captura o medición específica
  (tarea de contraste del troceo).

## Capturas

- Se guardan capturas de escritorio y de móvil **solo para revisión interna y rectificación** (Q10). No se publican.
- El informe público incluye solo métricas, nunca la imagen.
- Retención: 30 días desde el análisis; se conservan hasta cerrar si hay una reclamación abierta sobre ese informe (Q11).
- Requisitos de medición que debe registrar la captura (dictamen #3): dimensiones y coordenadas del banner, CSS efectivos (opacidad y colores),
  contraste texto/fondo y frente al entorno, visibilidad y superposiciones, número de interacciones para aceptar frente a rechazar,
  comprobación funcional, correlación con las evidencias de almacenamiento, verificación de enlaces, versión de la metodología, y evidencias
  reproducibles y anonimizadas.
- Evidencia contextual (dictamen #5): se conserva internamente el contexto completo de cada evidencia y el informe público publica solo
  los fragmentos necesarios. Las capturas siguen las reglas de retención de Q11.
- Revisión de privacidad (decisión complementaria 4): revisión técnica propia, sin abogado. Antes de activar la función: recorte de la
  captura al banner, acceso restringido, borrado automático a los 30 días y documentación en `doc/`.

## Criterios de aceptación

Pruebas de módulo:

1. Detector: dos diálogos visibles, con botón propio y de orígenes o scripts distintos, producen dos controles. Un control que no cumple la visibilidad mínima de «Detección por estructura de la página» (fuera del viewport, opacidad 0, `visibility` distinto de visible, tapado en su punto central o menor de 24×24 px CSS) no cuenta como visible; un control dentro de un iframe tampoco (el iframe da «no evaluable»). Casos límite: 23×23 px no cuenta; 24×24 px sí. Decidido por el usuario 2026-12-19, basado en mínimos UX/UI.
2. Detector: un solo banner no activa el bloque de varios controles. Dos capas del mismo proveedor cuentan como un único control y tampoco lo activan.
3. Ordenador: el orden de clic es fijo y reproducible para la misma entrada; A y B son los dos primeros controles de rechazo en orden DOM.
4. Acción: antes de cada clic se revalida el control; si el control ya no está visible, ese paso queda no comprobado con motivo.
5. Botón no identificado: el control queda «no evaluable» y los demás se siguen evaluando (Q9).
6. Registro: cada paso produce un registro con el mismo contrato que `afterReject` (cookies, almacenamiento, red, cambios de preferencias y persistencia tras recarga), sin valores ni textos de la página.
7. Escenarios: el escenario 1 no requiere clic; los escenarios 2 y 3 usan una sesión limpia cada uno; el escenario 4 usa una sesión por orden. Si el presupuesto no alcanza para B→A, ese orden queda «no evaluado» con su motivo y el orden A→B se publica si está comprobado.
8. Ningún escenario elimina banners ni escribe preferencias del CMP por JS: solo se producen clics de rechazo sobre controles visibles.
9. Un CMP que bloquea al otro produce «no evaluado» para el escenario u orden afectado, con su motivo; no se extrapola a partir de otro escenario.
10. Enlace a política (texto C): cada fila de la tabla de casos produce su resultado (sin enlace con información directa, «Más información», solo pie, capas sin acceso, solo tecnologías exentas e inspección incompleta). Inspección incompleta nunca da desviación.
11. Contraste (texto B): el candidato aparece solo cuando «Rechazar» queda por debajo de 4,5:1 (texto normal) o 3:1 (texto grande, 18 pt o 14 pt en negrita) y «Aceptar» lo cumple. Ambos incumplen, cumplen o fondo indeterminable producen los resultados de la tabla. Casi ilegible eleva la confianza.
12. Inconsistencia (texto A): el candidato solo aparece con mismo tratamiento; una omisión o diferencia terminológica no lo activa.
13. Distinción de botones: un «Rechazar todo» que obliga a rechazar en un segundo CMP se marca como posible deficiencia relevante; un segundo CMP no cierra el hallazgo de tecnologías no exentas.
14. Presentación: el bloque «Varios controles de consentimiento simultáneos» no modifica la puntuación; los textos publicados coinciden literalmente con los de «Textos de publicación aprobados».
15. Estado de iframe o de control no identificado: no aparece «incumplido» en ningún escenario.

Pruebas integradas:

16. Chromium real con dos banners de prueba (uno con «Rechazar» y otro con «Reject all»): los escenarios 1 a 4 producen resultados comprobados (con el orden B→A si el presupuesto lo permite) y el informe contiene el bloque con los dos CMP.
17. Chromium real con un banner dentro de iframe: queda «no evaluable» con motivo y sin «incumplido».
18. Chromium real con un botón de rechazo sin nombre reconocible: «no evaluable» para ese control, el resto se evalúa.
19. Chromium real con información por capas: la inspección cubre iframes y Shadow DOM accesibles y, si queda incompleta, el resultado es «no evaluado».
20. La salida serializada no contiene valores, textos de la página, URL completas ni identificadores DOM (test con Chromium real).
21. Capturas: se guardan recortadas al banner en almacenamiento interno con acceso restringido, no aparecen en el informe público y se eliminan a los 30 días salvo reclamación abierta. La función no se activa hasta que `doc/` documente estas medidas (decisión complementaria 4).
22. `/app/`, la auditoría privada y V1 no cambian (verificado por diff y pruebas de regresión).

## Troceo propuesto

Cada tarea es un cambio revisable por separado. Ninguna se implementa sin que el desarrollador indique cuál abordar (norma 17 de `AGENTS.md`).

1. **Spec (este documento).** Pendiente de aprobación del desarrollador.
2. **Localizador por mecanismo.** `public-audit-v2-consent-reject-locator.ts`: diferenciar candidatos cuando hay más de uno, sin devolver
   `ambiguous` por defecto. Sin dependencias de preguntas abiertas. **Fusionada (PR #234).**
3. **Motor multi-CMP.** Detección por estructura, orden fijo y escenarios 1 a 4 con resultados comprobados o «no evaluados». Sin publicar nada.
   Depende de 1 y 2. **Aplazada a `wanna-bes.md` por decisión del desarrollador (2026-12-19).**
4. **Aviso.** Bloque «Varios controles de consentimiento simultáneos» (texto D) con los CMP y el resultado de cada escenario. Sin peso en la
   puntuación. Depende de 3. **Aplazada a `wanna-bes.md` por decisión del desarrollador (2026-12-19).**
5. **Igualdad de opciones, nivel A.** Hechos de acceso y datos visuales medidos, presentados solo como datos. Depende de 3. **Aplazada a `wanna-bes.md` por decisión del desarrollador (2026-12-19).**
6. **Enlace a la política, nivel B.** Inspección mínima, tabla de casos y texto C. Depende de 3. **Aplazada a `wanna-bes.md` por decisión del desarrollador (2026-12-19).**
7. **Contraste, nivel C.** Medición con referencia WCAG 1.4.3, tabla de resultados y texto B. Incluye la medición específica de CMP dentro de
   iframes, sin quitar la protección de `public-audit-consent-ui-capture-v1.ts`. Depende de 3. **Aplazada a `wanna-bes.md` por decisión del desarrollador (2026-12-19).**
8. **Inconsistencia entre políticas, nivel C.** Candidato y texto A, con evidencia mínima. Depende de 3. **Aplazada a `wanna-bes.md` por decisión del desarrollador (2026-12-19).**
9. **Capturas y retención.** Almacenamiento interno con recorte al banner y acceso restringido, retención de 30 días, reclamación abierta y
   revisión técnica propia de privacidad (decisión complementaria 4). Depende de 3. No se activa ninguna captura antes de documentar sus medidas
   de privacidad en `doc/`. **Aplazada a `wanna-bes.md` por decisión del desarrollador (2026-12-19).**

Dependencias: la 2 no depende de la 1 salvo por la aprobación de esta spec. La 3 depende de la 1 y la 2. Las tareas 4 a 9 dependen de la 3.
Los candidatos de nivel C (tareas 7 y 8) publican solo sus textos aprobados y solo cuando se cumplen sus condiciones.

## Preguntas abiertas

Resueltas por el dictamen #5 (2026-12-19):

- ~~1. Dictamen sobre el candidato de inconsistencia entre políticas (Q4).~~ **RESUELTA** por el dictamen #5: texto A.
- ~~2. Dictamen sobre el candidato de diseño condicionante por contraste (Q7).~~ **RESUELTA** por el dictamen #5: texto B y tabla de resultados.

Pendientes tras el dictamen #5:

1. **Caso «ambos botones incumplen» del contraste.** El dictamen califica ese caso como «deficiencia de contraste», pero no fija título ni
   texto de publicación. Bloquea solo la publicación de ese caso (tarea 7).
2. **Más de dos controles de rechazo.** El dictamen describe los escenarios con dos controles (A y B). No se decide cómo tratar tres o más
   (por ejemplo, qué pares de orden se prueban). Bloquea la extensión del escenario 4 a más de dos controles (tarea 3).
3. **Valor del presupuesto de observación.** La spec no fija cuántas sesiones o qué tiempo total se considera presupuesto suficiente. Sin
   ese valor, no se puede decidir si B→A se ejecuta o queda «no evaluado» (tarea 3).

## Estado de implementación (CUB2, 2026-12-25)

- **Detalle de ambigüedad (implementado tras la bandera de diagnóstico, sin efecto en la nota).** El paso de rechazo
  devuelve, con `control_ambiguous`, un detalle cerrado: número de candidatos, de mecanismos, por mecanismo, roles,
  cuadrantes, ocultos y criterio que empata. No incluye textos, identificadores DOM ni claves de mecanismo.
- **Limitación medida.** En laboratorio (cubbe.es), la captura de rechazo no asigna `mechanismKey` y no mide visibilidad
  de botones: todos los candidatos caen en un mecanismo por defecto y los ocultos cuentan igual.
- **Bandera `DS_PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENABLED` (apagada por defecto, no se enciende en ningún despliegue).**
  Destinada a medir visibilidad de botones y asignar `mechanismKey`. Pendiente de implementar: sin ella encendida el
  comportamiento no cambia.
- **Regla de desambiguación «un único visible no cubierto; si no, No concluyente sin pulsar y sin perder before_consent».**
  No codificada. Se decidirá con datos de laboratorio.
- **Rama aceptar y retirar.** No se ejecuta en la canalización V2; ver `wanna-bes.md`.

**Activación (2026-12-25, autorizada por el usuario; LOTE4B):** `DS_PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENABLED` queda `true` por defecto en `compose.production.yaml` (coordinador y worker). Sustituye lo dicho sobre no encenderla en ningún despliegue. En código sigue apagada.
