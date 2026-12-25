# Hallazgos legales de rastreadores antes de elegir (E4-3, motor V2)

Estado: regla A implementada en `apps/desarrollo-seguro/core/src`. Regla B bloqueada, pendiente de decisión del desarrollador. Revisión jurídica de la regla A realizada; el desarrollador activó V2 en producción desde el 2026-12-17.

Fuente transversal: [`agentic-guidelines/legal-evidence-and-sanctions.md`](../legal-evidence-and-sanctions.md). Base de cookies: [`legal-cookie-audit.md`](legal-cookie-audit.md).

## Alcance

Convierte hechos de navegador medidos antes de cualquier elección (E4-1, filas `cookie` y `web_storage` de la fase `before_consent`, checkpoint `initial`) en hallazgos legales acreditados. Solo cubre la regla A. No cubre hallazgos técnicos, ni consentimiento posterior al rechazo, ni la interpretación del CMP. El consentimiento posterior al rechazo tiene su propia regla, derivada de esta: [`public-audit-v2-legal-tracker-after-reject.md`](public-audit-v2-legal-tracker-after-reject.md).

## Regla A: `tracker_storage_before_choice_v1`

Código de hallazgo: `tracking_storage_before_choice`. Clasificación `legal`, fase `before_consent`, estado `accredited`, certeza `confirmed`, severidad `grave`.

Una fila de medición cualifica cuando cumple todo lo siguiente:

- Tipo `cookie` o `web_storage`.
- Fase `before_consent`, checkpoint `initial`, en cualquier rama (`reject` o `accept_withdraw`).
- `recognition` no nula, `origin: "curated"`, `providerId` no nulo y categoría `analytics`, `advertising`, `heatmap` o `social`.

Reglas de agrupación:

- Un hallazgo por `providerId`, ordenado por proveedor.
- Cita las filas del proveedor de todas las ramas donde aparecen antes de elegir. Basta una rama para acreditar el hallazgo; si aparece en ambas, se citan las dos.
- La condición de primera o tercera parte no exime: una cookie de primera parte reconocida como seguimiento también cualifica.

Excepción (decisión del desarrollador, 2026-12-17): los proveedores `google-tag-manager` y `matomo-cloud` no cualifican aunque su categoría sea `analytics`. Un gestor de etiquetas no prueba por sí solo la finalidad de lo que carga, y Matomo puede configurarse como medición anónima exenta de consentimiento. Sus filas se siguen publicando como hechos medidos. Mientras no haya revisión jurídica, la duda sobre la exención se resuelve sin infracción. Lista en `PUBLIC_AUDIT_TRACKER_STORAGE_EXEMPTION_CANDIDATE_PROVIDERS_V1`. Los demás proveedores de analítica (Google Analytics, HubSpot, Adobe Analytics, Yandex Metrica) siguen cualificando.

### Finalidad no determinada (dictamen jurídico, 2026-12-18)

Lo acreditado no depende solo de que el proveedor esté en el catálogo: se mira la finalidad de cada cookie o clave. Una lista cerrada y versionada (`PUBLIC_AUDIT_TRACKER_STORAGE_PURPOSE_UNDETERMINED_NAMES_V1`, en `public-audit-tracker-storage-purpose-undetermined-v1.ts`) marca los nombres cuya finalidad no está determinada:

- Hotjar: `_hjClosedSurveyInvites`, `_hjDonePolls`, `_hjMinimizedPolls` (estado de encuestas).

Las comprobaciones técnicas de Hotjar (`_hjCookieTest`, `_hjLocalStorageTest`, `_hjSessionStorageTest`, `_hjTLDTest`) no están en la lista y sí generan hallazgo (ampliación del dictamen, 2026-12-18, decisión del desarrollador): no son exentas aunque no guarden identificador, porque lo determinante es la necesidad estricta para el servicio solicitado por el usuario, no la función técnica ni la duración.

