# V2: comprobaciones automáticas de accesibilidad

Estado: **implementada detrás de `DS_PUBLIC_AUDIT_V2_BROWSER_ACCESSIBILITY_ENABLED`, apagada por defecto** (2026-12-25): productor, cableado y fila de «Notas por partes». Sin hacer: evidencia interna y retención (tareas 6 y 9). Las propuestas marcadas como «PROPUESTA, pendiente de aprobación» no son decisiones.

Fuentes:

- Entrevista de requisitos de accesibilidad del 2026-12-19 (seis respuestas, una pregunta por turno), recogida en «Decisiones del usuario».
- Dictamen #9 del abogado sobre accesibilidad web en el informe V2 (2026-12-19), recogido en «Decisiones del dictamen #9». Por la norma 32 de `AGENTS.md`, el criterio jurídico del abogado prevalece sobre las decisiones previas del desarrollador en lo que sea jurídico o de redacción publicable. Donde el dictamen y la entrevista coinciden no hay conflicto; donde difieren, se registra en esta spec.
- Laboratorio de rendimiento V2 ([`public-audit-v2-performance-lab.md`](public-audit-v2-performance-lab.md)): esta spec mide en la misma etapa y con la misma carga limpia, y sigue sus estados.
- Puntuación por dimensiones ([`public-audit-v2-scoring-dimensions.md`](public-audit-v2-scoring-dimensions.md)): la accesibilidad tiene peso cero y no modifica la nota.

Naturaleza: las comprobaciones describen **hechos medidos e incidencias técnicas** en la página de inicio. No son una evaluación de cumplimiento legal, no declaran que un sitio incumpla una norma, y no sustituyen una auditoría de accesibilidad. Si el auditor demuestra directamente un incumplimiento legal, se nombra como tal según [`../legal-evidence-and-sanctions.md`](../legal-evidence-and-sanctions.md) (norma 19 de `AGENTS.md`); estas comprobaciones automáticas no tienen esa función.

## Alcance y fuera de alcance

Dentro de alcance:

- Seis comprobaciones automáticas de alta fiabilidad sobre la página de inicio (lista cerrada, más abajo).
- Medición desde el DOM y el árbol de accesibilidad del navegador, con implementación propia.
- Medición dentro de la etapa de rendimiento, con estado propio y separado del de rendimiento.
- Confirmación por perfil (móvil y escritorio): dos cargas independientes y, si hace falta, una tercera, antes de publicar cualquier incidencia.
- Publicación con textos aprobados, limitaciones y alcance jurídico, en todos los dominios, también en los no obligados.
- Referencia técnica WCAG 2.2 A/AA, versionada, citada como «relacionado».
- Evidencia interna mínima, con retención de 30 días para capturas.
- Bandera propia, apagada por defecto y solo en el servicio worker (decisión 2 del 2026-12-19). El nombre `DS_PUBLIC_AUDIT_V2_BROWSER_ACCESSIBILITY_ENABLED` es propuesta del agente, pendiente de confirmar por el desarrollador.

Fuera de alcance:

- **Contraste de texto**, con sus casos límite (fondos con imagen, degradados, texto superpuesto). Aplazado a `wanna-bes.md`.
- **Orden de encabezados.** Aplazado a `wanna-bes.md`.
- **Navegación por teclado** (foco visible, orden de tabulación, trampas de foco). Aplazado a `wanna-bes.md`.
- **Comprobación informativa de «información de accesibilidad»** (enlace o página de accesibilidad localizada, no localizada o no evaluable). Aplazada a `wanna-bes.md` (decisión del desarrollador de 2026-12-19).
- **Puntuación.** La accesibilidad tiene peso cero y no entra en la nota final, ni como dimensión ni como tope.
- **Subpáginas, formularios interactivos, contenido tras el consentimiento o tras interacción.** Solo se mide la página de inicio en el estado observado (ver «Alcance de la medición»).
- **Revisión manual, lectores de pantalla y pruebas con usuarios.** Ninguna forma parte del producto automático.
- **Cuantías, sanciones, organismos competentes e identificación del régimen jurídico del titular.** Prohibido en el informe (dictamen #9).
- **Cambios en `/app/`, en la auditoría privada y en la V1.**

## Decisiones del usuario

Respuestas de la entrevista del 2026-12-19, tal cual se registraron.

1. **Alcance de la primera versión: A.** Lista cerrada de alta fiabilidad (idioma del documento, título, texto alternativo de imágenes, etiquetas de formulario, nombre accesible de enlaces y botones, zoom del viewport) desde DOM y árbol de accesibilidad. Contraste, encabezados y teclado van a `wanna-bes.md`.
2. **Dónde se mide: A.** Dentro de la etapa de rendimiento (misma carga limpia, sin coste extra), publicando accesibilidad y rendimiento por separado con su propio estado (medido, no medido o falló).
3. **Calificación y peso.** Resuelto por el dictamen #9: peso cero en la puntuación V2, solo hechos publicados. Coincide con la opción A. El desarrollador no respondió a esta pregunta por separado; prevalece el dictamen (norma 32).
4. **Comprobación informativa de «información de accesibilidad»: A.** Fuera de la primera versión, a `wanna-bes.md`.
5. **Confirmación en dos cargas independientes: A (Sí).** Una incidencia solo se publica si aparece en ambas cargas. Si aparece solo en una, se registra como «no confirmada» y no se publica. *(Ampliada por la decisión 1 del 2026-12-19: ahora hay una tercera carga cuando aparece solo en una, y las cargas son por perfil.)*
6. **Flujo de revisión y rectificación a petición del titular.** Se trata en la entrevista de revisión humana y rectificación, pendiente. Ver pregunta abierta 1.

## Decisiones del usuario (2026-12-19, posteriores a la entrevista)

Decisiones del desarrollador que cierran preguntas abiertas de esta spec. Sustituyen a las propuestas previas del agente en la misma materia.

1. **Confirmación por perfil: dos cargas y una tercera si hace falta.** Cada perfil (móvil y escritorio) hace **dos cargas independientes** de confirmación. Si una incidencia aparece en una sola, se hace una **tercera carga** y se da por buena la que se repite: la incidencia se confirma si aparece en dos de las tres cargas. Sustituye la propuesta previa del agente. Cierra la pregunta abierta 4.
2. **Bandera propia.** El desarrollador decidió que accesibilidad tiene bandera propia, apagada por defecto y solo en el servicio `worker`, como las demás banderas V2. No usa la de rendimiento. El nombre `DS_PUBLIC_AUDIT_V2_BROWSER_ACCESSIBILITY_ENABLED` es propuesta del agente, pendiente de confirmar; no es una decisión del usuario. Cierra la pregunta abierta 3 solo en cuanto a la existencia de bandera propia.
3. **Presupuesto y comprobaciones no evaluadas.** Las cargas de confirmación no pueden fallar por presupuesto: son imprescindibles y se amplía el presupuesto de la etapa de rendimiento si hace falta (4 cargas, 6 en el peor caso). El informe muestra las comprobaciones como «no evaluadas» cuando no se hayan evaluado (cierra la pregunta abierta 2). La falta de implementación se considera error técnico de nuestra aplicación: no penaliza ni modifica la nota.

## Decisiones del dictamen #9 (2026-12-19)

El dictamen sustituye o concreta las decisiones anteriores en lo jurídico y de redacción:

- **Hechos, no incumplimientos.** Las seis comprobaciones se publican como «hechos medidos / incidencias técnicas». Queda prohibido el término «incumplimiento legal acreditado».
- **Sin sanciones, cuantías ni organismos.** El informe no menciona sanciones, cuantías, organismos competentes ni el régimen jurídico del titular. Vale también para dominios no obligados.
- **Peso cero en la nota V2.** Es una decisión metodológica, no una prohibición legal. Si más adelante se puntúa, se necesitan criterios y pesos públicos, validación con casos positivos y negativos, tasa de falsos positivos, la regla «no evaluable no es favorable», y no penalizar repeticiones del mismo componente. Nunca se publica una puntuación con el nombre «cumplimiento legal de accesibilidad».
- **Separar calidad técnica de cumplimiento legal.** Los textos hablan de calidad técnica de la página, no de conformidad legal.
- **Referencia técnica: WCAG 2.2 A/AA**, como metodología versionada. Cada criterio se cita como «relacionado», no como evaluado íntegramente. Como referencia informativa, EN 301 549 v3.2.1 (basada en WCAG 2.1) está armonizada; la v4.1.1 de 2026 aún no lo está. Las normas nacionales que cita el dictamen (Ley 11/2023, RD 193/2023, RDL 1/2013, RD 1112/2018) se usan solo en la nota interna del abogado, no en el informe público.
- **Vocabulario prohibido** en cualquier texto publicado: «accesible» (referido al sitio), «cumple» (WCAG o legislación), «certificada», «100 %».
- **Sin incidencias: texto único**, solo si todas las comprobaciones aplicables terminaron bien (ver «Estados»).
- **Errores y «no evaluable» nunca cuentan como favorables.**
- **Muro, error o protección que impida ver la página**: la comprobación queda como no evaluada.

## Decisiones del desarrollador (2026-12-21)

Resuelven las contradicciones de «Confirmación en dos cargas» y «Estados» (tarea 3 del troceo). Donde sustituyen a un texto anterior de esta spec, se indica.

1. **Tercera carga y cargas no evaluables.** Decidido por el desarrollador 2026-12-21: si en un perfil una carga detecta incidencia y la otra es `not_evaluable` o `error`, se hace tercera carga y la incidencia se confirma si dos cargas **evaluadas** coinciden en ella (dos de tres con una no evaluable). Si no hay dos evaluadas coincidentes, no se confirma y la comprobación queda «no evaluada». Una incidencia no confirmada nunca se publica. Sustituye la regla derivada sobre cargas no evaluables de «Confirmación en dos cargas».
2. **Recuento y variante de imágenes.** Decidido por el desarrollador 2026-12-21: el recuento publicado de una incidencia confirmada es el **menor** entre las cargas que confirman. La variante (`text_alternative` o `alt_attribute_only`) se calcula a partir de los candidatos coincidentes en las cargas confirmantes; si difiere entre cargas, se usa la más favorable al sitio (`alt_attribute_only`).
3. **Texto global «sin incidencias» por perfil.** Decidido por el desarrollador 2026-12-21: `noIssuesPublished` se calcula **por perfil**. Es true solo si las seis comprobaciones quedan en `no_issue_published` y no hubo ningún candidato no confirmado. Las seis comprobaciones son siempre aplicables; una comprobación sin elementos cuenta como sin incidencia. El texto global exige que ambos perfiles tengan `noIssuesPublished` true. Sustituye la regla «PROPUESTA» de «Texto global».

Decisiones propias del agente (2026-12-21), **pendientes de aprobación**. El desarrollador no las fijó; se registran para revisión y se pueden cambiar sin tocar las anteriores.

- **a. Alcance de la tercera carga.** La tercera carga de un perfil evalúa solo las comprobaciones que la necesitan: aquellas en las que exactamente una de las dos primeras cargas detecta incidencia.
- **b. Confirmación.** Una comprobación se confirma si al menos dos cargas evaluadas del perfil la detectan como incidencia. Las cargas que confirman son todas las que la detectan, también si son tres.
- **c. Recuento.** Cada carga cuenta sus candidatos: en imágenes, el total de candidatos (`images`); en campos, el total (`fields`); en enlaces y botones, los candidatos `a` cuentan como `links` y el resto como `buttons`. Se toma la carga confirmante con menor total (empate: la de número de carga más bajo) y su recuento completo.
- **d. Variante.** Por carga: `text_alternative` si ninguno de sus candidatos tiene `aria-label`, `aria-labelledby` ni `title`; si alguno los tiene, `alt_attribute_only`. Entre cargas confirmantes, si las variantes difieren, `alt_attribute_only`. Sin cargas confirmantes la variante es `text_alternative` como valor por defecto, porque no se publica recuento ni incidencia.
- **e. Error técnico.** Un `error` en cualquier carga de un perfil deja su medición en `not_measured_failed` y sus seis comprobaciones en `not_evaluated`, como exige el parser del contrato de core. Ninguna incidencia de ese perfil se publica.
- **f. Entradas incompletas.** Una carga de confirmación necesaria que falte, o una carga que no corresponda al plan, es un error de entrada del módulo. No se traduce en «no evaluada» para ocultarlo.

## Alcance de la medición

- **Página:** la de inicio del dominio, tal como carga. Se mide el **estado observado**: el de la carga limpia antes de interactuar con el consentimiento. No se pulsa ningún control.
- **Estado observado en la publicación:** los textos de la publicación indican «página de inicio y estado de carga observados en la fecha indicada».
- **Etapa:** la de rendimiento. Cada perfil hace dos cargas de confirmación en esa etapa, y una tercera si hace falta (decisión 1 del 2026-12-19). Queda pendiente de la spec de rendimiento si su medición se toma de una de esas cargas.
- **Fallos de nuestra aplicación** (tiempo límite, error interno del colector, comprobación aún no implementada): no alteran el informe, la nota ni la publicación de otras secciones, y se reflejan solo como estado de la comprobación (ver «Estados»).

## Las seis comprobaciones

| Código | Criterio WCAG 2.2 (relacionado) | Qué se mide | Hecho publicado si hay incidencia |
|---|---|---|---|
| `language_not_declared` | 3.1.1 Idioma de la página (A) | Atributo `lang` del elemento `html` ausente o vacío. | Idioma no declarado. |
| `page_title_missing` | 2.4.2 Página titulada (A) | Elemento `title` ausente o vacío en el documento. | Página sin título. |
| `image_text_alternative_missing` | 1.1.1 Contenido no textual (A) | Imágenes sin alternativa textual identificada. | Imágenes sin alternativa textual identificada, o «sin atributo alt» si solo se mira `alt`. |
| `form_field_name_missing` | 1.3.1, 3.3.2, 4.1.2 (A) | Campos de formulario sin nombre accesible identificado. | Campos sin nombre accesible identificado. |
| `link_or_button_name_missing` | 2.4.4 Propósito de los enlaces, 4.1.2 (A) | Enlaces o botones sin nombre accesible identificado. | Enlaces o botones sin nombre accesible identificado. |
| `viewport_zoom_restricted` | 1.4.4 Redimensionar texto (AA) | Metaetiqueta `viewport` con `user-scalable=no` o `maximum-scale` menor de 2. | Viewport potencialmente restrictivo del zoom. |

### Reglas de medición

- **Idioma:** se mira el atributo en el elemento `html` del documento cargado. Un valor no vacío basta aunque no sea válido (la validez del código de idioma queda fuera).
- **Título:** se mira el elemento `title` del documento cargado. Un título con solo espacios cuenta como vacío.
- **Imágenes:** se consideran los elementos `img` y los `input type="image"` no ocultos. Una imagen con `alt=""` se trata como posiblemente decorativa y **no es incidencia automática**. Una imagen con nombre calculado por el árbol de accesibilidad (`alt`, `aria-label`, `aria-labelledby`, `title` como último recurso) tiene alternativa identificada.
- **Campos de formulario:** se consideran los `input` (excepto `type` `hidden`, `submit`, `button`, `reset`, `image`), `textarea` y `select` no ocultos. Se acepta cualquier nombre accesible calculado por el árbol de accesibilidad, también el que proviene solo de `placeholder` o `title`: si el navegador lee el nombre, el campo no es un fallo (decisión del usuario, 2026-12-26; sustituye a la regla que exigía `label`, `aria-label` o `aria-labelledby`). Un campo ocultado por CSS o `hidden` queda excluido.
- **Enlaces y botones:** se consideran los `a[href]`, los `button` y los elementos con `role` de enlace o botón no ocultos. Se aplica el algoritmo de nombre accesible del navegador. Un icono con `aria-label` o con `aria-labelledby` es válido.
- **Zoom:** la metaetiqueta `viewport` es solo un indicio. Un valor restrictivo se publica como «potencialmente restrictivo», nunca como incumplimiento.
- **Ocultos:** cualquier elemento con `display:none`, `visibility:hidden` o `hidden` queda excluido de las comprobaciones 2 a 5.
- **Muro, error o protección:** si la página no se puede ver (muro de acceso, error de servidor, bloqueo de protección), la comprobación queda como no evaluada, no como favorable.

## Confirmación en dos cargas independientes

- Cada comprobación se evalúa en **dos cargas independientes** de la página de inicio **por cada perfil** (móvil y escritorio), con contexto limpio cada una (decisión 1 del 2026-12-19).
- Si una incidencia aparece en **ambas cargas** de un perfil, se confirma y puede **publicarse**.
- Si aparece solo en una, se hace una **tercera carga** del mismo perfil. Se da por buena la incidencia que se repite: se confirma si aparece en dos de las tres cargas. Si no se repite, se registra internamente como **«no confirmada»** y **no se publica**.
- Si una carga no se puede evaluar, la incidencia no se confirma salvo que dos cargas evaluadas coincidan en ella (ver «Decisiones del desarrollador (2026-12-21)», decisión 1). Si no hay dos evaluadas coincidentes, la comprobación queda «no evaluada». Una incidencia no confirmada nunca se publica.
- Las cargas son independientes: no comparten contexto, caché ni cookies. Su identidad (perfil y número de carga, de 1 a 3) queda en la evidencia interna.
- Las cargas de confirmación **no pueden fallar por presupuesto** (decisión 3 del 2026-12-19).

## Estados

### Por comprobación y por carga

Estados de una comprobación en una carga: `evaluated_pass` (evaluada, sin candidato), `evaluated_issue` (evaluada, con candidato), `not_evaluable` (muro, error, protección o elemento no evaluable), `error` (fallo técnico de nuestra aplicación).

Estados de una comprobación publicada (combinando las dos cargas):

- **Incidencia confirmada:** `evaluated_issue` en dos cargas del mismo perfil (las dos primeras, o una de ellas más la tercera). Se publica con su texto aprobado.
- **Incidencia no confirmada:** `evaluated_issue` en una sola carga del perfil, sin repetirse en la tercera. Interno, no se publica.
- **Sin incidencia:** `evaluated_pass` en las dos cargas del perfil. No se publica por sí sola; cuenta para el texto global de «sin incidencias».
- **No evaluada:** cualquiera de las cargas del perfil es `not_evaluable` o `error` sin incidencia confirmada. Se muestra en el informe como «no evaluada» (decisión 3 del 2026-12-19).

### Texto global «sin incidencias»

El texto global de «sin incidencias» se publica **solo si todas las comprobaciones aplicables están en `evaluated_pass` en las dos cargas de cada perfil**. Cualquier candidato, confirmado o no, impide el texto global. Cualquier `not_evaluable` o `error` también lo impide. Un error o una no evaluación nunca cuenta como favorable.

Decidido por el desarrollador 2026-12-21 (decisión 3, sustituye la regla propuesta anterior): el cálculo es **por perfil**. `noIssuesPublished` de un perfil es true solo si sus seis comprobaciones quedan en `no_issue_published` y no hubo ningún candidato no confirmado. Las seis comprobaciones son siempre aplicables; una sin elementos cuenta como sin incidencia. El texto global «sin incidencias» exige que **ambos** perfiles tengan `noIssuesPublished` true.

### Estado de la medición de accesibilidad

Estado separado del de rendimiento, con los mismos nombres que la spec de rendimiento:

- `measured`: las dos cargas de cada perfil se completaron para todas las comprobaciones aplicables (y la tercera, si hizo falta).
- `not_measured_budget`: no se usa en accesibilidad, porque sus cargas no pueden fallar por presupuesto (decisión 3 del 2026-12-19).
- `not_measured_failed`: fallo técnico, tiempo límite o error interno. Nunca se reutiliza una medición anterior.

Una medición en la que alguna carga de algún perfil no se completó no es `measured`. Las incidencias de una carga única no se confirman (ver «Confirmación»). En ese caso se publica el estado y ninguna incidencia de esa carga.

## Texto publicado

Textos aprobados en el dictamen #9 (2026-12-19), copiados literalmente. Se publican sin cambiar una palabra. Los marcadores de variante indican cuándo se usa cada texto.

- **Bloque:** título «Comprobaciones automáticas de accesibilidad».
- **Método:** «Desarrollo Seguro realiza comprobaciones automatizadas y limitadas de determinados aspectos técnicos de accesibilidad sobre la página de inicio, utilizando criterios relacionados con las recomendaciones WCAG.»
- **Limitaciones:** «Este análisis no incluye una revisión manual de accesibilidad, pruebas de navegación mediante teclado, evaluación completa del contraste ni comprobaciones de todos los contenidos y funcionalidades del sitio.»
- **Alcance jurídico:** «Los resultados describen características técnicas observadas. No constituyen una declaración de incumplimiento legal ni una certificación de conformidad con la normativa de accesibilidad.»
- **Revisión y rectificación:** «El titular del sitio puede solicitar la revisión de los resultados y una nueva comprobación cuando considere que existe un error o que las circunstancias observadas han cambiado.»
- **Texto común:** «Las comprobaciones técnicas se realizan con independencia del régimen jurídico del titular del sitio web. No se ha determinado mediante este análisis si le resultan exigibles obligaciones legales específicas de accesibilidad.»
- **Alcance de la página:** «Los resultados corresponden exclusivamente a la página de inicio y al estado de carga observados en la fecha indicada. No se han evaluado otras páginas, recorridos de navegación ni estados interactivos del sitio web.»
- **Sin incidencias** (solo si todas las comprobaciones aplicables finalizaron correctamente, según «Texto global»): «No se han detectado incidencias en las comprobaciones automáticas de accesibilidad realizadas sobre la página analizada. El resultado no acredita la conformidad con un estándar de accesibilidad ni sustituye una auditoría completa.»

### Textos por hecho publicado

- **Idioma:** título «Idioma del documento no declarado». Texto: «El documento HTML de la página analizada no declara su idioma principal mediante el atributo correspondiente. Esta circunstancia puede dificultar la interpretación del contenido por tecnologías de asistencia.» Referencia técnica: WCAG 3.1.1. *Variante no aprobada:* si el atributo `lang` está presente pero es inválido, su texto no está aprobado y queda pendiente de decisión.
- **Título:** título «Página sin título de documento». Texto: «La página analizada carece de un título de documento no vacío que permita identificarla mediante el navegador y las tecnologías de asistencia.» Referencia: WCAG 2.4.2.
- **Imágenes:** título «Imágenes sin alternativa textual identificada». Texto: «Se han detectado N elementos de imagen para los que la comprobación automática no ha identificado una alternativa textual accesible ni una declaración decorativa reconocida. Su finalidad y la necesidad de dicha alternativa requieren una evaluación contextual.» Referencia: WCAG 1.1.1. *Variante si solo se comprueba el atributo `alt`:* «Se han detectado N imágenes sin atributo alt en la página analizada.»
- **Formularios:** título «Campos de formulario sin nombre accesible identificado». Texto: «Se han detectado N campos de formulario para los que no se ha identificado un nombre accesible mediante los mecanismos evaluados. Esta circunstancia puede dificultar su identificación y utilización por personas que emplean tecnologías de asistencia.» Referencias: WCAG 1.3.1, 3.3.2 y 4.1.2.
- **Enlaces y botones:** título «Enlaces o botones sin nombre accesible identificado». Texto: «Se han detectado N enlaces y M botones cuyo nombre accesible está vacío según los mecanismos evaluados. Esta circunstancia puede dificultar que determinados usuarios identifiquen su función.» Referencias: WCAG 2.4.4 y 4.1.2. Nota: la comprobación no acredita que los nombres existentes sean descriptivos.
- **Zoom:** título «Configuración del viewport potencialmente restrictiva del zoom». Texto: «La página analizada declara parámetros de viewport que pueden restringir la ampliación del contenido en determinados navegadores. No se ha comprobado el funcionamiento efectivo de la ampliación ni la existencia de mecanismos alternativos.» Referencia: WCAG 1.4.4.
- **Información de accesibilidad:** fuera de alcance (ver `wanna-bes.md`). Su texto de «no localizada» queda pendiente de esa tarea.

Ningún texto publicado puede contener las palabras prohibidas de «Decisiones del dictamen #9». En esta spec, «nombre accesible» se usa como término técnico de la norma; no puede aparecer como adjetivo aplicado al sitio.

## Evidencia interna y minimización

Por cada comprobación y carga se guarda, en almacenamiento interno:

- URL pedida y URL final tras redirecciones.
- Fecha y hora de la medición.
- Navegador y versión.
- Viewport y perfil (`mobile` o `desktop`) y número de carga.
- Estado del consentimiento observado (sin interacción).
- Versión del motor de comprobaciones y de la regla aplicada (`code` de la tabla).
- Identificación técnica del elemento (etiqueta, posición en el documento y atributos de identificación no personales, sin valores).
- Fragmento mínimo del DOM o del árbol de accesibilidad que justifica el candidato.
- Captura recortada del elemento **solo si es útil** para la revisión humana.

Reglas de minimización:

- No se guardan capturas completas por defecto.
- No se guardan valores de formulario, texto del usuario ni datos personales.
- Las capturas internas se conservan **30 días** y después se eliminan.
- La evidencia de una carga que no confirma una incidencia se conserva con la misma retención interna que el histórico.
- Los fragmentos del DOM se limitan a los atributos necesarios para identificar el elemento.

## Publicación y histórico

- El informe público muestra **solo el último resultado vigente** de accesibilidad.
- El histórico se conserva **internamente**, con la misma regla de retención que el resto de evidencia del informe.
- Un falso positivo confirmado se **rectifica o se retira** del último resultado. La rectificación queda en el histórico interno.
- Los fallos técnicos de nuestra aplicación no cambian el informe publicado ni la nota (regla general de la spec de dimensiones, decisión 6). Solo se refleja el estado de la comprobación. Una comprobación aún no implementada cuenta como fallo técnico de nuestra aplicación (decisión 3 del 2026-12-19).
- La accesibilidad se publica en **todos los dominios**, también en los no obligados, con el mismo texto.

## Peso en la puntuación

- Accesibilidad tiene **peso cero** en la nota final V2 (dictamen #9).
- No entra como dimensión en la tabla de la spec de dimensiones ni como tope.
- No se publica ninguna puntuación de accesibilidad, ni 0 a 100 ni letra.
- La spec de dimensiones lista accesibilidad como «entra con su propia entrevista»; esta spec la deja fuera por el dictamen #9. Esa discrepancia se resuelve al actualizar la spec de dimensiones (pregunta abierta 6).

## Criterios de aceptación

Revisables antes de implementar. Cada criterio se verifica con pruebas de módulo, de integración o de recorrido, según la tarea.

1. Las seis comprobaciones usan los códigos de la tabla y no hay ninguna séptima. Un código fuera de la tabla produce error de validación.
2. Una incidencia que aparece en una sola carga de un perfil provoca una tercera carga; se publica solo si se repite en dos de las tres. Si no se repite, queda registrada como «no confirmada». Prueba con cargas sintéticas de una, dos y tres cargas.
3. Una imagen con `alt=""` no produce incidencia. Prueba con fixture.
4. Un campo con `aria-labelledby` o `label` asociada no produce incidencia. Un campo oculto queda excluido. Prueba con fixture.
5. Un icono con `aria-label` no produce incidencia en enlaces ni en botones.
6. Una página con muro, error o protección produce `not_evaluable`, nunca `evaluated_pass`.
7. El texto global «sin incidencias» aparece solo si todas las comprobaciones aplicables están en `evaluated_pass` en las dos cargas de cada perfil.
8. Ningún texto publicado contiene «accesible» aplicado al sitio, «cumple», «certificada» ni «100 %». Una prueba de presentación lo verifica.
9. Ningún texto publicado contiene cuantías, sanciones, organismos ni régimen jurídico del titular.
10. La accesibilidad no entra en la nota final ni en ninguna dimensión.
11. La etapa no pulsa controles ni navega tras el consentimiento. Prueba con el colector.
12. Con `DS_PUBLIC_AUDIT_V2_BROWSER_ACCESSIBILITY_ENABLED` apagada no se ejecuta ninguna comprobación de accesibilidad y el informe coincide con el de antes.
13. La evidencia interna no guarda valores de formulario ni capturas completas por defecto. Una prueba revisa el contenido guardado.
14. Las capturas internas se eliminan a los 30 días. Prueba con fecha simulada.
15. El informe público muestra solo el último resultado y el histórico queda en almacenamiento interno.
16. Integración: en el laboratorio local, con la bandera encendida, el recorrido V2 completo termina con el estado de accesibilidad y, para cada comprobación aplicable, el estado de cada carga.
17. Los fallos técnicos de nuestra aplicación no alteran la nota ni las demás secciones del informe.
18. Las cargas de confirmación no fallan por presupuesto: el presupuesto de la etapa de rendimiento, ampliado, cubre 4 cargas y, en el peor caso, 6. Prueba con el presupuesto de la etapa.
19. Una comprobación no implementada o no evaluada aparece en el informe como «no evaluada» y no modifica la nota ni las demás secciones.

## Troceo propuesto

Cada tarea es un cambio revisable por separado. Ninguna se implementa sin que el desarrollador indique cuál abordar.

1. **Spec (este documento).** Pendiente de aprobación. Verificar que los textos literales de la spec coinciden con el dictamen #9 al implementar.
2. **Contrato de salida.** Tipos de la comprobación, estados por carga y estado de la medición, parser y pruebas de contrato en core. Depende de 1. **Implementada (2026-12-21, rama `feat/accessibility-contract`).** Contratos en `core/src/public-audit-accessibility-*`: códigos cerrados de las seis comprobaciones, estados por carga, por perfil y publicados, estado de la medición, códigos de texto (sin textos), evidencia mínima, parsers estrictos y pruebas. Integración: campo opcional `accessibilityMeasurements` en el informe V2 publicado, ausente con la bandera apagada. Sin textos, sin puntuación y sin cambios en V1.
3. **Confirmación en dos cargas.** Módulo puro que combina por perfil las dos cargas de confirmación y, si hace falta, la tercera, con las reglas de «no confirmada» y de texto global, y pruebas de módulo. Depende de 2. Puede ejecutarse en paralelo con 4. **Implementada (2026-12-21, rama `feat/accessibility-confirmation`).** Módulos puros `worker/src/public-audit-v2-accessibility-confirmation-*.ts`, uno por responsabilidad: planificación de la tercera carga, validación de cargas, confirmación por comprobación, recuento, variante, fila publicada por perfil y texto global. Sin cableado ni colector. Las decisiones que lo gobiernan están en «Decisiones del desarrollador (2026-12-21)».
4. **Comprobaciones puras.** Reglas de las seis comprobaciones sobre entradas sintéticas de DOM y árbol de accesibilidad, con pruebas de módulo. Depende de 2. Puede ejecutarse en paralelo con 3. **Implementada (2026-12-21, rama `feat/accessibility-checks`).** Archivos `apps/desarrollo-seguro/worker/src/public-audit-v2-accessibility-check-*.ts`: entradas sintéticas (`-input`), resultado por carga con los tipos del contrato core (`-outcome`), candidatos (`-candidate`), utilidades de elemento (`-element`), una comprobación por archivo y pruebas de módulo junto a cada una. Cada salida se valida contra el parser de carga del core en `-outcome.spec.ts`. Decisiones de implementación, pendientes de confirmación del desarrollador:
   - Ocultos (comprobaciones 3 a 5): se excluyen imágenes, campos y enlaces/botones ocultos. El idioma y el título no se filtran por ocultación: `title` es `display:none` por defecto, así que «2 a 5» de «Reglas de medición» se lee como comprobaciones de elementos, no de documento.
   - Idioma y título: un valor solo con espacios cuenta como vacío. Idioma no declarado: candidato `html`, posición 0. Título ausente o vacío: candidato `head`, posición 0 (la entrada no trae posición del título).
   - Imágenes: `alt=""` no es incidencia en ninguna variante. `text_alternative` acepta nombre de `alt`, `aria-label`, `aria-labelledby` o `title`. `alt_attribute_only` solo mira la presencia de `alt`.
   - Campos: se excluyen `hidden`, `submit`, `button`, `reset` e `image` (sin distinguir mayúsculas); el resto de tipos, incluido el `type` ausente, cuenta como campo. Solo cuentan los nombres de `label`, `aria-label` y `aria-labelledby`.
   - Enlaces y botones: `button` o `role=button` clasifican como botón; `a[href]` o `role=link`, como enlace. Cualquier nombre accesible con texto cuenta.
   - Zoom: solo `user-scalable=no` (literal, sin `0`) y `maximum-scale` menor de 2; separador por comas, la última declaración de una clave gana. Sin metaetiqueta o sin `content`, pasa.
   - Candidatos: fragmento `<etiqueta>` sin valores; muestra de hasta 500 por carga (tope del contrato core, copiado como constante local porque el core no lo exporta); el recuento es el total.
   - Core: se añaden a `core/package.json` los subpaths `public-audit-accessibility-limits-v1`, `-load-v1` y `-load-parser-v1`, necesarios para importarlos desde el worker.
5. **Colector de navegador.** Lectura de DOM y árbol de accesibilidad dentro de la etapa de rendimiento, sin interacción, con prueba Chromium sobre fixtures (imagen sin alt, campo sin nombre, viewport restrictivo, muro). Depende de 4 y de la tarea 6 de la spec de rendimiento.
6. **Evidencia y retención.** Registro interno mínimo, retención de 30 días para capturas y pruebas de minimización. Depende de 2.
7. **Textos y publicación.** Textos aprobados, vocabulario prohibido y presentación en el informe con el último resultado. Depende de 3 y de 6.
8. **Integración.** Conexión tras la bandera, orden de etapas y recorrido completo. Depende de 5 y de 7.
9. **Documentación para personas y limpieza.** Actualización de `doc/` y de `wanna-bes.md` solo con lo implementado. Depende de 8.

## Productor: colector y ensamblado (ACC1-productor, 2026-12-24)

Cierra las tareas 5 (colector) y el ensamblado de la 8, sin cablear el coordinador. Decisiones del agente, **pendientes de aprobación** salvo que se indique lo contrario.

1. **Módulos.** Un módulo por responsabilidad en `apps/desarrollo-seguro/worker/src/`:
   - `public-audit-v2-accessibility-load-evaluator.ts`: instantánea de página → seis resultados de comprobación (funciones puras ya existentes) → `PublicAuditAccessibilityLoadResultV1[]` con evidencia mínima.
   - `public-audit-v2-accessibility-profile-measurement.ts`: dos cargas por perfil, tercera solo con `planAccessibilityThirdLoadChecksV1`, y `combineAccessibilityProfileConfirmationV1`.
   - `public-audit-v2-accessibility-stage.ts`: móvil y escritorio, en serie, con el reloj y las referencias inyectadas. Devuelve `accessibilityMeasurements` en orden `[mobile, desktop]`.
   - `public-audit-v2-accessibility-collector-playwright.ts`: único adaptador que toca el navegador.
2. **Lectura de la página (una carga limpia, sin interacción).** Contexto nuevo por carga, navegación `load`, sin clics ni pulsaciones. La lectura combina:
   - en la página: `lang` de `html`, `title`, metaetiqueta `viewport`, y por elemento etiqueta, atributos y si está oculto (`hidden`, `display:none`, `visibility:hidden`). Los valores de atributos solo viven en memoria y nunca salen a la evidencia;
   - por CDP: `DOM.getFlattenedDocument` para vincular cada elemento con su `backendNodeId` (comprobando que la etiqueta coincide en cada posición) y `Accessibility.getFullAXTree` para el nombre accesible y su origen (`name.sources`). El origen se traduce así: `alt`, `aria-label`, `aria-labelledby`, `title`, `placeholder` tal cual; `relatedElement` → `label`; `contents` → `content`; sin nombre → `none`.
   - Limitaciones: no mira iframes ni shadow DOM; no aplica heurísticas de muro de acceso. Se documenta en el informe del agente.
3. **Variante de imágenes por carga.** Si hay alguna imagen visible sin `alt` que tenga `aria-label`, `aria-labelledby` o `title`, la carga usa `alt_attribute_only`; si no, `text_alternative`. Es una elección del agente: el texto de la spec no fija cómo se decide la variante antes de medir.
4. **Causas de «no evaluable» y «error».**
   - Respuesta HTTP ≥ 400 → `server_error` (`not_evaluable`).
   - Fallo de navegación distinto de tiempo agotado → `server_error` (`not_evaluable`). Decisión del agente: un fallo de red del sitio no es un fallo de nuestra aplicación.
   - Tiempo agotado de navegación → `time_limit` (`error`, así que la medición del perfil queda `not_measured_failed`).
   - Cualquier excepción del colector (lanzamiento, CDP, lectura inconsistente) → las seis comprobaciones de esa carga en `error` con `internal_error`. **Nunca escapa del ensamblado.**
5. **Cargas y perfiles.** Cada perfil hace las cargas 1 y 2. La tercera solo si el plan la pide, y en ese caso se pasan a la combinación solo las comprobaciones planificadas. Los perfiles usan la configuración de viewport de `PERFORMANCE_COLLECTOR_PROFILES`. El ensamblado no lanza: si algo falla, el perfil queda `not_measured_failed` y la tarjeta muestra «No evaluada».
6. **Sin cableado en el flujo.** Este cambio no conecta el ensamblado al coordinador ni al compositor del informe, ni lee una bandera nueva. La tarjeta seguirá mostrando «No aplica» en producción hasta la tarea 8 completa. Motivo: el cableado toca el flujo del coordinador y la bandera `DS_PUBLIC_AUDIT_V2_BROWSER_ACCESSIBILITY_ENABLED` aún es propuesta.

## Cableado en ejecutor, coordinador y procesador (ACC1-cableado, 2026-12-24)

Conecta el productor al flujo real, detrás de la bandera `DS_PUBLIC_AUDIT_V2_BROWSER_ACCESSIBILITY_ENABLED`, apagada por defecto y apagada en `compose.production.yaml` (`:-false`). Solo la lee el worker. Con la bandera apagada el informe no cambia.

1. **Contrato coordinador↔ejecutor.** Entrada `accessibility: true`, exclusiva: no se mezcla con `afterReject`, `cookieless`, `legitimateInterestOptions`, `consentStage` ni `performance` (`input_accessibility_invalid`). Presupuesto: `ACCESSIBILITY_STAGE_BUDGET` (tiempo 110 s; peticiones y bytes, los topes de V1). Salida: `{ protocolVersion, requestId, accessibilityMeasurements }`, con exactamente una fila por perfil validada con el parser de core. Una observación en esa forma es `output_shape_invalid`.
2. **Ejecutor.** `runPublicAuditV2AccessibilityRun` usa el mismo lanzador que rendimiento (con el proxy de egreso) y el colector de accesibilidad. Cada carga instala `PrivacyBrowserRequestGate`.
   - **Presupuesto (decisión 3: ningún perfil «No evaluada» por presupuesto).** Cupo propio por carga, una sexta parte de la ejecución (dos perfiles por tres cargas como máximo): 166 peticiones, 9 MiB y 15 s. Al agotar peticiones se bloquea lo que sobra; al agotar bytes se detiene la carga; en ambos casos **se mide la página tal como quedó**. Esta regla de medir la página recortada es decisión del agente, **pendiente de aprobación**.
   - Imágenes (servidas como un GIF vacío), vídeo, audio y tipografías no salen a la red: ninguna comprobación las lee.
   - Sin `DOMContentLoaded` en 15 s la carga falla (la página no se puede ver); si solo falta `load`, se mide lo que hay.
   - Siguen dando «No evaluada» los fallos que no son de presupuesto: lanzamiento, error del colector, HTTP ≥ 400 o un sitio que no responde.
3. **Procesador.** Se ejecuta después de la observación, como rendimiento, con su propio presupuesto de tiempo (`ACCESSIBILITY_CALL_TIMEOUT_MS`, 270 s, inyectable; es el peor caso que puede alargar un análisis). Un fallo, un contrato roto o el agotamiento del tiempo se publican como filas «No evaluada»; no cambian los hallazgos ni la observación. Las filas van a `accessibilityMeasurements` del informe. No tienen evidencia propia ni entran en la nota ni en las dimensiones (peso cero). Sus instantes entran en la ventana de la ejecución.
4. **Orden de despliegue.** Los parsers son estrictos en ambos lados, así que el orden importa:
   1. El parser de core que acepta `accessibilityMeasurements` en el informe ya está desplegado (es anterior a este cambio).
   2. Coordinador y ejecutor del navegador (la imagen `development-security-privacy-browser`) se despliegan **juntos** con el contrato que acepta `accessibility`. Cada uno valida la entrada y la salida, y un ejecutor antiguo rechaza `accessibility` con `input_shape_invalid`, que el procesador publica como «No evaluada» sin tumbar el análisis.
   3. El worker (productor) va después, con la bandera apagada. Se enciende solo cuando los pasos 1 y 2 están desplegados.
5. **Verificación.** Chromium real en un contenedor propio de la imagen de producción del navegador (`mcr.microsoft.com/playwright:v1.66.1-noble`, usuario `pwuser`), sin red, con el fixture en HTTPS y nombre público resuelto por `--add-host`. La puerta de peticiones no admite IP literales ni nombres sin punto ni reservados.
6. **Discrepancia de Playwright.** `web/package.json` fija `@playwright/test` 1.65.0 y la imagen de producción del navegador trae 1.66.1. Esta parte no cambia el lockfile. El colector usa solo APIs estables (`page.goto`, `context.route`, `newCDPSession`, `Accessibility.getFullAXTree`, `DOM.querySelectorAll`) y se comprobó en la imagen de producción con el paquete del worker. Queda pendiente decidir si se alinea la versión de la web con la imagen.
## Tarjeta en «Notas por partes» (ACC1, 2026-12-24)

Decisión del desarrollador (2026-12-24): la dimensión Accesibilidad entra ya en el producto básico según el dictamen #9. Peso **cero** en la nota global, sin sanciones y sin cifra. Se pinta en la fila «Accesibilidad» del resumen «Notas por partes» con uno de estos estados, derivados de `accessibilityMeasurements` del informe publicado (sin cambiar la versión del informe ni el parser):

- **Medida:** el informe trae una medición por perfil (móvil y escritorio) y las dos tienen `status: measured`.
- **Incompleto** (M2, nodo/AUTO1, 2026-12-25): están los dos perfiles, uno `measured` y otro no. Es la misma etiqueta que muestra el bloque.
- **No evaluada:** ningún perfil es `measured`, o solo trae un perfil.
- Sin `accessibilityMeasurements` (informes anteriores o bandera apagada), la fila conserva «Próximamente», con su anillo, y la salida no cambia.

Reglas:

- La tarjeta nunca lleva cifra de nota ni anillo (ni lleno ni discontinuo: el círculo discontinuo se lee como «a medias»). Su borde es continuo.
- **Dice que no puntúa (2026-12-26, petición del usuario):** con mediciones en el informe, el estado visible es «No puntúa en esta versión» (NP-1) en lugar de «Medida», «Incompleto» o «No evaluada», y debajo consta qué salió en las comprobaciones (NP-2 a NP-6). Los recuentos salen de `accessibilityMeasurements`: cada una de las seis comprobaciones cuenta una vez, con incidencia si algún perfil medido la confirma y como evaluada si algún perfil medido la evaluó. Si falta un perfil, uno no está medido o queda alguna comprobación «No evaluada», se añade que quedó alguna sin hacer. Los estados internos, las notas y el informe publicado no cambian.
- Textos: NP-1 a NP-6 de `textos-a-comprobar-por-el-abogado.md`, todos provisionales; sustituyen a «Medida» (ACC-1) en esta fila. Decisión del usuario (2026-12-25): los textos provisionales no frenan.
- Sin cambio de versión de informe ni de migración: el parser V2 ya acepta `accessibilityMeasurements`.

## Preguntas abiertas

Cada pregunta indica qué tarea bloquea. Se formulan una por turno cuando el desarrollador decida abordar la tarea.

1. **Revisión y rectificación.** ¿Cómo pide el titular la revisión de una incidencia, y en qué plazo se responde? Se trata en la entrevista de revisión humana y rectificación (pendiente). Bloquea la tarea 7 en su parte de texto publicado.
2. **Resuelta (decisión 3 del 2026-12-19).** El informe muestra las comprobaciones como «no evaluadas» cuando no se hayan evaluado.
3. **Bandera. Resuelta en parte (decisión 2 del 2026-12-19).** El desarrollador decidió que accesibilidad tiene bandera propia, apagada por defecto y solo en el servicio worker. El nombre `DS_PUBLIC_AUDIT_V2_BROWSER_ACCESSIBILITY_ENABLED` es propuesta del agente, pendiente de confirmar.
4. **Cargas por perfil. Resuelta (decisión 1 del 2026-12-19).** Cada perfil hace dos cargas independientes y una tercera si una incidencia aparece en una sola. Las cargas no fallan por presupuesto (decisión 3).
5. **Maquetación del informe.** Pospuesta hasta conocer todos los datos del informe (decisión del desarrollador). No bloquea las tareas de datos.
6. **Discrepancia con la spec de dimensiones.** Esta spec deja accesibilidad fuera por el dictamen #9. ¿Se actualiza la spec de dimensiones para reflejarlo? Bloquea la revisión de la tarea 2 de esa spec.
7. **Texto de «no localizada».** Pendiente de la comprobación informativa de «información de accesibilidad», que está aplazada.

## Pendiente fuera de esta spec

- Contraste, encabezados, teclado y comprobación informativa de información de accesibilidad: en `wanna-bes.md` con su propia línea. Cada una requiere especificación propia y, si se publica como hallazgo, dictamen previo (regla 19 de `AGENTS.md`).
- Texto de la variante de idioma inválido (`lang` presente pero inválido): no aprobado, pendiente de decisión del dictamen.

## Aviso modal y árbol de accesibilidad (mac/a11y-veraz)

- Falso positivo medido en desarrolloseguro.org y grumphya.com (y en parte en otros): con el aviso de cookies abierto como `<dialog>` modal, Chromium saca el fondo del árbol de accesibilidad. El colector tomaba «sin nodo o sin nombre en el árbol» como «falta el nombre accesible» y acusaba enlaces, botones, imágenes y campos que sí tienen nombre.
- Lectura (decisión del desarrollador): en el contexto desechable de la carga y sin pulsar nada del aviso, antes de leer, un `<dialog>` abierto como modal pasa a no modal (`close()` y `show()`) y se retiran `inert` y `aria-hidden="true"` de los contenedores hermanos de la rama del aviso. Se evalúan el aviso y la página. Cada carga usa un contexto propio que se cierra al terminar: no altera las cookies ni el consentimiento observados en otras etapas ni el rendimiento.
- Un elemento que sigue sin nodo en el árbol, o con nodo `ignored`, se trata como oculto (no se acusa). Un `aria-hidden` que pone el propio sitio sobre contenido visible es un defecto real de otra comprobación: no se acusa ahora ni se da por bueno (reduce la cobertura).
- Cobertura mínima: si menos del 50 % de los candidatos visibles que necesitan nombre (imágenes no decorativas, campos, enlaces con destino y botones) está en el árbol, `image_text_alternative_missing`, `form_field_name_missing` y `link_or_button_name_missing` quedan `not_evaluable` con causa `element_not_evaluable` (motivo para el lector: «un aviso cubría la página»; texto provisional a la lista del abogado, y una causa propia en el contrato queda como seguimiento). Las otras tres comprobaciones no dependen del árbol y no cambian.
- Verificado con el colector real sobre los 7 dominios, sin acusaciones falsas; se mantienen las verdaderas: `viewport_zoom_restricted` en bigmat, cubbe y talentoypersonas, enlaces con imagen decorativa y sin texto en cubbe, y (hasta la decisión del 2026-12-26, que lo deja de contar) un campo de búsqueda solo con `placeholder` en bigmat.

## Causa «un aviso cubría la página» (mac/causa-aviso)

- Dónde se perdía: la sonda ya detectaba la cobertura insuficiente del árbol (`treeUnavailable`, mac/a11y-veraz) pero la
  traducía a la causa genérica `element_not_evaluable`, y la fila publicada no llevaba ninguna causa, así que el lector veía
  el texto general de «No evaluada».
- Causa cerrada nueva `notice_covering_page` (estado `not_evaluable`) en `PUBLIC_AUDIT_ACCESSIBILITY_REASON_CODES_V1`. La
  emite el evaluador de carga cuando `treeUnavailable` y reemplaza a `element_not_evaluable` en ese caso.
- Fila publicada: campo opcional `cause: "notice_covering_page"` en la comprobación, solo con `state: "not_evaluated"`.
  El parser acepta con y sin el campo (los informes guardados siguen abriéndose) y rechaza la causa en otros estados o
  con valores desconocidos. Se publica si alguna carga del perfil dio esa causa y la comprobación queda no evaluada.
- Web: la comprobación «No evaluada» con esa causa muestra «No se pudo evaluar porque un aviso o ventana emergente cubría la
  página y limitó la lectura de sus elementos.» (provisional, en la lista del abogado).
- Solo describe lo observado: no cambia notas, estados ni convierte en «no evaluado» nada que se midiera.

## Causa «un aviso cubría la página» (2026-12-25, revisión dotese)

`notice_covering_page` exige haber observado un diálogo visible de cookies, consentimiento o privacidad en esa carga. Sin él, un árbol de accesibilidad incompleto deja las comprobaciones de nombre no evaluables con `element_not_evaluable`, sin nombrar ningún aviso.

## Página pintada y comprobaciones con elementos (nodo/A11Y-COLECTOR, 2026-12-26)

- Tras `load`, el colector espera a la red en calma y a que haya texto o algún control visible con el número de nodos estable 500 ms. La espera es de 8 s como máximo y nunca pasa del plazo de la carga (15 s). Motivo: una aplicación que pide sus vistas después de `load` se medía sobre su pantalla de carga.
- Si agotada la espera no hay texto ni controles visibles, imágenes, campos y enlaces quedan `not_evaluable` (`element_not_evaluable`). Idioma, título y zoom se evalúan.
- Imágenes, campos y enlaces quedan también `not_evaluable` si no hay ningún elemento visible de su clase (con las imágenes, una `alt=""` no se expone y no cuenta): nunca «superado» sin haber evaluado nada. Publicado consta como «no evaluada».

## Falsos positivos y negativos de la validación V0 (nodo/A11Y-FALSOS, 2026-12-26)

Aprobado por la central; sustituye a lo dicho antes sobre la variante de imágenes por carga (punto 3 del productor y decisión d).

- Imágenes: se mide siempre con `text_alternative`; `aria-label`, `aria-labelledby` y `title` son alternativas. `alt_attribute_only` queda solo para leer lo ya publicado.
- Zoom: `user-scalable=0` cuenta como `no`; se separa también por punto y coma; `maximum-scale` negativa se ignora; aplica la última metaetiqueta `viewport` con `content`.
- Título: el `<title>` de un SVG no cuenta.
- Botones: `input type="button"` sin nombre cuenta.
- Sin corregir: imágenes en shadow DOM y en iframes.
