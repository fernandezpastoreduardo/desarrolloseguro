# Dictamen jurídico n.º 16. DesarrolloSeguro — Consulta 12: textos publicables de la etapa de consentimiento y de la evaluación global

Fecha: 22 de diciembre de 2026. Ámbito: España y Unión Europea. Objeto: validación de textos, estados, criterios de puntuación y condiciones de publicación del informe público V2. (Transcripción del PDF recibido por el desarrollador; los literales entre comillas o en bloque son los aprobados.)

## 1. Consideraciones jurídicas generales

El modelo propuesto resulta adecuado, siempre que DesarrolloSeguro mantenga una separación inequívoca entre: la aplicabilidad de una comprobación; la posibilidad técnica de evaluarla; los hechos observados; los indicios pendientes de acreditación; los hallazgos acreditados; la puntuación derivada de su metodología propia.

Preceptos: art. 22.2 LSSI; art. 5.3 Directiva 2002/58/CE; arts. 4.11, 5, 6, 7, 12 y 13 RGPD; arts. 5, 7 y 9 Ley 3/1991 de Competencia Desleal; Guía sobre el uso de las cookies de la AEPD (mayo de 2024). La denominación de los estados y los topes de puntuación son decisiones metodológicas de DesarrolloSeguro, no categorías ni consecuencias jurídicas establecidas por la legislación. El dictamen no modifica los criterios sustantivos anteriores salvo las precisiones expresas.

## A. Estado «No aplica»

**A1. `no_unexempt_cookies_two_loads` — Aprobado con condiciones.** Etiqueta: «No aplica». Se confirma el texto del dictamen n.º 11, 11.3, siempre que limite sus conclusiones al alcance de las observaciones realizadas. Redacción autónoma alternativa aprobada:

> Durante las dos cargas independientes realizadas no se han identificado tecnologías sujetas a consentimiento ni mecanismos destinados a gestionarlo. Esta comprobación no resulta aplicable dentro del alcance del análisis realizado.

Condiciones: ambas cargas válidas, completas e independientes; resultados concordantes en los aspectos relevantes; sin tecnologías de finalidad indeterminada; sin evidencias contradictorias obtenidas mediante otras comprobaciones; sin control de consentimiento ambiguo pendiente de resolver. La ausencia de tecnologías no exentas durante dos cargas no acredita que el sitio nunca las utilice en otras páginas, funcionalidades o circunstancias. Puntuación: penalización 0; bonificación 0; sin tope; comprobación resuelta; no provoca provisionalidad; no impide por sí misma la concesión del sello.

## B. Estado «Aplicable»

**Consideración previa sobre la etiqueta «Evaluada».** No debe establecerse correspondencia automática entre `applicable` y «Evaluada»: una comprobación puede resultar aplicable y no haberse podido completar.

| Estado interno | Etiqueta pública |
|---|---|
| `not_applicable` | No aplica |
| `applicable`, evaluación completa | Evaluada |
| `applicable`, evaluación incompleta | No concluyente |
| `indeterminate` | No concluyente |

Si la arquitectura garantiza que `applicable` solo se emite tras completar las comprobaciones correspondientes, podrá usarse directamente «Evaluada».

**B1. `consent_control_located` — Texto corregido.** No es adecuada la expresión «se basa en cómo responde la web a la elección del usuario» cuando el motor también evalúa hechos anteriores a esa elección. Tampoco debe darse por acreditado el funcionamiento de un mecanismo por localizar únicamente uno de sus controles. Texto aprobado:

> Se ha localizado al menos un control relacionado con la gestión del consentimiento. La evaluación se basa en los elementos identificados y en el comportamiento observado durante las comprobaciones realizadas.

Puntuación: el motivo no penaliza ni bonifica; sin tope; se aplican únicamente los resultados de las reglas posteriores. Un control de guardar preferencias puede determinar la aplicabilidad de la etapa, pero no acredita por sí mismo la existencia de una opción de rechazo efectiva.

**B2. `unexempt_cookies_normal_flow` — Texto corregido.** Texto aprobado:

> Se han identificado tecnologías sujetas a consentimiento previo durante la navegación analizada, antes de que se realizara ninguna elección. Su comportamiento se evalúa mediante las comprobaciones de consentimiento correspondientes.
>
> La afirmación de que una tecnología está sujeta a consentimiento requiere evidencia suficiente de su finalidad y de la operación observada. Una identificación meramente nominal o una declaración del sitio no bastan necesariamente.