Decisión jurídica 2026-12-18 (ampliación): las comprobaciones técnicas de Hotjar (`_hjCookieTest`, `_hjLocalStorageTest`, `_hjSessionStorageTest`, `_hjTLDTest`) **no están en la lista y sí generan hallazgo**. `_hjSessionStorageTest` es una comprobación que el código de seguimiento escribe en `sessionStorage` (valor habitual `1`, duración inferior a 100 ms). Fundamento: art. 22.2 LSSI y art. 5.3 ePrivacy. Lo determinante es si el almacenamiento es estrictamente necesario para el servicio que pide el usuario, no si la herramienta de analítica funciona sin él. El CEPD aclara que no hay duración mínima, cantidad mínima ni exigencia de dato personal, así que que solo guarde un `1` o se elimine al instante no es una exención. La clave se reconoce como cualquier cookie de Hotjar con el mismo nombre (ver `public-audit-v2-browser-before-choice-facts.md`, «Reconocimiento de rastreador»).

Criterio: una fila cuyo nombre (cookie `name`, almacenamiento web `keyName`) coincide con la lista de su proveedor, tras normalizar a minúsculas, no cualifica para la regla A ni para `tracker_storage_after_reject_v1`. No es una exención: su finalidad simplemente no está determinada. La exclusión se aplica en la función compartida de reconocimiento de almacenamiento (`recognizedNonNecessaryTrackerProviderIdV1`), que usan ambas reglas. Las peticiones de terceros no se ven afectadas, porque no tienen nombre de cookie.

Estas filas siguen publicándose como hechos medidos, igual que Google Tag Manager y Matomo Cloud, sin hallazgo. Los identificadores de seguimiento de Hotjar (por ejemplo `_hjSessionUser_*`, `_hjSession_*`) siguen generando hallazgo. El nombre de una lista aplica solo a su proveedor: el mismo nombre reconocido bajo otro proveedor no se excluye.

No cualifican: `origin: "seed"` (categoría sin clasificar), filas sin reconocimiento (cookies técnicas o exentas, que el catálogo no reconoce como seguimiento), filas de otra fase o checkpoint, peticiones de terceros, y las filas de finalidad no determinada anteriores.

### Base legal

Desde `legal-cookie-audit.md`, fila «Instalar o acceder a cookies no exentas antes del consentimiento»:

- Precepto: LSSI art. 22.2. Fuente primaria `es-lssi` (`es-lssi-v1`, texto consolidado del BOE) en `public-audit-source-catalog-v2.ts`.
- Tipificación: art. 38.4.g, calificada como leve por el texto vigente.
- Multa: máximo legal de 30.000 € según art. 39. No hay mínimo legal en este precepto; el informe no muestra un mínimo.
- Competencia: AEPD, art. 43.1.
- «Vía institucional de actuación: de oficio o mediante denuncia, según las competencias y circunstancias del caso.» (`ex_officio_or_complaint`; dictamen 40, B2).
- La cuantía se muestra como máximo legal previsto para este tipo de infracción, no como multa impuesta, y no se acumula automáticamente con otros hallazgos.
- El bloque legal requiere que resulte aplicable la legislación española. La mera accesibilidad de una web desde España no resulta suficiente para determinarlo.

La consecuencia publicada (`legalConsequences`) se construye en `public-audit-tracker-storage-legal-basis-v1.ts` y pasa el parser real de consecuencias legales.

## Regla B: `tracker_request_before_choice_v1` (bloqueada)

No se implementa. Motivo: ni `legal-evidence-and-sanctions.md` ni `legal-cookie-audit.md` definen un precepto para una petición a un tercero reconocido antes de elegir sin cookie propia. La tabla de cookies solo cubre peticiones posteriores al rechazo. Las menciones a RGPD arts. 5, 6, 7 y 25 y LOPDGDD son de evaluación condicional, sin supuesto ni sanción documentados para esta conducta.

