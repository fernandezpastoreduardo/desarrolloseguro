# V2: prácticas abusivas de consentimiento (proveedores, muro de pago, cookies mal clasificadas, elementos ocultos)

Estado: **especificación, no implementada** (2026-12-19). Pendiente de aprobación del desarrollador. Ninguna pieza de la sección «Troceo» se implementa hasta que el desarrollador indique cuál abordar (norma 17 de `AGENTS.md`).

Fuentes de decisión:

- Entrevista de requisitos sobre prácticas abusivas (2026-12-19), respuestas 1 a 16, una pregunta por turno (norma 11).
- Dictamen #4 sobre prácticas abusivas (2026-12-18), que fija las bases jurídicas y los límites de redacción.
- Dictamen #7 sobre consentimiento condicionado a un pago (2026-12-19), cuyo texto y tabla de calificaciones se reproducen en esta spec.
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
5. **Esfuerzo de rechazo de proveedores (Q11): C.** Hecho medido (clics para rechazar todos frente a clics para aceptar) y candidato cuando el rechazo exige mucho más esfuerzo. **El umbral no está fijado.** El candidato no se publica hasta la consulta del abogado (Consulta 7; ver «Preguntas abiertas»).
6. **Detección de muro de pago (Q12): C.** Para publicar el hecho se exigen a la vez: texto con vocabulario cerrado y versionado, y una alternativa estructural de pago (enlace o botón a suscripción). Una sola señal da solo «indicio». El auditor no contrata nada ni lee el contenido de pago.
7. **Contenido publicado del muro de pago (Q13).** Decidido por el abogado; **sustituye a la decisión previa** (norma 32 de `AGENTS.md`). Dictamen #7: sí hay candidato «Consentimiento condicionado a una alternativa de pago» cuando la elección es exclusiva entre pagar y aceptar el seguimiento. Sin umbral económico automático.
8. **«Lo declarado» para cookies mal clasificadas (Q14): C.** Solo la categoría que presenta el panel del CMP. La política de cookies en texto libre queda para una fase posterior con dictamen.
9. **Publicación de cookies mal clasificadas (Q15): C.** Hecho medido y candidato (título neutro, sin cuantía, con fuente citada) cuando el catálogo clasifica la tecnología como seguimiento inequívoco. El hallazgo LSSI acreditado solo si se demuestra la instalación antes de elegir y sin exención. Sin catálogo, la cookie no se evalúa.
10. **Píxeles y scripts ocultos (Q16): recomendación aceptada.** Fase 1: presencia de elementos de seguimiento sin tamaño ni visibilidad que cargan recursos de terceros, como hecho medido. Fase 2: scripts inyectados en diferido o tras interacción. El envío al backend propio (caso LinkedIn) queda aplazado con dictamen propio.

Decisiones del abogado que prevalecen sobre las respuestas anteriores (norma 32 de `AGENTS.md`):