Puntuación: el motivo no introduce una penalización autónoma; se aplican las reglas acreditadas correspondientes; podrán activarse los topes previamente establecidos cuando concurran todos sus requisitos.

**B3. `cookie_policy_not_located` — Aprobado con condiciones.** Se confirma la etiqueta «Evaluada» cuando las comprobaciones se hayan completado. Se mantiene el hallazgo candidato, título «Información sobre cookies no localizada». Redacción autónoma aprobada:

> No se ha localizado información específica sobre el uso de cookies y tecnologías similares en los elementos examinados durante el análisis. Este resultado no permite determinar si dicha información está disponible por otros medios.
>
> La información puede estar incorporada a una política de privacidad u otro documento accesible. No es jurídicamente imprescindible que exista una página independiente denominada «Política de cookies».

Puntuación: penalización del candidato 0; sin tope propio; no impide la concesión del sello; no convierte automáticamente el informe en provisional si la búsqueda prevista fue completada; compatible con otras reglas acreditadas. La ausencia de información localizada no equivale a la acreditación de una ausencia efectiva de información.

## C. Estado «Indeterminado»

**Etiqueta pública única: «No concluyente».** No se recomienda «Incompleta o no concluyente» porque mezcla completitud técnica y resultado.

**Texto común aprobado** (sustituye las dos variantes propuestas):

> No ha sido posible completar esta comprobación con la información obtenida. No se dispone de evidencia suficiente para emitir una conclusión sobre los aspectos pendientes de evaluación.

Permite que coexistan hechos acreditados independientemente con aspectos indeterminados.

**Efecto común (14 motivos):** penalización 0; bonificación 0; sin tope derivado exclusivamente del motivo; comprobación incompleta; nota global provisional si existe base suficiente para calcularla; sin concesión de sello mientras persista. Cero puntos de penalización no significa calificación 0/100 a la etapa ni puntuación máxima. No se invalidan automáticamente hallazgos independientes y suficientemente acreditados.

**C1–C14. Redacciones literales**
- **C1 `location_not_declared` (corregido):** «No se ha podido confirmar que la observación se realizara desde la ubicación geográfica prevista para el análisis.» Si está acreditado que se realizó desde otra ubicación: «La observación se realizó desde una ubicación geográfica distinta de la prevista para el análisis.»
- **C2 `clean_profile_not_observed` (aprobado):** «No se pudo garantizar que la navegación partiera de un navegador sin preferencias guardadas.»
- **C3 `interaction_observed` (aprobado):** «Se detectó una interacción durante una carga que debía observarse sin intervenir.» La interacción debe afectar materialmente a las condiciones de la prueba.
- **C4 `page_load_incomplete` (corregido):** «No se pudo completar la observación de la carga de la página dentro del tiempo previsto para el análisis.» Evita atribuir a la web un problema que podría corresponder al entorno del auditor.
- **C5 `observation_truncated` (aprobado):** «La observación se interrumpió al alcanzar un límite técnico del análisis.»
- **C6 `observation_failed` (aprobado):** «No se pudo capturar o leer la página analizada.»
- **C7 `storage_read_incomplete` (aprobado):** «No se pudo leer por completo el almacenamiento del navegador antes de cualquier elección.»
- **C8 `loads_discordant` (corregido):** «Las dos cargas independientes de la página ofrecieron resultados distintos en elementos relevantes para esta comprobación.» No deben activar este motivo diferencias irrelevantes (valores aleatorios de sesión, marcas temporales, identificadores técnicos equivalentes).
- **C9 `unrecognized_declared_tracking` (aprobado):** «Se detectaron tecnologías no identificadas por nuestro catálogo que la política de cookies del sitio describe con finalidades que podrían requerir consentimiento. No se ha acreditado su finalidad efectiva.» La correspondencia entre la tecnología observada y la declaración documental debe estar suficientemente fundamentada.
- **C10 `unrecognized_undeclared` (aprobado):** «Se detectaron tecnologías no identificadas por nuestro catálogo cuya finalidad no ha podido determinarse.»
- **C11 `unrecognized_declared_technical` (aprobado):** «Se detectaron tecnologías no identificadas por nuestro catálogo que la política de cookies del sitio describe como técnicas. No se ha podido verificar esa clasificación.»
- **C12 `cookie_policy_located_unread` (corregido):** «Se localizó una referencia a la información sobre cookies del sitio, pero no fue posible consultar su contenido.» Permite incluir enlaces a documentos inaccesibles, inexistentes, temporalmente indisponibles o no procesables, sin afirmar que se ha comprobado su contenido.
- **C13 `ambiguous_consent_control` (aprobado):** «Se localizó un control cuyo texto no permite determinar si sirve para gestionar el consentimiento.» Debe existir relación razonable entre el control y la comprobación; un botón «OK» ajeno a la privacidad no debe activar este motivo.
- **C14 `consent_control_without_context` (corregido):** «Se localizaron controles cuyo texto podría estar relacionado con el consentimiento, pero no se pudo establecer su relación con el uso de cookies o tecnologías similares.»

