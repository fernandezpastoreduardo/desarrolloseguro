# V2: comprobación de orden de encabezados (PP2, 2 de 4)

Estado: **BORRADOR** (2026-12-24). Especificación previa a cualquier implementación (norma 6 de `AGENTS.md`). Aplazada en `wanna-bes.md` (decisión del desarrollador, 2026-12-19). No se implementa hasta que el desarrollador la elija como tarea (norma 17) y el abogado cierre las preguntas de la sección 9. Lo marcado «PROPUESTA» no es decisión.

Fuentes:

- Spec padre: [`public-audit-v2-accessibility.md`](public-audit-v2-accessibility.md), sección «Alcance y fuera de alcance» («Orden de encabezados», aplazado).
- Dictamen #9 (2026-12-19), recogido en la spec padre: hechos medidos e incidencias técnicas; sin sanciones; peso cero.
- Criterios de referencia WCAG 2.2: 1.3.1 (información y relaciones) y 2.4.6 (encabezados y etiquetas), citados como «relacionados».

Naturaleza: describe la **estructura de encabezados medida** en la página de inicio. No declara incumplimiento legal (norma 19).

## 1. Alcance

Dentro de alcance (si se aprueba):

- Encabezados `h1` a `h6` de la página de inicio, en el estado observado, tomados del árbol de accesibilidad del navegador (no solo del HTML).
- Comprobación de: existencia de un único `h1` principal; saltos de nivel hacia abajo (por ejemplo `h2` seguido de `h4`); encabezados vacíos o sin nombre accesible.
- Confirmación por perfil con las reglas de la spec padre.

Fuera de alcance:

- Contenido de encabezados (ortografía, redacción o relevancia del texto).
- Encabezados en contenido tras consentimiento o interacción.
- Subpáginas.
- Puntuación: peso cero.

## 2. Límites

- Sin librerías externas de análisis (norma 9).
- Sin inferir la intención del autor: un salto de nivel se describe como hecho, no como error de diseño.
- Vocabulario del dictamen #9: sin «accesible», «cumple», «certificada», «100 %».
- Si el árbol de accesibilidad no se puede leer, el resultado es «no evaluable».

## 3. Comportamiento propuesto (PROPUESTA, pendiente de aprobación)

- **Fuente**: árbol de accesibilidad del navegador, con el nivel calculado por el propio navegador (`aria-level` o nivel nativo).
- **Estados por carga** (nomenclatura de la spec padre, sección «Estados»): `evaluated_pass`, `evaluated_issue`, `not_evaluable`, `error`. Un candidato de esta sección es un `evaluated_issue` en esa carga.
- **Estados publicados** (nomenclatura de la spec padre): `no_issue_published` (decisión 3 del 2026-12-21), «incidencia confirmada», «incidencia no confirmada» (interna) y «no evaluada». Estado de la medición: `measured` o `not_measured_failed`.
- **Incidencias candidatas**: (a) ausencia de `h1`; (b) más de un `h1`; (c) salto de nivel hacia abajo; (d) encabezado sin nombre accesible. Cada tipo se cuenta por separado.
- **Salto de nivel hacia abajo (tipo c), pendiente de la pregunta 1 de la sección 9**:
  - Alternativa A: es incidencia confirmable, con la confirmación de la spec padre.
  - Alternativa B: es solo un hecho informativo, sin efecto en las seis comprobaciones y sin publicación como incidencia.
- **`h1` visualmente oculto (tipo a), pendiente de la pregunta 2 de la sección 9**:
  - Alternativa A: cuenta como `h1` presente.
  - Alternativa B: no cuenta; solo se consideran los `h1` visibles.
- **Recuento**: el menor entre las cargas que confirman, según la regla 2 de «Decisiones del desarrollador (2026-12-21)» de la spec padre.
- **Publicación (pendiente de la pregunta 3 de la sección 9)**:
  - Alternativa A: recuento y tipo, sin texto del encabezado.
  - Alternativa B: solo recuento total, sin tipo.

## 4. Criterios de aceptación (para la futura implementación)

- CA1: una página con `h1`, `h2` y `h4` (sin `h3`) produce un candidato de salto de nivel. Con la alternativa A de la pregunta 1, y con confirmación, produce incidencia de tipo (c); con la alternativa B, produce solo un hecho informativo.
- CA2: una página sin `h1` produce incidencia de tipo (a).
- CA3: una página con dos `h1` produce incidencia de tipo (b).
- CA4: un encabezado sin nombre accesible produce incidencia de tipo (d).
- CA5: un árbol de accesibilidad no legible produce `not_evaluable`, nunca `evaluated_pass` ni `no_issue_published`.
- CA6: el texto publicado no contiene vocabulario prohibido (prueba de textos).
- CA7: la comprobación no altera la nota V2 (prueba de peso cero).
- CA8: el recorrido completo se verifica en orden con evidencia por etapa (normas 21 a 23).

## 5. Pruebas previstas

- Unitarias de la regla de saltos y de la clasificación (sin navegador).
- Fixtures de HTML con cada caso (CA1 a CA5).
- Integración con Chromium real y loopback.
- Presentación de textos aprobados.

## 6. Dependencias

- Decisión sobre si el salto de nivel es incidencia o solo hecho informativo (sección 9).
- Dictamen del abogado sobre el texto.

## 7. Riesgos conocidos

- Un salto de nivel puede ser correcto en un diseño visual con encabezados semánticos distintos; por eso se describe como hecho y no como fallo.
- Un `h1` oculto visualmente cuenta como encabezado en el árbol; la regla debe decidir si se considera (sección 9).

## 8. Dictamen pendiente

El abogado debe dictaminar si estos hechos pueden publicarse y con qué texto (norma 19 y dictamen #9).

## 9. Preguntas abiertas

Para el **desarrollador**:

1. ¿Un salto de nivel hacia abajo es incidencia confirmable o solo un hecho informativo sin efecto en las seis comprobaciones?
2. ¿Un `h1` visualmente oculto cuenta para la regla de «ausencia de h1»?
3. ¿Se publica el tipo de incidencia (a, b, c, d) o solo el total?

Para el **abogado** (norma 19 y norma 32):

4. ¿El orden de encabezados puede publicarse como hecho medido sin relacionarlo con una obligación legal concreta?
5. ¿Qué referencia WCAG (1.3.1 o 2.4.6) se cita como «relacionada», y con qué texto aprobado?

Estado de las preguntas: todas abiertas. Esta spec no las decide.
