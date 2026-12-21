# Sin aviso de consentimiento con cookies no técnicas (V2)

Estado: especificación (no implementada). Fecha: 2026-12-20; decisiones del desarrollador registradas el 2026-12-21. Fuente transversal: [`agentic-guidelines/legal-evidence-and-sanctions.md`](../legal-evidence-and-sanctions.md). Base de cookies: [`legal-cookie-audit.md`](legal-cookie-audit.md). Reglas relacionadas: [`public-audit-v2-legal-tracker-findings.md`](public-audit-v2-legal-tracker-findings.md) (regla A) y [`public-audit-v2-consent-reject-observation.md`](public-audit-v2-consent-reject-observation.md) (paso de rechazo).

Decisión del desarrollador (2026-12-20): si un sitio no tiene banner ni modal de consentimiento y se hallan cookies no técnicas, la conducta es un incumplimiento legal directo. El desarrollador indica que el abogado coincide. **Ese dictamen no existe por escrito en el repositorio.** Hasta que exista, el texto literal, el precepto, la tipificación, el organismo y la cuantía de esta regla quedan marcados como «PENDIENTE DEL ABOGADO» (norma 32: «decidido por el abogado» solo se registra cuando haya dictamen).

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

La nota de producción de [`public-audit-v2-consent-reject-observation.md`](public-audit-v2-consent-reject-observation.md) dice «en casarurallola.com no hay banner». Es una observación hecha fuera del producto, no un hecho medido por el auditor. El producto no debe publicar una ausencia que no mide (decisión 2026-12-21, ver R11).

**Objetivo**: publicar un hallazgo legal acreditado de «sin aviso con cookies no técnicas» solo cuando el auditor acredite la ausencia de aviso y la presencia de cookies no técnicas antes de cualquier elección. En el resto de casos, el informe muestra la situación como no evaluada, sin infracción de esta regla.

## 2. Distinción obligatoria de estados

| Estado | Definición | Efecto en el informe | ¿Infracción de esta regla? |
|---|---|---|---|
| **Ausencia comprobada de aviso** | Se cumplen todos los criterios de la sección 3. | Hecho acreditado. Puede dar lugar al hallazgo de la sección 4. | Sí, si además hay cookies no técnicas acreditadas antes de elegir. |
| **Aviso presente no reconocido** | Se detecta cualquier elemento de aviso, o no se puede descartar que lo haya: incluye `control_not_found`, `control_ambiguous` y un CMP desconocido con señales. | Estado incompleto. Sin puntuación por esta regla. | No. Nunca se convierte en infracción. |
| **Control no accionable** | Hay un control de rechazo que no se puede accionar (`click_not_applied`). | Incompleto. | No. |
| **Observación no concluyente** | Truncado, presupuesto agotado, error de captura o lectura fallida. | No evaluado para este control. | No. |

Reglas:

1. Un estado no acreditado nunca se describe como ausencia de aviso. `control_not_found` no equivale a «sin banner».
2. Nunca se publica «posible incumplimiento», «indicio» o «riesgo» en lugar de la infracción acreditada, ni la infracción en lugar de un estado incompleto (norma 19 y [`legal-evidence-and-sanctions.md`](../legal-evidence-and-sanctions.md)).
3. Un control no evaluado solo afecta a ese control. No rebaja ni contamina otros hallazgos acreditados.
4. **Dos diálogos o controles (decisión 2026-12-21, Q12).** `control_ambiguous` se trata como aviso presente no reconocido: incompleto, sin infracción de ausencia. Es una anomalía sujeta a las mismas normas que un solo diálogo: si hay dos diálogos o dos controles, ambos deben cumplir las exigencias aplicables a un diálogo.

## 3. Evidencia necesaria para acreditar la ausencia

Son requisitos acumulativos.

- **E1. Perfil limpio y observación pasiva.** Igual que la fase `before_consent`: navegador limpio, sin historial ni cookies previas, sin interactuar con ningún elemento.
- **E2. Captura completa (decisión 2026-12-21, Q5).** La carga llega al evento `load` y se observa una ventana de **5 segundos** tras él. La ausencia solo es acreditable si se han recorrido el DOM, los iframes accesibles y el shadow DOM abierto **sin topes truncados**. Si la captura se trunca por árbol, DOM, presupuesto o tiempo, el estado es incompleto, no ausencia.
- **E3. Detector negativo de aviso.** Tras la carga, ningún detector encuentra un aviso, en:
  - el documento principal;
  - todos los iframes accesibles y los inaccesibles (por su `src` y su origen);
  - shadow DOM abierto;
  - firmas de CMP del **catálogo propio de CMP** (decisión 2026-12-21, Q8): versionado en el repositorio, con fuente oficial documentada en cada entrada, y contenedores de avisos habituales (p. ej. la API `__tcfapi` del marco TCF como señal).
  Un solo positivo, o una duda, impide acreditar la ausencia. Un CMP desconocido con señales de aviso no se trata como ausencia: queda como aviso presente no reconocido, y el catálogo puede ampliarse en el futuro (posible ampliación futura).
