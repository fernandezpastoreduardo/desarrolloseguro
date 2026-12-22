# Consulta 12 al abogado: textos publicables de la etapa de consentimiento y de la nota global (T6)

**Contexto.** El informe público V2 va a mostrar dos cosas nuevas: (1) el estado de la etapa de consentimiento (`consentStage`), con uno de tres estados y uno de 18 motivos cerrados; (2) la nota global V3 («Evaluación global»), con su tope aplicado, su cobertura, su completitud y la marca de provisional.

Ya aprobados: «No aplica» y su texto (dictamen #11, 11.3); hallazgo «Información sobre cookies no localizada» (#11, 11.2); texto breve de nota provisional (#13, 13.2): «Puntuación provisional calculada con las comprobaciones que se han podido evaluar. Existen comprobaciones no concluyentes que podrían modificar el resultado final.»; «Provisional», «Verificación pendiente» y «sin sello» (#13 y #14); denominación «Evaluación global» y su pie (#15).

No publicaremos ningún texto que no esté aprobado. Mientras tanto, los motivos sin texto solo aparecen como código técnico dentro de un plegable cerrado. Para cada motivo pedimos que **apruebe, corrija o sustituya** el texto propuesto y confirme el **efecto en la puntuación**. Ningún texto contiene «sin aviso», «sin banner», «cumple», «infracción», «incumplimiento», «riesgo» ni «sanción», ni cuantías.

## A. Estado `not_applicable` (1 motivo)

**A1. `no_unexempt_cookies_two_loads`** — en dos cargas limpias y concordantes no hay cookies ni almacenamiento no exentos, no se localiza ningún control de consentimiento y no hay cookies desconocidas. Texto: el ya aprobado (11.3); solo pedimos confirmar la etiqueta «No aplica». Efecto: sin penalización.

## B. Estado `applicable` (3 motivos)

**B1. `consent_control_located`** — se localiza al menos un control de consentimiento con contexto (aceptar, rechazar, configurar o guardar preferencias) o uno ambiguo corroborado. Etiqueta propuesta: «Evaluada». Texto propuesto: «Se ha localizado un mecanismo para gestionar el consentimiento. El resultado de esta comprobación se basa en cómo responde la web a la elección del usuario.» Efecto: el motivo no puntúa por sí solo; puntúan las reglas posteriores.

**B2. `unexempt_cookies_normal_flow`** — ningún control de consentimiento y sí cookies o almacenamiento no exentos reconocidos antes de elegir; la política de cookies sí se localiza. Etiqueta: «Evaluada». Texto propuesto: «Se han identificado tecnologías sujetas a la obligación de obtener el consentimiento previo del usuario antes de que este realizara ninguna elección. El resultado de esta comprobación se determina con las reglas de consentimiento aplicables.» Efecto: el que fijen las reglas aplicables (regla A y topes ya aprobados); el motivo no añade puntos.

**B3. `cookie_policy_not_located`** — igual que B2 pero sin localizar información sobre cookies. Texto: hallazgo candidato ya aprobado (11.2); solo pedimos confirmar la etiqueta «Evaluada». Efecto: según 11.5.1 (penalización numérica pendiente); sin tope por la mera ausencia.

## C. Estado `indeterminate` (14 motivos)

Etiqueta común propuesta: **«No concluyente»** (o «Incompleta o no concluyente», la del dictamen de cookies no reconocidas; ¿cuál prefiere?). Efecto común: comprobación incompleta, 0 puntos por esta etapa, nota global «Provisional» con el texto breve 13.2 y sin sello.

Frase común propuesta: «No ha sido posible completar esta comprobación con la información obtenida. El resultado no acredita la presencia ni la ausencia de un incumplimiento.» Pregunta: ¿puede quedarse la segunda frase, o la cambia por «El resultado no permite extraer conclusiones sobre esta comprobación»?

| Motivo | Significado técnico | Frase específica propuesta |
|---|---|---|
| C1 `location_not_declared` | La captura no se hizo desde la ubicación declarada (UE). | «La observación no se realizó desde la ubicación prevista para el análisis.» |
| C2 `clean_profile_not_observed` | Alguna carga no partió de un navegador limpio. | «No se pudo garantizar que la navegación partiera de un navegador sin preferencias guardadas.» |
| C3 `interaction_observed` | Se detectó interacción en una carga que debía ser pasiva. | «Se detectó una interacción durante una carga que debía observarse sin intervenir.» |
| C4 `page_load_incomplete` | La página no terminó de cargar en el tiempo de observación. | «La página no terminó de cargar durante el tiempo de observación.» |
| C5 `observation_truncated` | Captura cortada por límite de tamaño, árbol o tiempo. | «La observación se interrumpió al alcanzar un límite técnico del análisis.» |
| C6 `observation_failed` | Falló la captura o la lectura del documento. | «No se pudo capturar o leer la página analizada.» |
| C7 `storage_read_incomplete` | La lectura de cookies y almacenamiento antes de elegir no fue completa. | «No se pudo leer por completo el almacenamiento del navegador antes de cualquier elección.» |
| C8 `loads_discordant` | Las dos cargas independientes dieron resultados distintos. | «Las dos cargas independientes de la página ofrecieron resultados distintos.» |
| C9 `unrecognized_declared_tracking` | Cookies no reconocidas que la política declara de analítica, publicidad o seguimiento (indicio, no acreditación). | «Se detectaron tecnologías no identificadas por nuestro catálogo que la política de cookies del sitio describe con finalidades que podrían requerir consentimiento. No se ha acreditado su finalidad efectiva.» |
| C10 `unrecognized_undeclared` | Cookies no reconocidas que la política no menciona. | «Se detectaron tecnologías no identificadas por nuestro catálogo cuya finalidad no ha podido determinarse.» |
| C11 `unrecognized_declared_technical` | Cookies no reconocidas que la política declara técnicas (no las exime automáticamente). | «Se detectaron tecnologías no identificadas por nuestro catálogo que la política de cookies del sitio describe como técnicas. No se ha podido verificar esa clasificación.» |
| C12 `cookie_policy_located_unread` | Política localizada pero no legible (no encontrada, no disponible, acceso restringido, formato no compatible o indeterminado). | «Se localizó la información sobre cookies del sitio, pero no fue posible leerla.» |
| C13 `ambiguous_consent_control` | Control de texto ambiguo («De acuerdo», «OK») sin contexto que lo corrobore. | «Se localizó un control cuyo texto no permite determinar si sirve para gestionar el consentimiento.» |
| C14 `consent_control_without_context` | Controles con texto de consentimiento pero sin contexto que los asocie a cookies, y ninguno con contexto (#14, 14.1). | «Se localizaron controles con apariencia de consentimiento sin un contexto que los asocie al uso de cookies.» |

## D. Nota global V3: otros textos

**D1. Cobertura.** Texto junto a la nota: «N de M comprobaciones evaluadas» (formato del ejemplo del dictamen #13). ¿Lo aprueba como literal, con N y M calculados?

**D2. Completitud.** Etiqueta «Completa» o «Incompleta». ¿Se publica, o basta con «Provisional» más la cobertura?

**D3. Tope visible.** Tope 39 (ausencia de aviso con cookies no exentas acreditada, #10): «La nota está limitada a un máximo de 39 sobre 100 por un incumplimiento legal acreditado en este informe.» Tope 50 (incumplimiento acreditado del deber de información, #11): «La nota está limitada a un máximo de 50 sobre 100 por un incumplimiento legal acreditado en este informe.» ¿Se puede citar el motivo concreto del tope, o se remite al bloque de incumplimientos acreditados?

**D4. Informes antiguos.** Etiqueta «Rúbrica anterior». Texto propuesto: «Nota calculada con la rúbrica anterior de DesarrolloSeguro. No es directamente comparable con las notas de los análisis actuales.»

**D5. Nota no disponible en V3** (`score: null` con `unavailableReason`). ¿Se mantiene el «Sin nota» actual con sus motivos ya publicados, o necesita texto propio?

**D6. Texto ampliado de nota provisional.** Confirmar que el apartado 6 del dictamen #13 es el texto del plegable. Indicar si cambia cuando conviven un tope acreditado y comprobaciones no concluyentes (su tabla dice «Provisional, manteniendo los topes acreditados»).
