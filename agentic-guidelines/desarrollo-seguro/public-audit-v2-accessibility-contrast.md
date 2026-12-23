# V2: comprobación de contraste de texto (PP2, 1 de 4)

Estado: **BORRADOR** (2026-12-24). Especificación previa a cualquier implementación (norma 6 de `AGENTS.md`). Aplazada en `wanna-bes.md` (decisión del desarrollador, 2026-12-19). No se implementa hasta que el desarrollador la elija como tarea (norma 17) y el abogado cierre las preguntas de la sección 9. Lo marcado «PROPUESTA» no es decisión.

Fuentes:

- Spec padre: [`public-audit-v2-accessibility.md`](public-audit-v2-accessibility.md). Este contraste es una de las comprobaciones que su sección «Alcance y fuera de alcance» deja fuera de la primera versión.
- Dictamen #9 (accesibilidad en V2, 2026-12-19), recogido en la spec padre: hechos medidos e incidencias técnicas, sin «cumple», sin sanciones, peso cero en la nota.
- Criterio de referencia: WCAG 2.2 criterio 1.4.3 (contraste mínimo, nivel AA), citado como «relacionado», no como evaluación íntegra.
- Laboratorio V2 ([`public-audit-v2-performance-lab.md`](public-audit-v2-performance-lab.md)) y estados de la spec padre.

Naturaleza: describe un **hecho medido** en la página de inicio, no una valoración de cumplimiento legal (norma 19: solo se nombra un incumplimiento legal si el auditor lo demuestra directamente, y una comprobación automática de contraste no lo demuestra por sí sola).

## 1. Alcance

Dentro de alcance (si se aprueba):

- Texto visible de la página de inicio en el estado observado, con su color de primer plano y el fondo efectivo.
- Casos límite declarados en `wanna-bes.md`: fondo con imagen, degradados y texto superpuesto. Cada uno con un estado propio cuando no pueda medirse con fiabilidad.
- Confirmación por perfil con las mismas reglas que la spec padre (dos cargas, tercera si hace falta).

Fuera de alcance:

- Contraste de elementos no textuales (iconos, bordes de controles, gráficos).
- Texto dentro de imágenes (no se hace OCR).
- Estados de foco, hover o contenido tras interacción o consentimiento.
- Puntuación: la comprobación tiene peso cero, como toda la accesibilidad V2.

## 2. Límites

- No se usa ninguna librería externa de análisis de contraste sin autorización (norma 9). Si se propone una, antes se revisan sus términos, cookies y telemetría.
- Las medidas se hacen dentro del laboratorio, sin red de terceros y sin fuentes externas.
- El texto publicado no usa las palabras prohibidas por el dictamen #9: «accesible», «cumple», «certificada», «100 %».
- Un fondo que no puede determinarse con fiabilidad produce `not_evaluable`, nunca `evaluated_pass`.

## 3. Comportamiento propuesto (PROPUESTA, pendiente de aprobación)

- **Cálculo**: para cada texto con contenido visible, se obtiene el color efectivo de primer plano y el fondo más cercano que lo rodea, y se calcula el ratio de contraste.
- **Umbral de texto normal**: 4,5:1 (criterio 1.4.3).
- **Umbral de texto grande (pendiente de la pregunta 1 de la sección 9)**:
  - Alternativa A: 3:1 para texto grande, con la definición de tamaño y peso que fije el desarrollador.
  - Alternativa B: 4,5:1 para todo el texto, sin distinguir tamaño.
- **Fondos con imagen o degradado (pendiente de la pregunta 2 de la sección 9)**:
  - Alternativa A: se muestrea el fondo detrás del texto y se usa el peor caso de la muestra; si la muestra no cubre el texto completo, el resultado es `not_evaluable`.
  - Alternativa B: todo texto sobre imagen o degradado es `not_evaluable`, sin muestreo.
- **Texto superpuesto a otro elemento (pendiente de la pregunta 3 de la sección 9)**:
  - Alternativa A: `not_evaluable` por defecto, salvo que el fondo efectivo sea un color sólido.
  - Alternativa B: se mide con la regla que fije el desarrollador, sin propuesta de regla en esta spec.
- **Estados por carga** (nomenclatura de la spec padre, sección «Estados»): `evaluated_pass`, `evaluated_issue`, `not_evaluable`, `error`. Solo un `evaluated_issue` confirmado en dos cargas evaluadas del perfil (regla de la spec padre) pasa a incidencia. Un `error` deja la comprobación como no evaluada.
- **Publicación (pendiente de la pregunta 4 de la sección 9)**:
  - Alternativa A: recuento y ejemplos mínimos (texto truncado, sin datos personales), sin capturas.
  - Alternativa B: solo recuento, sin ejemplos de texto.

## 4. Criterios de aceptación (para la futura implementación)

- CA1: un texto de color sólido sobre fondo sólido con ratio inferior al umbral produce `evaluated_issue` y, con dos cargas que lo confirman, incidencia.
- CA2: un texto sobre imagen o degradado con muestra incompleta produce `not_evaluable` y nunca `evaluated_pass`.
- CA3: un error de medición deja la comprobación como «no evaluada» y no publica incidencia (regla de error de la spec padre).
- CA4: el texto publicado no contiene vocabulario prohibido por el dictamen #9 (prueba de textos).
- CA5: la comprobación no altera la nota V2 (prueba de peso cero).
- CA6: la medición se ejecuta dentro de la etapa de rendimiento sin red de terceros (prueba de laboratorio).
- CA7: el recorrido completo (medición → confirmación → persistencia → presentación) se verifica en orden con evidencia por etapa (normas 21 a 23).

## 5. Pruebas previstas

- Unitarias del cálculo de ratio y de los umbrales (sin navegador).
- Fixtures de página con fondo sólido, con imagen, con degradado y con texto superpuesto.
- Integración con Chromium real y loopback.
- Presentación de los textos aprobados.

## 6. Dependencias

- Decisión sobre el umbral de texto grande y sobre el muestreo de fondos (sección 9).
- Dictamen del abogado sobre si el contraste puede publicarse como hecho medido y con qué texto.

## 7. Riesgos conocidos

- Falsos positivos por fondos con imagen: por eso el caso se tiene como «no evaluable» por defecto.
- Coste de medición en la etapa de rendimiento: puede obligar a ampliar el presupuesto, como ya prevé la decisión 3 de la spec padre.

## 8. Dictamen pendiente

Antes de publicar cualquier incidencia de contraste, el abogado debe dictaminar el texto y el alcance (norma 19 de `AGENTS.md` y dictamen #9).

## 9. Preguntas abiertas

Para el **desarrollador**:

1. ¿Qué umbral aplica a «texto grande» (tamaño y peso) para elegir entre 3:1 y 4,5:1?
2. ¿Se acepta el muestreo del peor caso sobre el fondo, con el coste de medición que implica, o se prefiere «no evaluable» en todo fondo con imagen?
3. ¿El texto superpuesto a otro elemento se queda como «no evaluable» por defecto, como propone la sección 3?
4. ¿Se permite publicar ejemplos de texto truncado, o solo recuento?

Para el **abogado** (dictamen, norma 19 y norma 32):

5. ¿Puede publicarse un contraste insuficiente como «hecho medido» sin calificarlo de incumplimiento, o el texto debe ser solo técnico?
6. ¿Qué texto aprobado se usa, y cuál es la referencia a WCAG 2.2 1.4.3 que puede citarse como «relacionado»?

Estado de las preguntas: todas abiertas. Esta spec no las decide.
