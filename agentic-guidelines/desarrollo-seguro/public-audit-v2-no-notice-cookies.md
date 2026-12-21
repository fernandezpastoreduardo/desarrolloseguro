# Sin aviso de consentimiento con cookies no técnicas (V2)

Estado: especificación (no implementada). Fecha: 2026-12-20. Fuente transversal: [`agentic-guidelines/legal-evidence-and-sanctions.md`](../legal-evidence-and-sanctions.md). Base de cookies: [`legal-cookie-audit.md`](legal-cookie-audit.md). Reglas relacionadas: [`public-audit-v2-legal-tracker-findings.md`](public-audit-v2-legal-tracker-findings.md) (regla A) y [`public-audit-v2-consent-reject-observation.md`](public-audit-v2-consent-reject-observation.md) (paso de rechazo).

Decisión del desarrollador (2026-12-20): si un sitio no tiene banner ni modal de consentimiento y se hallan cookies no técnicas, la conducta es un incumplimiento directo. El desarrollador indica que el abogado coincide. **Ese dictamen no existe por escrito en el repositorio.** Hasta que exista, el texto literal, el precepto, la tipificación, el organismo y la cuantía de esta regla quedan marcados como pendientes (norma 32: «decidido por el abogado» solo se registra cuando haya dictamen).

## 1. Problema y objetivo

Hoy el paso de rechazo de V2 no distingue entre dos situaciones muy distintas:

- **Sin aviso**: el sitio no muestra ningún banner ni modal de consentimiento.
- **Aviso que el localizador no reconoce**: el sitio muestra un aviso, pero el localizador no encuentra un control de rechazo claro.

El localizador busca un control de rechazo en el árbol de accesibilidad. Si no encuentra ninguno, emite `after_reject_control_not_found` y el informe sale `incomplete` / `not_evaluable` para la fase tras rechazar. Si encuentra varios distintos, emite `after_reject_control_ambiguous`. Estado en producción (2026-12-20): casarurallola.com produce `control_not_found` y cubbe.es produce `control_ambiguous`.

Ninguno de esos códigos prueba que no haya aviso:

- un banner con solo «Aceptar» o «Configurar» no tiene control de rechazo y produce `control_not_found`;
- el árbol puede truncarse (tope de 256 nodos en la proyección estándar y de 512 en `reject_controls`), y entonces el control puede existir sin llegar a verse;
- un aviso en un iframe o en shadow DOM puede no entrar en el árbol;
- un aviso con etiquetas en otro idioma puede no coincidir con el localizador.

La nota de producción de [`public-audit-v2-consent-reject-observation.md`](public-audit-v2-consent-reject-observation.md) dice «en casarurallola.com no hay banner». Es una observación hecha fuera del producto, no un hecho medido por el auditor. El producto no debe publicar una ausencia que no mide.

**Objetivo**: publicar un hallazgo legal acreditado de «sin aviso con cookies no técnicas» solo cuando el auditor acredite la ausencia de aviso y la presencia de cookies no técnicas antes de cualquier elección. En el resto de casos, el informe muestra la situación como no evaluada, sin infracción de esta regla.

## 2. Distinción obligatoria de estados

| Estado | Definición | Efecto en el informe | ¿Infracción de esta regla? |
|---|---|---|---|
| **Ausencia comprobada de aviso** | Se cumplen todos los criterios de la sección 3. | Hecho acreditado. Puede dar lugar al hallazgo de la sección 4. | Sí, si además hay cookies no técnicas acreditadas antes de elegir. |
| **Aviso presente no reconocido** | Se detecta cualquier elemento de aviso, o no se puede descartar que lo haya. | Estado incompleto. Sin puntuación por esta regla. | No. Nunca se convierte en infracción. |
| **Aviso ambiguo** | Hay varios controles de rechazo distintos, o un control no accionable (`control_ambiguous`, `click_not_applied`). | Incompleto. | No. |
| **Observación no concluyente** | Truncado, presupuesto agotado, error de captura o lectura fallida. | No evaluado para este control. | No. |