Las peticiones posteriores al rechazo sí tienen regla propia, sin precepto ni multa, publicada solo como candidato (revisión jurídica de redacción concluida el 2026-12-18): [`public-audit-v2-tracker-request-after-reject.md`](public-audit-v2-tracker-request-after-reject.md). No resuelve la regla B.

Pregunta abierta: ¿una petición con parámetro identificador (`hasIdentifierParam`) a un proveedor reconocido, antes de elegir, debe ser un incumplimiento autónomo con base RGPD/LOPDGDD, o solo corroborar el hallazgo de la regla A?

## Identificador transmitido antes de elegir (acreditado y candidato)

Solo con la medición sin cookies activa (`DS_PUBLIC_AUDIT_V2_BROWSER_COOKIELESS_ENABLED`: apagada por defecto en código y activa en producción desde el 2026-12-18). Dos reglas sobre las mismas filas publicadas de `before_consent`, disjuntas por prueba:

- `tracker_identifier_before_choice_v1` (acreditado, código `tracking_identifier_before_choice`): prueba «almacenado» (`stored`) o «ambas» (`both`). Mismo fundamento y consecuencia que la regla A (LSSI 22.2, 38.4.g, 39.1, 43.1; sin acumulación). Conducta `tracker_identifier_without_consent`.
- `tracker_identifier_candidate_before_choice_v1` (candidato, código `tracking_identifier_candidate_repeated`): prueba «repetido». Sin precepto, sin multa y fuera del resumen y de la nota.

Especificación, criterios y pendientes (variante tras rechazar, ampliación de finalidad no exenta, decisión sobre la nota y mecanismo de acceso): [`public-audit-v2-cookieless-identifier-tracking.md`](public-audit-v2-cookieless-identifier-tracking.md), secciones «Acreditado antes de elegir» y «Pendiente tras el hallazgo acreditado».

## Validación causal

`validatePublicAuditCausalGroupV1` recalcula el hallazgo desde la medición. Acepta el grupo solo si:

- El hallazgo es legal, acreditado, confirmado, de fase `before_consent` y código `tracking_storage_before_choice`.
- Sus `evidenceRefs` coinciden exactamente con las filas de un proveedor que la medición acredita, y las del grupo también.
- Severidad, fuentes y base legal coinciden con el cálculo.
- Cada fila publicada es `cookie` o `web_storage`, con el mismo hostname y el mismo reconocimiento (origen, proveedor, categoría) que la medición.

## Criterios de aceptación

1. Una cookie curada de analítica antes de elegir produce un hallazgo legal por proveedor con su base `es-lssi`.
2. Filas de ambas ramas del mismo proveedor se citan en un único hallazgo.
3. Solo afecta a las categorías analytics, advertising, heatmap y social con origen curado. Seed, sin reconocimiento, otra fase, checkpoint distinto, peticiones y los proveedores con posible exención (`google-tag-manager`, `matomo-cloud`) no producen hallazgo.
3b. Finalidad no determinada: una cookie `_hjDonePolls` de Hotjar sola no produce hallazgo y sigue medida. Una cookie `_hjCookieTest` de Hotjar sí produce hallazgo. Una cookie `_hjSessionUser_123` de Hotjar produce hallazgo, y si aparecen ambas el hallazgo cita las dos filas de Hotjar. El nombre `_hjDonePolls` bajo otro proveedor sí produce hallazgo. La coincidencia no distingue mayúsculas (`_HJDONEPOLLS` no produce hallazgo).
4. El validador rechaza severidad alterada, referencias incompletas, reconocimiento o hostname publicado distintos, filas medidas ausentes y clasificación no legal.
5. Un hallazgo legal acreditado sin consecuencia legal hace fallar el parseo del informe.
6. La consecuencia legal y el copy pasan el parser real; la rúbrica da 50 con severidad `grave`.

## Integración en el worker (E4-4)

