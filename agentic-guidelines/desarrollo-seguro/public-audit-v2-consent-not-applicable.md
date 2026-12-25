# Etapa de consentimiento «no aplica» cuando no se instalan cookies no exentas (V2)

Estado: **especificación (no implementada)**. Fecha: 2026-12-21. Decisiones cerradas del desarrollador (2026-12-21) recogidas en la sección 3 y en las secciones 4 a 10 (decisiones de la segunda ronda, «Decisiones cerradas» en la sección 10). Actualización 2026-12-21 (dictamen #11): el abogado aprueba el texto «No aplica» y fija el encuadre del hallazgo por política no localizable. Esas decisiones sustituyen a las previas y constan en la sección 11, que prevalece sobre las secciones 3, 4, 5, 6 y 7 en lo que se refiere a la política de cookies. Los puntos de penalización del hallazgo moderado y los puntos abiertos de la sección 11.5 siguen pendientes del desarrollador.

Fuentes: [`public-audit-v2-no-notice-cookies.md`](public-audit-v2-no-notice-cookies.md) (E1 a E8, T1 a T8, R10 a R12), [`public-audit-v2-consent-reject-observation.md`](public-audit-v2-consent-reject-observation.md) (paso de rechazo y estados `afterReject`), [`public-audit-v2-cookie-policy-evidence.md`](public-audit-v2-cookie-policy-evidence.md) (política como evidencia), [`public-audit-v2-scoring-dimensions.md`](public-audit-v2-scoring-dimensions.md) (dimensiones y nota), [`public-audit-v2-browser-before-choice-facts.md`](public-audit-v2-browser-before-choice-facts.md) (observación previa al consentimiento) y [`agentic-guidelines/legal-evidence-and-sanctions.md`](../legal-evidence-and-sanctions.md). Normas 6, 10, 19 y 32 de `AGENTS.md`.

## 1. Problema y objetivo

Caso de uso de referencia (ejemplo documental): grumphya.com, un sitio con solo cookies técnicas y con un aviso informativo que enlaza la política de cookies. Un sitio así que solo instala cookies exentas de consentimiento sale hoy con la nota **«Nota no disponible»**. La causa es la etapa de interacción de consentimiento: el paso de rechazo no encuentra ningún control (`after_reject_control_not_found`), porque no lo hay. La etapa queda incompleta aunque el sitio no tenga nada que rechazar.

Eso confunde dos situaciones distintas:

- **No hay nada que rechazar**: no se instala ninguna cookie que requiera consentimiento y no hay controles de consentimiento. La etapa no tiene objeto.
- **Hay algo que rechazar pero no se localiza el control**: la etapa sí tiene objeto y debe quedar incompleta.

**Objetivo.** Informar la etapa de consentimiento como «no aplica» cuando se acredita con dos cargas independientes que no se instala ninguna cookie ni clave de almacenamiento no exenta, que no hay controles de consentimiento localizados y que la política de cookies del sitio es localizable. Ni penaliza la nota ni se presenta como una ausencia de aviso.

## 2. Límites

**Dentro de alcance:**

- Definir cuándo la etapa de consentimiento sale como «no aplica» (sección 3).
- Definir los casos fronterizos (sección 4).
- Definir el estado de la etapa (sección 5). Desde el dictamen #12 no hay hallazgo por política no localizada.
- Definir el texto publicable como propuesta para el abogado (sección 6).
- Definir su efecto en la puntuación (sección 7).
- Fijar criterios de aceptación y el troceo en tareas pequeñas (secciones 8 y 9).

**Fuera de alcance:**

- Detectar avisos o CMP como tales. Eso lo hace el detector de la spec de ausencia de aviso (T1). «No aplica» no depende de la presencia del aviso, sino de la ausencia de controles de consentimiento (D8).
- Acreditar la ausencia de aviso (E1 a E8, Luna `absent`). «No aplica» no es ausencia acreditada ni la sustituye. Luna no interviene en esta etapa (sección 10, decisión P10).
- Cambiar la regla A, el hallazgo de ausencia (`no_notice_unexempt_cookies_before_choice`) o los topes de su spec.
- Cambiar el catálogo de rastreadores o el clasificador T3, salvo la unificación de categorías de la sección 3 (D5).
- Cualquier cambio en `/app/`, en la auditoría privada, en la V1 o en otros servicios.
- Recalcular informes ya publicados.
- Tocar el sitio grumphya.com. Los dominios de referencia de la sección 8 sirven solo como escenarios documentales.

## 3. Definición de «no aplica»

La etapa de consentimiento sale como **no aplica** solo si se cumplen **todas** las condiciones D1 a D11. Son acumulativas. Si una falla, la etapa sigue el caso de la sección 4 que corresponda.

- **D1. Perfil limpio en cada carga.** Cada una de las dos cargas parte de un navegador nuevo, sin historial, cookies ni preferencias de consentimiento almacenadas (E1). Ninguna carga reutiliza el estado de la otra. Observación pasiva: sin clics ni interacciones interpretables como aceptación o rechazo.
- **D2. Dos cargas independientes y concordantes (E5).** Se realizan dos cargas independientes. Ambas cumplen D1 a D11 y producen el mismo resultado en D5 y D10, entendido como la presencia o ausencia de cookies o claves no exentas reconocidas y de claves no reconocidas por declaración, no como recuentos exactos (un sitio con publicidad nunca repite los recuentos; cambio de 2026-12-25 pedido por el coordinador). Si una carga tiene cookies no exentas y la otra no, no hay concordancia: la etapa queda incompleta.
- **D3. Carga completa.** Cada carga llega al evento `load` y observa la ventana de 5 segundos (E2). No hay truncado en ninguna de sus capturas: ni `tree`, ni `dom`, ni `budget`, ni `time` (límites de T2a). No hay `observation_read_failed` ni errores de carga que invaliden la observación.
- **D4. Lectura completa de almacenamiento antes de elegir.** La lectura de cookies y claves de almacenamiento se hace en la fase `before_consent`, checkpoint `initial`, y es **completa**. Requisito explícito: la lectura debe llevar una marca de completitud. Una lista vacía no basta, porque las listas vacías significan «no observado» (sección 3.1 de la spec de ausencia de aviso). Si el modelo actual no tiene esa marca, su incorporación es trabajo de NA1 y NA2.
- **D5. Ninguna cookie ni clave no exenta reconocida por el catálogo.** En la lectura de D4 no hay ninguna cookie ni clave de almacenamiento que el clasificador T3 reconozca en una de estas categorías: **seguimiento, analítica, publicidad, mapa de calor o redes sociales**. Esta lista es la misma que la de E4 de la spec de ausencia de aviso, que se unifica con ella en esta decisión (ver NA8). El catálogo prevalece: una cookie que el catálogo reconoce como técnica o funcional no cuenta, aunque la política la declare de seguimiento. Las exclusiones de la regla A (`google-tag-manager`, `matomo-cloud` y los nombres de finalidad no determinada de Hotjar) se aplican igual.
- **D6. Aviso indistinto.** La presencia o ausencia de un aviso informativo no altera el «no aplica». Lo que lo altera es la presencia de controles de consentimiento (D8).
- **D7. Ubicación declarada.** El informe declara la ubicación de observación: salida desde UE (E6). El «no aplica» vale para esa ubicación.
- **D8. Sin controles de consentimiento localizados.** En ambas cargas, el localizador no encuentra ningún control de consentimiento: ni de aceptar, ni de rechazar, ni de configurar. Si encuentra alguno, la etapa se evalúa con el flujo normal, con independencia de que el aviso sea de un CMP reconocido o no (decisiones P3 y P4). Ver pendiente U4 sobre los controles que solo cierran el aviso.
- **D9. Sin observación no concluyente.** No se ha producido ningún motivo de la tabla «Observación no concluyente» de la spec de ausencia de aviso (sección 2) en ninguna de las dos cargas.
- **D10. Cookies y claves no reconocidas por el catálogo, propias y de tercero** (decidido por el abogado, dictamen #12, secciones 1 y 3.b; sustituye a la propuesta anterior). Una cookie o clave no reconocida se evalúa así, sea de primera o de tercera parte:
  - **No declarada** en la política de cookies del sitio → `indeterminate` (caso I). Impide «no aplica». Sin cuantía ni penalización directa.
  - **Declarada técnica o necesaria** en la política → `indeterminate` (dictamen #12, 1.a). No exime: la declaración no acredita la exención del art. 22.2 LSSI. Impide «no aplica».
  - **Declarada en una categoría de seguimiento** (las de D5) en la política → `indeterminate` con indicio de finalidad no exenta (dictamen #12, 1.b). Impide «no aplica». No es una clasificación jurídica automática.
  - La distinción propia o de tercero (dominio registrable distinto del sitio, dictamen #12, 3.a) es un criterio técnico. No cambia el resultado de D10 y no es entrada de NA1.
- **D11. Política de cookies localizable (sustituido por el abogado, dictamen #11: ver sección 11.1).** Ya no es condición de «no aplica». Con solo cookies exentas, la etapa es «no aplica» con independencia de que la política se localice. Si no se localiza y hay cookies no exentas, el resultado es el hallazgo candidato de la sección 11.1 (`applicable`, motivo `cookie_policy_not_located`). Si no se localiza y solo hay finalidades desconocidas, es `indeterminate`. La localización se regula en la spec de política. Si se localiza pero no se lee por un motivo cerrado, bloquea (caso J).

**Regla de suficiencia.** Si D1 a D11 se cumplen, la etapa es «no aplica». No hace falta Luna ni la acreditación de E8, porque «no aplica» no es una infracción ni una ausencia.

**Regla de no inferencia.** «No aplica» no se deduce del nombre de una cookie, de su dominio ni de la ausencia de aviso. Solo lo acredita la lectura determinista de D4, D5 y D10, en dos cargas concordantes, con la política localizada (D11).

## 4. Casos fronterizos

| Caso | Condición | Resultado |
|---|---|---|
| A. Control de consentimiento localizado | D8 falla (hay al menos un control de consentimiento). | Flujo normal de la etapa (`applied`, `control_ambiguous`, `click_not_applied`, etc.). Con independencia de cookies y de CMP (decisión P4). |
| B. CMP reconocido con controles de consentimiento | Caso A con CMP reconocido por el catálogo. | Flujo normal de la etapa, aunque no haya cookies no exentas (decisión P3). |
| C. CMP reconocido sin controles | D8 se cumple y hay CMP reconocido. | «No aplica» si se cumplen D1 a D11. El CMP no cambia el resultado: «no aplica» solo exige ausencia de controles (derivado de P4; confirmar en U5). |
| D. Cookie o clave no exenta reconocida por el catálogo | D5 falla en al menos una carga (y las cargas concuerdan). | Flujo actual de cookies no exentas (E4, regla A, hallazgo de ausencia cuando corresponda). Nunca «no aplica». |
| E. Cargas no concordantes | D2 falla. | `incomplete`. Sin «no aplica» ni penalización por esta etapa. |
| F. Observación no completa | D3, D4 o D9 fallan. | `incomplete` con su motivo actual. Un estado incompleto nunca se convierte en «no aplica». |
| G. Ubicación distinta | Aviso visible solo fuera de la UE. | Sigue la regla E6: se declara la ubicación y la medición se mantiene. |
| H. Política de cookies no localizada | La política no se localiza. Resultado según la sección 11.1 (dictamen #11, sustituye a la decisión previa de D11): con solo cookies exentas reconocidas, «no aplica»; con cookies no exentas, hallazgo candidato «Información sobre cookies no localizada» (`applicable`, motivo `cookie_policy_not_located`, sin penalización numérica hasta 11.5, punto 1); con solo cookies desconocidas, `indeterminate` (D10). |
| I. Cookie desconocida por el catálogo, de cualquier parte | D10 falla: no declarada, declarada técnica o declarada de seguimiento. | `indeterminate`. Motivos `unrecognized_declared_tracking` (indicio), `unrecognized_undeclared` o `unrecognized_declared_technical`. |
| J. Política localizada pero no leída | D11 localiza la política, pero la lectura falla por motivo cerrado (sección 12.1, dictamen #12). | Provisional `incomplete` para `not_found`, `unavailable`, `access_restricted`, `unsupported_format` e `indeterminate` (0 puntos). `verified_deficiency` sigue el hallazgo acreditado con tope 50. |

Regla de precedencia: si se cumple cualquiera de los casos A, B, D, E, F, I o J, el «no aplica» no se produce. Caso D frente a I: gana D (`applicable`), aceptado en la revisión de NA1 (2026-12-21). El caso H no bloquea el «no aplica» si solo hay cookies exentas reconocidas.

## 5. Estados de la etapa de consentimiento

**Propuesta de modelo.** El paso bruto de rechazo (`afterReject`) conserva sus estados actuales, porque describen hechos observados y no se cambian. La etapa de consentimiento es una agregación que se calcula a partir de la observación previa al consentimiento, de la política de cookies y del paso bruto.

| Estado de la etapa | Cuándo | Efecto en el informe | Puntuación |
|---|---|---|---|
| `evaluated` | Flujo normal: casos A, B, D. | Se muestra el resultado del paso de rechazo y las reglas que correspondan. | Según su regla. |
| `not_applicable` | D1 a D11 se cumplen (incluido el caso H con solo cookies exentas). Motivo cerrado: `no_unexempt_cookies_two_loads`. | Texto de la sección 6 (pendiente del abogado). | Sin penalización. Suma y resta cero. |
| `finding_cookie_policy_not_located` | Caso H. Motivo cerrado: `cookie_policy_not_located`. | Hallazgo «Información sobre cookies no localizada» (sección 11.1, dictamen #11). Nombre, encuadre, precepto, severidad y cuantía fijados por el abogado; el valor numérico de penalización del candidato moderado sigue pendiente (sección 11.5). | Sin tope por mera ausencia. Penalización pendiente (ver sección 7). |
| `incomplete` | Casos E, F, I o J, con su motivo actual. | «No evaluado» con el motivo actual. | Sin penalización por esta etapa. |

Reglas del modelo:

1. `not_applicable` es un estado de la etapa, no un código del paso bruto. Un `afterReject.status` nunca toma ese valor.
2. Los motivos son cerrados. Un motivo fuera de la lista se rechaza con error de validación, sin valor por defecto.
3. Un `not_applicable` no se publica como `applied`, ni como `control_not_found`, ni como ausencia de aviso.
4. El hallazgo `finding_cookie_policy_not_located` usa el texto de la sección 11.2, aprobado por el abogado (dictamen #11). Su penalización numérica queda pendiente (sección 11.5, punto 1). No se publica sin ese punto resuelto.
5. El estado se valida en el contrato del informe.

**Conflicto registrado.** La spec de política ([`public-audit-v2-cookie-policy-evidence.md`](public-audit-v2-cookie-policy-evidence.md)), en su decisión 5 y su criterio 11, dice que si la política no se encuentra, «nada cambia». Esta regla sigue siendo válida para la política general. Para la etapa de consentimiento, la decisión del abogado (dictamen #11, sección 1, y dictamen #12, 4.b) prevalece: una política no localizada con solo cookies exentas da «no aplica». La spec de política debe actualizarse en NA8 (decidido por el abogado, sustituye a la decisión previa).

## 6. Texto publicable (SUSTITUIDO por el texto aprobado del dictamen #11, sección 11.3)

**Estado:** la propuesta original de esta sección queda sustituida por el texto literal de la sección 11.3, que es el único publicable. Se conserva abajo solo como historial de la propuesta del agente, no publicar.

- **Título (historial, no publicar):** Consentimiento no aplicable: no se instalan cookies que requieran consentimiento
- **Descripción:** En dos cargas independientes de la página analizada, realizadas en navegadores sin cookies ni preferencias de consentimiento previamente almacenadas, no se ha observado la instalación de cookies ni de claves de almacenamiento que requieran consentimiento según el catálogo de DesarrolloSeguro. Se ha localizado la política de cookies del sitio y no se han localizado controles de consentimiento. Por ello, esta etapa no se evalúa y no modifica la puntuación.
- **Descargo específico:** El resultado se refiere solo a la sesión analizada, a la ubicación de observación declarada y a las cookies y claves reconocidas por el catálogo de DesarrolloSeguro. No indica si la página muestra o no avisos informativos. No garantiza que no existan cookies o rastreadores no reconocidos por el catálogo, ni implica que el sitio cumpla la normativa en otras páginas, dispositivos, ubicaciones o condiciones de navegación.

Restricciones de redacción, por norma 19 y la spec de ausencia de aviso:

- El texto no dice «sin aviso», «sin banner», «no hay consentimiento» ni «cumple».
- El texto no usa las palabras «infracción», «incumplimiento», «riesgo» ni «sanción».
- El texto no incluye cuantías, importes ni referencias a preceptos.

## 7. Efecto en la puntuación

Sujeto a la spec de dimensiones ([`public-audit-v2-scoring-dimensions.md`](public-audit-v2-scoring-dimensions.md)):

- **`not_applicable`: sin penalización.** No genera grupos de hechos, no suma ni resta penalizaciones y no aplica topes. Las dimensiones de privacidad y cumplimiento legal se calculan con sus grupos habituales. Si no hay grupos, valen 100, como ya define la spec.
- **Nota con las mismas dimensiones y pesos (decisión P5).** `not_applicable` cuenta como observación esencial completa. La nota se calcula con las mismas dimensiones y pesos que en un sitio sin esta etapa. No se excluye ninguna dimensión ni se renormalizan pesos por esta etapa. La spec de dimensiones no define renormalización por esta etapa.
- **`incomplete`: sin penalización por esta etapa.** Si la observación esencial no está completa por otra causa, la nota sigue en `null` según la regla vigente.
- **`finding_cookie_policy_not_located`: decidido por el abogado, sustituye a la decisión previa (dictamen #11, sección 11.1).** No hay tope por la mera ausencia de política. El tope 50 solo se aplica si el incumplimiento del deber de información queda acreditado, sin duplicar la regla A ni otra regla de consentimiento sobre las mismas tecnologías. El valor numérico de penalización del candidato moderado no lo fija el dictamen y queda pendiente del desarrollador (sección 11.5). Mientras tanto no se aplica penalización numérica a este hallazgo. Se propone que cuente como observación completa, porque la observación se ha realizado.

## 8. Criterios de aceptación

Escenarios de referencia (documentales, no autorizan ningún análisis nuevo ni tocar Grumphya):

- **grumphya.com**: solo cookies técnicas, aviso informativo que enlaza la política de cookies, sin controles de consentimiento.
- **desarrolloseguro.org**: solo cookies propias técnicas exentas de consentimiento.

Criterios:

1. Un sitio como el escenario de referencia, con D1 a D11 cumplidos en las dos cargas, sale con la etapa `not_applicable` y motivo `no_unexempt_cookies_two_loads`, y su nota no es `null` por esta etapa.
2. La etapa `not_applicable` no produce grupos de hechos, penalizaciones ni topes. La nota es idéntica a la de un sitio sin esta etapa con las mismas dimensiones y pesos.
3. Si una de las dos cargas tiene una cookie o clave reconocida en las categorías de D5, la etapa no es `not_applicable`; sigue el flujo de E4 y de la regla A (caso D).
4. Si las dos cargas tienen cookies no exentas reconocidas pero no concuerdan, la etapa es `incomplete`. Ninguna de las dos respuestas es `not_applicable`.
5. Si el localizador encuentra algún control de consentimiento (aceptar, rechazar o configurar), la etapa no es `not_applicable` (caso A), aunque no haya cookies no exentas ni CMP reconocido.
6. Un CMP reconocido con controles de consentimiento se evalúa con el flujo normal, aunque no haya cookies no exentas (caso B).
7. Un CMP reconocido sin controles de consentimiento y con el resto de condiciones cumplidas da `not_applicable` (caso C).
8. Un truncado (`tree`, `dom`, `budget`, `time`), un `observation_read_failed` o una lectura de almacenamiento sin marca de completitud dejan la etapa en `incomplete`, nunca en `not_applicable`. Una prueba para cada motivo.
9. Una lista de cookies vacía sin marca de completitud no produce `not_applicable`.
10. Un aviso informativo presente o ausente no altera el resultado: mismas fixtures con y sin aviso informativo, sin controles de consentimiento, dan `not_applicable` si D1 a D11 se cumplen.
11. Una cookie no reconocida por el catálogo, propia o de tercero, no declarada en la política o declarada como técnica, deja la etapa en `indeterminate` (caso I; dictamen #12, 1.a y 3.b). Una prueba para cada variante.
12. Una cookie no reconocida declarada de analítica, publicidad o seguimiento en la política deja la etapa en `indeterminate` con indicio, y no permite `not_applicable` (dictamen #12, 1.b). No pasa al flujo de cookies no exentas (caso D), que solo cubre cookies reconocidas por el catálogo.
13. Una cookie que el catálogo reconoce como técnica, declarada de seguimiento por la política, no impide `not_applicable` (decisión 6 de la spec de política).
14. Política de cookies no localizable con solo cookies exentas reconocidas da `not_applicable` (caso H, dictamen #11 y #12, 4.b). Con tecnología de finalidad desconocida da `indeterminate`, y con cookies no exentas da `applicable`.
15. Política localizada pero no leída por motivo cerrado: la etapa queda `incomplete` provisional (caso J), hasta que se resuelva U1.
16. El estado `not_applicable` y el estado de hallazgo no aparecen en `afterReject.status`. Una prueba de contrato lo verifica.
17. Un motivo fuera de las listas cerradas se rechaza con error de validación, sin valor por defecto.
18. El texto de la sección 6 no contiene las palabras prohibidas («sin aviso», «sin banner», «cumple», «infracción», «incumplimiento», «riesgo», «sanción») ni cuantías. Una prueba de presentación lo verifica.
19. El texto no se muestra en el informe hasta que el abogado lo apruebe (pendiente P-A). Hasta entonces, el estado se muestra como no publicado, o no se muestra (decisión de NA4).
20. La salida no contiene valores de cookies, URLs completas, textos de la página ni nombres de cookies de terceros (E7).
21. El recorrido completo va de la observación de las dos cargas en paralelo a la agregación de la etapa, la persistencia, la API y la web, con una prueba por cada estado de la sección 5 y por cada caso de la sección 4.
22. Las pruebas y fixtures que expresan el contrato anterior («Nota no disponible» para `after_reject_control_not_found` en un sitio solo con cookies exentas) se actualizan en la misma tarea (norma 31).
23. Las dos cargas usan el mismo escritorio (1350×940), idioma es-ES y salida UE (decisión P8). Cada carga usa su propio navegador nuevo (decisión P9).

## 9. Troceo en tareas pequeñas

Cada tarea tiene su prueba y se implementa solo cuando el desarrollador indique cuál abordar (norma 17). La norma 33 permite elegir el orden al agente, pero no amplía el alcance.

- **NA0. Especificación (este documento).** Pendiente de aprobación del desarrollador. La sección 6 y el encuadre de la sección 5 requieren revisión del abogado.
- **NA1. Agregador puro de la etapa.** Módulo sin red que, dados los resultados de dos cargas (completitud, cookies y claves por categoría, controles de consentimiento localizados, terceros no reconocidos con su declaración en la política, motivos de no concluyente y localización de la política), devuelve el estado de la etapa. Pruebas con fixtures de los casos A a J y criterios 1 a 15. Requisitos previos: la marca de completitud de D4 y la ampliación de la detección de controles de consentimiento más allá del rechazo, que depende de T1.
  - **Estado (2026-12-21): implementada y sin conectar.** Módulos `worker/src/public-audit-v2-consent-stage-types.ts` (entradas y motivos cerrados), `public-audit-v2-consent-stage-load-checks.ts` (comprobaciones por carga y concordancia D2) y `public-audit-v2-consent-stage.ts` (decisión), con fixtures sintéticas en `public-audit-v2-consent-stage-fixtures.ts` y pruebas en `public-audit-v2-consent-stage.spec.ts`. Salida: `status` (`not_applicable`, `applicable`, `indeterminate`), `motive` y `detail`. Revisión del 2026-12-21 según el dictamen #12: el caso H da «no aplica», las cookies desconocidas propias o de tercero entran en D10 y dan `indeterminate`, y el módulo ya no tiene motivo de hallazgo de política.
  - **Lo que NA1 no hace:** no detecta controles (eso lo hace el detector de NA2a, descrito en NA2); no calcula el dominio registrable (el llamador clasifica cada clave por su declaración en la política, U2 y U3 resueltos por el dictamen #12, y la distinción propia o tercero no cambia el resultado).
- **NA2. Cableado de las dos cargas.** Observación previa al consentimiento en dos cargas en paralelo, cada una con navegador nuevo (D1, D2, P9), escritorio 1350×940, idioma es-ES y salida UE (criterio 23). Incluye la marca de completitud (D4). Depende de NA1 y de la tarea T2b de la spec de ausencia de aviso, que aún no está implementada. Pruebas con Chromium real. Medir el tiempo de las dos cargas en paralelo dentro del presupuesto de observación.
  - **NA2a. Detector puro de controles de consentimiento (2026-12-21): implementado y sin conectar.** Módulos `worker/src/public-audit-v2-consent-control-detector.ts` (función `detectPublicAuditV2ConsentControls`, salida `ConsentControlKind[]` en orden DOM, la que consume `decideConsentStage`), `public-audit-v2-consent-control-vocabulary.ts` (listas cerradas es/en de aceptar y configurar), `public-audit-v2-consent-control-candidates.ts` (selección común por rol, nombre o identificador DOM y visibilidad, extraída del localizador de rechazo, que la reutiliza sin cambios de comportamiento) y pruebas en `public-audit-v2-consent-control-detector.spec.ts`. Vocabulario de rechazo sin cambios, con el mismo identificador DOM. «Entendido», «Cerrar», «OK», «Continuar navegando» y «Guardar preferencias» no son controles (U4). Pendiente de NA2: el cableado en la captura con navegador, que sigue igual. Sin conectar al informe ni a la puntuación.
  - **NA2b. Clases del detector y vocabulario del dictamen #13 (2026-12-21): implementado y sin conectar.** Amplía la salida de NA2a a las clases de la sección 15. Cambia la salida y las comprobaciones de `decideConsentStage` (sección 15.4), sin cambiar sus decisiones previas. Cableado de captura pendiente, como en NA2a.
- **NA3. Contrato y validador del informe.** Estados `not_applicable`, `finding_cookie_policy_not_located` (hallazgo candidato, sección 11.1) e `incomplete`, con sus motivos cerrados, validador y criterios 16 y 17. Depende de NA1.
- **NA4. Texto y presentación.** Texto de la sección 11.3 (aprobado por el dictamen #11) y presentación en el informe. Desbloqueada (decidido por el orquestador/desarrollador, 2026-12-22, con el dictamen #15 ya en `main`; sustituye al bloqueo previo por P-A). Actualiza tests y fixtures (norma 31). Criterios 18 y 19. Integración en el informe: `public-audit-v2-mvp-integration.md`, tarea T6.
- **NA5. Puntuación.** Verifica que `not_applicable` no genera grupos, topes ni penalización, y que la nota no queda en `null` por esta etapa (criterios 1 y 2). Depende de NA3.
- **NA6. Recorrido integrado y documentación.** Recorrido completo (criterio 21) y documentación para humanos en `doc/`. Limpieza de `wanna-bes.md` si procede (norma 7). Depende de NA2, NA4 y NA5.
- **NA7. Hallazgo candidato de política no localizada.** Implementa el texto de la sección 11.2 para el caso H con cookies no exentas. Sin penalización numérica hasta 11.5, punto 1. El texto del escenario de incumplimiento acreditado requiere redacción del abogado (11.5, punto 2). Bloqueada por ese punto en la parte de penalización.
- **NA8. Integración con la spec de política y unificación de categorías.** Actualiza la decisión 5 y el criterio 11 de la spec de política para la etapa de consentimiento sin cookies no exentas (ver sección 5, conflicto registrado), y la lista de E4 de la spec de ausencia de aviso con la de D5. Depende de NA1 y de CP3 de la spec de política.

Orden sugerido (propuesta, no implementado): NA1 y NA3 son puros y se pueden preparar antes de NA2. NA8 puede hacerse junto a NA1, porque solo cambia textos de specs. NA4 ya no espera al abogado (desbloqueada el 2026-12-22, ver NA4). NA5 espera a NA3.

## 10. Decisiones cerradas y puntos pendientes

### 10.1 Decisiones cerradas del desarrollador (2026-12-21, segunda ronda)

Estas decisiones resuelven los puntos abiertos de la versión anterior de esta spec.

- **Política y cookies no reconocidas (antes P1 y P6; revisado por el dictamen #12).** Una política no localizada no impide «no aplica» si solo hay cookies exentas reconocidas (caso H, dictamen #11 y #12, 4.b). Una cookie no reconocida, propia o de tercero, no declarada o declarada técnica, deja la etapa `indeterminate` (D10). Declarada de seguimiento, también `indeterminate`, con indicio (dictamen #12, 1.b). La declaración «técnica» no exime.
- **CMP con controles (antes P3).** Un CMP reconocido con controles de consentimiento se evalúa con el flujo normal, aunque no haya cookies no exentas (caso B).
- **Cualquier control de consentimiento (antes P4).** Cualquier control de consentimiento localizado, aunque no sea CMP reconocido, lleva al flujo normal. «No aplica» solo se produce sin ningún control (D8, caso A).
- **Observación esencial (antes P5).** `not_applicable` cuenta como observación esencial completa. La nota se calcula con las mismas dimensiones y pesos (sección 7).
- **Categorías (antes P7).** Mapa de calor y redes sociales cuentan como seguimiento. E4 y D5 se unifican (NA8).
- **Perfil y ubicación (antes P8).** Las dos cargas usan el mismo escritorio 1350×940, idioma es-ES y salida UE (criterio 23).
- **Coste (antes P9).** Las dos cargas se ejecutan en paralelo, cada una con su navegador nuevo (D1).
- **Determinismo (antes P10).** «No aplica» se decide solo con lo determinista. Luna no interviene.
- **Dominios de referencia.** grumphya.com y desarrolloseguro.org (solo cookies propias técnicas exentas) son escenarios documentales. No autorizan tocar Grumphya.

### 10.2 Pendientes

**P-A. Revisión del abogado (RESUELTO en parte por el dictamen #11, 2026-12-21; ver sección 11).**
- Si el texto de la sección 6 es aceptable como encuadre publicable: resuelto. Se publica el texto de la sección 11.3, que sustituye a la sección 6.
- Si «no aplica» es publicable sin mecanismo de consentimiento visible en el sitio: resuelto. «No aplica» se acepta con la delimitación del texto de la sección 11.3.
- Encuadre del hallazgo por política no localizable (caso H): nombre, precepto, severidad, tope y cuantía: resueltos (sección 11.1). El valor numérico de penalización del candidato moderado queda pendiente del desarrollador (sección 11.5).

**Puntos sin decidir.** Estos no están resueltos y no se resuelven por inferencia:

- **U1. Política localizada pero no leída (desarrollador).** Si la política se localiza pero no es interpretable, inaccesible o demasiado grande, ¿qué estado? Hoy la spec de política dice «política no leída» sin sanción. Mientras no se decida, el caso J queda `incomplete` provisional.
- **U2. Cookies propias no reconocidas. Resuelto por el abogado (dictamen #12, 3.b).** Una cookie propia desconocida no declarada impide «no aplica» y da `indeterminate`. Lo mismo si la política la declara técnica o de seguimiento. Decidido por el abogado, sustituye a la lectura previa de D5.
- **U3. Definición de tercero. Resuelto por el abogado (dictamen #12, 3.a).** Criterio técnico: dominio registrable distinto del sitio analizado (eTLD+1). No determina la identidad jurídica. No cambia el resultado de D10, así que NA1 no recibe esa distinción.
- **U4. Controles que solo cierran el aviso (desarrollador). Resuelto (2026-12-21).** Un botón «Entendido», «Cerrar» u «OK» en un aviso informativo **no** es un control de consentimiento. Solo cuentan aceptar, rechazar o configurar. NA1 lo recoge en el tipo `ConsentControlKind`, sin valor para cierres de aviso.
- **U5. Confirmación del caso C (desarrollador).** El caso C se deriva de la decisión P4 (solo sin ningún control). Debe confirmarse que un CMP reconocido sin controles y sin cookies no exentas da «no aplica».
- **U6. Resultado de D10, declarada de seguimiento. Resuelto por el abogado (dictamen #12, 1.b).** Una cookie desconocida declarada de seguimiento impide «no aplica» y da `indeterminate` con indicio. No pasa al flujo de cookies no exentas, que solo cubre cookies reconocidas por el catálogo.
- **U7. Conflicto con la decisión 5 de la spec de política (desarrollador y abogado).** Ver sección 5. Debe confirmarse el alcance del cambio para la etapa de consentimiento antes de NA8.

### 10.3 Interpretaciones de NA1 pendientes de confirmar

Decididas al implementar NA1 para poder aplicar un orden fijo. Si el desarrollador las cambia, se actualiza esta sección y el módulo.

- **Orden de evaluación.** Primero la observación no concluyente (D1, D3, D4, D7, D9), después la concordancia de D2 (caso E) y solo después el control de consentimiento (caso A), el flujo de cookies reconocidas (caso D), las cookies desconocidas (caso I) y la política leída (caso J). Por tanto, una discordancia de cookies no exentas da `incomplete` aunque una carga tenga la cookie reconocida. Esto sigue D2 y E5 y no el texto «sigue el flujo de E4» del criterio 3, que se mantiene como la intención de la regla. Cambio de NA1 de la revisión del 2026-12-21: decidido por el abogado (dictamen #12, 4.b y 4.c) y confirmado por el coordinador.
- **Caso D frente a I.** Si hay a la vez cookie reconocida no exenta y cookie desconocida, gana el caso D (`applicable`). Aceptado en la revisión de NA1 (2026-12-21).
- **Caso H.** Sin cookies no exentas ni desconocidas: «no aplica». Con cookies no exentas: hallazgo candidato (`applicable`, motivo `cookie_policy_not_located`, sección 11.1). Con solo cookies desconocidas: `indeterminate`. El estado de hallazgo se publicará en NA3 y NA7.
## 11. Decidido por el abogado, sustituye a la decisión previa (dictamen #11, 2026-12-21)

Fuente: [`legal-dictamen-cookie-policy-not-applicable.md`](legal-dictamen-cookie-policy-not-applicable.md), secciones 1, 2 y 5. Por la norma 32 de `AGENTS.md`, el dictamen prevalece sobre las decisiones previas indicadas en cada punto. Esta sección sustituye, en lo que se opone, a D11, a la sección 6 (texto), al caso H de la sección 4, a la sección 7 en lo relativo al hallazgo y a la respuesta P1 de la sección 10.1. El resto de la spec no cambia.

### 11.1 Ausencia de política localizable

*Decidido por el abogado, sustituye a la decisión previa (D11 y respuesta P1).*

- La ausencia de una política de cookies localizable es un **hallazgo condicionado**, no una infracción automática. El motor evalúa si la información está disponible, no solo si existe un documento con un nombre concreto. La información puede estar en una página específica, en la política de privacidad, en el CMP o en un sistema por capas.
- Una búsqueda automatizada infructuosa no acredita por sí sola la inexistencia de la información.
- **Con solo cookies exentas, la etapa permanece `not_applicable`**, con independencia de que la política se localice o no.
- **Sin tope por la mera ausencia** de política localizable.
- **Tope 50/100 solo cuando el incumplimiento del deber de información esté acreditado.** Si concurre con la regla A u otra regla de consentimiento sobre las mismas tecnologías, no se duplican penalizaciones ni cuantías.

Preceptos (dictamen, sección 1): principal, art. 22.2 LSSI. Tipificación ordinaria si se acredita, art. 38.4.g LSSI (leve). Régimen sancionador, art. 39.1.c LSSI. Organismo competente, AEPD (art. 43.1 LSSI). RGPD arts. 12, 13 y 5.1.a y LOPDGDD: solo si se acredita un tratamiento de datos personales y las deficiencias correspondientes. La cuantía de hasta 30.000 € corresponde a la tipificación ordinaria, no a una estimación de la sanción efectiva; no se asigna automáticamente a ningún escenario.

Tabla de escenarios (literal del dictamen):

| Escenario | Severidad interna propuesta | Cuantía publicable |
|---|---|---|
| No se localiza una política y únicamente se detectan cookies exentas | Sin penalización | No procede |
| No se localiza una política y existen tecnologías de finalidad desconocida | Informativa | No procede |
| Se detectan cookies no exentas y no se localiza información suficiente | Moderada, como candidato a incumplimiento | No asignar automáticamente |
| Se acredita el incumplimiento del deber de información sobre cookies no exentas | Grave | Hasta 30.000 € |
| No existe una página independiente, pero la información se facilita adecuadamente por otros medios | Sin penalización | No procede |

Mapeo a la etapa de esta spec (caso H de la sección 4): la política no localizada con solo cookies exentas da `not_applicable`; con finalidad desconocida da la severidad informativa; con cookies no exentas sin información suficiente da el hallazgo como candidato moderado; el resto de casos sigue las filas de la tabla. Los casos E, F, I y J no cambian.

### 11.2 Hallazgo «Información sobre cookies no localizada» (texto literal del dictamen)

Título: **Información sobre cookies no localizada**

Durante la auditoría automatizada se ha detectado el uso de tecnologías sujetas a la obligación de obtener el consentimiento del usuario, sin que se haya localizado información suficiente sobre su utilización en los elementos examinados.

El artículo 22.2 de la Ley 34/2002 (LSSI) establece la obligación de facilitar información clara y completa sobre la utilización de estas tecnologías.

Este resultado identifica una posible deficiencia de transparencia, pero no acredita por sí mismo la inexistencia de dicha información ni constituye una determinación de infracción administrativa.

Este hallazgo puede publicarse como candidato a incumplimiento, pero no como infracción acreditada exclusivamente a partir de una búsqueda automatizada infructuosa.

Este texto corresponde al escenario de candidato moderado. El texto del escenario de incumplimiento acreditado no figura en el dictamen #11 y no se redacta en esta spec (ver sección 11.5).

### 11.3 Estado «No aplica» (texto literal del dictamen y estados)

Texto publicable de «No aplica» (sustituye a la sección 6):

**No aplica**

Durante la sesión de navegación analizada no se han identificado tecnologías de almacenamiento o acceso a información del terminal sujetas a la obligación de obtener el consentimiento previo del usuario.

Por este motivo, esta comprobación específica no resulta aplicable a las tecnologías identificadas durante la auditoría.

Este resultado no acredita la inexistencia de dichas tecnologías en otras páginas, funcionalidades o condiciones de navegación, ni implica una declaración de cumplimiento general de la normativa de protección de datos.

Estados publicables del dictamen (literal):

| Resultado técnico | Estado |
|---|---|
| No se detectan tecnologías de almacenamiento o acceso | not_applicable |
| Todas las tecnologías detectadas se han identificado justificadamente como exentas | not_applicable |
| Se detectan tecnologías cuya finalidad no puede determinarse | indeterminate |
| Se detectan tecnologías no exentas | applicable |
| La auditoría no ha podido completarse correctamente | indeterminate |

Reglas que fija el dictamen y que esta spec aplica:

- La ausencia de evidencias no se convierte en declaración de cumplimiento.
- `not_applicable` no otorga puntos positivos. La comprobación se excluye del cálculo, sin premiar ni penalizar al sitio por una obligación que no aplica dentro del alcance observado. Esto precisa la sección 7: «suma y resta cero» significa, además, que no suma puntos positivos.
- «No aplica» no se usa como equivalente a «el sitio cumple íntegramente», «no utiliza cookies», «no realiza tratamientos de datos personales», «está exento de todas las obligaciones de información» ni «no se ha podido determinar la finalidad de las tecnologías detectadas».
- La identificación de una tecnología como exenta se hace con las reglas controladas del motor (sección 10.3 de la spec de política), no con la sola declaración del sitio.

Correspondencia de estos estados con los estados internos de la sección 5 (`evaluated`, `incomplete`, `finding_cookie_policy_not_located`, `not_applicable`): se confirma en NA3. Esta tarea no renombra los estados internos.

### 11.4 Reglas que cambian por el dictamen

- **D10, segunda viñeta** (cookie de tercero declarada de seguimiento en la política): la clasificación basada exclusivamente en la política no es admitida por el dictamen (sección 4 del dictamen, «Clasificación basada exclusivamente en la política: No admitida»). La viñeta queda **en suspenso** hasta que el desarrollador fije el criterio de sustitución (sección 11.5, punto 4). Lo mismo para la primera viñeta de D10 cuando depende de la declaración de la política.
- **U6** queda afectado por la misma razón (ver sección 10.2).

### 11.5 Pendientes tras el dictamen #11

No se resuelven por inferencia (norma 10). Son del desarrollador salvo que se indique lo contrario.

1. **Valor de penalización del candidato moderado.** El dictamen fija la severidad moderada, pero no un número de puntos. Hasta decidirlo, el hallazgo no aplica penalización numérica.
2. **Texto del escenario de incumplimiento acreditado** de información sobre cookies. El dictamen no lo redacta. Requiere texto del abogado antes de publicarlo.
3. **Correspondencia de estados** de la sección 11.3 con los estados internos. Se confirma en NA3 (técnico, no decisión de producto).
4. **Criterio que sustituye la clasificación por política** para cookies no reconocidas por el catálogo (D10 y U6). Ver la sección 10.4 de la spec de política, punto P-C.

### 11.6 Criterios de aceptación añadidos

- Criterio 19 (publicación del texto): el texto de la sección 11.3 queda aprobado por el abogado. Se publica tras NA4, sin cambios de redacción.
- Criterio 18 (palabras prohibidas): se aplica al texto de la sección 11.3 y al encuadre de la sección 11.2 cuando se publique como hallazgo candidato; el texto literal del dictamen ya cumple esa restricción.
- Un caso con solo cookies exentas y política no localizada da `not_applicable` y no `finding_cookie_policy_not_located`. Una prueba lo verifica.
- Un caso con cookies no exentas y política no localizada da el hallazgo como candidato moderado, sin penalización numérica hasta resolver el punto 11.5.1, y sin tope.

## 12. Dictamen #12 — decidido por el abogado, sustituye a la decisión previa

Fuente: [`legal-dictamen-cookies-unrecognized-and-evidence.md`](legal-dictamen-cookies-unrecognized-and-evidence.md), respuesta a la [consulta 8](legal-consulta-8-cookies-unrecognized.md) (2026-12-21). Por la norma 32, el dictamen prevalece sobre las decisiones previas del desarrollador que entren en conflicto. Cada punto indica su sección del dictamen.

### 12.1 Puntos abiertos resueltos

- **U1. Política localizada pero no leída (caso J) — decidido por el abogado, sustituye a la decisión previa.** Estados de acceso de la sección 13.4 de la spec de política. `not_found`, `unavailable`, `access_restricted`, `unsupported_format` e `indeterminate` no penalizan y dejan la etapa `incomplete` (provisional). `verified_deficiency` sigue el hallazgo acreditado con tope 50. El caso J nunca da «no aplica». Dictamen §2.c y §7.
- **U2. Cookie propia desconocida — decidido por el abogado.** Una cookie de primera parte no reconocida por el catálogo impide «no aplica». Su finalidad queda `indeterminate`, con 0 puntos y sin cuantía. Estar asociada al dominio auditado no permite presumir finalidad técnica ni exención. Dictamen §3.b. Resuelve U2 y el caso de cookies propias de la sección 3.
- **U3. Definición de tercero — decidido por el abogado.** Criterio técnico: dominio registrable (eTLD+1, con lista de sufijos públicos actualizada). Un subdominio del sitio cuenta como mismo dominio registrable, incluso si lo opera un proveedor por delegación DNS o CNAME. Dictamen §3.a. Descargo obligatorio, literal:

  > La clasificación por dominio se realiza atendiendo al ámbito técnico de las tecnologías identificadas. Esta clasificación no determina por sí misma la identidad jurídica de las entidades que intervienen en el tratamiento, su relación empresarial ni su condición de responsable, encargado o tercero.

- **U4. Botones «Entendido», «Cerrar» u «OK» — decidido por el abogado, confirma la decisión del desarrollador.** Un control que solo cierra un aviso informativo no es un control de consentimiento para D8. No se presume la validez de un consentimiento por la mera existencia de un botón «Aceptar»: se atiende a función, contexto y comportamiento efectivo. Un aviso informativo no impide «no aplica» si todas las tecnologías identificadas están justificadamente exentas. Dictamen §4.a.
- **U5. CMP sin controles visibles — decidido por el abogado.** Compatible con «no aplica» solo cuando las tecnologías acreditadas son exentas. Dictamen §4.b:

  | Escenario | Estado |
  |---|---|
  | CMP presente y únicamente tecnologías exentas acreditadas | `not_applicable` |
  | CMP presente y tecnologías de finalidad desconocida | `indeterminate` |
  | CMP presente y tecnologías no exentas | `applicable` |
  | CMP presente con declaración de tecnologías no exentas no observadas | Discrepancia de alcance, evaluada aparte |
  | CMP presente y errores que impiden completar la observación | `indeterminate` |

  Si hay indicios concretos de que el CMP oculta, bloquea o condiciona tecnologías no evaluadas, se considera insuficiente la cobertura. La presencia del CMP no prevalece sobre las evidencias de las tecnologías utilizadas.

- **Caso D (tecnologías de terceros declaradas de seguimiento) — decidido por el abogado.** Una cookie declarada analítica, publicitaria o de seguimiento impide «no aplica» como indicio cualificado. Tiene 0 puntos, es candidato a incumplimiento si se instala sin consentimiento y no lleva cuantía publicable. Dictamen §1.b. Ver la spec de política, sección 13.1.

### 12.2 Estados y puntuación

- **Correspondencia con la puntuación (dictamen §4.c).** `not_applicable` es una etapa completada y no aplicable, y su puntuación se calcula excluyendo la comprobación. `indeterminate` es una etapa incompleta o no concluyente, con puntuación provisional o parcial. `applicable` sigue la evaluación ordinaria.
- **Tres variables separadas (criterio nuevo, dictamen §4.c).** Puntuación (valoración de los resultados acreditados), cobertura (proporción de comprobaciones evaluadas) y completitud (comprobaciones relevantes pendientes o indeterminadas).
- **Regla de 100/100.** Una puntuación de 100/100 no es evaluación completa si hay comprobaciones relevantes indeterminadas. Si se publica una puntuación provisional, se indica su alcance. No se concede ni renueva un sello de certificación con una puntuación elevada que excluya comprobaciones esenciales no concluyentes.
- **Fórmula de cobertura y completitud (decidido por el desarrollador, modales 2026-12-21).** Cobertura = porcentaje del peso total de las dimensiones evaluadas; «no aplica» cuenta como evaluada. Completitud = etiqueta «Completa» o «Parcial», según existan comprobaciones indeterminadas. Con indeterminadas, la nota se rotula «provisional» y sin sello. La regla de «Nota no disponible» no cambia. El abogado revisa esta fórmula antes del despliegue público (dictamen, conclusión, reservas).

### 12.3 Luna en esta etapa

Luna sigue sin intervenir en «no aplica» (decisión P10). La función y los límites de Luna se describen en la sección 13.5 de la spec de política.

## 13. Dictamen #13 — decidido por el abogado, sustituye a la decisión previa (dictamen #13, 2026-12-21)

Resoluciones del dictamen n.º 13 que afectan a la etapa «no aplica» y a su nota. Dictamen completo: [`legal-dictamen-texts-controls-evidence.md`](legal-dictamen-texts-controls-evidence.md), secciones 4 y 6.

### 13.1 Aplicabilidad según la clasificación acreditada

- La etapa solo puede marcarse como no aplicable si no existe ninguna tecnología acreditada como no exenta. Es consecuencia directa de la regla de clasificación del dictamen (sección 4).
- Mapas de calor, grabación de sesiones y redes sociales con cookie de seguimiento en carga limpia cuentan como no exentos cuando se acredite su finalidad. Una tecnología estrictamente necesaria no impide la aplicabilidad.

### 13.2 Nota provisional

Decidido por el abogado, sustituye a la decisión previa: la nota «Nota calculada con las comprobaciones que se pudieron evaluar» se sustituye por el texto breve aprobado junto a la puntuación:

> Puntuación provisional calculada con las comprobaciones que se han podido evaluar. Existen comprobaciones no concluyentes que podrían modificar el resultado final.

El texto ampliado para el informe está en el dictamen, apartado 6. Mientras existan comprobaciones esenciales indeterminadas, la puntuación es provisional y no se concede sello.

### 13.3 Pendientes no decididos

- Condiciones de suspensión y reactivación de sellos previamente concedidos (ver dimensiones de puntuación, sección «Dictamen #13»).

## 14. Dictamen #14 — decidido por el abogado, sustituye a la decisión previa (dictamen #14, 2026-12-21)

Resoluciones del dictamen n.º 14 que afectan al vocabulario y al contexto de los controles de consentimiento (NA2a y NA2c). Dictamen completo: [`legal-dictamen-14-texts-catalog-luna.md`](legal-dictamen-14-texts-catalog-luna.md), sección 3. Consulta de origen: [`legal-consulta-10-texts-catalog-luna.md`](legal-consulta-10-texts-catalog-luna.md).

### 14.1 Contexto obligatorio también para rechazar (conflicto)

Decidido por el abogado, sustituye a la decisión previa: los controles de rechazo ya no se cuentan sin contexto. El contexto exigido es el mismo que el de los demás controles (`accept`, `reject`, `configure`, `save_preferences`, `dismiss` e `informational`). Para `dismiss` e `informational` el contexto sirve para atribuir el control al mecanismo.

- Contexto suficiente: el control está integrado en un elemento identificado como gestor de consentimiento; o está relacionado con información sobre cookies mediante el DOM o el árbol de accesibilidad; o está asociado de forma visual inequívoca a dicho mecanismo.
- La mera proximidad visual no prevalece sobre evidencias funcionales contradictorias.
- Un «Rechazar» de una oferta comercial, de una solicitud de permisos, de una invitación, de una compra u otra funcionalidad ajena a las cookies no cuenta como control de rechazo.
- Un control sin contexto suficiente no se clasifica como rechazo ni como ningún otro tipo de control de consentimiento. Si no queda ningún control con contexto, la comprobación de la etapa es no concluyente y no se usa para «no aplica» ni para acreditar la ausencia de mecanismo.
- Fundamento: art. 22.2 LSSI; arts. 4.11 y 7 y considerando 32 RGPD.

### 14.2 Vocabulario de controles (dictamen §3.a y §3.b)

Vocabulario aprobado además del de NA2a. Se normalizan mayúsculas, espacios, signos de puntuación y artículos que no alteren el significado. No se usan coincidencias parciales indiscriminadas: «No aceptar cookies» no se clasifica como `accept` por contener «aceptar cookies».

| Texto | Clasificación |
|---|---|
| Guardar preferencias, Guardar configuración, Save preferences, Save settings, Guardar selección, Save choices, Confirmar selección, Confirm choices | `save_preferences` |
| Aceptar cookies, Aceptar todas las cookies, Accept cookies, Accept all cookies | `accept` |
| Configurar las cookies, Configuración de cookies, Gestionar las cookies, Configure cookies, Manage cookies | `configure` |

- Todos los sinónimos de `save_preferences` deben estar asociados a un mecanismo de gestión del consentimiento. Permiten acreditar que existe un mecanismo de confirmación de preferencias, pero no determinan por sí solos si su uso produce aceptación, rechazo o consentimiento parcial.
- El vocabulario no es una enumeración lingüística exhaustiva. Las ampliaciones se aprueban por el mismo procedimiento que el resto de la lista cerrada de NA2a.

### 14.3 Efecto sobre NA2a (conflicto)

- **«Guardar preferencias» no es control (U4).** Decidido por el abogado, sustituye a la decisión previa: los textos de `save_preferences` de la tabla anterior son controles de tipo `save_preferences` con contexto obligatorio. Esta decisión se aplica solo a ese vocabulario. «Entendido», «Cerrar», «OK» y «Continuar navegando» siguen sin ser controles de consentimiento (U4 se mantiene para ellos).
- La decisión del abogado sobre el criterio de mecanismo (`save_preferences` cuenta como mecanismo presente, spec de Luna, sección 14.1) se mantiene.

### 14.4 Criterios de aceptación de la tarea NA2c

Tarea derivada en la sección 17.8 de la spec de política de cookies. Criterios:

1. Cada texto de las tablas de 14.2 se clasifica con su identificador; los negativos («No aceptar cookies», «Ajustes» de un elemento ajeno a cookies, enlaces solo a la política) no se clasifican como `accept` ni `configure`.
2. Un control de rechazo, de cualquier texto, sin contexto de 14.1 no cuenta como `reject`; un control de rechazo con contexto sí.
3. Las pruebas usan fixtures con cada texto de vocabulario, cada negativo y cada caso de contexto (suficiente, ausente, contradictorio).
4. Los tests y fixtures de NA2a que contengan «Guardar preferencias» como no control se actualizan en la misma tarea (norma 31).

## 15. Clases de controles de consentimiento (NA2b, dictamen #13, sección 2)

Decidido por el abogado en el dictamen #13, sección 2, y acotado por el desarrollador (2026-12-21). El reconocimiento de un control atiende a su función y contexto, no solo a su nombre. Identificar un control de aceptación no acredita la validez del consentimiento que pudiera obtenerse. Esta sección sustituye lo dicho en NA2a sobre «OK», «Entendido», «Cerrar» y «Continuar navegando», que pasan a clases propias (`ambiguous`, `informational` y `dismiss`).

### 15.1 Clases

| Clase | Cuenta para D8 | Vocabulario o regla |
|---|---|---|
| `accept` | Sí, solo con contexto de consentimiento | Lista cerrada de aceptar (`public-audit-v2-consent-control-vocabulary.ts`). Incluye «Aceptar», «Aceptar todo», «Aceptar y continuar», «I accept», «Accept all», «Allow all», «Permitir todas» y «Consentir». |
| `configure` | Sí, solo con contexto de consentimiento | «Configurar», «Configurar cookies», «Personalizar», «Gestionar cookies», «Gestionar consentimiento», «Ajustes», «Settings», «Preferencias», «Cookie settings», «Manage preferences», «Customize» y «Privacy settings». |
| `reject` | Sí, solo con contexto de consentimiento (dictamen #14, 14.1) | Lista cerrada de rechazar y identificadores DOM de CMP, tal como estaba en NA2a. |
| `save_preferences` | Sí, solo con contexto de consentimiento | Control de confirmación del panel, con estado de categorías (sección 15.2). |
| `ambiguous` | No, salvo corroboración del llamador | «De acuerdo» y «OK». No exige contexto (no está en la lista de 14.1). |
| `informational` | No. Con contexto se atribuye al mecanismo; sin contexto no se clasifica | «Entendido» y «Continuar navegando». |
| `dismiss` | No. Con contexto se atribuye al mecanismo; sin contexto no se clasifica | «Cerrar». |

Reglas comunes:
- El nombre se compara normalizado (mayúsculas, acentos y espacios). Solo cuentan los roles `button` y `link`, medidos como visibles cuando hay medición.
- Un enlace a la política de cookies no cuenta como `configure`.
- `accept`, `reject`, `configure`, `save_preferences`, `informational` y `dismiss` exigen contexto de consentimiento (dictamen #14, 14.1). Un control sin contexto no produce clase: se recuenta aparte como `contextlessConsentControls` (de los de consentimiento: `accept`, `reject`, `configure` y `save_preferences`). Un «Aceptar» de un reproductor o un «Rechazar» de una oferta comercial no cuentan como control de consentimiento. Esto sustituye la decisión previa de que `reject` contaba sin contexto.
- Nombres de NA2a que no figuran en la lista aprobada del dictamen #13 («Aceptar», «Aceptar todas», «Acepto», «Permitir cookies», «Accept», «Configurar preferencias», «Gestionar preferencias», «Administrar cookies», «Personalizar cookies», «Preferencias de cookies», «Ajustes de cookies», «Configure», «Cookie preferences», «Manage settings», «Customise» y similares): se conservan, pero están marcados como «no incluidos en la lista aprobada del dictamen #13, pendiente de confirmar por el abogado». Sin esa confirmación no se consideran aprobados. Los vocabularios de 14.2 («Aceptar cookies», «Configurar las cookies», «Accept cookies», etc.) sí están aprobados.
- «Ajustes» u otro control de configurar sin contexto de consentimiento (p. ej. el de un reproductor multimedia) no produce clase.
- Normalización del nombre (dictamen #14, 14.2; módulo `public-audit-v2-consent-control-normalize.ts`): mayúsculas, acentos, espacios, puntuación y artículos (el, la, los, las, un, una, unos, unas, the, a, an). Las preposiciones («de») no se descartan. Sin coincidencias parciales: «No aceptar cookies» no es `accept`. Esta normalización es propia del detector; el localizador de rechazo conserva la suya.
- El motor nunca pulsa un control `ambiguous`. Los textos de la lista de `ambiguous` solo cuentan con corroboración contextual aportada por el llamador.

### 15.2 Guardar preferencias

El llamador aporta el estado de las categorías del panel (`saveCategoryState`). El detector lo traduce así:

| Estado del panel | Clase |
|---|---|
| `all_off` (todas las opcionales desactivadas) | `save_preferences`: confirmación potencial de rechazo |
| `some_on` (algunas seleccionadas expresamente) | `save_preferences`: confirmación potencial de consentimiento parcial |
| `all_on` (todas seleccionadas expresamente) | `save_preferences`: confirmación potencial de consentimiento general |
| `defaults_on_or_unknown` o sin estado | `ambiguous`: indeterminado |
| `non_cookie` (preferencias ajenas a las cookies) | Sin clase: no es control |

Un mecanismo visible de selección y confirmación cuenta como mecanismo de consentimiento presente, aunque no contenga «Aceptar», «Rechazar» ni «Configurar». Su existencia no acredita que el mecanismo cumpla la ley.

Vocabulario de guardar aprobado por el dictamen #14 (14.2): «Guardar preferencias», «Guardar configuración», «Guardar selección», «Confirmar selección», «Save preferences», «Save settings», «Save choices» y «Confirm choices». Todos exigen contexto de consentimiento.

### 15.3 Entrada del detector

Cada nodo puede llevar, aportados por el llamador: `consentContainer` (si el control está integrado en un gestor de consentimiento identificado, dictamen #14, 14.1) y `saveCategoryState`. Sin `consentContainer`, ningún control de consentimiento se clasifica: se recuenta como `contextlessConsentControls`. Un control de guardar sin estado con contexto se trata como `ambiguous`. La salida del detector es la lista de clases con contexto en orden DOM, más ese recuento; no contiene nombres ni textos.

**Un nodo, una clase (precedencia texto/identificador, 2026-12-22).** Un nodo es un único control y recibe un único veredicto, aunque coincida con más de un vocabulario. Cuando el nombre visible y el identificador DOM apuntan a clases distintas, **prevalece el texto visible**: un botón «Aceptar» con identificador `onetrust-reject-all-handler` es `accept` (con contexto) o un control sin contexto (sin él), nunca `accept` y `reject` a la vez. El identificador DOM solo decide los nodos cuyo nombre no pertenece a ningún vocabulario de la sección 15.1 (p. ej. «Hmm» con identificador de rechazo es `reject`). Un nodo cuyo texto pertenece a un vocabulario sin clase, como «Entendido», no se reclasifica por su identificador. Por eso el recuento de controles sin contexto también cuenta cada nodo una vez.

**Mecanismos (comportamiento actual, sin cambiar).** El detector no agrupa por `mechanismKey`: cuenta un control por nodo. Dos mecanismos con un «Rechazar» cada uno, más un tercer «Rechazar» con la clave del primero, dan tres clases `reject`. La decisión de la etapa solo depende de la presencia de un control, así que este recuento no altera el estado de NA1.

### 15.4 Efecto en la etapa (`decideConsentStage`)

Orden de evaluación, sin cambiar las decisiones previas de NA1:
1. Si alguna carga tiene un control contado (`accept`, `reject`, `configure`, `save_preferences`), o un `ambiguous` que la carga corrobora, el caso A da `applicable` con motivo `consent_control_located`.
2. Cookies no exentas reconocidas (caso D): sin cambio. Ganan sobre los `ambiguous`.
3. Un `ambiguous` sin corroboración, como único candidato, da `indeterminate` con motivo `ambiguous_consent_control`. Nunca da «no aplica».
4. Un control de consentimiento sin contexto (`contextlessConsentControls` > 0 en cualquier carga) y ningún control con contexto da `indeterminate` con motivo `consent_control_without_context` (dictamen #14, 14.1). Nunca da «no aplica».
5. Las cookies desconocidas (D10) y la política no leída (caso J) siguen como en NA1.

`informational` y `dismiss` nunca cuentan. La corroboración de `ambiguous` es un booleano por carga (`ambiguousCorroborated`) que aporta el llamador.

### 15.5 Criterios de aceptación

- Cada vocabulario de la sección 15.1 se clasifica como su clase, en mayúsculas y con espacios sobrantes, y los vocabularios son disjuntos.
- «Aceptar» sin contexto de consentimiento no cuenta; con contexto cuenta como `accept`. «Rechazar» sin contexto no cuenta como `reject` y se recuenta; con contexto cuenta como `reject`. Un identificador DOM de rechazo también exige contexto.
- Un control de consentimiento sin contexto y sin otro con contexto deja la etapa en `indeterminate` (`consent_control_without_context`), y no da «no aplica».
- «Ajustes» sin contexto no es control; con contexto, `configure`.
- Un enlace a la política de cookies no produce clase.
- Un guardar con `non_cookie` no produce clase; con `all_off`, `some_on` o `all_on`, `save_preferences`; con `defaults_on_or_unknown` o sin estado, `ambiguous`.
- `informational` y `dismiss` no producen control en la etapa.
- `ambiguous` sin corroboración, como único candidato, da `indeterminate`; con corroboración cuenta como control; con cookies no exentas, sigue el flujo normal.
- Pruebas de módulo con fixtures sintéticos en `public-audit-v2-consent-control-detector.spec.ts`, `public-audit-v2-consent-control-normalize.spec.ts` y `public-audit-v2-consent-stage.spec.ts`. Prueba de integración detector → etapa en `public-audit-v2-consent-control-stage.integration.spec.ts`.
- Vocabulario de 14.2 fijado en la prueba de la tabla (sinónimos, variantes con artículo y negativos como «No aceptar cookies»).
- Un nodo con texto de aceptar y un identificador DOM de rechazo produce una sola clase (`accept`), y sin contexto cuenta un solo control sin contexto. Las pruebas de precedencia fallan con la versión anterior, que deduplicaba por vocabulario y no por nodo.

## 18. Dictamen #15 (dictamen n.º 15, 2026-12-22)

Fuente: [`legal-dictamen-15-cierre-reservas-piloto-denominacion-sello.md`](legal-dictamen-15-cierre-reservas-piloto-denominacion-sello.md), apartado A.2.b. Precisa la sección 14.1; no la sustituye.

### 18.1 Control de rechazo sin contexto de consentimiento

- Un control «Rechazar» que no pueda vincularse inequívocamente a la gestión del consentimiento **no se contabiliza** como control de rechazo (criterio de la sección 14.1, sin cambios).
- Un control ambiguo **no obliga por sí solo** a declarar incompleta la etapa si existen otras evidencias suficientes para resolverla.
- Un control inequívocamente ajeno a las cookies se ignora.

| Escenario | Resultado |
|---|---|
| Control de rechazo con contexto acreditado | Rechazo identificado |
| Control de rechazo inequívocamente ajeno a las cookies | Ignorar |
| Control de rechazo con contexto indeterminado | No contabilizar |
| Control ambiguo y ausencia de otras evidencias suficientes | No concluyente |
| Ausencia de controles acreditada mediante comprobaciones suficientes | Evaluar conforme a la regla de ausencia de mecanismo |
| Tecnologías exclusivamente exentas y evaluación suficiente | No aplica |

La incertidumbre sobre un control **no** se transforma en declaración de inexistencia del mecanismo de consentimiento.

### 18.2 Texto publicable para el estado no concluyente

> Durante la auditoría no ha sido posible determinar de forma concluyente la existencia de controles destinados a gestionar el consentimiento del usuario.
>
> Las evidencias disponibles no permiten establecer si los elementos identificados cumplen dicha función. Este resultado no acredita por sí mismo un incumplimiento normativo.

Penalización 0; completitud incompleta. Fundamento: art. 22.2 LSSI; arts. 4.11 y 7 y considerando 32 RGPD.

### 18.3 Criterios de aceptación

- Un «Rechazar» sin contexto no aumenta el número de rechazos identificados.
- Un control ambiguo con otras evidencias suficientes no deja la etapa incompleta.
- Un control ambiguo sin otras evidencias produce el estado no concluyente y el texto de 18.2; nunca «no aplica» ni ausencia de mecanismo.
- Pruebas de cada fila de la tabla de 18.1.

## 19. Dictamen #16 — decidido por el abogado, sustituye a la decisión previa (dictamen n.º 16, 2026-12-22)

Fuente: [`legal-dictamen-16-etapa-consentimiento-evaluacion-global.md`](legal-dictamen-16-etapa-consentimiento-evaluacion-global.md), secciones A, B, C y D5; consulta de origen: [`legal-consulta-12-etapa-consentimiento-evaluacion-global.md`](legal-consulta-12-etapa-consentimiento-evaluacion-global.md). Los literales exactos viven en el dictamen; esta sección fija solo los cambios y el mapa de estados. Cobertura, completitud, provisionalidad, topes, matriz y criterios de aceptación generales: spec de dimensiones de puntuación, sección 16.

**Consolidación (dictamen 17 §2):** el dictamen n.º 16 prevalece en caso de divergencia textual con dictámenes anteriores sobre los mismos supuestos. No se retiran textos ni se recalculan informes por esta causa.

### 19.1 Mapa de etiquetas públicas (sustituye la correspondencia implícita)

| Estado interno | Etiqueta pública |
|---|---|
| `not_applicable` | No aplica |
| `applicable`, evaluación completa | Evaluada |
| `applicable`, evaluación incompleta | No concluyente |
| `indeterminate` | No concluyente |

- No hay correspondencia automática entre `applicable` y «Evaluada»: una comprobación puede ser aplicable sin poder completarse.
- La etiqueta única para `indeterminate` es «No concluyente». Se descarta «Incompleta o no concluyente».
- Sustituye la presentación de la completitud como etiqueta visible «Completa»/«Parcial» (sección 12.2): la completitud pasa a ser propiedad interna (sección 16 de la spec de dimensiones).

### 19.2 Estados `not_applicable` y `applicable`

- **`not_applicable` (A1, `no_unexempt_cookies_two_loads`).** Etiqueta «No aplica». Texto: redacción autónoma de A1 del dictamen, que sustituye el texto de la sección 11.3 en el informe. La 11.3 queda confirmada como base, con las condiciones de A1 (ambas cargas válidas, completas e independientes; resultados concordantes; sin tecnologías de finalidad indeterminada; sin evidencias contradictorias; sin control ambiguo pendiente). Sin penalización, sin tope; no impide la concesión del sello.
- **`applicable`, B1 (`consent_control_located`).** Texto nuevo del dictamen (B1). Penalización 0; sin tope. No acredita por sí mismo una opción de rechazo efectiva. Etiqueta según 19.1.
- **`applicable`, B2 (`unexempt_cookies_normal_flow`).** Texto nuevo del dictamen (B2). Sin penalización autónoma: se aplican las reglas acreditadas correspondientes (regla A y topes de la sección 7), con sus requisitos. Una identificación meramente nominal de la tecnología no basta.
- **`applicable`, B3 (`cookie_policy_not_located`).** Etiqueta «Evaluada» cuando las comprobaciones se hayan completado. Redacción autónoma de B3 para el texto visible del hallazgo candidato «Información sobre cookies no localizada» (sección 11.2). Penalización 0; sin tope propio; no convierte el informe en provisional si la búsqueda se completó.

### 19.3 Estado `indeterminate` (C)

- **Etiqueta:** «No concluyente».
- **Texto común (C).** Sustituye el texto publicable de la sección 18.2. Literal en el dictamen, sección C.
- **Textos específicos C1–C14.** Literales en el dictamen, sección C. Sustituyen las frases propuestas en la consulta y los textos de la tabla de 18.1 que los tuvieran. Correcciones del abogado sobre la propuesta: C1, C4, C8, C12 y C14 («corregido»); C2, C3, C5, C6, C7, C9, C10, C11 y C13 aprobados tal como se propusieron.
- **Efecto común (14 motivos):** penalización 0, bonificación 0, sin tope derivado del motivo, comprobación incompleta, nota provisional si hay base suficiente y sin sello. Que no haya penalización no significa 0/100 ni 100/100 para la etapa.
- **Condiciones del bloque:** (1) pueden conservarse todos los motivos concurrentes y mostrarse el determinante; (2) la selección del motivo principal debe ser reproducible; (3) no se acumulan penalizaciones por varios motivos indeterminados; (4) un hallazgo independiente acreditado se publica y mantiene su penalización o tope; (5) una clasificación solo visual de Luna no resuelve por sí sola la finalidad efectiva de una tecnología.

### 19.4 Criterios de aceptación de esta sección

1. Ningún texto de la etapa se genera dinámicamente: todos son literales versionados del dictamen n.º 16.
2. Un motivo `indeterminate` nunca genera por sí solo un hallazgo jurídico acreditado.
3. Las comprobaciones no aplicables o no concluyentes no reciben puntuación favorable automática.

## 20. Paso de rechazo y observación esencial en «no aplica» (2026-12-23)

Aclara la sección 10.1 («observación esencial», antes P5). Decisión del desarrollador ya cerrada en 10.1; esta sección fija su efecto técnico. No cambia D1 a D11 ni la tabla de casos.

- **Regla.** Si la etapa de consentimiento es `not_applicable`, la observación esencial de consentimiento no exige el paso de rechazo. Un paso de rechazo sin lectura (`control_not_found`, `control_ambiguous`, `capture_failed`, `click_not_applied`, etc.) no deja incompleta la observación esencial ni la etapa de consentimiento. La etapa queda `complete` y la cobertura sin `DS-CONSENT-01` pendiente.
- **Lo que no cambia.** `rejected` sigue `unavailable` sin lectura de rechazo. Una observación previa al consentimiento incompleta (causa de captura del navegador) sigue dejando la etapa incompleta con su causa. Una etapa `applicable` o `indeterminate` sin lectura de rechazo sigue incompleta como hasta ahora.
- **Caso fronterizo (decidido el 2026-12-25, INC56: con la búsqueda concluida la observación queda completa; véase `public-audit-v2-consent-reject-observation.md`).** Texto anterior: Un sitio con cookies no exentas y sin control de rechazo (`applicable`, `unexempt_cookies_normal_flow`) sigue con la observación esencial incompleta, y la regla A se mantiene acreditada. Si el desarrollador quiere otra regla para ese caso, debe decidirse antes de cambiarla.
- **Criterios de aceptación.**
  1. Sitio sin cookies no exentas ni controles, sin `browserAfterReject`: `not_applicable`, observación esencial `complete`, nota calculada.
  2. Mismo sitio con lectura de rechazo aplicada: sin cambios en el resultado.
  3. Sitio con cookie de seguimiento reconocida y sin banner: `applicable`, regla A acreditada, nunca `not_applicable`, observación esencial `incomplete`.
  4. Sitio con banner y rechazo funcional: flujo normal, observación esencial `complete`.
  5. `not_applicable` con causa de captura del navegador: observación esencial `incomplete` con esa causa.
- **Pruebas.** `public-audit-baseline-aggregate-v2.spec.ts` (módulo) y `public-audit-v2-consent-not-applicable-journey.integration.spec.ts` (recorrido: glue de consentimiento → agregado → informe, con los cinco criterios anteriores).

## 21. Completitud de la lectura de almacenamiento (D4) (2026-12-23)

Hallazgo de la comprobación en laboratorio con los flags de producción (desarrolloseguro.org y grumphya.com, cargas de consentimiento con navegador real): en grumphya.com la etapa quedaba `indeterminate / storage_read_incomplete` aunque no había cookies ni claves de almacenamiento no exentas. La causa era que `discardedEntries` contaba las peticiones bloqueadas por la puerta de peticiones (ver `public-audit-v2-browser-observation.md`, 5 y 6), que no son lecturas de cookies ni de almacenamiento. D4 debe depender solo de lo que no se ha podido leer.

- **Definición.** La marca de completitud de D4 (`storageReadComplete`) es verdadera solo si la observación es `observed` y `unreadEntries` = 0. Una observación sin ese recuento (contrato antiguo) cuenta como no completa.
- **Cuentan como no leídas (`unreadEntries`).** Cookie cuyo dominio no se puede normalizar; frame cuyo almacenamiento no se puede leer (sandbox, desmontado); entrada de IndexedDB sin nombre; cualquier otra entrada de cookies o de almacenamiento que se descarte sin representarse.
- **No cuentan.** Duplicados (`(name, domain)` en cookies, `(storageKind, keyName, hostname)` en almacenamiento): la primera entrada conserva la identidad que usan D5 y D10, así que no hay pérdida de información. Peticiones bloqueadas por la puerta y entradas de terceros descartadas por ser host final: no son cookies ni almacenamiento.
- **`discardedEntries` no cambia de significado.** Sigue contando todo lo descartado, incluidas las peticiones bloqueadas, como dice la spec de observación. Solo D4 deja de usarlo.
- **Efecto.** Las peticiones bloqueadas o los duplicados no dejan la etapa en `indeterminate`. Una cookie o entrada ilegible sí, con `storage_read_incomplete`.
- **Criterios de aceptación.**
  1. Solo peticiones bloqueadas por la puerta (sin cookies ni claves ilegibles): `storageReadComplete` verdadero y la etapa puede llegar a `not_applicable`.
  2. Cookie duplicada `(name, domain)` sin otras lecturas incompletas: verdadero.
  3. Cookie con dominio no normalizable: falso, `storage_read_incomplete`.
  4. Frame con almacenamiento no legible: falso.
  5. Observación sin `unreadEntries`: falso.
  6. Recorrido: sitio sin cookies ni controles, con una petición de tercero bloqueada, da `not_applicable` y observación esencial `complete` en el agregado.
- **Cambio sobre 3b-3.** La regla «`discardedEntries` = 0» de la spec de MVP (3b-3, opción B) queda sustituida por esta sección. Motivo: el laboratorio mostró que las peticiones bloqueadas por la puerta (grumphya.com) dejaban la etapa en `storage_read_incomplete` sin ninguna lectura incompleta.
- **Progreso de la fase `consent`.** Una etapa «no aplica» decidida cierra la fase como `completed` aunque el paso de rechazo no tenga lectura (antes salía `partial` por la lectura posterior al rechazo).
- **Hallazgo abierto (laboratorio, 2026-12-23).** grumphya.com tiene una clave `localStorage` propia que el catálogo no reconoce; la etapa queda `indeterminate / unrecognized_undeclared` (D10), no `not_applicable`. Eso es correcto por la regla vigente. Si se quiere que sea «no aplica», hace falta una clasificación acreditada de esa clave; decisión pendiente del desarrollador (no se rellena por inferencia).
- **Pruebas.** Tracker y lectores de estado (contadores), validador (campo opcional), agregador de cargas de consentimiento (`public-audit-v2-consent-stage-loads.spec.ts`) y recorrido del agregado de «no aplica».

## 22. Diagnóstico de la etapa de consentimiento en producción (2026-12-23)

Decisión del desarrollador (2026-12-23): en producción, el registro del worker no mostraba ninguna causa para los casos que no llegaban a decidir (solo `after_reject_control_not_found`). Esta sección fija los eventos de diagnóstico que lo corrigen. Es **diagnóstico puro**: no cambia `consentStage`, motivos, estados de fase, causa de captura ni el informe publicado.

### 22.1 Alcance y límites

- Los eventos salen por el canal `public_audit_v2_diagnostic` (mismo formato JSON de una línea que los demás códigos del bucle).
- Nunca contienen nombres de cookies, valores, textos de control, URLs (ni con query), cuerpos ni cabeceras. Solo códigos cerrados, `jobId`, `reportId` (UUID) y los valores cerrados de estado y motivo de la etapa.
- Un diagnóstico que no cumple su lista cerrada se descarta (el validador del canal no lo escribe).
- No hay eventos por informe ni por petición: un evento por ejecución y por decisión.

### 22.2 Códigos cerrados nuevos

Se añaden a la lista cerrada de diagnósticos del navegador (`public-audit-v2-browser-diagnostic.ts`):

| Código | Cuándo |
| --- | --- |
| `consent_storage_read_incomplete` | Una carga observada sin marca de completitud de almacenamiento (`storageReadComplete` falso con observación `observed`). |
| `consent_policy_failed` | La lectura pasiva de la política lanza; la etapa lo trata como `inaccessible`. |
| `consent_observation_truncated` | La decisión de la etapa es `observation_truncated` (`tree`, `dom`, `budget` o `time` en el detalle). |
| `consent_stage_input_invalid` | Error de contrato de la entrada del glue. |
| `consent_stage_load_failed_without_failure_code` | Error de contrato del adaptador (carga fallida sin código). |
| `consent_stage_load_observed_without_page_load` | Error de contrato del adaptador (observación sin `pageLoad`). |
| `consent_stage_unexpected_error` | Error no previsto de una etapa del glue. |

Los códigos de fallo de navegador de cada carga (`navigation_timeout`, `browser_launch_failed`, etc.) y sus causas de navegación ya son cerrados y se reutilizan.

Chromium (punto 22.5): tres códigos nuevos de fallo de ejecución: `chromium_target_closed` (cierre o caída del navegador o de la página), `chromium_timeout` (espera agotada del navegador) y `chromium_network_error` (error de red devuelto por el navegador). Se añaden a la lista de fallos de ejecución del contrato.

### 22.3 Eventos del bucle

Todos llevan `jobId` cuando el trabajo ya está reclamado.

- **`public_consent_stage_incomplete`** (`browserCodes`): hay al menos un código de consentimiento o de fallo de carga. Lista cerrada no vacía. Se emite aunque la decisión sea `indeterminate` o `not_applicable`, porque el diagnóstico es de carga, no de veredicto. Sustituye a la pérdida silenciosa de `consentLoads.diagnostics` y de los `failed` sin código.
- **`public_consent_stage_decided`**: se emite una vez por ejecución que ejecutó la etapa, con `consentStatus` (`not_applicable`, `applicable` o `indeterminate`), `consentMotive` (motivo cerrado de la spec, sección 5) y `consentDetail` (truncado o código de fallo) cuando lo hay. Es la razón de `indeterminate` en lugar de `not_applicable`.
- **`public_report_published`**: se emite cuando la publicación del informe confirma el `reportId` esperado. Enlaza `jobId` con `reportId` y registra `consentStatus` y `consentMotive` del informe publicado (`none` si la etapa no se ejecutó, con la bandera apagada).

Sin etapa de consentimiento (bandera apagada), solo cambian `public_report_published` (con `consentStatus: "none"`) y la ausencia de los demás eventos.

### 22.4 Propagación

- El procesador devuelve, junto a `browserDiagnostic`, un diagnóstico de consentimiento: `codes` (lista cerrada, puede estar vacía) y `decision` (`status`, `motive`, `detail`) cuando la etapa decidió o el glue la publicó.
- Las cargas `!ok` conservan sus diagnósticos (`diagnoseBrowserObservationError`) en lugar de descartarlos.
- La decisión deja de descartar `publication.diagnostic`: su código se traslada a `codes` con el mapeo de la tabla 22.2.
- El procesador no decide nada nuevo: solo transporta lo que ya calcula.

### 22.5 Errores de Chromium

El ejecutor de observación traduce los errores no previstos de Chromium a los códigos de la tabla 22.2 (`chromium_target_closed`, `chromium_timeout`, `chromium_network_error`), en lugar de `runtime_failed`. Un error que no se reconoce como uno de esos tres sigue como `runtime_failed`. No se copia el mensaje del error.

### 22.6 Criterios de aceptación

1. Una carga observada con `discardedEntries` > 0 por cookies no leídas (`unreadEntries` > 0) emite `consent_storage_read_incomplete`; sin lecturas no leídas, no lo emite.
2. Una carga `failed` con causa de navegación emite su código de fallo y la causa; el veredicto no cambia.
3. Una política que lanza emite `consent_policy_failed` y la etapa queda `indeterminate` como antes.
4. Un error de carga `!ok` (excepción de observación) conserva su código cerrado en el diagnóstico.
5. Cada ejecución con etapa emite `public_consent_stage_decided` con `consentStatus`, `consentMotive` y el `consentDetail` cuando lo hay.
6. `public_report_published` aparece una sola vez por informe publicado, con el mismo `reportId` y el mismo `consentStatus` del informe.
7. Un error de Chromium de cierre, timeout o red llega al bucle como su código cerrado; un error no previsto sigue como `runtime_failed`.
8. Ningún evento contiene URL, cookie, valor ni texto libre: el canal descarta cualquier campo o valor fuera de su lista.
9. Con las banderas apagadas, el informe publicado y el golden son idénticos.

### 22.7 Pruebas

- Módulo: diagnóstico de consentimiento (propagación y códigos) y validador del canal (`public-audit-v2-diagnostic-telemetry.spec.ts`).
- Integración: el recorrido glue → procesador → bucle emite los eventos de los criterios 1 a 6 con evidencia de cada etapa.
- Ejecutor: mapeo de errores de Chromium (criterio 7).

## INC56 · Cookies técnicas documentadas (D10, 2026-12-25)

Decisión del desarrollador (2026-12-25). Una cookie de la lista de `public-audit-v2-technical-cookie-catalog.ts`, con nombre
exacto y dominio del propio sitio, no cuenta como sin catalogar en D10, salvo que la política del sitio la declare como
seguimiento. No suma ni resta, no se publica como clasificada y no afecta a claves de almacenamiento.

- `ASP.NET_SessionId`: nombre por defecto de la cookie de sesión, [documentación de Microsoft](https://learn.microsoft.com/en-us/dotnet/api/system.web.configuration.sessionstatesection.cookiename).
- `__RequestVerificationToken`: cookie anti-XSRF de ASP.NET MVC y Web Pages, [documentación de Microsoft](https://learn.microsoft.com/en-us/aspnet/mvc/overview/security/xsrfcsrf-prevention-in-aspnet-mvc-and-web-pages).
- `ServerID` **no** se cataloga: el nombre por sí solo no acredita proveedor ni finalidad.
- Criterios de aceptación: las dos cookies del propio sitio no cuentan; `ServerID`, un dominio ajeno, una clave de
  almacenamiento y una declaración de seguimiento siguen contando.