Reglas:

1. Un estado no acreditado nunca se describe como ausencia de aviso. `control_not_found` no equivale a «sin banner».
2. Nunca se publica «posible incumplimiento», «indicio» o «riesgo» en lugar de la infracción acreditada, ni la infracción en lugar de un estado incompleto (norma 19 y [`legal-evidence-and-sanctions.md`](../legal-evidence-and-sanctions.md)).
3. Un control no evaluado solo afecta a ese control. No rebaja ni contamina otros hallazgos acreditados.

## 3. Evidencia necesaria para acreditar la ausencia

Son requisitos acumulativos. Los valores numéricos son propuestas a confirmar (sección 7).

- **E1. Perfil limpio y observación pasiva.** Igual que la fase `before_consent`: navegador limpio, sin historial ni cookies previas, sin interactuar con ningún elemento.
- **E2. Captura completa.** La carga llega al estado `load` y se espera una ventana de reposo (valor a fijar). Si la captura se trunca por árbol, DOM, presupuesto o tiempo, la ausencia no es acreditable.
- **E3. Detector negativo de aviso.** Tras la carga, ningún detector encuentra un aviso, en:
  - el documento principal;
  - todos los iframes accesibles y los inaccesibles (por su `src` y su origen);
  - shadow DOM abierto;
  - firmas de CMP conocidas (catálogo versionado, p. ej. la API `__tcfapi` del marco TCF) y contenedores de avisos habituales.
  Un solo positivo, o una duda, impide acreditar la ausencia.
- **E4. Cookies no técnicas antes de elegir.** Hay al menos una cookie o clave de almacenamiento no técnica, observada en la fase `before_consent`, checkpoint `initial`, con la clasificación de la sección 3.1.
- **E5. Reproducibilidad.** Repetición de la captura (número a fijar) con el mismo resultado de E3 y E4.
- **E6. Ubicación de observación declarada.** La ausencia vale para la ubicación de la captura. Si el aviso puede estar geolocalizado, el informe lo indica.
- **E7. Evidencia publicable sin datos del usuario.** Solo nombre, dominio, proveedor reconocido o no, `observedAt`, versión de detector y recuento. Sin valores de cookies, sin URLs completas, sin textos de la página (igual que el resto del contrato V2).

### 3.1 Qué datos existen hoy

- **Cookies y almacenamiento antes de elegir**: `before_consent`, checkpoint `initial`, en las ramas `reject` y `accept_withdraw`. La observación es pasiva. Ver [`public-audit-v2-browser-before-choice-facts.md`](public-audit-v2-browser-before-choice-facts.md).
- **Regla A (`tracking_storage_before_choice`)**: solo cualifican cookies o claves de proveedores curados de analítica, publicidad, heatmap o redes sociales. Las cookies de origen `seed` o sin reconocimiento no cualifican. Están excluidos `google-tag-manager`, `matomo-cloud` y los nombres de finalidad no determinada de Hotjar. Por tanto, la regla A **no mide «cookies no técnicas» en general**; mide seguimiento reconocido.
- **Conducta `tracker_storage_without_consent`**: es el código de conducta de la regla A, no un detector de aviso.
- **Paso de rechazo**: el localizador busca control de rechazo (`reject_controls`, roles `button` y `link`). Su ausencia no se usa como prueba de ausencia de aviso.
- **Completitud**: las listas vacías significan «no observado». La decisión 1 de [`public-audit-v2-browser-before-choice-facts.md`](public-audit-v2-browser-before-choice-facts.md) sigue vigente para cookies y almacenamiento. Esta regla añade un detector de aviso con su propia prueba negativa, sin cambiar esa decisión.

### 3.2 Qué NO está medido hoy