**Condiciones adicionales del bloque C:** (1) si concurren varios motivos pueden conservarse todos internamente y mostrarse el determinante; (2) la selección del motivo principal debe ser reproducible; (3) no se acumulan penalizaciones por múltiples motivos indeterminados; (4) un hallazgo independiente acreditado podrá publicarse y mantener su penalización o tope; (5) una clasificación exclusivamente visual realizada por Luna no puede resolver por sí sola una incertidumbre sobre la finalidad efectiva de una tecnología.

## D. Evaluación global

**D1. Cobertura — Aprobado con modificación.** «N de M comprobaciones evaluadas» es admisible pero puede generar dudas sobre las no aplicables. Literal aprobado: **«N de M comprobaciones resueltas.»** M: número total de comprobaciones previstas en la versión de la metodología aplicable al informe. N: comprobaciones que disponen de una conclusión, incluida la no aplicabilidad debidamente determinada. Las no concluyentes no incrementan N. Las funcionalidades futuras o anunciadas como «Próximamente» no forman parte de M. Ejemplo: «Cobertura del análisis — 17 de 20 — 14 evaluadas, 3 no aplican, 3 no concluyentes.» La cobertura no representa el porcentaje de cumplimiento ni debe confundirse con la puntuación global.

**D2. Completitud — Aprobado.** Etiquetas «Completa» e «Incompleta». No es necesario mostrar simultáneamente «Incompleta» y «Provisional» junto a la nota. Recomendación: mantener la completitud como propiedad interna; mostrar «Provisional» junto a la puntuación cuando corresponda; mostrar la cobertura; mostrar la completitud en el detalle ampliado de la metodología si se desea. Si se publica «Completa», se entiende exclusivamente respecto de las comprobaciones previstas por DesarrolloSeguro, no de la totalidad de las obligaciones legales o técnicas del sitio.

**D3. Topes visibles — Textos sustituidos.** No se recomienda usar «incumplimiento legal acreditado» directamente junto a la nota global. Literal tope 39: «La metodología de DesarrolloSeguro limita esta nota a un máximo de 39 sobre 100 por un hallazgo acreditado que se detalla en este informe.» Literal tope 50: «La metodología de DesarrolloSeguro limita esta nota a un máximo de 50 sobre 100 por un hallazgo acreditado que se detalla en este informe.» Se permite identificar el motivo mediante enlace al hallazgo; texto del enlace: «Consultar el hallazgo que determina este límite.»

Concurrencia de topes (no se acumulan aritméticamente):

| Supuesto acreditado | Tope máximo |
|---|---|
| Tecnologías no exentas antes de elegir y ausencia acreditada de mecanismo de consentimiento en el escenario analizado | 39 |
| Almacenamiento no exento previo al consentimiento con mecanismo localizado, conforme a la regla previamente aprobada | 50 |
| Falta o insuficiencia de información acreditada | 50 |
| Información sobre cookies no localizada, como mero candidato | Sin tope |
| Concurrencia de topes de 39 y 50 | 39 |
| Comprobaciones no concluyentes | Sin tope propio |

Operación aprobada: nota final = mínimo entre la nota calculada y los topes acreditados aplicables. Los mismos hechos no deben generar penalizaciones duplicadas por reglas sustancialmente coincidentes. Los topes de 39 y 50 son criterios propios de DesarrolloSeguro, no graduaciones legales de infracciones ni equivalencias con cuantías sancionadoras.

**D4. Informes antiguos — Aprobado con ajuste terminológico.** Etiqueta aprobada: **«Metodología anterior»** (sustituye a «Rúbrica anterior»). Texto aprobado: «Nota calculada con una versión anterior de la metodología de DesarrolloSeguro. No es directamente comparable con las notas obtenidas mediante la metodología actual.» Debe conservarse la versión concreta de la metodología empleada, aunque no sea necesario mostrar toda su nomenclatura junto a la nota. No se recalcularán silenciosamente informes históricos ni se presentarán como resultados actualizados.

