# Etapa de consentimiento «no aplica» cuando no se instalan cookies no exentas (V2)

Estado: **especificación (no implementada)**. Fecha: 2026-12-21. Decisión cerrada del desarrollador (2026-12-21): la etapa de consentimiento se informa como «no aplica» en las condiciones de la sección 3, sin penalización. El texto publicable de la sección 6 es una **PROPUESTA pendiente de revisión del abogado**: no está aprobado.

Fuentes: [`public-audit-v2-no-notice-cookies.md`](public-audit-v2-no-notice-cookies.md) (E1 a E8, T1 a T8, R10 a R12), [`public-audit-v2-consent-reject-observation.md`](public-audit-v2-consent-reject-observation.md) (paso de rechazo y estados `afterReject`), [`public-audit-v2-cookie-policy-evidence.md`](public-audit-v2-cookie-policy-evidence.md) (política como evidencia), [`public-audit-v2-scoring-dimensions.md`](public-audit-v2-scoring-dimensions.md) (dimensiones y nota), [`public-audit-v2-browser-before-choice-facts.md`](public-audit-v2-browser-before-choice-facts.md) (observación previa al consentimiento) y [`agentic-guidelines/legal-evidence-and-sanctions.md`](../legal-evidence-and-sanctions.md). Norma 19 y norma 6 de `AGENTS.md`.

## 1. Problema y objetivo

Caso de uso de referencia (ejemplo documental): grumphya.com, un sitio con solo cookies técnicas y con un aviso informativo que enlaza la política de cookies. Un sitio así que solo instala cookies exentas de consentimiento sale hoy con la nota **«Nota no disponible»**. La causa es la etapa de interacción de consentimiento: el paso de rechazo no encuentra ningún control (`after_reject_control_not_found`), porque no lo hay. La etapa queda incompleta aunque el sitio no tenga nada que rechazar.

Eso confunde dos situaciones distintas:

- **No hay nada que rechazar**: no se instala ninguna cookie que requiera consentimiento. La etapa no tiene objeto.
- **Hay algo que rechazar pero no se localiza el control**: la etapa sí tiene objeto y debe quedar incompleta.

**Objetivo.** Informar la etapa de consentimiento como «no aplica» cuando se acredita con dos cargas independientes que no se instala ninguna cookie ni clave de almacenamiento no exenta reconocida por el catálogo, sin que ello penalice la nota ni se presente como una ausencia de aviso.

## 2. Límites

**Dentro de alcance:**

- Definir cuándo la etapa de consentimiento sale como «no aplica» (sección 3).
- Definir qué ocurre en los casos fronterizos (sección 4).
- Definir el nuevo estado de la etapa (sección 5).
- Definir el texto publicable como propuesta para el abogado (sección 6).
- Definir su efecto en la puntuación (sección 7).
- Fijar criterios de aceptación y el troceo en tareas pequeñas (secciones 8 y 9).

**Fuera de alcance:**

- Detectar avisos, banners o CMP. Eso lo hace el detector de la spec de ausencia de aviso (T1). «No aplica» no depende de él.
- Acreditar la ausencia de aviso (E1 a E8, Luna `absent`). «No aplica» no es ausencia acreditada ni la sustituye.
- Cambiar la regla A, el hallazgo de ausencia (`no_notice_unexempt_cookies_before_choice`) o los topes de la sección 5 de su spec.
- Cambiar el catálogo de rastreadores o el clasificador T3.
- Usar la política de cookies del sitio como fuente para «no aplica» (ver pendiente P1).
- Cualquier cambio en `/app/`, en la auditoría privada, en la V1 o en otros servicios.
- Recalcular informes ya publicados.

## 3. Definición de «no aplica»

La etapa de consentimiento sale como **no aplica** solo si se cumplen **todas** las condiciones D1 a D9. Son acumulativas. Si una falla, la etapa sigue el flujo actual (sección 4).