- **E4. Cookies no técnicas antes de elegir (decisión 2026-12-21, Q4).** Hay al menos una cookie o clave de almacenamiento **reconocida por el catálogo como seguimiento, analítica o publicidad**, observada en la fase `before_consent`, checkpoint `initial`. Una cookie no reconocida por el catálogo **no** cuenta como no técnica. Las otras categorías del catálogo (B y C, a definir) podrán incorporarse en el futuro con su propia decisión; no forman parte de esta regla.
- **E5. Reproducibilidad (decisión 2026-12-21, Q6).** Se exigen **dos cargas independientes** del mismo perfil, concordantes en E3 y E4. Si no concuerdan, el estado es incompleto.
- **E6. Ubicación de observación declarada (decisión 2026-12-21, Q7).** El informe declara el punto de salida de la captura (**UE**) y la ausencia vale solo para esa ubicación. Un aviso que solo aparece a visitantes de otras regiones no baja el estado a incompleto por sí mismo: se declara la ubicación y se mantiene la medición.
- **E7. Evidencia publicable sin datos del usuario.** Solo nombre, dominio, proveedor reconocido o no, `observedAt`, versión de detector y recuento. Sin valores de cookies, sin URLs completas, sin textos de la página (igual que el resto del contrato V2).

### 3.1 Qué datos existen hoy

- **Cookies y almacenamiento antes de elegir**: `before_consent`, checkpoint `initial`, en las ramas `reject` y `accept_withdraw`. La observación es pasiva. Ver [`public-audit-v2-browser-before-choice-facts.md`](public-audit-v2-browser-before-choice-facts.md).
- **Regla A (`tracking_storage_before_choice`)**: solo cualifican cookies o claves de proveedores curados de analítica, publicidad, heatmap o redes sociales. Las cookies de origen `seed` o sin reconocimiento no cualifican. Están excluidos `google-tag-manager`, `matomo-cloud` y los nombres de finalidad no determinada de Hotjar. Por tanto, la regla A **no mide «cookies no técnicas» en general**; mide seguimiento reconocido. Esta regla E4 coincide con ese criterio de reconocimiento (decisión Q4).
- **Conducta `tracker_storage_without_consent`**: es el código de conducta de la regla A, no un detector de aviso.
- **Paso de rechazo**: el localizador busca control de rechazo (`reject_controls`, roles `button` y `link`). Su ausencia no se usa como prueba de ausencia de aviso.
- **Completitud**: las listas vacías significan «no observado». La decisión 1 de [`public-audit-v2-browser-before-choice-facts.md`](public-audit-v2-browser-before-choice-facts.md) sigue vigente para cookies y almacenamiento. Esta regla añade un detector de aviso con su propia prueba negativa, sin cambiar esa decisión.

### 3.2 Qué NO está medido hoy

- Presencia o ausencia de cualquier aviso, modal o CMP. No existe un detector negativo.
- Cookies no reconocidas por el catálogo: no se clasifican como técnicas ni como no técnicas, y no cuentan para E4.
- Si el árbol se trunca al buscar avisos. El localizador no informa de truncado como prueba negativa.
- Avisos en iframes, shadow DOM o con etiquetas no reconocidas.
- Avisos que aparecen después de la ventana de observación de 5 segundos.
- Diferencias por ubicación geográfica.
- Repetición de la captura para confirmar la ausencia.

## 4. Reglas de publicación

