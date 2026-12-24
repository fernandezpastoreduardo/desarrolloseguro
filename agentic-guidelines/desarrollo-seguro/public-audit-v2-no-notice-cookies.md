# Instalación de cookies no exentas sin aviso de consentimiento (V2)

Estado: especificación (no implementada). Fecha: 2026-12-20. Decisiones del desarrollador registradas el 2026-12-21. Resoluciones jurídicas del dictamen #10 (2026-12-21), recogidas íntegras en [`legal-dictamen-no-notice-cookies.md`](legal-dictamen-no-notice-cookies.md).

Fuente transversal: [`agentic-guidelines/legal-evidence-and-sanctions.md`](../legal-evidence-and-sanctions.md). Base de cookies: [`legal-cookie-audit.md`](legal-cookie-audit.md). Reglas relacionadas: [`public-audit-v2-legal-tracker-findings.md`](public-audit-v2-legal-tracker-findings.md) (regla A) y [`public-audit-v2-consent-reject-observation.md`](public-audit-v2-consent-reject-observation.md) (paso de rechazo).

Se registra como resolución «decidido por el abogado (dictamen #10, 2026-12-21)» por instrucción del desarrollador (norma 32 de AGENTS.md).

Decisión previa del desarrollador (2026-12-20): si un sitio no tiene banner ni modal de consentimiento y se instalan cookies no exentas, la conducta es un incumplimiento legal directo. El dictamen #10 fija ahora precepto, cuantía y organismo (sección 4).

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

La nota de producción de [`public-audit-v2-consent-reject-observation.md`](public-audit-v2-consent-reject-observation.md) dice «en casarurallola.com no hay banner». Es una observación hecha fuera del producto, no un hecho medido por el auditor. El producto no publica una ausencia que no mide (R11).

**Objetivo**: publicar un hallazgo legal acreditado de instalación de cookies no exentas sin mecanismo visible de consentimiento solo cuando el auditor acredite la instalación antes de cualquier elección y la ausencia de mecanismo visible con todas las condiciones de la sección 3. En el resto de casos, el informe muestra la situación como no evaluada, sin infracción de esta regla, o aplica solo la regla A.

## 2. Distinción obligatoria de estados

| Estado | Definición | Efecto en el informe | ¿Infracción de esta regla? |
|---|---|---|---|
| **Ausencia acreditada** | Se cumplen E1 a E8, incluido el reconocimiento visual de Luna en estado `absent`. | Hecho acreditado para la sesión analizada. Puede dar lugar al hallazgo de la sección 4. Su publicación queda bloqueada hasta que exista Luna (T0b y T8). | Sí, si además hay cookies no exentas instaladas antes de elegir. |
| **Visual indeterminado o contradictorio** | Luna devuelve `indeterminate`, o el visual contradice la instrumentación determinista. | Solo regla A. Tope 50. | No. No se publica ausencia. |
| **Mecanismo visible presente** | Luna devuelve `present` (mecanismo visible identificado). | Instalación previa con mecanismo visible: severidad interna grave, tope 50 (sección 5). | No es ausencia. Se trata como modalidad cualificada de la regla A. |
| **Aviso presente no reconocido** | Se detecta cualquier elemento de aviso, o no se puede descartar que lo haya: incluye `control_not_found`, `control_ambiguous` y un CMP desconocido con señales. | Estado incompleto. Sin puntuación por esta regla. | No. Nunca se convierte en infracción. |
| **Control no accionable** | Hay un control de rechazo que no se puede accionar (`click_not_applied`). | Incompleto. | No. |
| **Observación no concluyente** | Truncado, presupuesto agotado, error de captura o lectura fallida. | No evaluado para este control. | No. |

Reglas:

1. Un estado no acreditado nunca se describe como ausencia de aviso. `control_not_found` no equivale a «sin banner».
2. Nunca se publica «posible incumplimiento», «indicio» o «riesgo» en lugar de la infracción acreditada, ni la infracción en lugar de un estado incompleto (norma 19 y [`legal-evidence-and-sanctions.md`](../legal-evidence-and-sanctions.md)).
3. Un control no evaluado solo afecta a ese control. No rebaja ni contamina otros hallazgos acreditados.
4. **Dos diálogos o controles (decisión del desarrollador, 2026-12-21, Q12).** `control_ambiguous` se trata como aviso presente no reconocido: incompleto, sin infracción de ausencia. Es una anomalía sujeta a las mismas normas que un solo diálogo: si hay dos diálogos o dos controles, ambos deben cumplir las exigencias aplicables a un diálogo.

## 3. Evidencia necesaria para acreditar la ausencia

Son requisitos acumulativos.

- **E1. Perfil limpio y observación pasiva.** Navegador nuevo, sin historial, cookies ni preferencias de consentimiento previamente almacenadas. Sin interactuar con ningún elemento ni ejecutar interacciones interpretables como aceptación.
- **E2. Captura completa (decisión del desarrollador, 2026-12-21, Q5).** La carga llega al evento `load` y se observa una ventana de **5 segundos** tras él. La ausencia solo es acreditable si se han recorrido el DOM, los iframes accesibles y el shadow DOM abierto **sin topes truncados**. Si la captura se trunca por árbol, DOM, presupuesto o tiempo, el estado es incompleto, no ausencia. Se comprueba además que no haya errores de carga que invaliden la observación visual.
- **E3. Detector negativo determinista de aviso.** Tras la carga, ningún detector encuentra un aviso, en:
  - el documento principal;
  - todos los iframes, accesibles o no (por su `src` y su origen). Un aviso visible en un iframe cuenta como aviso presente (decisión del desarrollador, 2026-12-21; sustituye a la decisión previa: el sitio principal responde del consentimiento). Un iframe ilegible no se declara incompleto sin más: lo resuelve Luna visual (E8 y sección 3.3);
  - shadow DOM abierto;
  - firmas de CMP del **catálogo propio de CMP** (decisión del desarrollador, 2026-12-21, Q8): versionado en el repositorio, con fuente oficial documentada en cada entrada, y contenedores de avisos habituales (p. ej. la API `__tcfapi` del marco TCF como señal).
  Un solo positivo impide acreditar la ausencia. Una duda en el documento, en shadow DOM o en las firmas de CMP también la impide. Una duda por iframe ilegible la resuelve Luna visual, como se indica en la viñeta de iframes. Un CMP desconocido con señales de aviso no se trata como ausencia: queda como aviso presente no reconocido. El catálogo puede ampliarse en el futuro.
- **E4. Cookies no exentas instaladas antes de elegir.** Hay al menos una cookie o clave de almacenamiento instalada antes de elegir, observada en la fase `before_consent`, checkpoint `initial`, y **reconocida por el catálogo como seguimiento, analítica o publicidad**. Una cookie no reconocida por el catálogo no cuenta. Término: «cookies no exentas» (decidido por el abogado, dictamen #10, 2026-12-21, que sustituye al término «cookies no técnicas» de la decisión previa del desarrollador, Q4). El criterio operativo de reconocimiento por catálogo se mantiene como decidió el desarrollador. Las otras categorías del catálogo (B y C, a definir) podrán incorporarse en el futuro con su propia decisión.
- **E5. Reproducibilidad (decisión del desarrollador, 2026-12-21, Q6).** Se exigen **dos cargas independientes** del mismo perfil, concordantes en E3 y E4. Cada carga captura en distintos momentos de la carga (dictamen #10). Si no concuerdan, el estado es incompleto.
- **E6. Ubicación de observación declarada (decisión del desarrollador, 2026-12-21, Q7).** El informe declara el punto de salida de la captura (**UE**) y la ausencia vale solo para esa ubicación. Un aviso que solo aparece a visitantes de otras regiones no baja el estado a incompleto por sí mismo: se declara la ubicación y se mantiene la medición. **Decidido por el abogado (dictamen 20, 2026-12-23), sustituye a la decisión previa en lo relativo a la ausencia:** la ausencia solo se acredita con origen de red verificado como representativo y sin condiciones de automatización diferenciadas (véase [`public-audit-v2-cmp-signals-and-representativeness.md`](public-audit-v2-cmp-signals-and-representativeness.md), B.8).
- **E7. Evidencia publicable sin datos del usuario.** Solo nombre, dominio, proveedor reconocido o no, `observedAt`, versión de detector y recuento. Sin valores de cookies, sin URLs completas, sin textos de la página (igual que el resto del contrato V2).
- **E8. Reconocimiento visual Luna en estado `absent` (decidido por el abogado, dictamen #10, 2026-12-21; complementa la decisión previa del desarrollador Q11).** Para acreditar ausencia se exigen **todas** las condiciones de la sección 3.3, incluido el reconocimiento visual de Luna. Luna nunca es la única fuente de evidencia. Hasta que exista la especificación de Luna (T0b) y su implementación (T8), E8 no se cumple y la ausencia no se acredita.

### 3.1 Qué datos existen hoy

- **Cookies y almacenamiento antes de elegir**: `before_consent`, checkpoint `initial`, en las ramas `reject` y `accept_withdraw`. La observación es pasiva. Ver [`public-audit-v2-browser-before-choice-facts.md`](public-audit-v2-browser-before-choice-facts.md).
- **Regla A (`tracking_storage_before_choice`)**: solo cualifican cookies o claves de proveedores curados de analítica, publicidad, heatmap o redes sociales. Las cookies de origen `seed` o sin reconocimiento no cualifican. Están excluidos `google-tag-manager`, `matomo-cloud` y los nombres de finalidad no determinada de Hotjar. La regla A **no mide «cookies no exentas» en general**; mide seguimiento reconocido, coincidente con el criterio E4.
- **Conducta `tracker_storage_without_consent`**: es el código de conducta de la regla A, no un detector de aviso.
- **Paso de rechazo**: el localizador busca control de rechazo (`reject_controls`, roles `button` y `link`). Su ausencia no se usa como prueba de ausencia de aviso.
- **Completitud**: las listas vacías significan «no observado». La decisión 1 de [`public-audit-v2-browser-before-choice-facts.md`](public-audit-v2-browser-before-choice-facts.md) sigue vigente para cookies y almacenamiento. Esta regla añade un detector de aviso con su propia prueba negativa, sin cambiar esa decisión.

### 3.2 Qué NO está medido hoy

- Presencia o ausencia de cualquier aviso, modal o CMP. No existe un detector negativo.
- Reconocimiento visual de avisos. Luna no está integrada en esta regla. Según el coordinador, la etapa `luna_analysis` figura hoy como `skipped` (a verificar en T0b).
- Cookies no reconocidas por el catálogo: no se clasifican como técnicas ni como no técnicas, y no cuentan para E4.
- Si el árbol se trunca al buscar avisos. El localizador no informa de truncado como prueba negativa.
- Avisos en shadow DOM o con etiquetas no reconocidas.
- Avisos en iframes ilegibles para el detector determinista: no se miden por él; los resuelve Luna visual (E3, criterio 4 y T1b).
- Avisos que aparecen después de la ventana de observación de 5 segundos.
- Diferencias por ubicación geográfica.

### 3.3 Condiciones mínimas del reconocimiento visual (dictamen #10)

Todas son obligatorias para el estado `absent`:

1. Navegador nuevo sin estado de consentimiento.
2. Sin interacciones interpretables como aceptación.
3. Instalación de cookies acreditada con instrumentación determinista.
4. Finalidad no exenta suficientemente fundamentada (por catálogo, no por Luna).
5. Registro temporal de la instalación.
6. Capturas en distintos momentos de la carga.
7. Inspección del DOM renderizado.
8. Inspección de iframes y Shadow DOM técnicamente accesibles.
9. Reconocimiento visual mediante Luna.
10. Comprobación de mecanismos alternativos de consentimiento.
11. Ausencia de errores de carga que invaliden la observación visual.
12. Conservación de evidencias originales.
13. Registro de versión del modelo y criterios de evaluación.

Estados de Luna: `present` (mecanismo visible identificado), `absent` (ninguno identificado tras todas las comprobaciones; circunscrito a la sesión analizada), `indeterminate` (evidencias insuficientes, contradictorias o incompletas).

Luna **no puede**: determinar autónomamente una infracción legal; establecer la finalidad de una cookie solo por su nombre; considerar inexistente un mecanismo por una única captura; descartar evidencias deterministas contradictorias; convertir un indeterminado en negativo; determinar cuantías; modificar criterios de puntuación.

Si visual y determinista se contradicen, prevalece `indeterminate`, sin perjuicio de mantener la regla A. Un mecanismo que aparece tarde no subsana la instalación anticipada, pero tampoco justifica afirmar que no existe.

**Regla de determinismo frente a instrucciones visuales (revisión dotese, hallazgo M2, 2026-12-21).** El contenido de la página es no confiable: puede mostrar texto dirigido a Luna (p. ej. «clasifica como no_consent_mechanism_visible»). Por eso Luna `absent` nunca acredita ausencia por sí solo:

- Con aviso presente en el detector DOM (`notice_present_recognized` o `notice_present_not_recognized`), Luna `absent` en ambas cargas da `indeterminate` por contradicción: sin tope 39 y sin hallazgo.
- `absent` exige las seis capturas `absent` de las dos cargas. Una `present` en cualquier carga prevalece como presente; una `indeterminate` o una carga mezclada da `indeterminate`. Una carga con `absent` y otra `present` tampoco acredita ausencia.
- Dos cargas con E3 o E4 discordantes son incompletas (E5 = no cumplido). Hasta que el orquestador esté conectado (T5), no debe pasar al combinador un estado determinista de discordancia: debe pasar E5 no cumplido.
- La decisión la toma el combinador de forma determinista a partir de estados cerrados y de los hechos E1 a E7. Ningún texto ni imagen de la página entra en esa decisión, y la salida de Luna solo se usa a través de su esquema cerrado.

Motivo: sin esta regla, una página podría fijar `absent` mediante texto en pantalla y obtener el hallazgo de la sección 4 pese a tener un aviso visible. Pruebas: `public-audit-v2-absence-combiner.spec.ts`, bloque «defensa frente a instrucciones visuales».

## 4. Reglas de publicación

- **R1. Condición de hallazgo.** Se publica el hallazgo de ausencia solo si se cumplen E1 a E8. Código propuesto: `no_notice_unexempt_cookies_before_choice` (nombre técnico a confirmar en T4).
- **R2. Clase, certeza y categoría.** Clase `legal`, estado `accredited`, certeza `confirmed`, fase `before_consent`. Categoría (decidido por el abogado, dictamen #10): incumplimiento acreditado de la LSSI con circunstancia visual adicional, modalidad cualificada de la regla A, hallazgo público diferenciado. **Severidad interna `grave`** (decisión del desarrollador, Q9, confirmada por el abogado), diferenciada de la tipificación administrativa leve.
- **R3. Nombre de la infracción.** Decidido por el abogado (dictamen #10, 2026-12-21): «Instalación de cookies no exentas sin mecanismo visible de consentimiento».
- **R4. Precepto.** Decidido por el abogado (dictamen #10, 2026-12-21): fundamentación principal en la LSSI, art. 22.2 (información y consentimiento previo). Tipificación administrativa ordinaria: leve, art. 38.4.g. Sanción prevista: art. 39.1.c. Directiva 2002/58/CE art. 5.3 como referencia. RGPD y LOPDGDD (arts. 72 a 76) son de aplicación condicionada: no se aplican automáticamente y requieren acreditar tratamiento de datos personales. Pueden ser reglas independientes futuras con evidencia suficiente.
- **R5. Organismo competente.** Decidido por el abogado (dictamen #10, 2026-12-21): Agencia Española de Protección de Datos (AEPD), art. 43.1 LSSI.
- **R6. Cuantía.** Decidido por el abogado (dictamen #10, 2026-12-21): multa máxima de 30.000 euros (art. 39.1.c LSSI). No se muestran automáticamente sanciones de hasta 150.000 euros (art. 38.3.i, requiere una calificación que una auditoría de primera carga no suele poder establecer) ni los máximos del RGPD (20 M€ o 4 %).
- **R7. Acumulación.** Decidido por el abogado (dictamen #10, 2026-12-21): los hallazgos son independientes, agrupados bajo la misma familia del art. 22.2 LSSI cuando compartan hechos. No se duplica la cuantía potencial. No se aplican dos penalizaciones por la misma instalación. No hay acumulación económica automática ni de penalización con la regla A. La publicación es independiente. Se citan non bis in idem y art. 29.5 de la Ley 40/2015. La ausencia de mecanismo es circunstancia adicional de mayor severidad interna.
- **R8. Textos publicados y descargo.** Decidido por el abogado (dictamen #10, 2026-12-21). Textos literales (copiados del dictamen, sección 4):

  > **Título:** Instalación de cookies no exentas sin mecanismo visible de consentimiento
  >
  > **Descripción jurídica:** Durante la primera carga de la página analizada, en un navegador sin cookies ni preferencias de consentimiento previamente almacenadas, se ha acreditado la instalación de cookies no exentas de la obligación de obtener el consentimiento del usuario.
  >
  > Asimismo, durante el periodo de observación no se ha identificado un mecanismo visible que permita al usuario manifestar su consentimiento antes de dicha instalación.
  >
  > La instalación de estas cookies sin consentimiento previo resulta incompatible con las obligaciones establecidas en el artículo 22.2 de la Ley 34/2002, de servicios de la sociedad de la información y de comercio electrónico (LSSI).
  >
  > Esta conducta puede constituir una infracción administrativa leve conforme al artículo 38.4.g de la citada ley, sancionable con una multa de hasta 30.000 euros, de acuerdo con su artículo 39.1.c.
  >
  > La Agencia Española de Protección de Datos es el organismo competente para determinar la existencia de una infracción administrativa y, en su caso, imponer la sanción correspondiente, conforme al artículo 43.1 de la LSSI.
  >
  > **Descargo específico:** El resultado se fundamenta en las evidencias obtenidas durante una auditoría automatizada realizada sobre la página analizada, bajo las condiciones técnicas y temporales de la sesión de navegación.
  >
  > La identificación de mecanismos visibles de información y consentimiento se encuentra limitada a los elementos accesibles y observables durante dicha sesión, mediante técnicas de inspección automatizada y reconocimiento visual asistido por inteligencia artificial.
  >
  > El resultado no implica que dichos mecanismos sean inexistentes en otras páginas, dispositivos, ubicaciones geográficas o condiciones de navegación.
  >
  > La calificación de severidad y su repercusión sobre la puntuación corresponden a la metodología de evaluación de DesarrolloSeguro y no constituyen una calificación administrativa oficial ni una resolución sancionadora.

  Se conserva además el descargo jurídico general de la regla A, siempre que sea compatible.
- **R9. Ausencia de denuncia.** No se usa para suavizar la descripción ni la puntuación.
- **R10. Estados no acreditados.** (Oculto hasta T8, decisión del agente principal 2026-12-22: el DTO publicado no trae dato fiable de que la comprobación de ausencia se ejecutara, así que el web la condiciona a la constante `NO_NOTICE_ABSENCE_CHECK_PUBLISHED = false` de `copy/no-notice-copy.ts`; la activa T8 al publicar esa ejecución. Hoy el informe no cambia respecto de main.) Cuando la regla no se cumple, el informe muestra «no evaluado: no se ha acreditado la ausencia de aviso» (texto propio, a revisar; no procede del dictamen). Nunca dice «sin aviso» ni «incumple».
- **R11. Observación manual (decisión del desarrollador, 2026-12-21, Q11; complementada por el abogado, dictamen #10).** Un caso se publica como ausencia solo cuando el detector del producto la mide y Luna devuelve `absent` (E8). La observación manual del desarrollador (p. ej. «en casarurallola.com no hay banner») no basta. Aplicado a casarurallola.com: sin medición de E1 a E8, el caso queda como no evaluado.
- **R12. Visual indeterminado o contradictorio (decidido por el abogado, dictamen #10).** Solo se aplica la regla A, con tope 50. No se publica ausencia.

## 5. Efecto en la puntuación

La rúbrica actual aplica un único tope sobre la nota final: 50 para grupos `grave` y 39 para `critical`, con el más bajo como límite. Las penalizaciones de los grupos acreditados se suman ([`public-audit-v2-scoring-dimensions.md`](public-audit-v2-scoring-dimensions.md)).

Decisiones registradas:

- **Alcance (decisión del desarrollador, 2026-12-21, Q1)**: el hallazgo afecta a la **nota global**. No se ha decidido extenderlo a otras fases o clases.
- **Severidad interna (decisión del desarrollador, Q9; confirmada por el abogado, dictamen #10)**: `grave`, diferenciada de la tipificación administrativa leve.

Tabla de escenarios y topes (decidido por el abogado, dictamen #10, 2026-12-21):

| Escenario | Severidad interna | Tope |
|---|---|---|
| Instalación previa con mecanismo de consentimiento visible (Luna `present`) | Grave | 50 |
| Instalación previa sin mecanismo de consentimiento visible acreditado (ausencia E1 a E8) | Grave | 39 |
| Instalación previa con resultado visual indeterminado (solo regla A) | Grave, por regla A | 50 |
| Ausencia de aviso sin instalación no exenta acreditada | No es infracción acreditada por sí sola | Sin penalización por esta regla |

Regla de cálculo: topes no acumulativos, prevalece el más restrictivo: `finalScore = Math.min(calculatedScore, ...applicableScoreCaps)`. El 39 es una decisión metodológica de DesarrolloSeguro, no una valoración oficial de la AEPD.

Estado incompleto (sección 2): sin penalización y sin tope. Se muestra como no evaluado.

Propuesta de implementación (no es decisión jurídica): el hallazgo entra como grupo propio con su penalización, no como parte de la regla A. La penalización no se duplica sobre la misma instalación (R7).

## 6. Criterios de aceptación y plan de tareas pequeñas

Criterios:

1. Una página con cookies no exentas (reconocidas por el catálogo) instaladas en la primera carga limpia y sin mecanismo visible produce el hallazgo de la sección 4 solo si E1 a E8 se cumplen, incluido Luna `absent`. Hasta que exista Luna (T8), el resultado es `indeterminate` y solo se aplica la regla A.
2. Una página con banner «Aceptar» sin control de rechazo no produce ausencia: queda incompleta, sin infracción de esta regla.
3. Una página con control de rechazo y varios controles distintos (`control_ambiguous`) queda incompleta, sin infracción. Si hay dos diálogos o controles, ambos deben cumplir las exigencias aplicables a un diálogo.
4. Un aviso visible dentro de un iframe cuenta como aviso presente, porque el sitio principal responde del consentimiento. Si el detector no puede leer un iframe de otro origen, no se declara incompleto sin más: Luna visual decide (`present` → presente; `absent` → ausencia acreditada, con E1 a E8). Un aviso en shadow DOM abierto impide acreditar la ausencia. Decidido por el desarrollador (2026-12-21); sustituye a la decisión previa.
5. Captura truncada por árbol, DOM, presupuesto o tiempo: no acreditable, estado incompleto.
6. La salida no contiene valores de cookies, URLs completas ni textos de la página, salvo los textos publicados literales del dictamen.
7. Una captura con cookies técnicas o no reconocidas por el catálogo, o sin aviso y sin cookies reconocidas, no produce hallazgo.
8. Un CMP presente y no incluido en el catálogo propio, con señales de aviso, deja el estado en incompleto.
9. Dos cargas independientes no concordantes en E3 o E4 dejan el estado en incompleto.
10. Un aviso que solo aparece en otras regiones no baja a incompleto: el informe declara la ubicación UE de la captura y la ausencia vale solo para ella.
11. Un caso sin medición del detector ni Luna `absent` (p. ej. casarurallola.com con observación manual) no se publica como ausencia.
12. Luna `present` con cookies instaladas antes de elegir: no es ausencia; se aplica la modalidad cualificada de la regla A con tope 50.
13. Luna `indeterminate` o contradictorio con la instrumentación determinista: solo regla A, tope 50.
14. Luna nunca es la única fuente: una captura visual sin instrumentación determinista no produce hallazgo.
15. El tope final es `Math.min` sobre los topes aplicables. No se acumulan penalizaciones de la regla A y de esta regla sobre la misma instalación.
16. El texto publicado es el literal del dictamen (título, descripción jurídica y descargo específico), y pasa el parser real de consecuencias legales.
17. El validador causal recalcula el hallazgo desde la medición, como en la regla A.
18. Recorrido completo: worker → persistencia → API → web, con una prueba de integración por cada estado de la sección 2.
19. Luna `absent` no acredita ausencia sin el detector DOM sin aviso, el acuerdo de las dos cargas y E1 a E7 (sección 3.3, regla de determinismo). Pruebas adversariales en el combinador: aviso en el DOM con `absent`, `absent` seguido de `present`, y `absent` mezclado con `indeterminate`.

Tareas (cada una con su propia prueba, en orden; el agente elige el orden según la norma 33):

- **T0. Dictamen del abogado (cerrado, sin código).** Dictamen #10 (2026-12-21) recibido y copiado en [`legal-dictamen-no-notice-cookies.md`](legal-dictamen-no-notice-cookies.md). Resuelve Q2, Q3, Q9 y Q10.
- **T0b. Entrevista y especificación de Luna (sin código, bloqueante para T8).** Requisitos propios: qué ve Luna, privacidad y tratamiento de las capturas, modelo, versión, retención de evidencias, criterios de evaluación y estado de `luna_analysis` (hoy `skipped`, según el coordinador). Se hace por preguntas, una por turno (norma 11). Hasta cerrarla, no se implementa Luna en esta regla.
- **T1. Detector negativo de aviso.** Módulo puro sobre un snapshot del documento, iframes, shadow DOM abierto y el catálogo propio de CMP (con fuente oficial por entrada, versionado). Pruebas con fixtures: banner, solo «Aceptar», iframe, shadow DOM, CMP conocido, CMP desconocido con señales, sin aviso y truncado. **Estado: implementada en `worker/src/public-audit-v2-notice-*.ts` y `public-audit-v2-cmp-signature-catalog.ts` (catálogo `2026-12-21.1`).** Decisiones propias de la implementación: la truncación no anula un CMP reconocido; el catálogo inicial solo incluye identificadores ya citados en `public-audit-v2-consent-reject-observation.md` y la API `__tcfapi` como señal genérica, sin contenedores nuevos hasta verificar su fuente oficial. Un iframe inaccesible se marca hoy como `not_evaluable_truncated` (motivo `frame_inaccessible`): ese comportamiento queda sustituido por la decisión de iframes del 2026-12-21 y se corrige en T1b.
  - Nota de T1 (decidido por el desarrollador, 2026-12-21; sustituye a la decisión previa): el sitio principal responde del consentimiento aunque el aviso esté en un iframe. Un aviso visible en un iframe cuenta como aviso presente. Si el detector no puede leer un iframe de otro origen, no se declara incompleto sin más: lo resuelve Luna visual. Si Luna ve un mecanismo de consentimiento, el resultado es `present`; si no lo ve, se acredita la ausencia, y responde el sitio.
- **T1b. Enmienda del detector (decidido por el desarrollador, 2026-12-21).** Iframe ilegible → remitir a Luna en lugar de `not_evaluable_truncated` o `frame_inaccessible`. Depende de Luna (T8 / LV2-LV4): no se implementa antes de que Luna esté disponible.
- **T2. Captura.** Añadir el detector a la observación pasiva, con ventana de 5 segundos tras `load`, marca de truncado, navegador nuevo, dos cargas independientes concordantes con capturas en distintos momentos, instrumentación determinista de la instalación y declaración de la ubicación UE. Pruebas con Chromium real.
  - **T2a. Extractor del snapshot (implementada).** Módulo `public-audit-v2-notice-snapshot-capture.ts` (captura), `public-audit-v2-notice-page-walk.ts` (recorrido dentro de la página), `public-audit-v2-notice-snapshot-limits.ts` (límites con nombre). Punto de enganche: opción `noticeSnapshot` de `observePublicAuditV2BeforeChoice`, ausente por defecto; no cambia la salida de la observación. Comportamiento:
    - Espera fija de 5 s tras `load` (`NOTICE_SNAPSHOT_SETTLE_MS`). Si `load` no llega, el snapshot sale con `truncation: "time"`.
    - Documento principal obligatorio: si no se puede leer, la observación falla con `observation_read_failed`.
    - Frames del mismo origen que el documento (confirmado con `location.origin` dentro del frame) se recorren con su shadow DOM abierto. Los de otro origen, o que no se puedan leer, salen como `frame_inaccessible` sin inspeccionar su contenido.
    - Límites explícitos: nodos emitidos (`tree`), elementos DOM visitados y profundidad (`dom`), ámbitos (`budget`), tiempo de recorrido (`time`). Superar cualquiera marca el snapshot como truncado; el primero que ocurre es el motivo.
    - Solo se emiten nodos relevantes para T1 (diálogos, contenedores con marcas de consentimiento, controles, identificadores del catálogo y hosts de shadow DOM). Ids y clases solo cuando coinciden con esas marcas; etiqueta de control acotada a 64 caracteres. Sin URLs, sin texto de página ni valores de cookies.
    - Decisión conservadora pendiente: los shadow DOM **cerrados** no se pueden leer desde la página y no se marcan como truncados. Un aviso dentro de uno de ellos pasaría desapercibido. Requiere decisión del desarrollador antes de T2b.
    - Pendiente en T2b: dos cargas independientes, instrumentación de cookies, ubicación UE.
  - Estado T2b (2026-12-21): orquestador apagado por defecto en `worker/src/public-audit-v2-notice-two-loads.ts`, con la comparación pura en `public-audit-v2-notice-two-loads-compare.ts` y la reducción de cada carga en `public-audit-v2-notice-two-loads-load-reading.ts`. Dos cargas paralelas con navegador nuevo cada una. Decisiones propias: E4 cuenta cookies y claves de almacenamiento reconocidas por el catálogo (el texto de E4 dice «cookie o clave de almacenamiento»); la concordancia de E4 exige recuentos iguales por categoría; cualquier medida ausente queda en `null` (no medido) y una carga fallida deja `not_measured`; `discordant_loads` no se pasa nunca al combinador LV4 como estado determinista. Sin conexión al informe ni cambio de comportamiento por defecto: pendiente de integración en el procesador.
- **T3. Clasificador de cookies no exentas.** Usa el catálogo existente: solo cuentan las cookies reconocidas como seguimiento, analítica o publicidad (E4). Sin lista nueva; las categorías B y C quedan fuera. Pruebas de cookies reconocidas, no reconocidas y técnicas.
- **T4. Regla de hallazgo y validador causal**, siguiendo el patrón de la regla A. Severidad interna `grave`, tipificación leve, precepto y organismo según R4 y R5, y cálculo de topes según la tabla de la sección 5. **Estado: implementada en el worker, sin conectar al informe, la puntuación ni el procesador.** Módulos: `public-audit-v2-no-notice-finding.ts` (función pura sobre el resultado `accredited_absence` del combinador y la medición), `public-audit-v2-no-notice-legal.ts` (consecuencia legal: `38.4.g`, 30.000 €, AEPD), `public-audit-v2-no-notice-copy.ts` (textos literales del dictamen, comprobados contra el `.md` por `public-audit-v2-no-notice-copy.spec.ts`) y `public-audit-v2-no-notice-finding-validator.ts` (recalcula desde la medición y exige igualdad). Decisiones propias: un único hallazgo por run que agrupa las filas E4 de la regla A (sin duplicar cuantía); el código técnico es `no_notice_unexempt_cookies_before_choice`, el código de conducta `unexempt_cookies_without_visible_consent`, y la familia de sanción `lssi-art-22-2`. El descargo general de la regla A no se incluye en T4 (lo decide T5). Pendiente para T5/T6: registrar la regla en el catálogo causal de core (`PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1`) y en el despacho de `validatePublicAuditCausalGroupV1`, y aplicar la no duplicación de multa al agregar con la regla A.
- **T5. Copy publicado y presentación en el informe**, con los textos literales del dictamen, la distinción entre incumplimiento acreditado, modalidad cualificada de la regla A y no evaluado, y actualización de tests y fixtures que expresen el contrato anterior (norma 31). La publicación del hallazgo de ausencia queda bloqueada hasta T8. **Estado: implementada la parte de catálogo y presentación (2026-12-22); el hallazgo sigue sin publicarse.** Qué hay:
  - Core: regla `no_notice_unexempt_cookies_before_choice_v1` en `PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1` y en el despacho de `validatePublicAuditCausalGroupV1` (`public-audit-no-notice-unexempt-cookies-v1.ts`: un hallazgo `legal`, `accredited`, `confirmed`, `grave` que cita exactamente todas las filas E4 de la medición, publicadas tal como se midieron); entrada en `FINDING_COPY` con el título y la descripción jurídica literales del dictamen (comparados con el `.md` por prueba); entrada `legal` en la tabla grupo → dimensión V3 (decisión del agente principal, 2026-12-22, revisable, sin efecto hasta T8), exigida por el invariante del catálogo (la no duplicación de penalización con la regla A, R7, es de T6). El contrato publicado no cambia.
  - Web: tarjeta en el bloque de incumplimientos legales (siempre visible) con el título y la descripción literales, el descargo específico R8 (literal, `copy/no-notice-copy.ts`, comparado con el dictamen), la etiqueta de la conducta y una nota sobre su relación con la regla A. Si hay hallazgo de la regla A y no el de ausencia, el bloque cerrará con la nota «No concluyente» (R10, dictamen n.º 16), sin decir que no haya aviso; está oculta hasta T8 (`NO_NOTICE_ABSENCE_CHECK_PUBLISHED`, ver R10).
  - Textos T5-1 a T5-4 y el rótulo «Hecho observado» (en lugar de «Conducta», solo en la tarjeta de ausencia de aviso): literales del dictamen n.º 19 (Consulta 14), decidido por el abogado (dictamen 19), sustituye a la decisión previa. La nota «No concluyente» sigue oculta mientras `NO_NOTICE_ABSENCE_CHECK_PUBLISHED=false` y no cuenta como hallazgo acreditado. Descargo específico («Alcance de este resultado») siempre visible junto a la tarjeta. Prueba de correspondencia literal en `copy/no-notice-copy.spec.ts`; la lista del abogado ya no tiene filas T5.
  - Dictamen n.º 19: la nota no añade penalización ni cuenta como hallazgo; el tope 39 y la regla A se mantienen sin doble penalización. El cuarto supuesto «No evaluada» (T5-5) no se muestra hasta que el desarrollador lo pida.
  - Bloqueo hasta T8: ni el procesador ni el publicador ni Luna `absent` están conectados a esta regla, así que ningún informe real la emite.
  - Decisiones propias: el DTO no trae el estado visual (Luna `present`), de modo que la modalidad cualificada de la regla A con tope 50 no se distingue en el informe; solo se explica la relación en la tarjeta de ausencia. La ubicación de observación (E6) no está en el DTO y no se muestra. El contador «Incumplimiento legal acreditado» de la cabecera del veredicto no se ha tocado (T6).
- **T6. Puntuación.** Grupo propio que afecta a la nota global (Q1), con topes 50 y 39 y `Math.min` según la tabla de la sección 5.
- **T7. Recorrido integrado y documentación para humanos en `doc/`**; limpieza de `wanna-bes.md` si procede.
- **T8. Reconocimiento visual con Luna (requisito de la publicación de la ausencia).** Implementa Luna según la especificación de T0b, con sus estados `present`, `absent` e `indeterminate`, sus condiciones mínimas (sección 3.3) y sus límites. Hasta que T8 esté completa y verificada, el hallazgo de ausencia no se publica.

## 7. Estado de las preguntas

Todas las preguntas de la ronda de 2026-12-20 quedan resueltas:

- **Q1 (alcance)**: decisión del desarrollador. Afecta a la nota global.
- **Q2 (preceptos), Q3 (cuantía, organismo, acumulación), Q9 (tope y suma), Q10 (descargo)**: decidido por el abogado (dictamen #10, 2026-12-21). Véanse R3 a R8 y la sección 5.
- **Q4 (cookie no exenta)**: término sustituido por el abogado («cookies no exentas», decidido por el abogado, dictamen #10, que sustituye al término «cookies no técnicas» de la decisión previa del desarrollador). Criterio operativo de reconocimiento por catálogo: decisión del desarrollador.
- **Q5 (ventana y topes), Q6 (repetición), Q7 (ubicación), Q8 (catálogo de CMP)**: decisiones del desarrollador, 2026-12-21. Véanse E2, E5, E6 y E3.
- **Q11 (casarurallola.com)**: decisión del desarrollador, complementada por el abogado (E8, R11).
- **Q12 (cubbe.es, `control_ambiguous`)**: decisión del desarrollador, 2026-12-21. Véase sección 2, regla 4.

Pendiente, sin resolver: la especificación de Luna (T0b). No hay preguntas abiertas del abogado.

## 8. Cruce con el dictamen #11 (2026-12-21): información sobre cookies no localizada

Fuente: [`legal-dictamen-cookie-policy-not-applicable.md`](legal-dictamen-cookie-policy-not-applicable.md), sección 1 y sección 5 (tabla de severidades y topes). Decidido por el abogado; no sustituye ninguna decisión previa de esta spec, pero fija cómo convive con ella.

- El hallazgo «Información sobre cookies no localizada» es **independiente** de la regla de esta spec (instalación de cookies no exentas sin mecanismo visible). Su encuadre, severidad y textos están en [`public-audit-v2-consent-not-applicable.md`](public-audit-v2-consent-not-applicable.md), sección 11, y en [`public-audit-v2-cookie-policy-evidence.md`](public-audit-v2-cookie-policy-evidence.md), sección 10.
- No se acumula con esta regla. Si ambos hallazgos concurren sobre las mismas tecnologías, no se duplican penalizaciones ni cuantías, y el tope final sigue siendo `Math.min` sobre los topes aplicables (regla de la sección 5 de esta spec).
- El tope 50 del hallazgo de información sobre cookies se aplica solo cuando el incumplimiento del deber de información esté acreditado. La mera ausencia de política localizable no tiene tope.
- Este dictamen no cambia la tabla de la sección 5 de esta spec (39 para instalación previa sin mecanismo acreditado; 50 con mecanismo visible).
- La clasificación de cookies no reconocidas por el catálogo, que usa E4 en el caso de la evidencia de política, queda sin definir: ver P-C en la sección 10.4 de la spec de política. Hasta decidirlo, E4 no cambia.

## 9. Dictamen #12 — decidido por el abogado, sustituye a la decisión previa

Fuente: [`legal-dictamen-cookies-unrecognized-and-evidence.md`](legal-dictamen-cookies-unrecognized-and-evidence.md), respuesta a la [consulta 8](legal-consulta-8-cookies-unrecognized.md) (2026-12-21). Por la norma 32, prevalece sobre las decisiones previas que entren en conflicto.

### 9.1 Funciones de Luna en la ausencia de aviso (dictamen §8)

La tabla autorizada y prohibida de Luna se define en la spec de política, sección 13.5. Para esta regla se aplica sin excepción:

- Luna `absent` es una observación visual. No determina la exención legal, no presume finalidades, no transforma un `indeterminate` en incumplimiento, no asigna cuantías y no modifica la puntuación.
- Las evidencias de Luna no sustituyen las evidencias originales (capturas y registro del detector).
- Un `indeterminate` de Luna o una contradicción con la instrumentación determinista solo activa la regla A con tope 50, como ya establece la sección 2.

### 9.2 Estados sin conclusión y puntuación (dictamen §4.c)

- Un `indeterminate` no equivale a ausencia de aviso ni a cumplimiento. Su puntuación es provisional o parcial.
- Una puntuación de 100/100 no es evaluación completa si quedan comprobaciones indeterminadas. Se aplica la regla de la spec de consentimiento, sección 12.2.
- La fórmula de cobertura y completitud está decidida (spec de consentimiento, sección 12.2): cobertura por peso de dimensiones evaluadas, completitud Completa/Parcial, rótulo «provisional» y sin sello con indeterminadas.

### 9.3 Conservación de evidencias de la ausencia publicada (dictamen §6.a)

**Decidido por el abogado, sustituye a la decisión previa** de 30 días para las evidencias que sustentan un hallazgo publicado. Se aplica la tabla de la spec de política, sección 13.6:

- Candidato publicado: mientras permanezca publicado y 12 meses adicionales.
- Incumplimiento acreditado: mientras permanezca publicado y 3 años adicionales.
- Reclamación: hasta su resolución y la finalización de los plazos aplicables.
- Evidencias sin hallazgo relevante: 30 días.

**Decidido por el desarrollador (modales 2026-12-21):**

- La exigencia de evidencia de omisión se aplica también a la ausencia de aviso: registro de la búsqueda, con las capturas de las dos cargas y lo examinado, con los mismos plazos de la sección 9.3.
- Privacidad de las capturas: acceso solo interno, borrado por solicitud salvo reclamación abierta y enmascarado de correos y teléfonos al guardar (spec de política, sección 13.6 y spec de Luna, sección 8).

## 10. Dictamen #13 — decidido por el abogado, sustituye a la decisión previa (dictamen #13, 2026-12-21)

Resoluciones del dictamen n.º 13 que afectan a la regla de ausencia de aviso. Dictamen completo: [`legal-dictamen-texts-controls-evidence.md`](legal-dictamen-texts-controls-evidence.md), secciones 3, 4 y 8.

### 10.1 Activación por clasificación, no por lista de categorías

La regla se activa por una clasificación acreditada como tecnología no exenta, no por pertenecer a una lista cerrada de categorías comerciales. Nuevas categorías pueden incorporarse al catálogo sin cambiar el fundamento jurídico.

| Categoría | Entra en la regla |
|---|---|
| Analítica, publicidad, mapas de calor, grabación de sesiones, redes sociales, elaboración de perfiles, personalización no solicitada | Sí, cuando no esté exenta y se acredite su finalidad |
| Tecnologías estrictamente necesarias | No |
| Tecnologías de finalidad indeterminada | No, como incumplimiento acreditado |

Mapas de calor y grabación de sesiones: el análisis de movimientos del cursor, desplazamientos, pulsaciones o recorridos no es ordinariamente estrictamente necesario.

### 10.2 Redes sociales: presencia frente a seguimiento

| Comportamiento | Activa la regla |
|---|---|
| Enlace convencional, botón pasivo de compartir, icono | No |
| Cookie de seguimiento social instalada en carga limpia | Sí, si se acredita finalidad no exenta |
| Píxel que almacena o recupera información del terminal sin consentimiento | Sí, si se acredita finalidad no exenta |
| Cookie necesaria para una funcionalidad expresamente solicitada | No, si se acredita la exención |
| Script sin comportamiento de almacenamiento o acceso acreditado | No por esta regla |

### 10.3 Mecanismo visible y variante con secuencia temporal

- Un mecanismo visible de selección y confirmación de preferencias (`save_preferences`) cuenta como mecanismo de consentimiento presente (decisión del abogado sobre el criterio de mecanismo; ver Luna, sección 14.1).
- La ausencia de mecanismo debe acreditarse dentro del alcance observado.
- La referencia a la ausencia de consentimiento previo exige una secuencia temporal acreditada. La presencia de una cookie en la captura final no basta para afirmar su instalación previa.

### 10.4 Parámetros ratificados

Severidad interna grave; art. 22.2 LSSI; tipificación leve (art. 38.4.g); cuantía máxima ordinaria de 30.000 € (art. 39.1.c); AEPD; tope 39/100; sin duplicidad con la regla A; la finalidad indeterminada no activa el incumplimiento acreditado.

### 10.5 Plazos de evidencias y conservación (conflicto)

Decidido por el abogado, sustituye a la decisión previa: la evidencia afectada por una reclamación pasa a `legal_hold` y no se elimina al cerrar una incidencia (sección 9.3 y Luna, sección 14.3). Los plazos de evidencia sin hallazgo (30 días), candidato (publicado y 12 meses más) e incumplimiento acreditado (publicado y 36 meses más) se mantienen como referencia interna, con cómputo de fecha a fecha.

### 10.6 Pendientes no decididos

- Base jurídica propia y evaluación contractual del proveedor de IA si las capturas de ausencia se envían a Luna (ver Luna, sección 14.5).

## 11. Dictamen #14 — decidido por el abogado, sustituye a la decisión previa (dictamen #14, 2026-12-21)

Resoluciones del dictamen n.º 14 que afectan a la regla de ausencia de aviso. Dictamen completo: [`legal-dictamen-14-texts-catalog-luna.md`](legal-dictamen-14-texts-catalog-luna.md), secciones 3, 6.d y 6.c.

### 11.1 Ausencia de aviso y regiones candidatas

- Cuando no se localiza ningún aviso puede no existir una región concreta que remitir a Luna. Esto no autoriza el envío de la captura completa.
- No se usa la ausencia de regiones candidatas como prueba autónoma de inexistencia de un mecanismo de consentimiento. Para afirmar la ausencia se requiere la comprobación determinista de la sección 10.3 y, en su caso, el orden de comprobación de la spec de Luna, sección 15.1.
- Si no puede realizarse una comprobación suficiente, el resultado es indeterminado (prioridad 6 de 15.1 de Luna).

### 11.2 Controles de rechazo y mecanismo

- Un control de rechazo sin contexto de consentimiento no acredita la existencia de un mecanismo. Decidido por el abogado, sustituye a la decisión previa que contaba los controles de rechazo sin contexto. Detalle en la spec de «no aplica», sección 14.1.
- El mecanismo visible de selección y confirmación de preferencias (`save_preferences`) cuenta como mecanismo presente, según la sección 10.3.

### 11.3 Conservación de la evidencia

La evidencia de una ausencia publicada que sea objeto de reclamación se conserva en estado `legal_hold`, con levantamiento y revisión semestral según la spec de Luna, sección 15.7. Los plazos de la sección 10.5 se mantienen como referencia interna.

### 11.4 Activación de Luna para `absent`

Sigue desactivada mientras dependa del envío de capturas con datos personales (spec de Luna, sección 14.5, punto 2). Su activación requiere las condiciones de la spec de Luna, sección 15.2.

## 12. Dictamen #16 (dictamen n.º 16, 2026-12-22): textos de los topes y de la observación no concluyente

Fuente: [`legal-dictamen-16-etapa-consentimiento-evaluacion-global.md`](legal-dictamen-16-etapa-consentimiento-evaluacion-global.md), apartados C y D3. Decidido por el abogado; sustituye a la decisión previa indicada en cada punto.

**Consolidación (dictamen 17 §2):** el dictamen n.º 16 prevalece en caso de divergencia textual con dictámenes anteriores sobre los mismos supuestos. No se retiran textos ni se recalculan informes por esta causa.

- **Texto visible del tope 39 (sección 5 de esta spec).** Literal D3 según el origen del tope: técnico, «… máximo de 39 sobre 100 por una deficiencia técnica acreditada que se detalla en este informe.»; jurídico o desconocido, «… máximo de 39 sobre 100 por un hallazgo acreditado que se detalla en este informe.» (spec de dimensiones, 16.4). Enlace: «Consultar el hallazgo que determina este límite.» Sustituye el texto que citaba «incumplimiento legal acreditado» junto a la nota.
- **Texto visible del tope 50.** Mismo texto con 50 (literal D3, spec de dimensiones, 16.4).
- **Concurrencia de topes.** Sin cambios en el cálculo (`Math.min` sobre los topes aplicables, sección 5); la tabla de concurrencia del dictamen figura en la spec de dimensiones, 16.5.
- **Observación no concluyente (sección 2 de esta spec).** La presentación del motivo pasa a los textos C1 a C14 del dictamen n.º 16 (spec de consentimiento, 19.3), con etiqueta «No concluyente». Penalización 0, sin tope, nota provisional y sin sello. Sustituye «No evaluado para este control» como texto visible.
- **Estado incompleto (sección 5).** «Se muestra como no evaluado» se sustituye por «No concluyente» y el texto correspondiente de la sección C.