**D5. Nota no disponible — Aprobado.** Se mantiene la etiqueta «Sin nota». No es necesario sustituir los motivos específicos previamente aprobados si describen fielmente la causa. Texto genérico de respaldo: «No se dispone de resultados suficientes para calcular una nota mediante la metodología aplicable a este análisis.» Cuando exista causa concreta conocida, debe mostrarse preferentemente. Una nota nula no equivale a 0/100 ni a 100/100, no constituye una valoración desfavorable del sitio, no permite obtener un nuevo sello y no aparecerá en clasificaciones como si fuese una puntuación numérica.

**D6. Texto ampliado de nota provisional — Aprobada nueva redacción consolidada.** Etiqueta «Provisional» y texto breve: «Nota calculada con las comprobaciones que se pudieron evaluar.» Para el plegable:

> Esta nota se ha calculado a partir de las comprobaciones que han podido evaluarse durante el análisis. Algunas comprobaciones no han podido completarse o no disponen de información suficiente para emitir una conclusión. Los aspectos no evaluados no se consideran favorables ni desfavorables. La nota podrá variar cuando se disponga de información adicional o se realice un nuevo análisis.

Cuando conviven un tope acreditado y una nota provisional, mantener el texto anterior y añadir:

> La nota también incorpora las limitaciones de puntuación derivadas de los hallazgos acreditados en este informe. Su carácter provisional se debe exclusivamente a las comprobaciones que permanecen pendientes de resolución. Un informe provisional no invalida los hallazgos que hayan sido acreditados de manera independiente.

Ejemplo de presentación aprobada: «Evaluación global — Provisional — 39/100 — 17 de 20 comprobaciones resueltas — Nota calculada con las comprobaciones que se pudieron evaluar. — Límite de puntuación: 39/100 — La metodología de DesarrolloSeguro limita esta nota a un máximo de 39 sobre 100 por un hallazgo acreditado que se detalla en este informe.» (ejemplo ilustrativo de un informe sin sello).

## 2. Matriz de implementación consolidada

| Situación | Penalización propia | Tope propio | Provisional | Permite conceder sello |
|---|---|---|---|---|
| A1 No aplica | 0 | No | No | Sí |
| B1 Control localizado | 0 | No | No, si completa | Según resultado |
| B2 Tecnologías no exentas | Según reglas | Según reglas | No, si completa | Según resultado |
| B3 Información no localizada | 0 | No | No, si completa | Según resultado |
| C1–C14 No concluyente | 0 | No | Sí | No |
| Hallazgo acreditado e informe incompleto | Según reglas | Según reglas | Sí | No |
| Sin nota | — | — | — | No |

Con sello previamente concedido se aplica el régimen de suspensión, revisión y retirada de los dictámenes anteriores, sin confundir la imposibilidad de conceder un sello nuevo con la retirada automática de uno vigente.

## 3. Requisitos adicionales antes del despliegue (criterios de aceptación)

1. Todos los textos publicables serán literales versionados y no generados dinámicamente por una IA. 2. Luna podrá contribuir a identificar elementos visuales, pero no formular libremente conclusiones jurídicas publicables. 3. Ningún motivo indeterminado podrá generar por sí solo un hallazgo jurídico acreditado. 4. Las comprobaciones no aplicables o no concluyentes no recibirán automáticamente puntuaciones favorables. 5. La cobertura, la nota, la completitud y los topes se calcularán de manera independiente y reproducible. 6. Cada tope estará vinculado internamente a la regla y a la evidencia que justifican su aplicación. 7. Si la evidencia que fundamenta un tope resulta posteriormente invalidada, deberá revisarse la puntuación y corregirse el informe público. 8. Una evaluación completa no se presentará como una certificación integral de legalidad.

## 4. Resolución

Se considera jurídicamente razonable conectar los dieciocho motivos al informe público V2 con las redacciones y condiciones de este dictamen. Modificaciones más relevantes respecto de la propuesta inicial: separar aplicabilidad y completitud; adoptar «No concluyente» como etiqueta única; no atribuir al sitio limitaciones propias del auditor; evitar que la puntuación provisional invalide hechos acreditados; presentar los topes como límites de la metodología propia; diferenciar comprobaciones resueltas de puntuación obtenida.

Reserva de revisión: el abogado recuperó los criterios sustantivos de los dictámenes anteriores pero no verificó íntegramente todos sus textos originales, en particular el apartado 6 del dictamen n.º 13. Las redacciones consolidadas de este documento constituyen nuevas propuestas expresas, no transcripciones certificadas de aquellos dictámenes.