- **R1. Condición de hallazgo.** Se publica un hallazgo solo si se cumplen E1 a E7. Código propuesto: `no_notice_non_technical_cookies_before_choice` (nombre a confirmar con el dictamen).
- **R2. Clase, certeza y severidad.** Clase `legal`, estado `accredited`, certeza `confirmed`, fase `before_consent`. **Severidad `grave`** (decisión 2026-12-21, Q9). Es un incumplimiento legal directo; la evidencia se vincula a su precepto cuando el dictamen lo fije (R4).
- **R3. Nombre de la infracción.** PENDIENTE DEL ABOGADO (Q2): texto literal y nombre por escrito.
- **R4. Precepto.** PENDIENTE DEL ABOGADO (Q2). No se elige aquí ningún artículo. La regla A usa LSSI 22.2 (tipificación 38.4.g, máximo 39.1, competencia AEPD 43.1). Si esos preceptos cubren también la ausencia de aviso, o si aplican otros (p. ej. RGPD arts. 5, 6, 7 o LOPDGDD arts. 72 a 76), lo decide el dictamen.
- **R5. Organismo competente.** PENDIENTE DEL ABOGADO (Q3). Candidato sin validar: AEPD, como en la regla A.
- **R6. Cuantía.** PENDIENTE DEL ABOGADO (Q3). No se reutiliza el máximo de la regla A sin dictamen, ni se suma a él. Si la infracción es distinta, la cuantía se muestra por separado (ver [`legal-evidence-and-sanctions.md`](../legal-evidence-and-sanctions.md), «Registro jurídico por hallazgo»).
- **R7. Acumulación.** PENDIENTE DEL ABOGADO (Q3): si se acumula con la regla A o con otras. Hasta el dictamen, este hallazgo no sustituye ni absorbe la regla A ni la regla de identificadores, y cada infracción acreditada se presenta por separado, con su evidencia.
- **R8. Descargo.** PENDIENTE DEL ABOGADO (Q10): texto fijo propio o reutilización del de la regla A. En cualquier caso debe incluir fecha de observación, condiciones de medición (perfil limpio, observación pasiva, ventana de 5 segundos, ubicación declarada) y el texto revisado por el abogado. El texto fijo de la regla A dice «hecho medido, no una resolución sancionadora»; su aplicación a este caso lo decide el dictamen.
- **R9. Ausencia de denuncia.** No se usa para suavizar la descripción ni la puntuación.
- **R10. Estados no acreditados.** Cuando la regla no se cumple, el informe muestra «no evaluado: no se ha acreditado la ausencia de aviso» (texto a revisar). Nunca dice «sin aviso» ni «incumple».
- **R11. Observación manual (decisión 2026-12-21, Q11).** Un caso se publica como ausencia solo cuando el detector del producto la mide. La observación manual del desarrollador (p. ej. «en casarurallola.com no hay banner») no basta. Aplicado a casarurallola.com: hasta que el detector mida la ausencia, el caso queda como no evaluado.

## 5. Efecto en la puntuación

La rúbrica actual aplica un único tope sobre la nota final: 50 para grupos `grave` y 39 para `critical`, con el más bajo como límite. Las penalizaciones de los grupos acreditados se suman ([`public-audit-v2-scoring-dimensions.md`](public-audit-v2-scoring-dimensions.md)).

Decisiones registradas (2026-12-21):

- **Alcance (Q1)**: el hallazgo afecta a la **nota global**. La decisión registrada se limita a la nota global; no se ha decidido extenderla a otras fases o clases.
- **Severidad (Q9)**: `grave`, fijada por el desarrollador.
- Estado incompleto (sección 2): sin penalización y sin tope. Se muestra como no evaluado.

PENDIENTE DEL ABOGADO (Q9):

- Si el tope aplicable es 50 (`grave`) o 39, y si la penalización se suma a la de la regla A.

Propuesta, sin decidir:

- El hallazgo entra como grupo propio con su penalización, no como parte de la regla A.

## 6. Criterios de aceptación y plan de tareas pequeñas

Criterios:

1. Una página sin aviso con una cookie reconocida por el catálogo como seguimiento, analítica o publicidad, antes de elegir, produce el hallazgo de la sección 4 solo si E1 a E7 se cumplen (incluida la ventana de 5 segundos y las dos cargas concordantes).
2. Una página con banner «Aceptar» sin control de rechazo no produce ausencia: queda incompleta, sin infracción de esta regla.
3. Una página con control de rechazo y varios controles distintos (`control_ambiguous`) queda incompleta, sin infracción. Si hay dos diálogos o controles, ambos deben cumplir las exigencias aplicables a un diálogo.
4. Un aviso dentro de iframe o shadow DOM impide acreditar la ausencia.
5. Captura truncada por árbol, DOM, presupuesto o tiempo: no acreditable, estado incompleto.
6. La salida no contiene valores de cookies, URLs completas ni textos de la página.
7. Una captura con cookies técnicas, cookies no reconocidas por el catálogo, o sin aviso pero sin cookies reconocidas, no produce hallazgo.
8. Un CMP presente y no incluido en el catálogo propio, con señales de aviso, deja el estado en incompleto.
9. Dos cargas independientes no concordantes en E3 o E4 dejan el estado en incompleto.
10. Un aviso que solo aparece en otras regiones no baja a incompleto: el informe declara la ubicación UE de la captura y la ausencia vale solo para ella.
11. Un caso sin medición del detector (p. ej. casarurallola.com con observación manual) no se publica como ausencia.
12. El validador causal recalcula el hallazgo desde la medición, como en la regla A.
13. El texto publicado pasa el parser real de consecuencias legales y el informe distingue «incumplimiento acreditado» de «no evaluado».
14. Recorrido completo: worker → persistencia → API → web, con una prueba de integración por cada estado de la sección 2.

Tareas (cada una con su propia prueba, en orden; el agente elige el orden según la norma 33):

- **T0. Dictamen del abogado (sin código).** Por escrito: Q2 (preceptos), Q3 (cuantía, organismo, acumulación), Q9 (tope 50 o 39 y suma con la regla A) y Q10 (descargo). Bloquea R3 a R8 y el valor final del tope en T6. No bloquea T1 a T4.
- **T1. Detector negativo de aviso.** Módulo puro sobre un snapshot del documento, iframes, shadow DOM abierto y el catálogo propio de CMP (con fuente oficial por entrada, versionado). Pruebas con fixtures: banner, solo «Aceptar», iframe, shadow DOM, CMP conocido, CMP desconocido con señales, sin aviso y truncado.
- **T2. Captura.** Añadir el detector a la observación pasiva, con ventana de 5 segundos tras `load`, marca de truncado, dos cargas independientes concordantes y declaración de la ubicación UE. Pruebas con Chromium real.
- **T3. Clasificador de cookies no técnicas.** Usa el catálogo existente: solo cuentan las cookies reconocidas como seguimiento, analítica o publicidad (E4). Sin lista nueva; las categorías B y C quedan fuera. Pruebas de cookies reconocidas, no reconocidas y técnicas.
- **T4. Regla de hallazgo y validador causal**, siguiendo el patrón de la regla A. Severidad `grave` fijada; el tope queda sin valor definitivo hasta T0.
- **T5. Copy publicado y presentación en el informe**, con actualización de tests y fixtures que expresen el contrato anterior (norma 31). El texto de R3, R4, R5, R6, R7 y R8 queda bloqueado por T0.
- **T6. Puntuación.** Grupo propio que afecta a la nota global (Q1), severidad `grave` (Q9). El valor del tope y la suma con la regla A quedan bloqueados por T0; no se implementa con un valor provisional.
- **T7. Recorrido integrado y documentación para humanos en `doc/`**; limpieza de `wanna-bes.md` si procede.
- **T8. Respaldo visual con Luna (futura, no iniciar).** Reconocimiento visual de Luna como respaldo cuando el detector no reconozca diálogos. Idea pendiente, sin implementar: requiere su propia toma de requisitos antes de cualquier código, y no entra en T0 a T7.

## 7. Decisiones pendientes del abogado

Las preguntas no cerradas por el desarrollador son solo las que requieren dictamen por escrito. Hasta que exista, no se registran como decididas.

1. **PENDIENTE DEL ABOGADO (Q2): preceptos.** ¿Qué preceptos cubren la ausencia de aviso con cookies no técnicas: LSSI 22.2 y tipificación, RGPD arts. 5, 6 y 7, LOPDGDD arts. 72 a 76, u otros? Se necesita por escrito para R3 y R4.
2. **PENDIENTE DEL ABOGADO (Q3): cuantía, organismo y acumulación.** ¿Cuál es la cuantía y el organismo competente, y se acumula con la regla A o con otras? Se necesita por escrito para R5, R6 y R7.
3. **PENDIENTE DEL ABOGADO (Q9): tope y suma.** ¿El tope aplicable es 50 o 39 con severidad `grave` fijada, y se suma la penalización a la de la regla A? Se necesita por escrito para T6.
4. **PENDIENTE DEL ABOGADO (Q10): descargo.** ¿Se reutiliza el texto fijo de la regla A o el abogado redacta uno nuevo para la ausencia de aviso? Se necesita por escrito para R8 y T5.