- Integrada en `assemblePublicAuditBaselineAggregateV2` mediante `public-audit-before-choice-legal-findings-v2.ts`: un hallazgo por proveedor, grupo de hechos, consecuencia `es-lssi` y `summaryCode: "confirmed_legal_violation"`.
- Se publica solo cuando el procesador con navegador adjunta hechos de la observación antes de elegir. Procesador con navegador: [`public-audit-v2-browser-processor.md`](public-audit-v2-browser-processor.md).
- El parser de consecuencias no tiene campo para la tipificación «leve». La calificación se presenta solo en el bloque legal común de «Alcance jurídico y metodología» (texto fijo `PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1`), sin tabla por precepto. El artículo de obligación (22.2) se registra en esta especificación.
- Estado: la composición del worker ya ensambla la regla A (`public-audit-before-choice-legal-findings-v2.ts`, invocado desde `public-audit-baseline-aggregate-v2.ts`). Se activa cuando el procesador con navegador está registrado, lo que ocurre en producción desde el 2026-12-17 (`DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED=true` por defecto en Compose).

## Decisión del desarrollador (2026-12-16)

- La regla A es una **infracción acreditada**: cookies o almacenamiento de rastreo detectados antes de cualquier elección de consentimiento, sin interactuar con el aviso, en un navegador limpio. Su severidad sigue siendo `grave` (mínimo del modelo para hallazgos acreditados).
- Regla B (peticiones sin cookie propia): solo hecho medido; hay que evaluar si la petición lleva identificador o datos del usuario o ejecuta algo.
- **Requisito futuro, parcialmente implementado:** tras rechazar el consentimiento, las cookies de rastreo deben eliminarse; si persisten, es otra infracción. Esa comprobación está implementada (reglas «tras rechazar» de cookies y almacenamiento, ver «Hallazgos legales tras rechazar» en `doc/public-audit-v2-legal-tracker-findings.md`). No está implementado el cambio a métodos sin cookies (scripts que siguen enviando datos). Exige interactuar con el aviso, lo que la primera entrega excluyó expresamente: necesita toma de requisitos propia (una pregunta por turno) antes de especificarse.

## Revisión jurídica 2026-12-16: descargos y calificación

Decisión del desarrollador. La regla A sigue siendo una infracción acreditada. No cambia qué se detecta ni la severidad del modelo. Cambia cómo se presenta. Esta sección sustituye a los textos anteriores de la regla A donde se opongan.

### Separación de severidad y calificación legal

- La severidad del modelo (`grave`) es un **criterio interno del informe**. Se muestra con esa etiqueta exacta: «Severidad del informe (criterio interno)». Afecta a la nota (rúbrica), no a la calificación legal.
- La calificación legal se muestra una sola vez, en el bloque común de «Alcance jurídico y metodología», dentro del texto fijo «Calificación legal: infracción leve, artículo 38.4.g de la LSSI».
- Ningún texto publicado usa «grave», «graves» o «gravedad» como adjetivo o sustantivo de la infracción. Los textos de nota interna (límites por severidad, grupos de hechos de la rúbrica) usan «Severidad del informe (criterio interno)».
- La cuantía sigue siendo máximo legal de 30.000 € (art. 39.1). La cuantía final depende de los criterios del art. 40 y no hay resolución. La competencia es de la AEPD (art. 43.1).

### Vocabulario de conducta

- Se habla de **instalación observada** de cookies o almacenamiento de seguimiento antes de cualquier elección de consentimiento.
- No se usa «acceso» como conducta publicada. El código interno `tracker_storage_without_consent` no cambia.

### Descargo visible

Cada hallazgo legal de la regla A muestra, junto a su calificación:

1. Fecha de observación: la del `observedAt` de las filas medidas que cita el hallazgo, en UTC.
2. Condiciones de medición: navegador de perfil limpio, sin historial ni cookies previas; observación pasiva, sin interactuar con el aviso de cookies.
3. Texto fijo (dictamen 40, B2; sustituye al anterior): «El precepto, la calificación jurídica y la autoridad competente se muestran como referencia metodológica de DesarrolloSeguro. Este resultado no constituye una resolución administrativa ni determina por sí solo la imposición de una sanción.»