- **D1. Perfil limpio en cada carga.** Cada una de las dos cargas parte de un navegador sin historial, cookies ni preferencias de consentimiento almacenadas (E1). Ninguna carga reutiliza el estado de la anterior. Observación pasiva: sin clics ni interacciones interpretables como aceptación ni rechazo.
- **D2. Dos cargas independientes y concordantes (E5).** Se realizan dos cargas independientes. Ambas cumplen D1 a D9 y producen el mismo resultado en D5. Si una carga tiene cookies no exentas y la otra no, no hay concordancia: la etapa queda incompleta.
- **D3. Carga completa.** Cada carga llega al evento `load` y observa la ventana de 5 segundos (E2). No hay truncado en ninguna de las capturas de la carga: ni `tree`, ni `dom`, ni `budget`, ni `time` (límites de T2a). No hay `observation_read_failed` ni errores de carga que invaliden la observación.
- **D4. Lectura completa de almacenamiento antes de elegir.** La lectura de cookies y claves de almacenamiento se hace en la fase `before_consent`, checkpoint `initial`, y es **completa**. Requisito explícito: la lectura debe llevar una marca de completitud. Una lista vacía no basta, porque las listas vacías significan «no observado» (sección 3.1 de la spec de ausencia de aviso). Si el modelo actual no tiene esa marca, su incorporación es trabajo de NA1 y NA2.
- **D5. Ninguna cookie ni clave no exenta reconocida.** En la lectura de D4 no hay ninguna cookie ni clave de almacenamiento que el clasificador T3 reconozca en una de estas categorías: analítica, publicidad, mapa de calor o redes sociales. El catálogo prevalece: una cookie que el catálogo no reconoce no cuenta. Las exclusiones de la regla A (`google-tag-manager`, `matomo-cloud` y los nombres de finalidad no determinada de Hotjar) se aplican igual.
- **D6. Sin aviso de la forma que sea.** La presencia o ausencia de aviso es indistinta. El resultado de T1 no altera el «no aplica». La excepción es D8.
- **D7. Ubicación declarada.** El informe declara la ubicación de observación (UE, E6). El «no aplica» vale para esa ubicación.
- **D8. Sin controles de rechazo.** En ambas cargas, el localizador de rechazo no encuentra ningún control de rechazo (`reject_controls` vacío para los roles `button` y `link`). Si lo encuentra, la etapa se evalúa con el flujo normal (sección 4, caso A).
- **D9. Sin observación no concluyente.** No se ha producido ningún motivo de la tabla «Observación no concluyente» de la spec de ausencia de aviso (sección 2) en ninguna de las dos cargas.

**Regla de suficiencia.** Si D1 a D9 se cumplen, la etapa es «no aplica». No hace falta Luna ni la acreditación de E8, porque «no aplica» no es una infracción ni una ausencia.

**Regla de no inferencia.** «No aplica» no se deduce del nombre de una cookie, de su dominio ni de la ausencia de aviso. Solo lo acredita la lectura determinista de D4 y D5 en dos cargas concordantes.

## 4. Casos fronterizos

| Caso | Condición | Resultado |
|---|---|---|
| A. Control de rechazo localizado | D8 no se cumple (hay al menos un control). | Flujo normal de la etapa (`applied`, `control_ambiguous`, `click_not_applied`, etc.). No es «no aplica», aunque no haya cookies no exentas (propuesta, ver P2). |
| B. CMP reconocido con controles de rechazo | Caso A con CMP reconocido por el catálogo. | Flujo normal de la etapa. Decisión del desarrollador (2026-12-21). |
| C. CMP reconocido sin control de rechazo | D8 se cumple y hay CMP reconocido. | **Pendiente**, ver P3. No se decide aquí. |
| D. Cookie o clave no exenta en una carga | D5 falla en al menos una carga. | Flujo actual de cookies no exentas (E4, regla A, hallazgo de ausencia cuando corresponda). Nunca «no aplica». |
| E. Cargas no concordantes | D2 falla. | Incompleto. Sin «no aplica» ni penalización por esta etapa. |
| F. Observación no completa | D3, D4 o D9 fallan. | Incompleto con su motivo actual. Un estado incompleto nunca se convierte en «no aplica». |
| G. Ubicación distinta | Aviso visible solo fuera de la UE. | Sigue la regla E6: se declara la ubicación y la medición se mantiene. |

Regla de precedencia: si se cumple cualquier condición de los casos A, B, D, E o F, el «no aplica» no se produce, aunque D1 a D9 se cumplan en parte.

## 5. Nuevo estado en el modelo de la etapa

**Propuesta de modelo.** El paso bruto de rechazo (`afterReject`) conserva sus estados actuales, porque describen hechos observados y no se cambian. La etapa de consentimiento es una agregación que se calcula a partir de la observación previa al consentimiento y del paso bruto.

Estados de la etapa de consentimiento (propuesta):