- Presencia o ausencia de cualquier aviso, modal o CMP. No existe un detector negativo.
- Cookies no reconocidas por el catálogo: no se clasifican como técnicas ni como no técnicas.
- Si el árbol se trunca al buscar avisos. El localizador no informa de truncado como prueba negativa.
- Avisos en iframes, shadow DOM o con etiquetas no reconocidas.
- Avisos que aparecen después de la ventana de observación.
- Diferencias por ubicación geográfica.
- Repetición de la captura para confirmar la ausencia.

## 4. Reglas de publicación

- **R1. Condición de hallazgo.** Se publica un hallazgo solo si se cumplen E1 a E7. Código propuesto: `no_notice_non_technical_cookies_before_choice` (a confirmar).
- **R2. Clase y certeza.** Clase `legal`, estado `accredited`, certeza `confirmed`, fase `before_consent`. La severidad del modelo queda pendiente de la sección 5.
- **R3. Nombre de la infracción.** TODO: PENDIENTE DE TEXTO LITERAL Y CUANTÍA POR ESCRITO DEL ABOGADO.
- **R4. Precepto.** TODO: PENDIENTE DE TEXTO LITERAL Y CUANTÍA POR ESCRITO DEL ABOGADO. No se elige aquí ningún artículo. La regla A usa LSSI 22.2 (tipificación 38.4.g, máximo 39.1, competencia AEPD 43.1). Si esos preceptos cubren también la ausencia de aviso, o si aplican otros (p. ej. RGPD arts. 5, 6, 7 o LOPDGDD arts. 72 a 76), lo decide el dictamen.
- **R5. Organismo competente.** TODO: PENDIENTE DE DICTAMEN. Candidato: AEPD, como en la regla A.
- **R6. Cuantía.** TODO: PENDIENTE DE TEXTO LITERAL Y CUANTÍA POR ESCRITO DEL ABOGADO. No se reutiliza el máximo de la regla A sin dictamen, ni se suma a él. Si la infracción es distinta, la cuantía se muestra por separado (ver [`legal-evidence-and-sanctions.md`](../legal-evidence-and-sanctions.md), «Registro jurídico por hallazgo»).
- **R7. Acumulación.** Este hallazgo no sustituye ni absorbe la regla A ni la regla de identificadores. Cada infracción acreditada se presenta por separado, con su evidencia.
- **R8. Descargo.** Debe incluir fecha de observación, condiciones de medición (perfil limpio, observación pasiva, ubicación declarada) y el texto de la regla A revisado por el abogado. El texto fijo de la regla A dice «hecho medido, no una resolución sancionadora». Su aplicación a este caso lo decide el dictamen.
- **R9. Ausencia de denuncia.** No se usa para suavizar la descripción ni la puntuación.
- **R10. Estados no acreditados.** Cuando la regla no se cumple, el informe muestra «no evaluado: no se ha acreditado la ausencia de aviso» (texto a revisar). Nunca dice «sin aviso» ni «incumple».

## 5. Efecto en la puntuación (a confirmar)

La rúbrica actual aplica un único tope sobre la nota final: 50 para grupos `grave` y 39 para `critical`, con el más bajo como límite. Las penalizaciones de los grupos acreditados se suman ([`public-audit-v2-scoring-dimensions.md`](public-audit-v2-scoring-dimensions.md)).

Propuesta, sin decidir:

- El hallazgo entra como grupo propio con su penalización, no como parte de la regla A.
- Su severidad (`grave` o `critical`) y si sube el tope a 39 quedan pendientes de la decisión del desarrollador y del dictamen.
- Estado incompleto (sección 2): sin penalización y sin tope. Se muestra como no evaluado.

## 6. Criterios de aceptación y plan de tareas pequeñas

Criterios:

1. Una página sin aviso con una cookie no técnica antes de elegir produce el hallazgo de la sección 4 solo si E1 a E7 se cumplen.
2. Una página con banner «Aceptar» sin control de rechazo no produce ausencia: queda incompleta, sin infracción de esta regla.
3. Una página con control de rechazo y varios controles distintos (`control_ambiguous`) queda incompleta, sin infracción.
4. Un aviso dentro de iframe o shadow DOM impide acreditar la ausencia.
5. Captura truncada por árbol, DOM, presupuesto o tiempo: no acreditable.
6. La salida no contiene valores de cookies, URLs completas ni textos de la página.
7. Una captura con cookies técnicas o no clasificadas y sin aviso no produce hallazgo.
8. El validador causal recalcula el hallazgo desde la medición, como en la regla A.
9. El texto publicado pasa el parser real de consecuencias legales y el informe distingue «incumplimiento acreditado» de «no evaluado».
10. Recorrido completo: worker → persistencia → API → web, con una prueba de integración por cada estado de la sección 2.

Tareas (cada una con su propia prueba, en orden; la elección del orden queda a criterio del agente según la norma 33):

- **T0.** Respuestas a las preguntas de la sección 7 y dictamen por escrito (sin código).
- **T1.** Detector negativo de aviso: módulo puro sobre un snapshot del documento, iframes, shadow DOM y firmas de CMP. Pruebas con fixtures: banner, solo «Aceptar», iframe, shadow DOM, sin aviso y truncado.
- **T2.** Captura: añadir el detector a la observación pasiva, con la ventana de reposo y la marca de truncado. Pruebas con Chromium real.
- **T3.** Clasificador de cookies no técnicas, con la lista versionada que decida el dictamen.
- **T4.** Regla de hallazgo y validador causal, siguiendo el patrón de la regla A.
- **T5.** Copy publicado y presentación en el informe, con actualización de tests y fixtures que expresen el contrato anterior (norma 31).
- **T6.** Puntuación: grupo propio y tope, según la decisión de la sección 5.
- **T7.** Recorrido integrado y documentación para humanos en `doc/`; limpieza de `wanna-bes.md` si procede.

## 7. Preguntas abiertas

1. **Alcance de «todas las métricas».** ¿Se refiere solo al hallazgo nuevo, o también a la nota (tope), a la fase tras rechazar y a la clase técnica? Sin respuesta no se toca la puntuación.
2. **Dictamen del abogado (precepto).** ¿Qué preceptos cubren la ausencia de aviso con cookies no técnicas: LSSI 22.2 y tipificación, RGPD arts. 5, 6 y 7, LOPDGDD arts. 72 a 76, u otros? Se necesita por escrito para R3 y R4.
3. **Dictamen del abogado (cuantía y organismo).** ¿Cuál es la cuantía y el organismo competente para esta infracción, y se acumula con la regla A o con otras? Se necesita por escrito para R5 y R6.
4. **Cookie no técnica.** ¿Basta una cookie no reconocida por el catálogo para ser «no técnica», o solo cuenta una cookie reconocida como seguimiento? ¿Quién mantiene la lista de cookies técnicas?
5. **Ventana de reposo y tope.** ¿Cuántos segundos de reposo tras la carga antes de dar por ausente un aviso, y qué topes de árbol y DOM se aceptan para la prueba negativa?
6. **Repetición.** ¿Cuántas capturas independientes concordantes se exigen para acreditar la ausencia: una o dos?
7. **Ubicación.** ¿Cómo se trata un aviso que solo aparece a visitantes de algunas regiones? ¿El informe declara la ubicación de la captura?
8. **Catálogo de CMP.** ¿Quién mantiene las firmas de CMP y con qué criterio se añade una nueva?
9. **Severidad y tope.** ¿La infracción es `grave` (tope 50) o `critical` (tope 39)? ¿Se suma a la penalización de la regla A?
10. **Descargo.** ¿Se reutiliza el texto fijo de la regla A o el abogado redacta uno nuevo para la ausencia de aviso?
11. **Casarurallola.com.** ¿Se publica la ausencia solo cuando el detector la mide, aunque la observación manual del desarrollador ya diga «no hay banner»? Propuesta: sí, solo con la medición del producto.
12. **cubbe.es.** ¿Confirmas que un `control_ambiguous` se trata siempre como aviso presente no reconocido (incompleto, sin infracción)?