Si el `observedAt` no se encuentra en la evidencia citada, el descargo lo indica expresamente («Fecha de observación no disponible»). No se usa una fecha por defecto.

La sección «Cookies, almacenamiento y terceros antes de elegir» muestra las mismas condiciones de medición y la fecha de observación. La sección del estado observado tras rechazar muestra la fecha, pero no estas condiciones: niegan haber interactuado con el aviso y en esa fase hubo un clic de rechazo.

### Textos aprobados tras rechazar y del bloque (dictamen 39, 2026-12-24)

En las tarjetas de la fase `rejected` (hallazgos y candidatos legales), «No se interactuó con el aviso de cookies.» se sustituye por uno de estos literales; la primera frase de las condiciones se conserva:

| Caso | Literal |
| --- | --- |
| `tracking_storage_appears_after_reject` con nombre observado en las filas citadas de la fase `rejected` | «Después de seleccionar «Rechazar», se observó la instalación o transmisión de [tecnología o identificador] durante el periodo de comprobación.» El marcador se rellena solo con los nombres de cookie o clave del informe. |
| Cualquier otro hallazgo acreditado, o instalación sin nombre (incluidos `persists`, que ya existía antes, y `tracking_identifier_after_reject`, cuyo identificador no se publica) | «Después de que el robot seleccionara «Rechazar», se observó el comportamiento indicado en este hallazgo durante el periodo de comprobación.» |
| Candidato legal (finalidad o titular sin confirmar) | «La observación describe el comportamiento detectado después del rechazo y no determina por sí sola la finalidad jurídica de la tecnología observada.» |

Bloque: «Hallazgos jurídicos acreditados según los criterios de DesarrolloSeguro», con la explicación «La evidencia conservada permite describir un hecho concreto y relacionarlo con el requisito jurídico indicado. La calificación administrativa definitiva corresponde, en su caso, a la autoridad competente.». Cada tarjeta acreditada empieza con «Se ha acreditado un hecho incompatible con el requisito indicado en este informe.». El rótulo de nivel es «Hallazgo jurídico acreditado» y el del recuento «Hallazgos jurídicos acreditados» (derivados del recuento aprobado «3 hallazgos jurídicos acreditados»).

Informes ya publicados: el informe guarda códigos, no textos; el web resuelve el copy vigente al mostrarlo, así que los informes antiguos se ven con los textos aprobados. No se recalculan ni se reescriben datos.

### Sin calificación administrativa ni gravedad sancionadora (dictamen 39, p.2)

Decidido por el abogado, sustituye a la decisión previa (2026-12-16 y norma 19 de `AGENTS.md`). Fuente: [`legal-dictamen-39.md`](legal-dictamen-39.md), p.2. Sustituye a los apartados de esta especificación que piden calificación («infracción leve»), tipificación, multa u organismo sancionador en los textos publicados de V2:

- Las descripciones citan el artículo como requisito: «Requisito indicado: artículo 22.2 de la LSSI.».
- El bloque común empieza con «La evidencia conservada permite describir un hecho concreto y relacionarlo con el requisito jurídico indicado. La calificación administrativa definitiva corresponde, en su caso, a la autoridad competente.» y conserva la frase de severidad interna y la de aplicabilidad de la legislación española.
- Ausencia de aviso: los párrafos de calificación y sanción del dictamen #10 se sustituyen por ese literal; «Información insuficiente…» también.
- La tarjeta muestra «Requisito indicado: [norma], art. 22.2.», sin «Clasificación» ni condiciones de cuantía.
- Informes anteriores: conservan sus datos (38.4.g, importes) y los parsers los aceptan; se presentan con el texto nuevo, sin recalcular.
- Se mantienen: «Observación pasiva…» (solo sin clic) y «No se ha observado un incumplimiento en las comprobaciones realizadas.» (dictamen 41, p.3). Dictamen 40, B2: tras rechazar se dice «Observación posterior a la elección de rechazo…», y «no cuentan como infracción» no se usa; los pendientes dicen «No se ha observado un incumplimiento en las comprobaciones realizadas. Este resultado queda pendiente y no se publica como hallazgo jurídico acreditado.»