| Estado de la etapa | Cuándo | Efecto en el informe | Puntuación |
|---|---|---|---|
| `evaluated` | Flujo normal: hay controles, cookies no exentas o caso B. | Se muestra el resultado del paso de rechazo y las reglas que correspondan. | Según su regla. |
| `not_applicable` | D1 a D9 se cumplen. Motivo cerrado: `no_unexempt_cookies_two_loads`. | Texto de la sección 6 (pendiente del abogado). | Sin penalización. Suma y resta cero. |
| `incomplete` | Casos E o F, o control no accionable, con su motivo actual. | «No evaluado» con el motivo actual. Sin penalización por esta etapa. | Sin penalización. Ver sección 7 sobre la nota. |

Reglas del modelo:

1. `not_applicable` es un estado de la etapa, no un código del paso bruto. Un `afterReject.status` nunca toma el valor `not_applicable`.
2. El motivo cerrado de `not_applicable` es `no_unexempt_cookies_two_loads`. No se admite otro motivo sin una nueva decisión.
3. Un `not_applicable` no se publica como `applied`, ni como `control_not_found`, ni como ausencia de aviso.
4. El estado se valida en el contrato del informe: su ausencia o un motivo fuera de la lista se rechaza con error de validación, no con un valor por defecto.

## 6. Texto publicable (PROPUESTA, pendiente de revisión del abogado)

**Estado:** propuesta del agente, no aprobada. El abogado debe revisarla antes de publicarla (ver P2 y P4). No se publica hasta entonces.

- **Título:** Consentimiento no aplicable: no se instalan cookies que requieran consentimiento
- **Descripción:** En dos cargas independientes de la página analizada, realizadas en un navegador sin cookies ni preferencias de consentimiento previamente almacenadas, no se ha observado la instalación de cookies ni de claves de almacenamiento que requieran consentimiento según el catálogo de DesarrolloSeguro. Por ello, esta etapa no se evalúa y no modifica la puntuación.
- **Descargo específico:** El resultado se refiere solo a la sesión analizada, a la ubicación de observación declarada y a las cookies y claves reconocidas por el catálogo de DesarrolloSeguro. No indica si la página muestra o no avisos de información o consentimiento. No garantiza que no existan cookies o rastreadores no reconocidos por el catálogo, ni implica que el sitio cumpla la normativa en otras páginas, dispositivos, ubicaciones o condiciones de navegación.

Restricciones de redacción, por norma 19 y la spec de ausencia de aviso:

- El texto no dice «sin aviso», «sin banner», «no hay consentimiento» ni «cumple».
- El texto no usa las palabras «infracción», «incumplimiento», «riesgo» ni «sanción».
- El texto no incluye cuantías, importes ni referencias a preceptos.

## 7. Efecto en la puntuación

Sujeto a la spec de dimensiones ([`public-audit-v2-scoring-dimensions.md`](public-audit-v2-scoring-dimensions.md)):

- **Sin penalización.** La etapa `not_applicable` no genera grupos de hechos, no suma ni resta penalizaciones y no aplica topes. Las dimensiones de privacidad y cumplimiento legal se calculan con sus grupos habituales. Si no hay grupos, valen 100, como ya define la spec.
- **Renormalización.** La spec de dimensiones define la exclusión y renormalización solo para una dimensión `null` (decisión 7: rendimiento no medido o error técnico de nuestra aplicación). No define ninguna renormalización por esta etapa. Por tanto, esta etapa **no excluye ninguna dimensión y no altera los pesos**. La nota se calcula con las mismas dimensiones y pesos que en un sitio sin esta etapa.
- **Nota no nula (propuesta, ver P5).** La spec de dimensiones dice que si la «observación esencial» no está completa, la nota queda en `null`. No define qué observaciones forman la esencial. Se propone que un `not_applicable` cuente como observación completa, porque es precisamente el caso que hoy produce «Nota no disponible» por error. Esta propuesta necesita confirmación antes de implementarse.
- **Estado `incomplete` de la etapa.** Sigue la regla actual: sin penalización por esta etapa. Si la observación esencial no está completa, la nota sigue en `null` según la regla vigente.

## 8. Criterios de aceptación

