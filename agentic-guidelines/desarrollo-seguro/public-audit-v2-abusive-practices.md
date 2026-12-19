# V2: prácticas abusivas de consentimiento (proveedores, muro de pago, cookies mal clasificadas, elementos ocultos)

Estado: **especificación, no implementada** (2026-12-19). Pendiente de aprobación del desarrollador. Ninguna pieza de la sección «Troceo» se implementa hasta que el desarrollador indique cuál abordar (norma 17 de `AGENTS.md`).

Fuentes de decisión:

- Entrevista de requisitos sobre prácticas abusivas (2026-12-19), respuestas 1 a 16, una pregunta por turno (norma 11).
- Dictamen #4 sobre prácticas abusivas (2026-12-18), que fija las bases jurídicas y los límites de redacción.
- Dictamen #7 sobre consentimiento condicionado a un pago (2026-12-19), cuyo texto y tabla de calificaciones se reproducen en esta spec.
- Dictamen #8 sobre la Consulta 7 (2026-12-19): esfuerzo de rechazo, muro de pago, cookies mal clasificadas, revisión humana, retención. Criterios y textos literales en la sección «Dictamen Consulta 7 (2026-12-19)».
- Spec hermana para el bloque de interés legítimo: [`public-audit-v2-legitimate-interest-options.md`](public-audit-v2-legitimate-interest-options.md). Sus piezas A (hecho medido de panel), B (catálogo de tecnologías y finalidades) y C (decodificador TCF 2.3) son dependencias de este documento.
- Base de cookies: [`legal-cookie-audit.md`](legal-cookie-audit.md).

Relación con otras guías: esta línea es independiente de [`public-audit-v2-consent-design-multi-cmp.md`](public-audit-v2-consent-design-multi-cmp.md) (diseño del consentimiento y varios CMP) y del bloque de interés legítimo, que tiene su propia spec. No cambian `/app/`, la auditoría privada (`internal-audit-*`, `processor-auditor-*`) ni V1.

## Alcance y fuera de alcance

Dentro de alcance, en cuatro bloques independientes:

- **A. Número de proveedores («socios») declarados en el mecanismo de consentimiento**, con su esfuerzo de rechazo.
- **B. Muro de pago «paga o acepta»** (acceso condicionado a un pago o a la aceptación de seguimiento).
- **C. Cookies mal clasificadas** como técnicas o exentas, cuando el catálogo de tecnologías las identifica como seguimiento.
- **D. Píxeles y scripts ocultos** que cargan recursos de terceros.

Fuera de alcance:

- **Interruptores de interés legítimo activos tras rechazar:** tienen spec propia ([`public-audit-v2-legitimate-interest-options.md`](public-audit-v2-legitimate-interest-options.md)).
- **Envío de datos al backend propio del sitio** (caso LinkedIn, seguimiento sin cookies contra el propio backend): aplazado, con dictamen propio.
- **Política de privacidad o de cookies en texto libre:** fase posterior, con dictamen previo.
- **Flujo de oposición del artículo 21 RGPD** y ejercicio de cualquier derecho.
- **Contratar, suscribirse, aceptar, rechazar, retirar el consentimiento o cambiar preferencias.** El auditor no pulsa «Aceptar», «Guardar» ni opciones de pago, y no lee el contenido de pago.
- **Varios CMP simultáneos** y sus escenarios: línea de la spec multi-CMP.
- **Cualquier cuantía** de sanción, máximo legal o suma de importes.
- **Nombrar proveedores** fuera de los casos con evidencia descritos en «Evidencia» y «Redacción».

## Decisiones del usuario y del abogado

Respuestas de la entrevista (2026-12-19), tal cual se dieron, salvo las marcas de sustitución.