Criterios: (a) ningún texto de hallazgo acreditado de V2 contiene «infracción», «incumple», «multa», «sanción», 38.4.g, 39.1.c, 43.1 ni importes; (b) un informe con consecuencia 38.4.g muestra el requisito 22.2.

### Presentación del bloque común (2026-12-18)

- El texto publicado de cada hallazgo legal conserva el bloque jurídico común íntegro (`PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1`, en `public-audit-published-copy-v1.ts`). El dato no se recorta.
- La lista de hallazgos muestra solo la descripción propia del hallazgo: `removePublicAuditLegalConsequenceBlockV1` separa el bloque sin duplicar su texto.
- El bloque completo se muestra una sola vez, en la sección «Alcance jurídico y metodología». Ahí es el único aviso de cuantía.
- No se muestra importe por hallazgo ni sumas. La línea «Multa máxima prevista» por precepto se elimina porque el bloque común ya la cubre; la cuantía es el máximo legal por tipo de infracción y no se acumula automáticamente con otros hallazgos.
- Criterios de aceptación de esta presentación: (a) ningún hallazgo de la lista contiene «Calificación legal» ni «no se acumula»; (b) el bloque aparece una vez en el informe; (c) el dato publicado contiene el bloque íntegro; (d) no aparece «Multa máxima prevista» en ningún hallazgo.

### Bloque común de «Alcance jurídico y metodología» (2026-12-18)

Componente `LegalReportCommonBlock` (`public-audit-report-legal-common-block.tsx`), con sus datos en `getLegalReportCommonFacts` (`public-audit-report-legal-common-facts.ts`). Se muestra una sola vez, dentro de la sección «Alcance jurídico y metodología», solo si hay consecuencias legales. Campos usados, todos ya publicados en el informe:

- **Fecha de observación:** el `observedAt` más temprano de las evidencias citadas por los hallazgos de clasificación `legal` (`measurementObservedAt`), en UTC. Si ninguna evidencia citada tiene fecha, se usa `completedAt` de la auditoría y se indica expresamente que es la fecha de finalización. Si tampoco hay fecha válida, muestra «Fecha de observación no disponible en el informe». Nunca se inventa una fecha.
- **Versión de metodología:** `deterministicRulesVersion` (reglas) y `rubricVersion` (rúbrica), mostrados con su código.
- **Referencias de evidencia:** `evidenceRefs` de los hallazgos legales, sin repetir, en el orden de aparición. Sin referencias, lo indica.
- **Criterio legal:** el texto íntegro `PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1`.
- **Procedimiento de rectificación:** la frase fija «Los hallazgos se fundamentan en evidencias técnicas obtenidas durante la auditoría y en la metodología vigente en la fecha indicada. El titular del servicio puede solicitar su revisión o rectificación mediante el procedimiento habilitado por Desarrollo Seguro.», con enlace («procedimiento habilitado por Desarrollo Seguro») a `/desarrollo-seguro/metodologia.html#si-un-informe-es-erroneo`. Ese ancla es el apartado «Si un informe es erróneo» de la metodología.

Criterios de aceptación: (e) el bloque común aparece una vez y contiene cada campo anterior; (f) la fecha usa `observedAt` de las evidencias legales y, sin ella, la fecha de finalización etiquetada; (g) las referencias son los `evidenceRefs` únicos de los hallazgos legales, sin los de hallazgos técnicos; (h) la frase de procedimiento coincide literalmente y el enlace apunta al ancla; (i) el resto de `Calificación legal` y `Organismo competente` deja de aparecer por precepto.

### Textos afectados

