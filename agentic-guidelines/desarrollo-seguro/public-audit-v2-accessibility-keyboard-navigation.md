# V2: comprobación de navegación por teclado (PP2, 3 de 4)

Estado: **BORRADOR** (2026-12-24). Especificación previa a cualquier implementación (norma 6 de `AGENTS.md`). Aplazada en `wanna-bes.md` (decisión del desarrollador, 2026-12-19). No se implementa hasta que el desarrollador la elija como tarea (norma 17) y el abogado cierre las preguntas de la sección 9. Lo marcado «PROPUESTA» no es decisión.

Fuentes:

- Spec padre: [`public-audit-v2-accessibility.md`](public-audit-v2-accessibility.md), sección «Alcance y fuera de alcance» («Navegación por teclado», aplazada).
- Dictamen #9 (2026-12-19), recogido en la spec padre: hechos medidos e incidencias técnicas; sin sanciones; peso cero.
- Criterios de referencia WCAG 2.2, citados como «relacionados»: 2.1.1 (teclado), 2.1.2 (sin trampas de teclado), 2.4.3 (orden del foco), 2.4.7 (foco visible).

Naturaleza: describe **hechos medidos** al recorrer la página de inicio con teclado en un navegador de laboratorio. No declara incumplimiento legal (norma 19).

## 1. Alcance

Dentro de alcance (si se aprueba):

- Recorrido con Tab y Shift+Tab desde el inicio de la página hasta el final, en el estado observado.
- Medición de: foco visible en cada elemento enfocable; orden de tabulación frente al orden visual y de lectura del DOM; trampas de foco (el foco no sale de un componente).
- Confirmación por perfil con las reglas de la spec padre.

Fuera de alcance:

- Atajos de teclado propios de la aplicación de la web de terceros.
- Componentes que requieren interacción compleja (menús desplegables, diálogos abiertos por clic, carruseles) salvo que sean visibles en el estado inicial.
- Lectores de pantalla y pruebas con usuarios (fuera del producto, spec padre).
- Puntuación: peso cero.

## 2. Límites

- Recorrido automático en laboratorio, sin estímulos fuera de Tab, Shift+Tab, Enter y Espacio sobre elementos enfocados.
- Sin librerías externas (norma 9).
- Si el recorrido se corta por un muro, error o protección, el resultado es «no evaluable» (regla del dictamen #9).
- Vocabulario del dictamen #9: sin «accesible», «cumple», «certificada», «100 %».

## 3. Comportamiento propuesto (PROPUESTA, pendiente de aprobación)

- **Foco visible**: se compara el estilo computado del elemento enfocado con el del estado sin foco. Si no hay cambio medible de contorno, sombra, borde o fondo, es candidato. Un cambio solo de color de texto sin contorno no basta para considerar visible el foco.
- **Orden**: se compara la secuencia de foco con el orden del DOM y con la posición visual. Una divergencia clara (saltos de columna o de bloque) es candidata; una divergencia pequeña dentro del mismo bloque no lo es.
- **Trampa de foco**: se considera candidato si el foco no sale de un contenedor tras un número fijo de pulsaciones de Tab sin haber alcanzado otros elementos de la página. El número es una pregunta abierta.
- **Estados**: `no_issue_published`, `issue_candidate`, `not_evaluable`, `not_measured_failed`.
- **Publicación**: recuento por tipo (foco no visible, orden, trampa), sin capturas.

## 4. Criterios de aceptación (para la futura implementación)

- CA1: un enlace sin cambio visual de foco produce candidato de foco no visible y, con confirmación, incidencia.
- CA2: un elemento con cambio de contorno al enfocarse no produce incidencia de foco.
- CA3: una secuencia de foco que salta de la columna derecha a la izquierda sin razón visual produce candidato de orden.
- CA4: un contenedor que retiene el foco produce candidato de trampa de foco.
- CA5: un recorrido cortado por un muro o error produce `not_evaluable`.
- CA6: el texto publicado no contiene vocabulario prohibido (prueba de textos).
- CA7: la comprobación no altera la nota V2 (prueba de peso cero).
- CA8: el recorrido completo se verifica en orden con evidencia por etapa (normas 21 a 23).

## 5. Pruebas previstas

- Unitarias de la clasificación (sin navegador) con secuencias sintéticas.
- Fixtures de HTML con cada caso.
- Integración con Chromium real y loopback, con tiempos de espera fijos para no depender de la carga (norma 7 de `AGENTS.md`, reintento antes de reducir).
- Presentación de textos aprobados.

## 6. Dependencias

- Umbral de pulsaciones para la trampa de foco (sección 9).
- Dictamen del abogado sobre el texto.

## 7. Riesgos conocidos

- Estilos de foco que cambian con animaciones: la medida debe tomarse tras el fin de las transiciones, o se marca como no evaluable.
- Páginas que usan `tabindex` positivo: pueden dar orden de foco válido pero inesperado; por eso el orden se describe como hecho.

## 8. Dictamen pendiente

El abogado debe dictaminar si estos hechos pueden publicarse y con qué texto (norma 19 y dictamen #9).

## 9. Preguntas abiertas

Para el **desarrollador**:

1. ¿Cuántas pulsaciones de Tab sin salir de un contenedor definen una trampa de foco? Propuesta: a decidir con fixtures.
2. ¿Qué divergencia de orden es incidencia: solo saltos entre bloques o también dentro de un bloque?
3. ¿Se considera foco visible un cambio solo de color de fondo, o se exige contorno?
4. ¿La comprobación recorre solo la página de inicio en su estado inicial (como la spec padre) o también el menú de navegación desplegado?

Para el **abogado** (norma 19 y norma 32):

5. ¿Pueden publicarse hechos de navegación por teclado sin vincularlos a una obligación legal concreta?
6. ¿Qué referencias WCAG (2.1.1, 2.1.2, 2.4.3, 2.4.7) pueden citarse como «relacionadas», y con qué texto aprobado?

Estado de las preguntas: todas abiertas. Esta spec no las decide.