1. **Primer bloque: interés legítimo.** Spec propia. Este documento no la repite.
2. **Segundo bloque: número de proveedores (Q8): A.** Es el siguiente bloque tras el de interés legítimo.
3. **Fuente del número de proveedores (Q9): C.** Se usan ambas fuentes: el panel visible y el estado técnico TCF/`disclosedVendors` decodificado en memoria. Se publican las dos cifras con su origen. Si no coinciden, se dice. Si solo hay una fuente, se indica cuál.
4. **Presentación del número de proveedores (Q10): A.** Solo dato («el mecanismo presenta N proveedores»). Sin comparación, sin aviso y sin efecto en la puntuación. La mediana (B) se valorará solo cuando haya datos suficientes.
5. **Esfuerzo de rechazo de proveedores (Q11): C.** Hecho medido (clics para rechazar todos frente a clics para aceptar) y candidato cuando el rechazo exige mucho más esfuerzo. **Umbral fijado por el abogado en la Consulta 7 (dictamen #8): +2 clics o más, con las condiciones de la sección «Dictamen Consulta 7 (2026-12-19)».** Decidido por el abogado; sustituye a la decisión previa de no fijar umbral (norma 32 de `AGENTS.md`). El candidato se publica automáticamente.
6. **Detección de muro de pago (Q12): C.** Para publicar el hecho se exigen a la vez: texto con vocabulario cerrado y versionado, y una alternativa estructural de pago (enlace o botón a suscripción). Una sola señal da solo «indicio». El auditor no contrata nada ni lee el contenido de pago.
7. **Contenido publicado del muro de pago (Q13).** Decidido por el abogado; **sustituye a la decisión previa** (norma 32 de `AGENTS.md`). Dictamen #7: sí hay candidato «Consentimiento condicionado a una alternativa de pago» cuando la elección es exclusiva entre pagar y aceptar el seguimiento. Sin umbral económico automático.
8. **«Lo declarado» para cookies mal clasificadas (Q14): C.** Solo la categoría que presenta el panel del CMP. La política de cookies en texto libre queda para una fase posterior con dictamen.
9. **Publicación de cookies mal clasificadas (Q15): C.** Hecho medido y candidato (título neutro, sin cuantía, con fuente citada) cuando el catálogo clasifica la tecnología como seguimiento inequívoco. El hallazgo LSSI acreditado solo si se demuestra la instalación antes de elegir y sin exención. Sin catálogo, la cookie no se evalúa.
10. **Píxeles y scripts ocultos (Q16): recomendación aceptada.** Fase 1: presencia de elementos de seguimiento sin tamaño ni visibilidad que cargan recursos de terceros, como hecho medido. Fase 2: scripts inyectados en diferido o tras interacción. El envío al backend propio (caso LinkedIn) queda aplazado con dictamen propio.

Decisiones del abogado que prevalecen sobre las respuestas anteriores (norma 32 de `AGENTS.md`):

- **Muro de pago (dictamen #7, 2026-12-19):** la validez del consentimiento condicionado a un pago es discutible. No se afirma que el modelo sea infracción por sí mismo, y la existencia de una alternativa de pago no garantiza la validez. Esto sustituye la idea de candidato general de muro de pago del dictamen #4. Decidido por el abogado; sustituye a la decisión previa.
- **Título del muro de pago:** el dictamen #4 proponía «Acceso condicionado al consentimiento o al pago». Para el candidato se aplica el título del dictamen #7 («Consentimiento condicionado a una alternativa de pago»). Decidido por el abogado; sustituye a la decisión previa.
- **Interés legítimo y proveedores:** el dictamen #4 exige medir, para el número de proveedores, los declarados, los enumerados, los que tienen consentimiento activado, los que tienen interés legítimo activado, las interacciones mínimas para oponerse, los mecanismos por finalidad y los contactados. La respuesta Q10 limita la publicación a la cifra de declarados. Las demás magnitudes quedan como datos internos no publicados hasta nuevo dictamen.
- **Consulta 7 (dictamen #8, 2026-12-19):** criterios de esfuerzo de rechazo, muro de pago, cookies mal clasificadas, revisión humana y retención. Decidido por el abogado; se aplica la sección siguiente y sustituye las decisiones previas que se marcan en cada bloque.

## Dictamen Consulta 7 (2026-12-19)

Dictamen #8 del abogado. Fija criterios, textos y plazos de esta spec. Los umbrales, plazos y el vocabulario son **decisiones metodológicas recomendadas**, no obligaciones legales. Las decisiones que sustituyen una decisión previa llevan la marca de la norma 32 de `AGENTS.md` en su bloque.

### Esfuerzo de rechazo (bloque A)

| Resultado | Condición |
|---|---|
| Hecho medido | Mismo número de clics que para aceptar, o +1 clic, en la misma capa |
| Candidato | Basta una de estas condiciones: +2 clics o más; aceptar en primera capa y rechazar exige otra capa; aceptación global con rechazo proveedor a proveedor |
| No evaluable | Recorrido de rechazo no determinable |

El umbral de 2 clics es una decisión metodológica propia del proyecto, no legal.

Condiciones de medición:

- Mismo conjunto de proveedores y finalidades en ambos flujos.
- Se cuenta el clic de confirmar o guardar.
- No se cuentan acciones evitables mediante controles globales.
- Se distingue el rechazo de la oposición al interés legítimo.
- Un control que el auditor no localizó no se da por inexistente.
- Cada CMP se evalúa por separado.
- Si la aceptación no se ejecuta, el resultado indica «recorrido ofrecido», no «ejecutado».
- Los muros de pago se evalúan por su regla (bloque B), sin duplicarse aquí.

Publicación: **automática**, sin revisión humana.

- Título: «Mayor esfuerzo para rechazar que para aceptar el consentimiento».
- Texto literal: «En el mecanismo de consentimiento analizado se ha observado que rechazar las finalidades no necesarias requiere más acciones o niveles de navegación que aceptarlas. Esta diferencia puede condicionar la libertad de elección del usuario. La observación constituye un candidato a revisión jurídica y no una declaración de infracción legal.»
- Acompañar el texto con el número de clics y de capas.
- Bases citadas: artículo 22.2 LSSI; artículos 4.11 y 7 RGPD; guía de la AEPD, apartado 3.2.1; directrices del CEPD sobre banners de cookies, apartado 3, práctica A. El artículo 7.3 RGPD se aplica solo a la retirada (revisión humana).

### Muro de pago (bloque B)

**Publicación automática** del candidato «Consentimiento condicionado a una alternativa de pago» (B.3) si se cumplen a la vez:

- opción de aceptar el seguimiento declarada;
- alternativa de pago;
- ambas en el mismo mecanismo o servicio;
- sin alternativa gratuita sin seguimiento;
- evidencia mínima (B.5).

Solo se usa el texto aprobado de B.3. Los textos ambiguos o las traducciones no validadas pasan a **revisión interna**.

**Regla de detección:** ninguna expresión aislada activa el candidato. Se exige conjuntamente una expresión de aceptación ligada al consentimiento, una expresión que liga la alternativa al pago, una relación estructural entre ambas, el mismo servicio y la ausencia de alternativa gratuita sin seguimiento. El importe exacto no es imprescindible.

**Vocabulario inicial** (lista pendiente de validación antes de automatizar; nada se incorpora por IA sin validación):

- Expresiones de aceptación: «Aceptar cookies y continuar», «Aceptar publicidad personalizada», «Consentir y acceder», «Aceptar seguimiento», «Aceptar cookies de publicidad», «Consentir publicidad personalizada».
- Expresiones de alternativa económica: «Rechazar y suscribirse», «Continuar sin aceptar mediante suscripción», «Acceder sin cookies publicitarias por un importe», «Suscribirse sin seguimiento», «Pagar para acceder sin aceptar», «Rechazar el seguimiento mediante pago».
- Insuficientes solas: «Suscríbete», «Hazte premium», «Acceso exclusivo», «Sin publicidad», «Continuar», «Aceptar», «Rechazar», «Hazte socio», «Apoya nuestro medio».

### Textos con revisión humana previa (bloque B)

Estos resultados **no se publican automáticamente**. Requieren valoración individualizada y, si se elevan a infracción, nunca se publican de forma automática.

**(a)** Título: «Posible falta de equivalencia entre las alternativas de acceso».

> Se han observado diferencias entre las alternativas de acceso mediante consentimiento y mediante pago que podrían afectar a su equivalencia. Estas diferencias requieren una valoración individualizada para determinar si el usuario dispone de una alternativa efectiva al consentimiento. No se atribuye una infracción legal.

Condición: diferencias concretas con evidencia. Si las condiciones no son accesibles, no se evalúa.

**(b)** Título: «Posibles obstáculos para retirar el consentimiento».

> Se han observado dificultades concretas en el mecanismo disponible para retirar un consentimiento previamente otorgado. Estas circunstancias podrían afectar al ejercicio efectivo del derecho de retirada y requieren una valoración individualizada conforme al artículo 7.3 del RGPD. No se atribuye una infracción legal.

Indicios: login innecesario, trámite complejo, pasos injustificados, retirada no guardada, pago para retirar. Requiere evaluar un consentimiento previamente otorgado: si la aceptación no se ejecuta, no se evalúa y solo se registran los controles visibles.

**(c)** Título: «Condiciones económicas potencialmente limitantes de la libertad de consentimiento».

> Las condiciones económicas de la alternativa de acceso sin consentimiento presentan circunstancias que, tras una revisión individualizada, podrían limitar la libertad de elección del usuario. Se requiere una valoración jurídica adicional de dichas condiciones. No se ha determinado la existencia de un precio ilegal ni de una infracción legal.

No se usa el término «precio abusivo» ni se publica por superar una cantidad: se documenta la circunstancia concreta. Si no existe circunstancia concreta, queda solo el candidato general de B.3.

### Cookies mal clasificadas (bloque C)

- Título: «Posible clasificación incorrecta de una cookie como necesaria».
- Texto literal: «El mecanismo de consentimiento presenta como necesaria una cookie cuya finalidad documentada en el catálogo de tecnologías de Desarrollo Seguro se corresponde con funciones que podrían requerir consentimiento. Esta discrepancia requiere comprobar su finalidad efectiva y las circunstancias de su utilización. No se atribuye una infracción legal.»
- Publicación **automática** si: la cookie es inequívoca; el CMP la clasifica como «necesaria»; existe documentación específica verificable de su finalidad; hay correspondencia entre nombre y dominio; y no hay ambigüedad. No basta con que el proveedor haga seguimiento.
- Atribución a la fuente: «El mecanismo de consentimiento presenta esta cookie como necesaria» (no «la política declara»).
- Base citada: directrices del CEPD sobre banners de cookies, apartado 8, práctica I.

### Retención

- Capturas y evidencias originales: **30 días**.
- Resultados estructurados ordinarios: **90 días**.
- Evidencia que respalda candidatos publicados: **12 meses**.
- Resoluciones de revisión y de rectificación: **12 meses** desde su cierre.
- Agregados anónimos: sin plazo.
- Una reclamación amplía la retención hasta su resolución.
- Nunca se conservan valores de cookies, identificadores ni credenciales.
- Si el sitio corrige, el candidato se actualiza o se retira. No queda un candidato publicado sin respaldo: tras borrar las capturas, se conserva la evidencia estructurada o se reverifica.
- El precio de la alternativa de pago puede conservarse internamente (importe literal, moneda, periodicidad, permanencia, promociones, fecha, URL depurada y texto de condiciones), sin publicarse en el hecho.

### Tabla final: publicación automática frente a revisión humana

| Resultado | Tratamiento |
|---|---|
| Recuento de proveedores, clics y capas | Publicación automática |
| Mayor esfuerzo para rechazar | Publicación automática |
| Consentimiento condicionado a una alternativa de pago | Publicación automática con las condiciones de B.3 |
| Clasificación incorrecta de una cookie como necesaria | Publicación automática con las condiciones de C |
| Falta de equivalencia, obstáculos a la retirada, condiciones económicas | Revisión humana previa |
| Elevar cualquier candidato a infracción | Revisión humana previa; nunca automática |

Salvaguardas comunes:

- Sin cuantías.
- Sin acumular resultados ni niveles.
- Sin atribuir intención fraudulenta.
- No se presenta ningún resultado como sanción.
- Sin evidencia, el resultado es no evaluable.
- Procedimiento de revisión y rectificación accesible.

## Modelo de hechos y niveles

Cada bloque produce **hechos medidos**, **candidatos** y **hallazgos acreditados**. Son categorías distintas y no se suman.

| Nivel | Significado | Regla |
|---|---|---|
| Hecho medido | Dato observado en una fase o flujo, sin calificación jurídica | Se publica con su fase, origen y límites |
| Candidato | Situación que requiere evaluación jurídica adicional | Se publica solo con texto aprobado y sin precepto ni cuantía |
| Hallazgo acreditado | Todos los elementos de una regla legal versionada están demostrados | Se nombra como incumplimiento con su precepto; la cuantía nunca se muestra |

Un hecho no implica candidato, ni un candidato implica hallazgo. Los niveles no se combinan para producir cifras agregadas.

## Bloque A. Número de proveedores y esfuerzo de rechazo

### A.1. Número de proveedores declarados

- **Fuente 1, panel visible:** número de proveedores que muestra el panel de preferencias, leído sin guardar cambios (fase F3 de la spec de interés legítimo).
- **Fuente 2, estado técnico:** número de proveedores de `disclosedVendors` de la cadena TCF 2.3, decodificada en memoria (pieza C de la spec de interés legítimo).
- Se publican **las dos cifras con su origen**. Si no coinciden, el texto lo dice. Si solo hay una fuente disponible, se indica cuál y la otra figura como «no evaluada».
- Título del dato: «Número de proveedores declarados en el mecanismo de consentimiento».
- El texto aclara que el número de proveedores declarados **no implica que recibieran datos**.
- Presentación: solo el dato. Sin comparación con otros sitios, sin aviso al lector y sin efecto en la puntuación.

### A.2. Esfuerzo de rechazo

- **Hecho medido:** número de clics necesarios para rechazar todos los proveedores frente al número de clics para aceptar, en flujos independientes y en contexto limpio. Cada medición registra la ruta de clics por su etiqueta y su posición, sin valores ni datos personales.
- **Candidato:** se activa cuando el rechazo exige **mucho más esfuerzo** que la aceptación, con las condiciones de la sección «Dictamen Consulta 7 (2026-12-19)»: +2 clics o más; aceptar en primera capa y rechazar exigiendo otra capa; o aceptación global con rechazo proveedor a proveedor. El umbral de 2 clics lo fija el abogado: decidido por el abogado, sustituye a la decisión previa de no fijar umbral. El candidato se publica **automáticamente** con el título y el texto de esa sección. El hecho medido se publica con sus propias reglas.
- Ningún candidato de esfuerzo cita cuantías, máximos ni comparaciones con otros sitios.

### Criterios de aceptación del bloque A

- A1. Con un fixture cuyo panel muestra N proveedores y cuya cadena TCF declara M, el resultado publica ambas cifras con su origen.
- A2. Si N y M difieren, el texto lo indica. Si falta una fuente, figura «no evaluada» con su motivo.
- A3. El número se presenta sin comparación, aviso ni efecto en la puntuación.
- A4. El texto no afirma que los proveedores recibieran datos.
- A5. Dos flujos independientes con clics medidos producen el hecho de esfuerzo. Con +2 clics o más, o con cualquiera de las otras condiciones de candidato, producen además el candidato con el título y el texto del dictamen. Con mismo número de clics o +1 en la misma capa, solo hecho medido.
- A7. Un control de rechazo no localizado no se da por inexistente; el resultado queda no evaluado.
- A8. Si la aceptación no se ejecuta, el texto indica «recorrido ofrecido», no «ejecutado».
- A6. Ningún resultado del bloque contiene cuantías ni sumas.

## Bloque B. Muro de pago «paga o acepta»

### B.1. Detección

La detección exige **dos condiciones a la vez** para publicar el hecho:

1. **Texto con vocabulario cerrado y versionado** que describe el acceso condicionado a un pago o a la aceptación del seguimiento. El vocabulario se mantiene como lista cerrada en el repositorio, con fecha y versión.
2. **Alternativa estructural de pago:** un enlace o botón que lleva a una suscripción o a una oferta de pago.

Con **una sola señal**, el resultado es **«indicio»**: no se publica como hecho ni como candidato. El auditor no contrata nada, no completa formularios de pago y no lee el contenido de pago.

La regla conjunta del dictamen (sección «Dictamen Consulta 7 (2026-12-19)») exige, además, expresión de aceptación ligada al consentimiento, expresión que liga la alternativa al pago, relación estructural entre ambas, mismo servicio y ausencia de alternativa gratuita sin seguimiento. Ninguna expresión aislada activa el candidato. La lista inicial de vocabulario debe validarse antes de automatizar (ver «Preguntas abiertas», punto 1).

### B.2. Hecho publicable

El hecho del muro de pago incluye:

- El número de proveedores del bloque A, con su origen (si está disponible).
- Si existe un rechazo gratuito, y en qué capa de la interfaz aparece (primera capa o panel de preferencias).
- La existencia de una alternativa de pago, **sin precios** ni periodicidad.
- Finalidades declaradas en el CMP, indicando que son declaradas.

Título neutro del hecho: «Acceso condicionado al consentimiento o a un pago». Sin infracción, sin cuantía y sin precepto sancionador.

### B.3. Candidato

Título: **«Consentimiento condicionado a una alternativa de pago»**.

Texto aprobado (dictamen #7, literal):

> Durante la auditoría se ha observado que el acceso al contenido o servicio se condiciona a la aceptación de finalidades de seguimiento o al pago de una tarifa, sin que se haya identificado una alternativa gratuita sin dicho seguimiento en el flujo analizado. La validez del consentimiento obtenido mediante este modelo requiere valorar si se presta libremente, conforme a los artículos 4.11 y 7.4 del RGPD. La existencia de una alternativa de pago no garantiza por sí sola la validez del consentimiento. Esta observación no constituye una declaración de infracción legal.

Si las finalidades solo se conocen por lo declarado en el CMP, el texto indica que son declaradas y no atribuye una ejecución técnica no demostrada.

El candidato se activa solo en la fila de «elección exclusiva pagar/aceptar seguimiento» de la tabla de calificaciones.

**Publicación automática** si se cumplen las condiciones de la sección del dictamen (aceptación del seguimiento declarada, alternativa de pago, ambas en el mismo mecanismo o servicio, sin alternativa gratuita sin seguimiento y evidencia mínima), y solo con el texto literal anterior. Los textos ambiguos o las traducciones no validadas pasan a revisión interna. Decidido por el abogado; sustituye a la decisión previa de dejar pendiente el modo de publicación.

### B.4. Tabla de calificaciones (dictamen #7)

| Situación observada | Resultado |
|---|---|
| Muro de pago convencional sin alternativa basada en aceptar el seguimiento | **No hallazgo** |
| Elección exclusiva entre pagar y aceptar el seguimiento | **Candidato** con publicación automática (texto B.3) |
| Alternativa gratuita sin seguimiento | **Hecho medido** |
| Alternativa de pago aparentemente no equivalente | **Revisión humana previa**, con el texto (a) de la sección del dictamen |
| Precio potencialmente disuasorio | **Revisión humana previa**, con el texto (c) de la sección del dictamen. Sin umbral económico automático |
| Obstáculos para retirar el consentimiento | **Revisión humana previa**, con el texto (b) de la sección del dictamen |
| Tecnologías no exentas antes de elegir | **Hallazgo independiente**, solo si hay prueba (remite al bloque de interés legítimo y a la regla LSSI de cookies) |

Todas las filas tienen texto aprobado en el dictamen #8. Las filas de revisión humana previa no se publican sin esa revisión. Decidido por el abogado; sustituye a la decisión previa de dejar esas filas sin texto.

### B.5. Evidencia

- Captura de las alternativas visibles, con el texto literal de las condiciones, y el precio y periodicidad solo si son visibles. El precio puede conservarse internamente (importe literal, moneda, periodicidad, permanencia, promociones, fecha, URL depurada y texto de condiciones), sin publicarse en el hecho. Decidido por el abogado; sustituye a la decisión previa de no decidirlo.
- Finalidades declaradas en el CMP.
- Alternativas gratuitas observadas.
- URL normalizada, fecha, hora y diferencias observables entre flujos.
- No hace falta contratar ni aceptar. Lo que no se ha comprobado figura como **no evaluado**.

### Criterios de aceptación del bloque B

- B1. Solo texto de vocabulario sin alternativa de pago estructural produce «indicio» y ningún hecho ni candidato.
- B2. Vocabulario y alternativa de pago juntos producen el hecho, sin precios.
- B3. Un muro de pago convencional sin alternativa basada en aceptar el seguimiento no produce hallazgo.
- B4. La elección exclusiva produce el candidato con el texto B.3 literal, publicación automática y sin cuantía.
- B5. El auditor no contrata, no completa formularios de pago y no registra el contenido de pago.
- B6. Las filas de revisión humana previa no se publican sin su revisión.
- B8. Con alternativa gratuita sin seguimiento, el resultado es hecho medido y no candidato.
- B9. Los textos ambiguos o las traducciones no validadas van a revisión interna y no se publican automáticamente.
- B7. El vocabulario tiene versión y fecha; un cambio de versión no altera resultados anteriores.

## Bloque C. Cookies mal clasificadas

### C.1. Qué significa «declarado»

«Declarado» significa **solo la categoría que presenta el panel del CMP** para cada cookie o tecnología. No se usa la política de cookies en texto libre, que queda para una fase posterior con dictamen. Si la política y el panel difieren, el dictamen #8 permite registrar la incoherencia como dato informativo; no cambia la categoría declarada.

### C.2. Comparación con el catálogo

- La comparación se hace **solo** con las entradas del catálogo de tecnologías y finalidades (pieza B de la spec de interés legítimo).
- Sin entrada en el catálogo, la cookie figura como **no evaluada**. No se califica por su nombre ni por su patrón fuera del catálogo.
- La clasificación del catálogo se usa solo cuando es **seguimiento inequívoco** con fuente primaria citada.

### C.3. Resultados

- **Hecho medido:** categoría declarada, categoría del catálogo, fase en la que se observó la cookie y origen de la clasificación.
- **Candidato:** cuando la clasificación del catálogo es de seguimiento inequívoco y la categoría declarada es técnica o necesaria, con publicación automática si se cumplen las condiciones de la sección del dictamen. El título «Posible clasificación incorrecta de una cookie como necesaria» y el texto están decididos por el abogado; sustituyen a la decisión previa de dejarlos pendientes. Sin cuantía y con la fuente citada.
- **Hallazgo LSSI acreditado:** solo si se demuestra la **instalación antes de elegir** y la cookie **no está exenta**. Es el hallazgo existente de [`legal-cookie-audit.md`](legal-cookie-audit.md), sin cambios de regla.

Excepciones que deben revisarse antes de calificar:

- Medición de audiencia que cumpla las condiciones de exención de la AEPD. Si no se verifican las condiciones, no se exime.
- Cookies de finalidad mixta. Se describen como tales y no se califican como seguimiento puro.
- Cookies de comprobación de herramientas de analítica (por ejemplo, las de prueba de Hotjar): no son seguimiento individualizado.

Hecho importante del dictamen #4: el nombre de una cookie en el catálogo es un **indicio**. La identificación técnica fiable es la **evidencia**.

### Criterios de aceptación del bloque C

- C1. La categoría declarada se toma solo del panel del CMP.
- C2. Una cookie sin entrada en el catálogo figura como «no evaluada» y no produce candidato.
- C3. Una clasificación de seguimiento inequívoco con fuente produce hecho medido y, si se cumplen las condiciones de publicación automática, candidato con el título aprobado.
- C7. Sin documentación específica verificable de la finalidad, o con ambigüedad, no hay candidato automático.
- C4. Un nombre de cookie coincidente sin identificación técnica fiable no produce hallazgo.
- C5. El hallazgo LSSI solo aparece si se demuestra la instalación antes de elegir y sin exención.
- C6. Ningún resultado cita cuantías ni la política en texto libre.

## Bloque D. Píxeles y scripts ocultos

### D.1. Fase 1: presencia de elementos ocultos (hecho medido)

- Se registra la presencia de elementos sin tamaño o visibilidad efectiva (por ejemplo, 0×0, 1×1 o contenedores ocultos) que cargan recursos de terceros.
- Se publica **solo como hecho medido**, con el elemento descrito por tipo y host, sin valores ni parámetros identificativos.
- El hecho **no atribuye finalidad**. Los indicios no prueban finalidad.
- El volumen de bytes transmitidos es irrelevante para el hecho.
- El candidato «Transmisiones mediante mecanismos de seguimiento no visibles» del dictamen #4 **no se activa en fase 1**.

### D.2. Fase 2: scripts inyectados en diferido o tras interacción

- Se registran scripts de terceros inyectados después de la carga inicial o tras una interacción, en contexto limpio.
- Solo pasan a candidato si la regla es determinista y se demuestra una operación sobre el terminal con finalidad no exenta tras el rechazo. Esta fase requiere su propia validación de regla antes de implementarse.
- Su texto aprobado se toma del dictamen #4 («Transmisiones mediante mecanismos de seguimiento no visibles» para el candidato; «seguimiento sin consentimiento mediante tecnologías distintas de las cookies» para el acreditado), y solo se usa tras la aprobación de la fase 2.

### D.3. Fuera de esta spec

- **Envío de datos al backend propio del sitio** (caso LinkedIn): aplazado, con dictamen propio.
- **Corresponsabilidad del artículo 26 RGPD:** no se presume por cargar un script (TJUE C-40/17 y C-604/22). No se atribuye al sitio lo que haga su backend con terceros.

### Criterios de aceptación del bloque D

- D1. Un elemento 1×1 o oculto que carga un recurso de tercero produce hecho medido sin finalidad.
- D2. El volumen de bytes no altera el resultado.
- D3. En fase 1 no aparece el candidato ni el hallazgo.
- D4. Un script inyectado tras interacción no se publica en fase 1.
- D5. Ningún resultado atribuye al sitio tratamientos del backend del proveedor.

## Prohibiciones heredadas de los dictámenes

Aplican a todos los bloques, a su código de generación de texto y a sus pruebas:

- **No se nombra un proveedor sin evidencia** observada y citada en el propio hecho.
- **No se usan cuantías** de sanción en ningún texto publicado ni en el informe por defecto. Tampoco se suman máximos ni se presentan importes agregados.
- **No se afirma que un proveedor «vende datos».**
- Redacciones **incorrectas** (no usar): «Meta realizó tratamiento ilegal»; «el proveedor recibió datos» cuando la petición fue bloqueada; «vende datos».
- Redacciones **correctas**: se describe lo observado («se observó una petición a…», «el panel presenta N proveedores»), sin atribuir una ejecución no demostrada.
- **Los indicios no prueban finalidad** y el nombre de una cookie no es prueba de finalidad.
- **Una observación no acredita por sí sola una infracción.** Los candidatos incluyen la fórmula de no declaración de infracción del texto aprobado.
- **No se publica** capturas completas, valores de cookies o de almacenamiento, cadenas TCF completas, identificadores de usuario o cliente, cuerpos de peticiones, parámetros identificativos ni direcciones IP.
- **Capturas internas:** se conservan internamente durante **30 días** y no se publican. Plazos completos en «Retención» de la sección del dictamen.
- **Cookies y almacenamiento:** se registran nombre y dominio; nunca valor.

## Evidencia a conservar

Por cada observación, de forma interna:

- Bloque, fase (F0 a F3 según la spec de interés legítimo), instante monotónico, flujo y versión de la regla.
- Número de proveedores por fuente, con origen y estado de coincidencia.
- Clics medidos para aceptar y para rechazar, con ruta por etiqueta y posición.
- Resultado de la detección de muro de pago: vocabulario y versión, alternativa estructural, texto literal de las condiciones.
- Categoría declarada en el panel y entrada del catálogo, solo si la clasificación está validada.
- Elementos ocultos: tipo, dimensiones calculadas, host del recurso y fase.
- Peticiones de red: URL normalizada sin query ni fragmento, host, método, estado, tiempo e iniciador cuando exista.

Publicable en el informe: solo hechos, candidatos y hallazgos con su texto aprobado. La evidencia interna no se incorpora al informe público salvo decisión del desarrollador.

## Criterios generales de publicación

- El resultado de cada bloque aparece en su propio apartado. Los bloques no se suman ni se presentan como una cifra.
- Un hecho, candidato o hallazgo se publica con su fase y su origen.
- Ningún texto publicado contiene precepto sancionador, cuantía ni calificación de infracción salvo en el hallazgo LSSI acreditado existente.
- Ausencia de evidencia = **no evaluado**, nunca «no ocurre».

## Troceo propuesto

Cada tarea es un cambio revisable por separado. Ninguna se implementa sin que el desarrollador indique cuál abordar (norma 17 de `AGENTS.md`).

La Consulta 7 (dictamen #8) ya no bloquea A4, B3 ni C3. B1 sigue bloqueada hasta validar la lista inicial del vocabulario.

1. **Spec (este documento).** Pendiente de aprobación del desarrollador.
2. **A1. Número de proveedores desde el panel visible.** Depende de la pieza A de la spec de interés legítimo (lectura del panel en F3).
3. **A2. Número de proveedores desde TCF y contraste con el panel.** Depende de la pieza C de la spec de interés legítimo (decodificador TCF 2.3) y de A1.
4. **A3. Hecho medido de esfuerzo de rechazo.** Depende de A1 y de la pieza A de interés legítimo (lectura del panel y flujos limpios).
5. **A4. Candidato de esfuerzo de rechazo.** Umbral de 2 clics y texto aprobados en la Consulta 7 (dictamen #8); publicación automática. Depende de A3.
6. **B1. Detección de muro de pago y vocabulario versionado.** Independiente de los bloques A, C y D. Bloqueada para automatizar hasta validar la lista inicial del vocabulario (ver «Preguntas abiertas», punto 1).
7. **B2. Hecho de muro de pago.** Depende de B1 y de A1 para el número de proveedores.
8. **B3. Candidato «Consentimiento condicionado a una alternativa de pago».** Depende de B1 y de B2. Texto y modo de publicación automática decididos por el abogado (dictamen #8); sustituyen a la decisión previa de dejarlos pendientes.
9. **C1. Categoría declarada en el panel.** Depende de la pieza A de interés legítimo (lectura del panel).
10. **C2. Comparación con el catálogo y hecho medido de cookies.** Depende de C1 y de la pieza B de interés legítimo (catálogo).
11. **C3. Candidato de cookies mal clasificadas.** Depende de C2. Título y texto aprobados en la Consulta 7 (dictamen #8); publicación automática con las condiciones de la sección del dictamen.
12. **C4. Hallazgo LSSI por instalación antes de elegir.** Ya existente en la regla de [`legal-cookie-audit.md`](legal-cookie-audit.md). Depende de C2 para la clasificación validada.
13. **D1. Presencia de elementos ocultos con recursos de terceros (fase 1).** Independiente de los demás bloques.
14. **D2. Scripts inyectados en diferido o tras interacción (fase 2).** Depende de D1 y de su propia validación de regla.

Aplazados, sin tarea asignada: envío al backend propio (caso LinkedIn), política de cookies en texto libre y flujo de oposición del artículo 21 RGPD.

Los textos de revisión humana previa (falta de equivalencia, obstáculos a la retirada, condiciones económicas) no tienen tarea asignada todavía.

## Preguntas abiertas

Preguntas reales que no resuelven los dictámenes ni las respuestas de la entrevista:

1. **Validación del vocabulario inicial del muro de pago (dictamen #8).** La lista inicial de términos debe validarse antes de automatizar la detección. Bloquea B1 en su versión automatizada.
2. **Sinónimos y traducciones del vocabulario.** El dictamen exige que los textos ambiguos o las traducciones no validadas vayan a revisión interna. Falta decidir qué sinónimos por idioma se incorporan y quién los valida. Bloquea la detección en idiomas distintos del de la lista inicial.