1. Escenario de referencia (grumphya.com, solo como ejemplo documental: solo cookies técnicas, aviso informativo que enlaza la política de cookies, sin controles de rechazo). Un sitio así, con D1 a D9 cumplidos en las dos cargas, sale con la etapa `not_applicable` y motivo `no_unexempt_cookies_two_loads`, y su nota no es `null` por esta etapa.
2. La etapa `not_applicable` no produce grupos de hechos, penalizaciones ni topes. La nota es idéntica a la de un sitio sin esta etapa con las mismas dimensiones.
3. Si una de las dos cargas tiene una cookie o clave reconocida en las categorías de D5, la etapa no es `not_applicable`; sigue el flujo actual de E4 y de la regla A.
4. Si las dos cargas tienen cookies no exentas reconocidas pero no concuerdan, la etapa es `incomplete`. Ninguna de las dos respuestas es `not_applicable`.
5. Si el localizador encuentra algún control de rechazo, la etapa no es `not_applicable` (caso A), aunque no haya cookies no exentas.
6. Un CMP reconocido con controles de rechazo se evalúa con el flujo normal (caso B).
7. Un truncado (`tree`, `dom`, `budget`, `time`), un `observation_read_failed` o una lectura de almacenamiento sin marca de completitud dejan la etapa en `incomplete`, nunca en `not_applicable`. Una prueba para cada motivo.
8. Una lista de cookies vacía sin marca de completitud no produce `not_applicable`.
9. Un aviso presente o ausente no altera el resultado: mismas fixtures con y sin banner informativo dan `not_applicable` si D1 a D9 se cumplen.
10. El estado `not_applicable` no aparece en `afterReject.status`. Una prueba de contrato lo verifica.
11. Un motivo de `not_applicable` fuera de la lista cerrada se rechaza con error de validación, sin valor por defecto.
12. El texto de la sección 6 no contiene las palabras prohibidas de la sección 6 («sin aviso», «sin banner», «cumple», «infracción», «incumplimiento», «riesgo», «sanción») ni cuantías. Una prueba de presentación lo verifica.
13. El texto no se muestra en el informe hasta que el abogado lo apruebe. Hasta entonces, el estado se muestra con el texto provisional marcado como no aprobado, o no se muestra (decisión de NA4).
14. La salida no contiene valores de cookies, URLs completas, textos de la página ni nombres de cookies (E7).
15. El recorrido completo va de la observación de las dos cargas a la agregación de la etapa, la persistencia, la API y la web, con una prueba por cada estado de la sección 5 y por cada caso de la sección 4.
16. Las pruebas y fixtures que expresan el contrato anterior («Nota no disponible» para `after_reject_control_not_found` en un sitio solo con cookies exentas) se actualizan en la misma tarea (norma 31).

## 9. Troceo en tareas pequeñas

Cada tarea tiene su prueba y se implementa solo cuando el desarrollador indique cuál abordar (norma 17). La norma 33 permite elegir el orden al agente, pero no amplía el alcance.

- **NA0. Especificación (este documento).** Pendiente de aprobación del desarrollador y revisión del abogado de la sección 6.
- **NA1. Agregador puro de la etapa.** Módulo sin red que, dados los resultados de dos cargas (completitud, cookies y claves reconocidas por categoría, controles localizados y motivos de no concluyente), devuelve el estado de la etapa de la sección 5. Pruebas con fixtures de los casos de la sección 4 y criterios 1 a 8. Requisito previo: la marca de completitud de D4 debe existir en la observación o añadirse en esta tarea. No necesita red ni navegador.
- **NA2. Cableado de las dos cargas.** Observación previa al consentimiento repetida en dos cargas independientes, con perfil limpio restablecido entre ambas (D1, D2) y la marca de completitud (D4). Depende de NA1 y de la tarea T2b de la spec de ausencia de aviso, que aún no está implementada. Pruebas con Chromium real.
- **NA3. Contrato y validador del informe.** Estado `not_applicable` con motivo cerrado en el contrato de la etapa, validador y criterio 10 y 11. Depende de NA1.
- **NA4. Texto y presentación.** Texto de la sección 6 y presentación en el informe. Bloqueada por la revisión del abogado (P2 y P4). Actualiza tests y fixtures (norma 31). Criterios 12 y 13.
- **NA5. Puntuación.** Verifica que `not_applicable` no genera grupos, topes ni penalización, y que la nota no queda en `null` por esta etapa (criterios 1 y 2). Bloqueada por P5. Depende de NA3.
- **NA6. Recorrido integrado y documentación.** Recorrido completo (criterio 15) y documentación para humanos en `doc/`. Limpieza de `wanna-bes.md` si procede (norma 7). Depende de NA2, NA4 y NA5.

