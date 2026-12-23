# V2: comprobación informativa de «información de accesibilidad» (PP2, 4 de 4)

Estado: **BORRADOR** (2026-12-24). Especificación previa a cualquier implementación (norma 6 de `AGENTS.md`). Aplazada en `wanna-bes.md` (decisión del desarrollador, 2026-12-19). No se implementa hasta que el desarrollador la elija como tarea (norma 17) y el abogado cierre las preguntas de la sección 9. Lo marcado «PROPUESTA» no es decisión. El texto de «no localizada» queda pendiente de esta spec, como indica la spec padre.

Fuentes:

- Spec padre: [`public-audit-v2-accessibility.md`](public-audit-v2-accessibility.md), decisión del usuario 4 («Comprobación informativa de información de accesibilidad: A, fuera de la primera versión») y sección «Fuera de alcance».
- Dictamen #9 (2026-12-19), recogido en la spec padre: sin puntuación de esta comprobación en la nota; sin sanciones; sin cumplimiento legal.
- Norma 19 de `AGENTS.md` y [`../legal-evidence-and-sanctions.md`](../legal-evidence-and-sanctions.md).

Naturaleza: **informativa y sin puntuación**. Indica si la página de inicio enlaza a una declaración o página de accesibilidad, y en qué estado queda esa búsqueda. No evalúa el contenido de esa página ni declara que el sitio sea o no accesible.

## 1. Alcance

Dentro de alcance (si se aprueba):

- Búsqueda de un enlace o página de accesibilidad en la página de inicio, en el estado observado: texto de enlace o destino que contenga una referencia de accesibilidad en los idiomas del documento.
- Tres estados informativos: **localizada**, **no localizada**, **no evaluable**.
- Confirmación por perfil con las reglas de la spec padre, aplicada a la presencia del enlace.

Fuera de alcance:

- Evaluar el contenido de la declaración de accesibilidad (fechas, nivel de conformidad declarado, contacto).
- Seguir el enlace fuera del dominio auditado (acceso a sitios externos no permitido sin autorización; norma de la spec padre sobre subpáginas).
- Puntuación: peso cero.
- Sanciones, cuantías, organismos o régimen jurídico (dictamen #9).

## 2. Límites

- Sin navegar a subpáginas: la búsqueda se limita a los enlaces de la página de inicio.
- Sin librerías externas (norma 9).
- Un enlace a un dominio distinto del auditado (pregunta 3 de la sección 9): alternativa A, `no_evaluable`; alternativa B, `localizada`. Sin decisión en esta spec.
- Vocabulario del dictamen #9: sin «accesible» referido al sitio, sin «cumple», sin «certificada», sin «100 %».

## 3. Comportamiento propuesto (PROPUESTA, pendiente de aprobación)

- **Búsqueda**: se recorren los enlaces de la página de inicio y se compara su texto accesible y su destino con una lista cerrada de términos por idioma (por ejemplo «accesibilidad» y equivalentes).
- **Ámbito de la búsqueda (pregunta 2 de la sección 9)**:
  - Alternativa A: solo la portada, es decir, los enlaces de la página de inicio.
  - Alternativa B: la portada y el pie de página completo.
- **Confirmación por perfil**: se aplica la regla de la spec padre («Confirmación en dos cargas independientes» y decisión 1 del 2026-12-21). Dos cargas por perfil. Si coinciden, vale su estado. Si difieren, se hace una tercera carga y vale el estado que se repite en dos de las tres. Si ninguno se repite, o no hay dos cargas evaluadas coincidentes, el estado es `no_evaluable`. Las cargas son independientes y no comparten contexto.
- **Estados** (por perfil, tras la confirmación):
  - `localizada`: hay un enlace del propio dominio con término de la lista.
  - `no_localizada`: no hay ningún enlace con término de la lista en la página de inicio.
  - `no_evaluable`: equivale a `not_evaluable` por carga en la spec padre. La página no se pudo leer completa, o el enlace apunta fuera del dominio según la alternativa de la pregunta 3.
- **Publicación**: un texto neutro por estado, sin valoración de cumplimiento. El texto de «no localizada» queda pendiente de dictamen (sección 9).
- **Sin puntuación**: el estado no entra en la nota ni como dimensión ni como tope.

## 4. Criterios de aceptación (para la futura implementación)

- CA1: una página con enlace del dominio cuyo texto contiene el término de la lista produce `localizada` en las dos primeras cargas del perfil, o en dos de tres si una de ellas difiere (confirmación de la spec padre).
- CA2: una página sin ningún enlace con término de la lista produce `no_localizada` en dos cargas evaluadas del perfil, con la misma regla de tercera carga.
- CA3: un enlace que apunta a un dominio distinto produce `no_evaluable` con la alternativa A de la pregunta 3, y `localizada` con la alternativa B.
- CA4: un fallo de carga o un muro produce `no_evaluable`, nunca `no_localizada`.
- CA5: el estado no modifica la nota V2 (prueba de peso cero).
- CA6: los textos publicados no contienen vocabulario prohibido ni cuantías (prueba de textos).
- CA7: el recorrido completo se verifica en orden con evidencia por etapa (normas 21 a 23).

## 5. Pruebas previstas

- Unitarias de la búsqueda por término y por idioma.
- Fixtures de HTML con cada estado.
- Integración con Chromium real y loopback.
- Presentación de los textos aprobados.

## 6. Dependencias

- Lista cerrada de términos por idioma (sección 9).
- Dictamen del abogado sobre los textos de cada estado, en especial «no localizada».

## 7. Riesgos conocidos

- Un sitio puede publicar la declaración en otra página no enlazada desde la portada: el estado «no localizada» describiría solo la portada y puede inducir a error si no se dice.
- Un término ambiguo puede dar falsos positivos; la lista debe ser cerrada.

## 8. Dictamen pendiente

El texto de «no localizada» es el punto más sensible: el dictamen debe decidir si su redacción puede sugerir ausencia de obligación. Hasta entonces no se publica.

## 9. Preguntas abiertas

Para el **desarrollador**:

1. ¿Cuál es la lista cerrada de términos por idioma para la búsqueda?
2. ¿La búsqueda se limita a la portada, como propone la sección 3, o también al pie de página completo?
3. ¿Un enlace a una declaración de otro dominio cuenta como `localizada` o como `no_evaluable`? Propuesta: `no_evaluable`.

Para el **abogado** (norma 19 y norma 32):

4. ¿Qué texto exacto corresponde a `no_localizada`, sin sugerir que el sitio incumple ni que no tiene obligación?
5. ¿Puede publicarse `localizada` como hecho sin valorar la declaración encontrada?
6. ¿El estado debe ir acompañado de una nota que advierta que solo se revisó la portada?

Estado de las preguntas: todas abiertas. Esta spec no las decide.
