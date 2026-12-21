# Etapa de consentimiento «no aplica» cuando no se instalan cookies no exentas (V2)

Estado: **especificación (no implementada)**. Fecha: 2026-12-21. Decisiones cerradas del desarrollador (2026-12-21) recogidas en la sección 3 y en las secciones 4 a 10 (decisiones de la segunda ronda, «Decisiones cerradas» en la sección 10). El texto publicable de la sección 6 y el encuadre del hallazgo de la sección 5 son **PROPUESTAS pendientes de revisión del abogado**: no están aprobados.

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
- **D2. Dos cargas independientes y concordantes (E5).** Se realizan dos cargas independientes. Ambas cumplen D1 a D11 y producen el mismo resultado en D5 y D10. Si una carga tiene cookies no exentas y la otra no, no hay concordancia: la etapa queda incompleta.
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
- **D11. Política de cookies.** La política se busca con las reglas R5 y R6 de la spec de política: enlazada desde el aviso o el pie, o hallable en la página, con dominio del sitio o del CMP oficial. Si se localiza y se lee, no afecta. Si se localiza pero no se lee por un motivo cerrado, bloquea (caso J). Si no se localiza, no bloquea (caso H, sección 4; decidido por el abogado, dictamen #11, sección 1, y dictamen #12, 4.b). Sí cambia la declaración con la que se clasifican las cookies desconocidas (D10): sin política, toda cookie desconocida queda sin declarar.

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
| H. Política de cookies no localizada | Sin política localizada, con solo cookies exentas reconocidas (sin cookies no exentas ni desconocidas). | **«No aplica»** (dictamen #11, sección 1, tabla de severidad: «únicamente cookies exentas» sin penalización). Si hay tecnología desconocida, cae en I; si hay no exentas, en D. |
| I. Cookie desconocida por el catálogo, de cualquier parte | D10 falla: no declarada, declarada técnica o declarada de seguimiento. | `indeterminate`. Motivos `unrecognized_declared_tracking` (indicio), `unrecognized_undeclared` o `unrecognized_declared_technical`. |
| J. Política localizada pero no leída | D11 localiza la política, pero la lectura falla por motivo cerrado (no interpretable, inaccesible, demasiado grande). | `indeterminate` (dictamen #12, 2.c), pendiente de U1. |

Regla de precedencia: si se cumple cualquiera de los casos A, B, D, E, F, I o J, el «no aplica» no se produce. Caso D frente a I: gana D (`applicable`), aceptado en la revisión de NA1 (2026-12-21). El caso H no bloquea.

## 5. Estados de la etapa de consentimiento

**Propuesta de modelo.** El paso bruto de rechazo (`afterReject`) conserva sus estados actuales, porque describen hechos observados y no se cambian. La etapa de consentimiento es una agregación que se calcula a partir de la observación previa al consentimiento, de la política de cookies y del paso bruto.

| Estado de la etapa | Cuándo | Efecto en el informe | Puntuación |
|---|---|---|---|
| `evaluated` | Flujo normal: casos A, B, D. | Se muestra el resultado del paso de rechazo y las reglas que correspondan. | Según su regla. |
| `not_applicable` | D1 a D11 se cumplen (incluido el caso H). Motivo cerrado: `no_unexempt_cookies_two_loads`. | Texto de la sección 6 (pendiente del abogado). | Sin penalización. Suma y resta cero. |
| `incomplete` | Casos E, F, I o J, con su motivo actual (incluye las cookies desconocidas). | «No evaluado» con el motivo actual. | Sin penalización por esta etapa. |

Reglas del modelo:

1. `not_applicable` es un estado de la etapa, no un código del paso bruto. Un `afterReject.status` nunca toma ese valor.
2. Los motivos son cerrados. Un motivo fuera de la lista se rechaza con error de validación, sin valor por defecto.
3. Un `not_applicable` no se publica como `applied`, ni como `control_not_found`, ni como ausencia de aviso.
4. Se retira el estado de hallazgo `finding_cookie_policy_not_located` y su motivo `cookie_policy_not_located`. Lo sustituye el caso H como «no aplica» (decidido por el abogado, dictamen #11 y #12; sustituye a la decisión previa del desarrollador de 2026-12-21). El pendiente P-A sobre el encuadre del hallazgo queda sin objeto.
5. El estado se valida en el contrato del informe.

**Conflicto registrado.** La spec de política ([`public-audit-v2-cookie-policy-evidence.md`](public-audit-v2-cookie-policy-evidence.md)), en su decisión 5 y su criterio 11, dice que si la política no se encuentra, «nada cambia». Esta regla sigue siendo válida para la política general. Para la etapa de consentimiento, la decisión del abogado (dictamen #11, sección 1, y dictamen #12, 4.b) prevalece: una política no localizada con solo cookies exentas da «no aplica». La spec de política debe actualizarse en NA8 (decidido por el abogado, sustituye a la decisión previa).

## 6. Texto publicable (PROPUESTA, pendiente de revisión del abogado)

**Estado:** propuesta del agente, no aprobada. El abogado debe revisarla antes de publicarla (pendiente P-A). No se publica hasta entonces.

- **Título:** Consentimiento no aplicable: no se instalan cookies que requieran consentimiento
- **Descripción:** En dos cargas independientes de la página analizada, realizadas en navegadores sin cookies ni preferencias de consentimiento previamente almacenadas, no se ha observado la instalación de cookies ni de claves de almacenamiento que requieran consentimiento según el catálogo de DesarrolloSeguro. Se ha localizado la política de cookies del sitio y no se han localizado controles de consentimiento. Por ello, esta etapa no se evalúa y no modifica la puntuación.
- **Descargo específico:** El resultado se refiere solo a la sesión analizada, a la ubicación de observación declarada y a las cookies y claves reconocidas por el catálogo de DesarrolloSeguro. No indica si la página muestra o no avisos informativos. No garantiza que no existan cookies o rastreadores no reconocidos por el catálogo, ni implica que el sitio cumpla la normativa en otras páginas, dispositivos, ubicaciones o condiciones de navegación.

Restricciones de redacción, por norma 19 y la spec de ausencia de aviso:

- El texto no dice «sin aviso», «sin banner», «no hay consentimiento» ni «cumple».
- El texto no usa las palabras «infracción», «incumplimiento», «riesgo» ni «sanción».
- El texto no incluye cuantías, importes ni referencias a preceptos.

No hay hallazgo de política no localizada en esta etapa (sección 5, regla 4).

## 7. Efecto en la puntuación

Sujeto a la spec de dimensiones ([`public-audit-v2-scoring-dimensions.md`](public-audit-v2-scoring-dimensions.md)):

- **`not_applicable`: sin penalización.** No genera grupos de hechos, no suma ni resta penalizaciones y no aplica topes. Las dimensiones de privacidad y cumplimiento legal se calculan con sus grupos habituales. Si no hay grupos, valen 100, como ya define la spec.
- **Nota con las mismas dimensiones y pesos (decisión P5).** `not_applicable` cuenta como observación esencial completa. La nota se calcula con las mismas dimensiones y pesos que en un sitio sin esta etapa. No se excluye ninguna dimensión ni se renormalizan pesos por esta etapa. La spec de dimensiones no define renormalización por esta etapa.
- **`incomplete`: sin penalización por esta etapa.** Si la observación esencial no está completa por otra causa, la nota sigue en `null` según la regla vigente.
- **Caso H (política no localizada) con «no aplica»:** sin penalización, como cualquier `not_applicable`. No hay estado de hallazgo (sección 5, regla 4).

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
  - **Lo que NA1 no hace:** no detecta controles (eso lo hace el localizador de NA2, que hoy solo localiza rechazo); no calcula el dominio registrable (el llamador clasifica cada clave por su declaración en la política, U2 y U3 resueltos por el dictamen #12, y la distinción propia o tercero no cambia el resultado).
- **NA2. Cableado de las dos cargas.** Observación previa al consentimiento en dos cargas en paralelo, cada una con navegador nuevo (D1, D2, P9), escritorio 1350×940, idioma es-ES y salida UE (criterio 23). Incluye la marca de completitud (D4). Depende de NA1 y de la tarea T2b de la spec de ausencia de aviso, que aún no está implementada. Pruebas con Chromium real. Medir el tiempo de las dos cargas en paralelo dentro del presupuesto de observación.
- **NA3. Contrato y validador del informe.** Estados `not_applicable` e `incomplete` con sus motivos cerrados, validador y criterios 16 y 17. Depende de NA1.
- **NA4. Texto y presentación.** Texto de la sección 6 y presentación en el informe. Bloqueada por la revisión del abogado (pendiente P-A). Actualiza tests y fixtures (norma 31). Criterios 18 y 19.
- **NA5. Puntuación.** Verifica que `not_applicable` no genera grupos, topes ni penalización, y que la nota no queda en `null` por esta etapa (criterios 1 y 2). Depende de NA3.
- **NA6. Recorrido integrado y documentación.** Recorrido completo (criterio 21) y documentación para humanos en `doc/`. Limpieza de `wanna-bes.md` si procede (norma 7). Depende de NA2, NA4 y NA5.
- **NA7. Retirada.** Antes era el hallazgo por política no localizada. Según el dictamen #11 y #12 (4.b y 2.a) el caso H es «no aplica» sin penalización, así que no hay tarea de hallazgo. Queda cerrada sin implementar.
- **NA8. Integración con la spec de política y unificación de categorías.** Actualiza la decisión 5 y el criterio 11 de la spec de política para la etapa de consentimiento sin cookies no exentas (ver sección 5, conflicto registrado), y la lista de E4 de la spec de ausencia de aviso con la de D5. Depende de NA1 y de CP3 de la spec de política.

Orden sugerido (propuesta, no implementado): NA1 y NA3 son puros y se pueden preparar antes de NA2. NA8 puede hacerse junto a NA1, porque solo cambia textos de specs. NA4 espera al abogado (P-A). NA5 espera a NA3.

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

**P-A. Revisión del abogado (abogado, bloquea NA4).**
- Si el texto de la sección 6 es aceptable como encuadre publicable.
- Si «no aplica» es publicable sin mecanismo de consentimiento visible en el sitio. El dictamen #11 (sección 2) lo acepta con delimitación; la redacción definitiva sigue pendiente de revisión.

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
- **Caso H sin estado propio.** Política no localizada: «no aplica» si las demás condiciones se cumplen (dictamen #11 y #12, 4.b). No produce ningún estado de hallazgo.
