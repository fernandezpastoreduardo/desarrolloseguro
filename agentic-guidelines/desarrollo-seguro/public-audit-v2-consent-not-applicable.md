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
- Definir el nuevo estado de la etapa y el hallazgo por política no localizable (sección 5).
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
- **D10. Cookies y claves de terceros no reconocidas.** Una cookie o clave de tercero que el catálogo no reconoce se evalúa así:
  - **No declarada** en la política de cookies del sitio → la etapa es `incomplete` (no «no aplica», no hallazgo).
  - **Declarada en una categoría de seguimiento** (las de D5) en la política → impide «no aplica». Sigue el flujo de cookies no exentas de la spec de política (caso D de la sección 4).
  - **Declarada como técnica o funcional** en la política → no exime. Se trata igual que una no declarada: `incomplete`.
  - Un tercero es, a efectos de esta regla, un host cuyo dominio registrable difiere del sitio analizado (propuesta, ver U3).
- **D11. Política de cookies localizable (sustituido por el abogado, dictamen #11: ver sección 11.1).** Ya no es condición de «no aplica». Con solo cookies exentas, la etapa es «no aplica» con independencia de que la política se localice. Si la política no se localiza y hay cookies no exentas o finalidades desconocidas, el resultado es el hallazgo de la sección 11.1, no «no aplica». La localización de la política se regula en la spec de política ([`public-audit-v2-cookie-policy-evidence.md`](public-audit-v2-cookie-policy-evidence.md)).

**Regla de suficiencia.** Si D1 a D11 se cumplen, la etapa es «no aplica». No hace falta Luna ni la acreditación de E8, porque «no aplica» no es una infracción ni una ausencia.

**Regla de no inferencia.** «No aplica» no se deduce del nombre de una cookie, de su dominio ni de la ausencia de aviso. Solo lo acredita la lectura determinista de D4, D5 y D10, en dos cargas concordantes, con la política localizada (D11).

## 4. Casos fronterizos

| Caso | Condición | Resultado |
|---|---|---|
| A. Control de consentimiento localizado | D8 falla (hay al menos un control de consentimiento). | Flujo normal de la etapa (`applied`, `control_ambiguous`, `click_not_applied`, etc.). Con independencia de cookies y de CMP (decisión P4). |
| B. CMP reconocido con controles de consentimiento | Caso A con CMP reconocido por el catálogo. | Flujo normal de la etapa, aunque no haya cookies no exentas (decisión P3). |
| C. CMP reconocido sin controles | D8 se cumple y hay CMP reconocido. | «No aplica» si se cumplen D1 a D11. El CMP no cambia el resultado: «no aplica» solo exige ausencia de controles (derivado de P4; confirmar en U5). |
| D. Cookie o clave no exenta reconocida, o de tercero no reconocido declarado de seguimiento | D5 o D10 (segunda viñeta) fallan en al menos una carga. | Flujo actual de cookies no exentas (E4, regla A, hallazgo de ausencia cuando corresponda). Nunca «no aplica». |
| E. Cargas no concordantes | D2 falla. | `incomplete`. Sin «no aplica» ni penalización por esta etapa. |
| F. Observación no completa | D3, D4 o D9 fallan. | `incomplete` con su motivo actual. Un estado incompleto nunca se convierte en «no aplica». |
| G. Ubicación distinta | Aviso visible solo fuera de la UE. | Sigue la regla E6: se declara la ubicación y la medición se mantiene. |
| H. Política de cookies no localizable | La política no se localiza. Resultado según sección 11.1 (decidido por el abogado, dictamen #11, sustituye a la decisión previa de D11): con solo cookies exentas, «no aplica»; con cookies no exentas o finalidad desconocida y sin información suficiente, hallazgo «Información sobre cookies no localizada» con severidad moderada, como candidato. |
| I. Tercero no reconocido no declarado | D10 (primera viñeta o segunda viñeta de técnica) falla. | `incomplete`. |
| J. Política localizada pero no leída | D11 localiza la política, pero la lectura falla por motivo cerrado (no interpretable, inaccesible, demasiado grande). | Provisional `incomplete`, pendiente de U1. |

Regla de precedencia: si se cumple cualquiera de los casos A, B, D, E, F, I o J, el «no aplica» no se produce. El caso H solo aplica si las demás condiciones de D1 a D10 se cumplen.

## 5. Estados de la etapa de consentimiento

**Propuesta de modelo.** El paso bruto de rechazo (`afterReject`) conserva sus estados actuales, porque describen hechos observados y no se cambian. La etapa de consentimiento es una agregación que se calcula a partir de la observación previa al consentimiento, de la política de cookies y del paso bruto.

| Estado de la etapa | Cuándo | Efecto en el informe | Puntuación |
|---|---|---|---|
| `evaluated` | Flujo normal: casos A, B, D. | Se muestra el resultado del paso de rechazo y las reglas que correspondan. | Según su regla. |
| `not_applicable` | D1 a D11 se cumplen. Motivo cerrado: `no_unexempt_cookies_two_loads`. | Texto de la sección 6 (pendiente del abogado). | Sin penalización. Suma y resta cero. |
| `finding_cookie_policy_not_located` | Caso H. Motivo cerrado: `cookie_policy_not_located`. | Hallazgo «Información sobre cookies no localizada» (sección 11.1, dictamen #11). Nombre, encuadre, precepto, severidad y cuantía fijados por el abogado; el valor numérico de penalización del candidato moderado sigue pendiente (sección 11.5). | Sin tope por mera ausencia. Penalización pendiente (ver sección 7). |
| `incomplete` | Casos E, F, I o J, con su motivo actual. | «No evaluado» con el motivo actual. | Sin penalización por esta etapa. |

Reglas del modelo:

1. `not_applicable` y `finding_cookie_policy_not_located` son estados de la etapa, no códigos del paso bruto. Un `afterReject.status` nunca toma esos valores.
2. Los motivos son cerrados. Un motivo fuera de la lista se rechaza con error de validación, sin valor por defecto.
3. Un `not_applicable` no se publica como `applied`, ni como `control_not_found`, ni como ausencia de aviso.
4. El hallazgo `finding_cookie_policy_not_located` no se publica con texto definitivo hasta que el abogado apruebe nombre, encuadre, precepto, gravedad y cuantía. Hasta entonces no se publica como hallazgo. Esta especificación no inventa sanción ni precepto para él.
5. El estado se valida en el contrato del informe.

**Hallazgo por política no localizable (pendiente de abogado).** Decisión del desarrollador (2026-12-21): si el resto de condiciones de «no aplica» se cumplen y no se localiza la política de cookies (D11), el resultado es un hallazgo, no un «no aplica». Esta spec no fija su encuadre legal, su precepto, su gravedad ni su cuantía, porque no hay dictamen. Queda como pendiente P-A.

**Conflicto registrado.** La spec de política ([`public-audit-v2-cookie-policy-evidence.md`](public-audit-v2-cookie-policy-evidence.md)), en su decisión 5 y su criterio 11, dice que si la política no se encuentra, «nada cambia» y el informe muestra «política de cookies no leída» sin sanción asociada. Esta decisión cambia ese efecto solo para la etapa de consentimiento sin cookies no exentas (caso H). La decisión nueva prevalece para esa etapa, y la spec de política debe actualizarse en NA8. El conflicto no se resuelve en esta spec como cambio de la política general.

## 6. Texto publicable (SUSTITUIDO por el texto aprobado del dictamen #11, sección 11.3)

**Estado:** la propuesta original de esta sección queda sustituida por el texto literal de la sección 11.3, que es el único publicable. Se conserva abajo solo como historial de la propuesta del agente, no publicar.

- **Título (historial, no publicar):** Consentimiento no aplicable: no se instalan cookies que requieran consentimiento
- **Descripción:** En dos cargas independientes de la página analizada, realizadas en navegadores sin cookies ni preferencias de consentimiento previamente almacenadas, no se ha observado la instalación de cookies ni de claves de almacenamiento que requieran consentimiento según el catálogo de DesarrolloSeguro. Se ha localizado la política de cookies del sitio y no se han localizado controles de consentimiento. Por ello, esta etapa no se evalúa y no modifica la puntuación.
- **Descargo específico:** El resultado se refiere solo a la sesión analizada, a la ubicación de observación declarada y a las cookies y claves reconocidas por el catálogo de DesarrolloSeguro. No indica si la página muestra o no avisos informativos. No garantiza que no existan cookies o rastreadores no reconocidos por el catálogo, ni implica que el sitio cumpla la normativa en otras páginas, dispositivos, ubicaciones o condiciones de navegación.

Restricciones de redacción, por norma 19 y la spec de ausencia de aviso:

- El texto no dice «sin aviso», «sin banner», «no hay consentimiento» ni «cumple».
- El texto no usa las palabras «infracción», «incumplimiento», «riesgo» ni «sanción».
- El texto no incluye cuantías, importes ni referencias a preceptos.

No se redacta texto para el hallazgo de la sección 5. Queda para el abogado (P-A).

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
11. Una cookie de tercero no reconocida y no declarada en la política (o declarada como técnica) deja la etapa en `incomplete` (caso I). Una prueba para cada variante.
12. Una cookie de tercero no reconocida y declarada de seguimiento en la política impide `not_applicable` y sigue el flujo de cookies no exentas (caso D).
13. Una cookie que el catálogo reconoce como técnica, declarada de seguimiento por la política, no impide `not_applicable` (decisión 6 de la spec de política).
14. Política de cookies no localizable con el resto de condiciones cumplidas da `finding_cookie_policy_not_located` y no `not_applicable` (caso H). El estado no publica texto definitivo hasta P-A.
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
- **NA2. Cableado de las dos cargas.** Observación previa al consentimiento en dos cargas en paralelo, cada una con navegador nuevo (D1, D2, P9), escritorio 1350×940, idioma es-ES y salida UE (criterio 23). Incluye la marca de completitud (D4). Depende de NA1 y de la tarea T2b de la spec de ausencia de aviso, que aún no está implementada. Pruebas con Chromium real. Medir el tiempo de las dos cargas en paralelo dentro del presupuesto de observación.
- **NA3. Contrato y validador del informe.** Estados `not_applicable` y `finding_cookie_policy_not_located` con sus motivos cerrados, validador y criterios 16 y 17. Depende de NA1.
- **NA4. Texto y presentación.** Texto de la sección 6 y presentación en el informe. Bloqueada por la revisión del abogado (pendiente P-A). Actualiza tests y fixtures (norma 31). Criterios 18 y 19.
- **NA5. Puntuación.** Verifica que `not_applicable` no genera grupos, topes ni penalización, y que la nota no queda en `null` por esta etapa (criterios 1 y 2). Depende de NA3. La parte del hallazgo queda bloqueada por P-A.
- **NA6. Recorrido integrado y documentación.** Recorrido completo (criterio 21) y documentación para humanos en `doc/`. Limpieza de `wanna-bes.md` si procede (norma 7). Depende de NA2, NA4 y NA5.
- **NA7. Hallazgo por política no localizable.** Encuadre, precepto, gravedad, cuantía y penalización del caso H, con su texto. Bloqueada por el dictamen del abogado (P-A). No se implementa antes.
- **NA8. Integración con la spec de política y unificación de categorías.** Actualiza la decisión 5 y el criterio 11 de la spec de política para la etapa de consentimiento sin cookies no exentas (ver sección 5, conflicto registrado), y la lista de E4 de la spec de ausencia de aviso con la de D5. Depende de NA1 y de CP3 de la spec de política.

Orden sugerido (propuesta, no implementado): NA1 y NA3 son puros y se pueden preparar antes de NA2. NA8 puede hacerse junto a NA1, porque solo cambia textos de specs. NA4 y NA7 esperan al abogado. NA5 espera a NA3.

## 10. Decisiones cerradas y puntos pendientes

### 10.1 Decisiones cerradas del desarrollador (2026-12-21, segunda ronda)

Estas decisiones resuelven los puntos abiertos de la versión anterior de esta spec.

- **Política y cookies de terceros (antes P1 y P6).** «No aplica» exige política de cookies localizable (D11). Si no se localiza, hay hallazgo (caso H), no «no aplica». Una cookie de tercero no reconocida y no declarada en la política deja la etapa incompleta (D10). Una cookie declarada de seguimiento por la política, aunque el catálogo no la reconozca, impide «no aplica» (D10). La declaración «técnica» no exime (D10).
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
- **U2. Cookies propias no reconocidas (desarrollador).** Las decisiones solo hablan de terceros. Una cookie de primera parte no reconocida por el catálogo no bloquea «no aplica» por D5, pero no está decidido. Debe confirmarse en NA1, porque afecta a sitios con sesiones o rastreadores propios.
- **U3. Definición de tercero (desarrollador).** Propuesta: dominio registrable distinto del sitio analizado. Debe confirmarse.
- **U4. Controles que solo cierran el aviso (desarrollador).** Un botón «Entendido», «Cerrar» o «OK» en un aviso informativo ¿es un control de consentimiento para D8? Si cuenta, el escenario de referencia (grumphya.com) no sale como «no aplica». Esta pregunta afecta directamente al escenario de referencia y debe resolverse antes de NA1.
- **U5. Confirmación del caso C (desarrollador).** El caso C se deriva de la decisión P4 (solo sin ningún control). Debe confirmarse que un CMP reconocido sin controles y sin cookies no exentas da «no aplica».
- **U6. Resultado de D10, segunda viñeta (desarrollador; afectado por el dictamen #11, sección 11.4).** La especificación dice que la cookie de tercero declarada de seguimiento impide «no aplica» y sigue el flujo de cookies no exentas (caso D). El dictamen #11 no admite clasificar una cookie solo por la política, así que esta viñeta queda en suspenso hasta que el desarrollador decida el criterio de sustitución.
- **U7. Conflicto con la decisión 5 de la spec de política (desarrollador y abogado).** Ver sección 5. Debe confirmarse el alcance del cambio para la etapa de consentimiento antes de NA8.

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