- **Muro de pago (dictamen #7, 2026-12-19):** la validez del consentimiento condicionado a un pago es discutible. No se afirma que el modelo sea infracción por sí mismo, y la existencia de una alternativa de pago no garantiza la validez. Esto sustituye la idea de candidato general de muro de pago del dictamen #4. Decidido por el abogado; sustituye a la decisión previa.
- **Título del muro de pago:** el dictamen #4 proponía «Acceso condicionado al consentimiento o al pago». Para el candidato se aplica el título del dictamen #7 («Consentimiento condicionado a una alternativa de pago»). Decidido por el abogado; sustituye a la decisión previa.
- **Interés legítimo y proveedores:** el dictamen #4 exige medir, para el número de proveedores, los declarados, los enumerados, los que tienen consentimiento activado, los que tienen interés legítimo activado, las interacciones mínimas para oponerse, los mecanismos por finalidad y los contactados. La respuesta Q10 limita la publicación a la cifra de declarados. Las demás magnitudes quedan como datos internos no publicados hasta nuevo dictamen.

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
- **Candidato:** se activa cuando el rechazo exige **mucho más esfuerzo** que la aceptación. Esta condición no tiene umbral fijado (ver «Preguntas abiertas», punto 1). Hasta que el abogado lo fije y apruebe el texto, el candidato **no se publica**; el hecho medido sí puede publicarse.
- Ningún candidato de esfuerzo cita cuantías, máximos ni comparaciones con otros sitios.

### Criterios de aceptación del bloque A

- A1. Con un fixture cuyo panel muestra N proveedores y cuya cadena TCF declara M, el resultado publica ambas cifras con su origen.
- A2. Si N y M difieren, el texto lo indica. Si falta una fuente, figura «no evaluada» con su motivo.
- A3. El número se presenta sin comparación, aviso ni efecto en la puntuación.
- A4. El texto no afirma que los proveedores recibieran datos.
- A5. Dos flujos independientes con clics medidos producen el hecho de esfuerzo; sin umbral aprobado, no hay candidato de esfuerzo.
- A6. Ningún resultado del bloque contiene cuantías ni sumas.

## Bloque B. Muro de pago «paga o acepta»

### B.1. Detección

La detección exige **dos condiciones a la vez** para publicar el hecho:

1. **Texto con vocabulario cerrado y versionado** que describe el acceso condicionado a un pago o a la aceptación del seguimiento. El vocabulario se mantiene como lista cerrada en el repositorio, con fecha y versión.
2. **Alternativa estructural de pago:** un enlace o botón que lleva a una suscripción o a una oferta de pago.

Con **una sola señal**, el resultado es **«indicio»**: no se publica como hecho ni como candidato. El auditor no contrata nada, no completa formularios de pago y no lee el contenido de pago.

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

### B.4. Tabla de calificaciones (dictamen #7)

| Situación observada | Resultado |
|---|---|
| Muro de pago convencional sin alternativa basada en aceptar el seguimiento | **No hallazgo** |
| Elección exclusiva entre pagar y aceptar el seguimiento | **Candidato** «Consentimiento condicionado a una alternativa de pago» (texto B.3) |
| Alternativa gratuita sin seguimiento | **Hecho medido** |
| Alternativa de pago aparentemente no equivalente | **Candidato reforzado** (sin texto aprobado; ver «Preguntas abiertas») |
| Precio potencialmente disuasorio | **Candidato sujeto a revisión humana** (sin umbral económico automático) |
| Obstáculos para retirar el consentimiento | **Candidato a revisión jurídica** (sin texto aprobado) |
| Tecnologías no exentas antes de elegir | **Hallazgo independiente**, solo si hay prueba (remite al bloque de interés legítimo y a la regla LSSI de cookies) |

Las filas sin texto aprobado no se publican hasta que el abogado apruebe su redacción.

### B.5. Evidencia

- Captura de las alternativas visibles, con el texto literal de las condiciones, y el precio y periodicidad solo si son visibles. No se conserva ni publica el precio de la alternativa de pago más allá del dato literal necesario para la tabla (ver «Preguntas abiertas», punto 4).
- Finalidades declaradas en el CMP.
- Alternativas gratuitas observadas.
- URL normalizada, fecha, hora y diferencias observables entre flujos.
- No hace falta contratar ni aceptar. Lo que no se ha comprobado figura como **no evaluado**.

### Criterios de aceptación del bloque B

- B1. Solo texto de vocabulario sin alternativa de pago estructural produce «indicio» y ningún hecho ni candidato.
- B2. Vocabulario y alternativa de pago juntos producen el hecho, sin precios.
- B3. Un muro de pago convencional sin alternativa basada en aceptar el seguimiento no produce hallazgo.
- B4. La elección exclusiva produce el candidato con el texto B.3 literal y sin cuantía.
- B5. El auditor no contrata, no completa formularios de pago y no registra el contenido de pago.
- B6. Las filas sin texto aprobado no producen publicación.
- B7. El vocabulario tiene versión y fecha; un cambio de versión no altera resultados anteriores.

## Bloque C. Cookies mal clasificadas

### C.1. Qué significa «declarado»

«Declarado» significa **solo la categoría que presenta el panel del CMP** para cada cookie o tecnología. No se usa la política de cookies en texto libre, que queda para una fase posterior con dictamen.

### C.2. Comparación con el catálogo

- La comparación se hace **solo** con las entradas del catálogo de tecnologías y finalidades (pieza B de la spec de interés legítimo).
- Sin entrada en el catálogo, la cookie figura como **no evaluada**. No se califica por su nombre ni por su patrón fuera del catálogo.
- La clasificación del catálogo se usa solo cuando es **seguimiento inequívoco** con fuente primaria citada.

### C.3. Resultados

- **Hecho medido:** categoría declarada, categoría del catálogo, fase en la que se observó la cookie y origen de la clasificación.
- **Candidato:** cuando la clasificación del catálogo es de seguimiento inequívoco y la categoría declarada es técnica o necesaria. Título neutro a redactar y aprobar por el abogado (ver «Preguntas abiertas», punto 3). Sin cuantía y con la fuente citada.
- **Hallazgo LSSI acreditado:** solo si se demuestra la **instalación antes de elegir** y la cookie **no está exenta**. Es el hallazgo existente de [`legal-cookie-audit.md`](legal-cookie-audit.md), sin cambios de regla.

Excepciones que deben revisarse antes de calificar:

- Medición de audiencia que cumpla las condiciones de exención de la AEPD. Si no se verifican las condiciones, no se exime.
- Cookies de finalidad mixta. Se describen como tales y no se califican como seguimiento puro.
- Cookies de comprobación de herramientas de analítica (por ejemplo, las de prueba de Hotjar): no son seguimiento individualizado.

Hecho importante del dictamen #4: el nombre de una cookie en el catálogo es un **indicio**. La identificación técnica fiable es la **evidencia**.

### Criterios de aceptación del bloque C

- C1. La categoría declarada se toma solo del panel del CMP.
- C2. Una cookie sin entrada en el catálogo figura como «no evaluada» y no produce candidato.
- C3. Una clasificación de seguimiento inequívoco con fuente produce hecho medido y candidato con el título aprobado.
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
- **Capturas internas:** se conservan internamente durante **30 días** y no se publican.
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

1. **Spec (este documento).** Pendiente de aprobación del desarrollador.
2. **A1. Número de proveedores desde el panel visible.** Depende de la pieza A de la spec de interés legítimo (lectura del panel en F3).
3. **A2. Número de proveedores desde TCF y contraste con el panel.** Depende de la pieza C de la spec de interés legítimo (decodificador TCF 2.3) y de A1.
4. **A3. Hecho medido de esfuerzo de rechazo.** Depende de A1 y de la pieza A de interés legítimo (lectura del panel y flujos limpios).
5. **A4. Candidato de esfuerzo de rechazo.** Bloqueado hasta fijar el umbral y aprobar el texto (Consulta 7). Depende de A3.
6. **B1. Detección de muro de pago y vocabulario versionado.** Independiente de los bloques A, C y D.
7. **B2. Hecho de muro de pago.** Depende de B1 y de A1 para el número de proveedores.
8. **B3. Candidato «Consentimiento condicionado a una alternativa de pago».** Depende de B1 y de B2. El texto está aprobado; falta decidir el modo de publicación (ver «Preguntas abiertas», punto 2).
9. **C1. Categoría declarada en el panel.** Depende de la pieza A de interés legítimo (lectura del panel).
10. **C2. Comparación con el catálogo y hecho medido de cookies.** Depende de C1 y de la pieza B de interés legítimo (catálogo).
11. **C3. Candidato de cookies mal clasificadas.** Depende de C2. Bloqueado hasta aprobar el título neutro (ver «Preguntas abiertas», punto 3).
12. **C4. Hallazgo LSSI por instalación antes de elegir.** Ya existente en la regla de [`legal-cookie-audit.md`](legal-cookie-audit.md). Depende de C2 para la clasificación validada.
13. **D1. Presencia de elementos ocultos con recursos de terceros (fase 1).** Independiente de los demás bloques.
14. **D2. Scripts inyectados en diferido o tras interacción (fase 2).** Depende de D1 y de su propia validación de regla.

Aplazados, sin tarea asignada: envío al backend propio (caso LinkedIn), política de cookies en texto libre y flujo de oposición del artículo 21 RGPD.

## Preguntas abiertas

Preguntas reales que no resuelven los dictámenes ni las respuestas de la entrevista:

1. **Umbral de esfuerzo de rechazo (Consulta 7).** No hay umbral fijado para considerar que el rechazo exige «mucho más» esfuerzo que la aceptación. Bloquea el candidato A4. El hecho medido A3 no depende de esta respuesta. Hace falta consultarlo al abogado antes de publicar el candidato.
2. **Modo de publicación del candidato de muro de pago.** El dictamen #7 lo describe como «candidato a revisión jurídica», pero no dice si su publicación es automática o exige revisión humana. Bloquea B3.
3. **Título neutro de cookies mal clasificadas.** El dictamen #4 da el título del hallazgo acreditado, pero no un título para el candidato del bloque C. Hay que redactarlo y aprobarlo con el abogado. Bloquea C3.
4. **Precio de la alternativa de pago.** No está decidido si el precio se conserva internamente como dato literal para la tabla de calificaciones, aunque no se publique. Bloquea la captura de la evidencia de B.5, no el hecho de B2.
5. **Textos de las filas «candidato reforzado» y «obstáculos para retirar el consentimiento».** El dictamen #7 las califica, pero no aporta texto aprobado. Bloquea su publicación.
6. **Umbral y criterio de «precio potencialmente disuasorio».** El dictamen #7 lo marca como revisión humana, sin criterio. Hasta decidirlo, no se publica.
7. **Retención de hechos estructurados.** El dictamen fija 30 días solo para capturas internas. No está decidido cuánto tiempo se conservan los resultados estructurados de estos bloques.
8. **Vocabulario cerrado del muro de pago.** La lista inicial de términos no está aprobada. Bloquea B1.