- Copia publicada del hallazgo `tracking_storage_before_choice` (`public-audit-published-copy-v1.ts`): descripción con el bloque jurídico común (calificación legal, máximo legal previsto, no acumulación y aplicabilidad de la legislación española) y sin «acceso».
- Conducta publicada `tracker_storage_without_consent` (copia de la vista): «Instalación observada de cookies o almacenamiento de seguimiento antes de cualquier elección de consentimiento».
- Etiquetas de severidad en la vista de hallazgos, en la cabecera del hallazgo principal, en los grupos de la rúbrica y en los límites de nota.
- Documentación en `doc/public-audit-v2-legal-tracker-findings.md` y `doc/public-audit-v2-browser-state-view.md`.

### Criterios de aceptación

1. El texto publicado no contiene «grave» como adjetivo legal ni la palabra «acceso» como conducta de la regla A.
2. La vista muestra «Severidad del informe (criterio interno)» y, en el bloque legal, «Calificación legal: infracción leve (art. 38.4.g LSSI)».
3. Cada hallazgo legal muestra fecha de observación, condiciones de medición y el texto fijo del descargo.
4. Sin `observedAt` localizable, el descargo indica que la fecha no está disponible.
5. El modelo (detección, severidad, validación causal, rúbrica) no cambia; solo cambian textos y etiquetas.
6. Los tests y fixtures que fijaban los textos anteriores se actualizan en la misma tarea.

## Dictamen 17 (2026-12-22): contraste jurídico y reglas de redacción

Fuente: [`legal-dictamen-17-regimen-sancionador-consolidacion-luna.md`](legal-dictamen-17-regimen-sancionador-consolidacion-luna.md), apartados 1.1 a 1.5 y 4. Decidido por el abogado. Ningún punto de esta sección sustituye una decisión del desarrollador.

- **Estado de la referencia normativa.** Art. 22.2, 38.4.g, 39.1.c y 43.1 LSSI: «contrastado por el abogado, dictamen 17». La calificación (infracción leve) y el máximo (30.000 €) se confirman; no hay cambio de ponderaciones ni de topes 39 o 50.
- **Regla 1.2 (no inferir reincidencia).** No se infiere la reincidencia del art. 38.3.i LSSI a partir de: la repetición de hallazgos en distintos análisis, el número de rastreadores, la persistencia del comportamiento durante varios meses o la existencia de varias reglas afectadas. Ninguna de estas circunstancias acredita por sí sola el presupuesto de reincidencia (resolución firme en los tres años anteriores).
- **Regla 1.3 (gravedad metodológica distinta de la calificación legal).** La severidad interna (`grave`) es un criterio de la metodología y no modifica la tipificación. Una severidad grave puede convivir con una infracción leve. No se modifican las ponderaciones ni los topes 39 o 50 por esta causa.
- **Texto aprobado para documentación interna (1.5).** Se usa solo en documentación interna, no como texto nuevo del informe:

  > La utilización de tecnologías de almacenamiento o acceso a información del equipo terminal sin facilitar la información u obtener el consentimiento exigidos por el artículo 22.2 de la LSSI se encuentra ordinariamente tipificada como infracción leve en el artículo 38.4.g de dicha ley, con multa de hasta 30.000 euros conforme al artículo 39.1.c. La potestad sancionadora corresponde a la Agencia Española de Protección de Datos, de acuerdo con el artículo 43.1. La determinación de la responsabilidad, la calificación definitiva y la eventual sanción corresponde exclusivamente a la autoridad competente.

- **Publicación de cuantías.** El dictamen no autoriza ninguna nueva publicación de cuantías sancionadoras en el producto. Pendiente de decisión del desarrollador: el informe actual sigue mostrando el máximo legal de 30.000 € con su descargo; el dictamen no ordena retirarlo ni lo autoriza como texto nuevo.
- **Identificadores transmitidos por red (1.4).** Una petición de red a un proveedor no acredita por sí sola el acceso al terminal: se requiere evidencia de almacenamiento o acceso, finalidad no exenta y ausencia de consentimiento. Sin esa evidencia no se aplica la regla A.