Orden sugerido (propuesta, no implementado): NA1 y NA3 son puros y se pueden preparar antes de NA2. NA4 espera al abogado. NA5 espera a P5.

## 10. Riesgos y puntos pendientes

Estos puntos están abiertos. No se resuelven en esta especificación ni por inferencia.

**P1. Cookies de seguimiento desconocidas y mitigación (riesgo, desarrollador).** Con «el catálogo prevalece», una cookie de seguimiento que el catálogo no conoce no cuenta en D5. Por tanto, un sitio con rastreadores no catalogados podría salir como «no aplica». Mitigación posible, a decidir: tratar como «incompleto» (no «no aplica») cualquier cookie o clave de tercero no reconocida que aparezca antes de elegir. Otra opción es usar la declaración de la política de cookies como evidencia (ver P6). Sin decisión, «no aplica» puede favorecer a sitios con rastreadores no catalogados.

**P2. Revisión del abogado del texto publicable y de la publicabilidad (abogado).** Dos preguntas:
- si el texto de la sección 6 es aceptable como encuadre publicable;
- si «no aplica» puede publicarse sin un mecanismo de consentimiento visible en el sitio. El estado describe que no hay nada que consentir según el catálogo, pero el usuario no ve ningún mecanismo. Esto debe valorarlo el abogado antes de NA4.

Esta revisión bloquea NA4. La sección 6 no se considera aprobada.

**P3. CMP reconocido sin control de rechazo (desarrollador).** El caso C de la sección 4 no está decidido. Si el CMP reconocido no ofrece control de rechazo localizable y no hay cookies no exentas, ¿la etapa es `not_applicable` o `incomplete`? Bloquea la regla D8 en ese caso concreto y NA1.

**P4. Confirmación del caso A (desarrollador).** Esta spec extiende la decisión del CMP reconocido con controles de rechazo (decisión del 2026-12-21, caso B) a cualquier control localizado (caso A). La extensión es una propuesta de este documento, no una decisión. Requiere confirmación antes de NA1.

**P5. Observación esencial (desarrollador).** La spec de dimensiones no define qué observaciones forman la «observación esencial». Si `not_applicable` cuenta como completa para la nota no nula (sección 7) debe confirmarse. Bloquea NA5.

**P6. Interacción con la política de cookies (desarrollador y abogado).** La spec de la política de cookies (`public-audit-v2-cookie-policy-evidence.md`) permite que una cookie que el sitio declara de seguimiento cuente como no exenta, aunque el catálogo no la reconozca. Esto plantea tres preguntas:
- si esa evidencia también debe contar para D5 (y por tanto impedir «no aplica»), aunque la spec de política dice que solo alimenta la regla de ausencia de aviso (E4) y no la regla A. Hoy, esta spec no la usa;
- si, para evitar P1, una cookie declarada de seguimiento por la política debe bloquear «no aplica»;
- si la declaración «técnica» de la política exime a una cookie del catálogo que no la reconoce. La spec de política dice que no exime, pero conviene confirmarlo aquí.

**P7. Categorías de D5 frente a E4.** La decisión del desarrollador para D5 incluye mapa de calor y redes sociales. E4 de la spec de ausencia de aviso dice «seguimiento, analítica o publicidad». Las dos listas deben unificarse. Se propone usar la lista de D5 en todas las specs, pero no se cambia E4 en esta tarea.

**P8. Doble lectura de la misma sesión.** E5 dice «dos cargas independientes del mismo perfil». Es ambiguo si el perfil es el mismo que en la primera carga (y por tanto ya tendría estado) o si es un perfil limpio restablecido en cada carga. Esta spec asume lo segundo (D1). Debe confirmarse en NA2.

**P9. Coste y tiempo.** Dos cargas con ventana de 5 segundos y, en su caso, lectura de la política, aumentan el tiempo de cada análisis. El presupuesto de 120 s de la observación de rechazo no se ha medido con dos cargas. Debe revisarse en NA2.

**P10. Efecto cruzado con Luna.** LV4 combina visual y determinista para la ausencia de aviso. Esta spec no entra en esa combinación y no llama a Luna. Si después se decide que `not_applicable` necesita Luna, habría que cambiar esta spec, no solo LV4.
