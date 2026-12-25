# Observación V2 tras rechazar el consentimiento (paso 1 de 6)

Decidido con el desarrollador el 2026-12-17. Hoja de ruta: (1) rechazo en el navegador V2 [esta spec], (2) cableado al pipeline tras un flag propio,
(3) regla «rastreo catalogado presente tras rechazar», (4) regla «peticiones a terceros de rastreo tras rechazar», (5) marca de identificadores
en esas peticiones, (6) Luna como respaldo. (3)-(5) salen como pendientes de revisión jurídica.

## Alcance de este paso

Tras la observación `before_consent` de [`public-audit-v2-browser-observation.md`](public-audit-v2-browser-observation.md), un paso opcional
localiza el control de rechazo de forma determinista, hace **un único clic**, espera a que la página se calme y vuelve a leer cookies,
almacenamiento y peticiones de terceros. Produce un bloque `afterReject` en la observación. **No integra nada en el pipeline, no publica
hallazgos ni cambia el informe público** (pasos 2-5). Sin Luna (paso 6). `/app/`, `internal-audit-*` y `processor-auditor-*` no cambian.

## Dónde vive

- El módulo `public-audit-v2-browser-observation.ts` **sigue sin interactuar**: solo acepta un callback opcional `afterObserve({ page, context, tracker, signal })`
  que ejecuta antes de cerrar la sesión. Su regla «solo observar» se mantiene; el clic vive en módulos nuevos:
  - `public-audit-v2-consent-reject-locator.ts`: función pura que elige el control a partir de los nodos de accesibilidad.
  - `public-audit-v2-consent-reject-step.ts`: orquesta captura AX, localización, clic, reposo y segunda lectura; devuelve `afterReject`.
- Se reutilizan `capturePublicAuditConsentUiV1` y `executePublicAuditConsentControlActionV1`. Su comportamiento por defecto no cambia
  (V1 y auditoría privada siguen byte a byte). Los cambios son aditivos y los describe la sección «Captura del paso de rechazo»:
  opciones `includeScreenshot` y `projection` en la captura, y en el ejecutor se retira la exigencia de captura de pantalla y el tope
  `nodeIndex < 256`. `expectedPhase` y el tipo de fase se pasan desde V2; el tipo de V1 no se amplía.
- `projectCookies` y `readWebStorage` se extraen a un módulo compartido y se usan en ambas lecturas (sin cambiar su comportamiento).

## Localizador determinista

Entrada: nodos AX de la captura (rol, nombre y, si se pidió, `domId`). Solo son candidatos los nodos de rol `button` o `link`, salvo la
excepción acotada de «Controles sin rol» (2026-12-23, más abajo). Un nodo es candidato si cumple **una** de estas dos vías (ambas exactas,
sin coincidencia parcial ni heurística de contenido):

1. **Vía por nombre.** El nombre normalizado (minúsculas, sin acentos, espacios colapsados, sin puntuación final) es **igual** a uno de los
   nombres de la lista cerrada `PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES`.
2. **Vía por identificador DOM.** El `domId` es **igual** (sensible a mayúsculas) a uno de los identificadores de la lista cerrada
   `PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS`.

Lista cerrada de nombres (agrupados por idioma; la comparación es sobre la forma normalizada):

- es: `Rechazar`, `Rechazar todo`, `Rechazar todas`, `Rechazar todas las cookies`, `Rechazar cookies`, `Rechazar opcionales`,
  `Rechazar cookies opcionales`, `Denegar`, `Denegar todo`, `No acepto`, `Solo necesarias`, `Solo las necesarias`, `Solo cookies necesarias`,
  `Solo cookies esenciales`, `Rechazar no esenciales` (añadido el 2026-12-23 por decisión del desarrollador, para el rechazo parcial de
  talentoypersonas.com; el identificador `cookieRejectBtn` NO se añade a la lista de identificadores), `Continuar sin aceptar`.
- en: `Reject`, `Reject all`, `Reject all cookies`, `Decline`, `Decline all`, `Refuse`, `Refuse all`, `Deny`, `Deny all`, `Necessary only`,
  `Only necessary`, `Only essential cookies`, `Continue without accepting`.
- fr: `Refuser`, `Refuser tout`, `Tout refuser`, `Refuser les cookies`, `Uniquement les cookies nécessaires`, `Continuer sans accepter`.
- de: `Ablehnen`, `Alle ablehnen`, `Alle Cookies ablehnen`, `Nur notwendige`, `Nur notwendige Cookies`, `Nur erforderliche Cookies`.
- it: `Rifiuta`, `Rifiuta tutto`, `Rifiuta tutti`, `Rifiuta tutti i cookie`, `Solo necessari`, `Solo cookie necessari`, `Continua senza accettare`.
- pt: `Rejeitar`, `Rejeitar tudo`, `Rejeitar todos`, `Rejeitar todos os cookies`, `Recusar`, `Recusar tudo`, `Apenas necessários`,
  `Continuar sem aceitar`.

Lista cerrada de identificadores DOM (solo CMP con identificador público y documentado por su proveedor):

- `onetrust-reject-all-handler` (OneTrust). Fuente: tabla «CSS Selectors for OneTrust CMP Buttons», «Reject All», en la documentación oficial
  [Cookie Consent Integration with Adobe Launch](https://docs.onetrust.com/en/consent--preferences/cookie-consent/third-party-integrations-and-blocking-guidance/cookie-consent-integration-with-adobe-launch),
  verificada el 2026-12-18.
- `CybotCookiebotDialogBodyButtonDecline` (Cookiebot). Fuente: artículo de soporte de Cookiebot
  [«Can I build my own fully customized cookie consent banner?»](https://support.cookiebot.com/hc/en-us/articles/360003921454-Can-I-build-my-own-fully-customized-cookie-consent-banner-Cookiebot-Admin),
  que lo lista como botón de rechazo del diálogo. Verificado solo por el extracto de búsqueda (la página respondió 403 a la lectura directa).

Excluido: `didomi-notice-disagree-button` (Didomi). La documentación web de Didomi consultada (look-and-feel) no menciona ese identificador;
no se incorpora hasta que su proveedor lo documente.

Reglas de resolución:

- Se combinan los candidatos de ambas vías. Ningún candidato → `not_found`. Un único nodo candidato (aunque cumpla las dos vías) → `found`.
  Más de un nodo distinto → `ambiguous`. Un nombre que casa en un nodo y un identificador que casa en otro nodo distinto **es** ambigüedad:
  no hay prioridad entre vías.
- Un identificador desconocido no cuenta; un nodo con identificador de lista y rol no permitido no cuenta.
- Un nodo localizado por identificador con nombre accesible vacío no puede clicarse con la acción V1 (que exige nombre no vacío y lo
  usa para revalidar): el clic devuelve `click_not_applied`. Es un fallo cerrado, no una interpretación.
- Nunca se publica ni se guarda el `domId`. Solo se usa para localizar y el informe no lo contiene.

«Configurar», «Personalizar» o «Gestionar» no cuentan. La lista se amplía solo por decisión expresa del desarrollador; cada identificador
nuevo exige cita de la documentación oficial del proveedor en esta spec.

### Obtención del identificador DOM

- Solo si la captura se pide con `includeDomIds: true` (por defecto `false`; la salida V1 no cambia y no tiene la propiedad `domId`).
- Para cada nodo `button`/`link` se usa su `backendDOMNodeId` del árbol AX y `DOM.describeNode` (`depth: 0`) por CDP; se lee el atributo `id`.
- Presupuesto: como máximo 64 consultas, 1 s por consulta y 3 s en total. Lo que no cabe en el presupuesto queda `null`.
- Fallo seguro: una consulta que falla, expira o devuelve una forma inesperada deja `domId: null` en ese nodo. Si todas fallan, la captura
  sigue como `complete` y el localizador actúa solo con nombres. Ningún fallo de lectura de ids aborta la captura.
- Un identificador solo se acepta si cumple `^[A-Za-z][A-Za-z0-9_-]*$` y mide como máximo 128 caracteres; si no, queda `null`.

### Criterios de aceptación de la ampliación (2026-12-18)

1. Nombres: cada variante de la lista se localiza en su forma normalizada; subcadenas y frases con texto extra no cuentan (tests del localizador).
2. Identificadores: `onetrust-reject-all-handler` y `CybotCookiebotDialogBodyButtonDecline` localizan sin texto reconocible; un identificador
   fuera de lista no cuenta; la comparación es exacta.
3. Prioridad: nombre e identificador en nodos distintos → `ambiguous`; un mismo nodo que casa por ambas vías → `found`.
4. Lector CDP: éxito, fallo parcial, fallo total, forma malformada, presupuesto de 64 consultas (tests con sesión simulada).
5. Chromium real: un botón «Opciones» con id `onetrust-reject-all-handler` recibe el único clic y produce `applied` con lecturas; la salida no contiene
   el identificador ni el nombre del botón.
6. Captura V1 sin `includeDomIds` idéntica (sus tests no cambian). El `domId` no aparece en ningún tipo publicado ni en el informe.

## Resultado `afterReject`

`status` cerrado: `applied`, `control_not_found`, `control_ambiguous`, `click_not_applied`, `click_uncertain`, `capture_failed`, `reading_failed`.
Solo `applied` incluye lecturas:

- `cookies` y `webStorage`: estado completo tras el clic (mismas proyecciones y topes que `before_consent`).
- `thirdPartyRequests`: **solo las peticiones posteriores al clic** (delta), con la misma proyección; el tracker marca el instante del clic.
- `pageLoad` y `pendingRequestCount` tras el clic, con la misma señal de carga.

Cualquier otro estado no incluye lecturas y **nunca se interpreta como «el sitio no respeta el rechazo»**. Una incertidumbre no es una fase observada.

## Límites y seguridad

- Un solo clic (ya garantizado por la acción V1), timeout 5 s. Presupuesto total 120 s compartido con la observación previa; el reposo tras el clic usa el
  mismo mecanismo y tope. Si no queda presupuesto, `status: reading_failed`.
- Mismos topes de cookies, claves, peticiones y bytes, **compartidos** con la observación previa (acumulados).
- Salida sin URL, valores, textos de la página ni nombres de parámetros. El texto del control no sale de la observación.
- El contrato de entrada admite `afterReject: true` opcional (por defecto `false`: comportamiento idéntico al actual). El validador de salida acepta
  `afterReject` solo con ese flag.
- Sin dependencias nuevas.

## Criterios de aceptación

1. Localizador: tabla de pruebas (un candidato, ninguno, varios distintos, mismo nombre repetido cuenta como ambiguo, nombre parcial no cuenta, rol no permitido no cuenta, acentos y mayúsculas).
2. Con Chromium real y una página de prueba con banner («Rechazar» siembra/borra cookies de prueba), `afterReject.status` es `applied` y las lecturas reflejan el estado tras el clic; las peticiones tras el clic son delta.
3. Sin banner: `control_not_found`; con dos controles de rechazo distintos: `control_ambiguous`; sin lecturas en ambos casos.
4. Con `afterReject: false` o ausente, la salida es byte a byte la actual (regresión) y no hay ninguna llamada de interacción.
5. La salida serializada no contiene valores ni textos de la página (test con Chromium real).
6. El contrato y el validador rechazan `afterReject` sin el flag y claves desconocidas.
7. Suite del worker en verde; V1 y auditoría privada sin cambios (verificado por diff).

## Captura del paso de rechazo (2026-12-18)

Motivo: en producción, `capture_budget_exceeded` impedía localizar el control. En cubbe.es el árbol AX llegaba a 256 nodos antes
del banner (CookieYes «Reject All» y WebToffee «Rechazar»); en casarurallola.com el árbol llegaba a 190 nodos y no hay banner.

- `capturePublicAuditConsentUiV1` acepta dos opciones nuevas, con valor por defecto que conserva el comportamiento V1:
  - `includeScreenshot` (por defecto `true`). Con `false` no se llama a `page.screenshot`, no se cuenta el tope de 512 KB y `screenshot` es `null`.
  - `projection` (por defecto `standard`: roles permitidos, 256 nodos). `reject_controls` proyecta **solo** nodos `button` y `link`, con tope
    propio de 512 nodos. Mismo tope de 16 KB de texto, misma sanitización de URL y consultas, mismos estados (sin `visible`, porque no aplica).
- El paso de rechazo hace **las dos capturas** (la inicial y la de verificación de la acción V1) con `includeScreenshot: false`,
  `projection: "reject_controls"` e `includeDomIds: true`. Así los índices `nodeIndex` de ambas referencian la misma proyección.
- El ejecutor V1 ya no exige `screenshot !== null` (una captura `complete` es la garantía; en V1 `complete` siempre incluye pantalla, así que el
  comportamiento de V1 no cambia) y su `nodeIndex` ya no tiene tope de 256: lo valida el propio índice de la captura.
- Diagnóstico ante captura no completa: el paso escribe **una línea JSON en stderr** con `type: "public_audit_v2_reject_capture"`,
  `stage` (`before_click` o `before_verify`), `status`, `causeCode` (`capture_budget_exceeded` o `capture_protocol_failed`) y el recuento
  de nodos proyectados. Nunca contiene textos ni valores. El resultado `afterReject` sigue siendo `capture_failed`: el estado cerrado no
  cambia y el diagnóstico solo distingue la causa en el registro del worker.
- Diagnóstico del paso de clic (B5): cuando no hay control localizado o el clic no se aplica o queda incierto, el paso escribe otra línea
  JSON en stderr con `type: "public_audit_v2_reject_step"`, `outcome` (`control_not_found`, `click_not_applied` o `click_uncertain`),
  `causeCode` (la causa cerrada de la acción de clic, o `null` si no hubo acción) y los recuentos `projectedNodes` y `controlNodes`
  (nodos de botón o enlace). Nunca contiene textos, etiquetas ni valores de la página. El resultado sigue siendo el mismo.
- Motivo del clic en `browserCodes` (INCREJ): el estado `click_not_applied` o `click_uncertain` del paso de rechazo lleva `causeCode`
  (vocabulario cerrado de seis causas de la acción). El diagnóstico añade un código `control_action_*` junto al código del estado.
  El mismo vocabulario sirve a aceptar o retirar mediante `diagnoseControlActionNotApplied`; hoy la canalización V2 no ejecuta esas
  acciones (`accept_withdraw_not_attempted`), así que no hay productor que lo use todavía.
- INC56: sin control localizado, `outcome: "search_inconclusive"` con `causeCode` `div_candidates_unread` o
  `child_frame_not_examined` cuando la búsqueda no cubrió la página (el estado pasa a `capture_failed`).
- Criterios de aceptación adicionales:
  1. Opción `includeScreenshot: false`: no se toma captura, no cuenta su tope y `screenshot` es `null`.
  2. Proyección `reject_controls`: un botón al final de más de 256 nodos totales se captura; los nodos de otros roles se ignoran; más de 512 controles
     da `capture_budget_exceeded`; el tope de 16 KB de texto se mantiene.
  3. Proyección `standard` y opciones por defecto: salida idéntica a la V1 (test de comparación).
  4. Paso de rechazo: ambas capturas usan la proyección y las opciones; una captura incompleta da `capture_failed` con diagnóstico de causa.
  5. Chromium real: un banner tras más de 300 nodos recibe el clic y produce `applied`; con más de 512 controles produce `capture_failed` con causa.

## Controles sin rol (decidido por el desarrollador, 2026-12-23)

Motivo: en bigmat.es el banner es un `DIV` con clase de cookies («Rechazar», «Aceptar», «Configurar»). El árbol AX lo expone como texto
(`StaticText`), no como botón, y la regla de rol dejaba la página sin control de rechazo (`control_not_found`). La decisión amplía esa regla
solo para este caso.

Criterio. Un texto `StaticText` del árbol AX es candidato a control de rechazo sin rol si se cumplen **todas** estas condiciones:

1. Su nombre normalizado está en la lista cerrada `PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES` (misma lista que los botones; no se amplía).
2. El elemento que contiene el texto es un `DIV` o `SPAN` cuyo texto visible es **exactamente** la etiqueta (tras colapsar espacios).
3. El elemento no tiene un ancestro interactivo (botón, enlace, `input`, `label` o rol interactivo): ese caso ya lo cubre el árbol AX.
4. No tiene `aria-disabled="true"` en sí mismo ni en sus tres ancestros inmediatos.
5. Tiene un contenedor de cookies en los ocho ancestros primeros: su clase o id contiene `cookie`, `consent`, `gdpr` o `rgpd`, o es un
   diálogo (`dialog`, `alertdialog` o `aria-modal="true"`) cuyo texto contiene ese vocabulario. Ese contenedor está renderizado y visible
   (`display` distinto de `none`, `visibility` visible y caja no vacía).
6. Supera la misma visibilidad mínima que los controles con rol: caja dentro del viewport, opacidad mayor que cero, `visibility` visible, centro
   no tapado por otro elemento y al menos 24 × 24 px (`isPublicAuditV2ConsentControlVisible`).

Mecánica (sin cambios en la página):

- Se leen los nodos `StaticText` del árbol AX con nombre de la lista y `backendDOMNodeId`; como máximo 64.
- Cada candidato se verifica con `DOM.resolveNode` y una función de solo lectura (`Runtime.callFunctionOn`) que devuelve booleanos y una medición.
  Se libera el objeto remoto (`Runtime.releaseObject`). Cualquier fallo o forma inesperada deja el candidato fuera (fallo cerrado).
- Los candidatos que cumplen se añaden a la lista de nodos del paso como botones con su etiqueta; el localizador de rechazo sigue siendo
  el único que decide (un único candidato → `found`; dos distintos o un DIV y un botón con el mismo texto → `control_ambiguous`).
- La acción V1 se reutiliza tal cual. Para un candidato sin rol, la página se adapta: `count`, `isVisible` e `isEnabled` revalidan el
  elemento; `click` es **un** clic de ratón del CDP (`Input.dispatchMouseEvent`: movimiento, pulsación y liberación) en el centro de la caja.
  Si el elemento ya no cumple el criterio en el momento del clic, no se envía nada y el resultado es `click_uncertain` por la acción V1.
- No se usa ningún identificador DOM nuevo, no se escribe en la página y no sale ningún texto de la página ni el identificador del nodo.

Criterios de aceptación (la decisión los fija; las pruebas están en `public-audit-v2-div-control-decision.spec.ts`,
`public-audit-v2-div-control-reader.spec.ts` y el test de Chromium real del paso de rechazo):

1. DIV con la etiqueta exacta dentro de un contenedor de cookies visible, de 156 × 46 px (geometría de bigmat.es): `applied` con lecturas
   posteriores al clic, en Chromium real.
2. Negativos (cada uno sin lecturas): texto de DIV suelto fuera de contenedor de cookies → `control_not_found`; contenedor oculto
   (`display: none`) → `control_not_found`; DIV de rechazo y botón real con la misma etiqueta → `control_ambiguous`.
3. Criterios de visibilidad y decisión: tabla de casos (texto distinto, ancestro interactivo, deshabilitado, sin contenedor, contenedor oculto,
   sin caja, `visibility` hidden, opacidad cero, centro tapado, tamaño menor de 24 px, fuera de viewport, viewport desconocido).
4. Lector: solo nodos `StaticText` con etiqueta de la lista y `backendDOMNodeId`; tope de 64; forma de la medición validada; objetos remotos
   liberados; un clic de tres eventos en el centro; sin evento si el elemento ya no cumple.

Fuera de alcance: DIV sin texto exacto de la lista, controles de aceptar o de configurar, controles sin contenedor de cookies y cualquier
control en iframes u otro origen.

## Banco local de avisos (CMPLAB, 2026-12-25)

El banco (`public-audit-v2-cmp-bank.chromium.integration.spec.ts`) reproduce con HTML propio la estructura de los gestores
habituales y de tres avisos caseros sin identificador, servidos desde loopback. Criterio: el motor **concluye** en cada caso,
es decir, aplica el rechazo o declara una búsqueda concluida sin opción (`control_not_found`). La muestra corre por defecto;
`DS_CMP_BANK=full` corre la matriz completa. Exige el Chromium completo de Playwright (imagen
`mcr.microsoft.com/playwright`); sin él la prueba se salta.

### Shadow DOM

1. La cobertura del centro de un control dentro de un shadow root (abierto o cerrado) se comprueba raíz a raíz: en su propia
   raíz el punto devuelve el control, y en cada raíz exterior devuelve el anfitrión. La opacidad, el contenedor de
   consentimiento y el mecanismo se leen también a través de los anfitriones.
2. Un botón o enlace que el árbol AX expone pero el localizador por rol no alcanza (shadow root cerrado) recibe **un** clic de
   ratón del CDP en su centro, tras revalidar su visibilidad.

El banco incluye un gestor que no muestra el aviso a un navegador que se anuncia como `HeadlessChrome`. Cada caso comprueba
además la nota V3: sin rechazo leído ni consentimiento resuelto, ni Privacidad ni Cumplimiento legal se puntúan.

### Marcos

Solo si el documento principal no tiene control se miran los marcos hijos **visibles** que mencionan cookies, del mismo u
otro origen: botones y enlaces, con la lista cerrada y la visibilidad mínima. Un único control → un único clic; dos o más →
`control_ambiguous`. Un marco leído sin control ya no impide concluir. Un marco que no se puede leer, o con un rechazo sin
rol (DIV o SPAN, que no se pulsa en un marco), deja la búsqueda sin concluir (`capture_failed`).

### Aparición tardía

Si no se encuentra control, la búsqueda (documento y marcos) se repite cada 500 ms, 10 veces como mucho, antes de concluir.
Coste: hasta unos 5 s más en sitios sin control de rechazo.

### Panel cerrado

El snapshot del aviso retira la etiqueta de un control de rechazo que no se renderiza: no se ofrece a quien visita y no
impide publicar `consent_reject_option_not_located`.

### Aviso casero sin rechazo

Para publicar que **hay** aviso (y por tanto que no ofrece la opción) basta también un aviso casero reconocido por tres
señales a la vez, nunca por una: posición fija, pegada o superpuesta; texto propio sobre cookies o privacidad sin campos que
rellenar; y al menos un botón (si solo habla de privacidad, de aceptar, rechazar o configurar). Se lee en el documento
principal, el shadow DOM abierto y los marcos flotantes, con el catálogo de señales que comparte con la sonda de aviso
visible (`public-audit-v2-notice-signals.ts`). No cambia la decisión de la etapa de consentimiento. Un aviso
casero que no flota no se detecta por esta vía.

### Segunda capa (tras `DS_PUBLIC_AUDIT_V2_CONSENT_SECOND_LAYER_ENABLED`, apagada por defecto)

Con esa bandera y la del localizador V2 encendidas, si no hay rechazo en el documento ni en los marcos, se hace un único clic de apertura y se repite la
búsqueda. El clic exige: nombre de la lista cerrada del dictamen 39 §4 o su traducción, rol `button` o `link`, contenedor de
consentimiento (Q13) y que sea el único candidato. Traducciones de apertura (decisión de la central de 2026-12-25, para
revisión): Configura; Personalitza; Personalitzar; Gestionar galetes; Gestionar preferències; Preferències; Ajustos de
privacitat; Configuració de privacitat; Xestionar cookies; Xestionar preferencias; Axustes de privacidade; Configuración de
privacidade; Konfiguratu; Pertsonalizatu; Cookieak kudeatu; Kudeatu cookieak; Hobespenak kudeatu; Kudeatu hobespenak;
Hobespenak; Pribatutasun-ezarpenak; Pribatutasun ezarpenak; Pribatutasunaren konfigurazioa.

En la segunda capa solo se pulsa un rechazo global explícito (contiene «todo/todas» o su traducción, o es el identificador de
rechazo total de un CMP conocido). También son globales, por coincidencia exacta, «Solo necesarias», «Solo las necesarias»,
«Solo cookies necesarias», «Continuar sin aceptar» y sus traducciones; Además, toda combinación de solo/únicamente + (nada, «las», «cookies» o «las cookies») +
necesarias/esenciales/imprescindibles y sus traducciones a ca, gl, eu, en, fr y pt, generadas en
`public-audit-v2-consent-only-necessary.ts` («técnicas» y «funcionales» no). «Guardar» y «Confirmar mi selección» nunca se pulsan. El diagnóstico `second_layer_reject_clicked` guarda
la expresión del vocabulario pulsada. Cualquier otro rechazo («Rechazar») solo se pulsa si no hay ningún control por finalidad (casilla, radio, selector o interruptor) en el documento. En los demás casos, y si el rechazo aparece en
un marco, queda `control_ambiguous` sin clic. Nunca se acepta ni se paga. Si la apertura no se aplica o es incierta, se
informa como `click_not_applied` o `click_uncertain`. Con la bandera apagada no hay clic de apertura. La apertura no se busca
en marcos ni en shadow DOM.

### Opción equivalente («solo técnicas» / «solo funcionales»), tras la misma bandera

Si no hay rechazo global en la primera capa ni tras «Configurar», se pulsa como mejor alternativa un único botón de las listas
generadas `ONLY_TECHNICAL_NAMES` / `ONLY_FUNCTIONAL_NAMES` (técnicas antes que funcionales), solo dentro de un aviso de
cookies. Nunca con un rechazo claro ni con una búsqueda no concluyente. El estado del paso no cambia (`control_not_found` o
`control_ambiguous`) y el resultado va aparte en `afterReject.equivalentOption`: botón, capa, si el aviso explica las
exclusiones (`yes`/`no`/`undetermined`, con la frase) y la lectura posterior. `buildPublicAuditV2EquivalentOptionFact` da el
hecho publicable con el rastreo y la publicidad reconocidos que seguían.

Pendiente (no implementado): publicar el hecho en el informe y la observación `equivalent_option_selected` de L2; los textos
literales y la resta del dictamen 46 (exige dos cargas concordantes).

### Vocabulario traducido (para revisión)

Decisión de la central de 2026-12-25: traducción directa de las expresiones de botones aprobadas en castellano a
catalán/valenciano, gallego y euskera, y repaso de inglés, francés y portugués. El texto de «cookies» de un aviso admite
además «galetes». Fuente: `public-audit-v2-consent-translations.ts`.

- **Rechazar (ca):** Rebutjar; Rebutja; Rebutjar tot; Rebutja-ho tot; Rebutjar-ho tot; Rebutjar totes; Rebutja-les totes; Rebutjar totes les galetes; Rebutja totes les galetes; Rebutjar totes les cookies; Rebutjar galetes; Rebutjar les galetes; Rebutja les galetes; Rebutjar cookies; Rebutjar opcionals; Rebutjar galetes opcionals; Rebutjar les galetes opcionals; Denega; Denegar tot; Denegar-ho tot; No accepto; No accepte; Només necessàries; Només les necessàries; Només galetes necessàries; Només les galetes necessàries; Només cookies necessàries; Només galetes essencials; Només cookies essencials; Rebutjar no essencials; Rebutjar les no essencials; Continuar sense acceptar; Continua sense acceptar.
- **Rechazar (gl):** Rexeitar; Rexeitar todo; Rexeitar todas; Rexeitar todas as cookies; Rexeitar cookies; Rexeitar as cookies; Rexeitar opcionais; Rexeitar cookies opcionais; Non acepto; Só necesarias; Só as necesarias; Só cookies necesarias; Só cookies esenciais; Rexeitar non esenciais; Continuar sen aceptar.
- **Rechazar (eu):** Ukatu; Baztertu; Dena ukatu; Dena baztertu; Guztiak ukatu; Guztiak baztertu; Ukatu guztiak; Baztertu guztiak; Cookie guztiak ukatu; Cookie guztiak baztertu; Cookieak ukatu; Cookieak baztertu; Cookie-ak ukatu; Aukerakoak baztertu; Aukerako cookieak ukatu; Aukerako cookieak baztertu; Ez dut onartzen; Beharrezkoak soilik; Beharrezkoak bakarrik; Soilik beharrezkoak; Beharrezko cookieak soilik; Funtsezko cookieak soilik; Funtsezkoak ez direnak baztertu; Onartu gabe jarraitu; Jarraitu onartu gabe.
- **Rechazar (en):** Reject cookies; Reject optional; Reject optional cookies; Reject non-essential; Reject non-essential cookies; Only necessary cookies; Necessary cookies only; Essential cookies only; Only essential; I do not accept; I don't accept; I don’t accept.
- **Rechazar (fr):** Refuser tous les cookies; Tout refuser les cookies; Refuser les cookies optionnels; Refuser les optionnels; Je n'accepte pas; Je n’accepte pas; Uniquement nécessaires; Uniquement les nécessaires; Cookies nécessaires uniquement; Uniquement les cookies essentiels; Refuser les non essentiels.
- **Rechazar (pt):** Rejeitar todas; Rejeitar cookies; Rejeitar opcionais; Rejeitar cookies opcionais; Recusar todos; Negar; Negar tudo; Não aceito; Só necessários; Apenas os necessários; Apenas cookies necessários; Apenas cookies essenciais; Rejeitar não essenciais.
- **Aceptar (ca):** Acceptar; Accepta; Acceptar tot; Acceptar-ho tot; Accepta-ho tot; Acceptar totes; Accepta-les totes; Acceptar totes les galetes; Acceptar totes les cookies; Acceptar galetes; Acceptar les galetes; Acceptar cookies; Accepto; Accepte; Accepto totes les galetes; Acceptar i continuar; Permetre totes; Permetre totes les galetes; Permetre galetes; Acceptar i tancar.
- **Aceptar (gl):** Aceptar todas as cookies; Acepto todas as cookies; Aceptar e continuar; Permitir todas as cookies; Aceptar e pechar.
- **Aceptar (eu):** Onartu; Dena onartu; Guztiak onartu; Onartu guztiak; Cookie guztiak onartu; Cookieak onartu; Onartzen dut; Cookie guztiak onartzen ditut; Onartu eta jarraitu; Guztiak baimendu; Cookie guztiak baimendu; Cookieak baimendu; Baimendu; Onartu eta itxi.
- **Aceptar (en):** I accept all cookies; Accept and close; Allow; Consent.
- **Aceptar (fr):** Accepter; Tout accepter; Accepter tout; Accepter tous les cookies; Accepter les cookies; J'accepte; J’accepte; J'accepte tous les cookies; Accepter et continuer; Accepter et fermer; Tout autoriser; Autoriser tous les cookies; Autoriser les cookies.
- **Aceptar (pt):** Aceitar; Aceitar tudo; Aceitar todos; Aceitar todas; Aceitar todos os cookies; Aceitar cookies; Aceito; Aceito todos os cookies; Aceitar e continuar; Aceitar e fechar; Permitir todos; Permitir todos os cookies.
- **Configurar (ca):** Configura; Configurar galetes; Configurar les galetes; Configurar preferències; Configuració de galetes; Configuració de cookies; Gestionar galetes; Gestionar les galetes; Gestionar preferències; Gestionar consentiment; Administrar galetes; Personalitzar; Personalitzar galetes; Preferències; Preferències de galetes; Ajustos; Ajustos de galetes.
- **Configurar (gl):** Configurar as cookies; Xestionar cookies; Xestionar as cookies; Xestionar preferencias; Xestionar consentimento; Axustes; Axustes de cookies.
- **Configurar (eu):** Konfiguratu; Cookieak konfiguratu; Hobespenak konfiguratu; Cookieen konfigurazioa; Cookieak kudeatu; Hobespenak kudeatu; Baimena kudeatu; Pertsonalizatu; Cookieak pertsonalizatu; Hobespenak; Cookie-hobespenak; Ezarpenak; Cookie-ezarpenak.
- **Configurar (fr):** Configurer; Configurer les cookies; Paramétrer; Paramétrer les cookies; Personnaliser; Gérer les cookies; Gérer les préférences; Préférences; Paramètres; Paramètres des cookies.
- **Configurar (pt):** Gerir cookies; Gerenciar cookies; Gerir preferências; Preferências; Definições; Definições de cookies; Configurações de cookies.
- **Guardar preferencias (ca):** Desar preferències; Desa les preferències; Desar configuració; Desar selecció; Guardar preferències; Confirmar selecció.
- **Guardar preferencias (gl):** Gardar preferencias; Gardar configuración; Gardar selección.
- **Guardar preferencias (eu):** Hobespenak gorde; Gorde hobespenak; Konfigurazioa gorde; Hautaketa gorde; Hautaketa berretsi.
- **Guardar preferencias (fr):** Enregistrer les préférences; Enregistrer la configuration; Enregistrer la sélection; Confirmer la sélection.
- **Guardar preferencias (pt):** Guardar preferências; Salvar preferências; Guardar definições; Guardar seleção; Confirmar seleção.
- **Ambiguo (ca):** D'acord; D’acord.
- **Ambiguo (gl):** De acordo.
- **Ambiguo (eu):** Ados.
- **Ambiguo (en):** Okay.
- **Ambiguo (fr):** D'accord; D’accord.
- **Informativo (ca):** Entesos; Entès; Continuar navegant.
- **Informativo (eu):** Ulertuta; Nabigatzen jarraitu.
- **Informativo (en):** Got it; Understood; Continue browsing.
- **Informativo (fr):** J'ai compris; J’ai compris; Continuer la navigation.
- **Informativo (pt):** Entendi; Continuar a navegar.
- **Cerrar (ca):** Tancar; Tanca.
- **Cerrar (gl):** Pechar.
- **Cerrar (eu):** Itxi.
- **Cerrar (en):** Close.
- **Cerrar (fr):** Fermer.
- **Cerrar (pt):** Fechar.

## Estado y limitaciones conocidas (paso 1 implementado, 2026-12-18)

El paso existe en `public-audit-v2-consent-reject-step.ts` y el contrato/validador admiten `afterReject`, pero **ningún flujo lo activa** todavía
(la fábrica `createAfterObserve` del ejecutor no se cablea en `main()` y el coordinador no envía el flag: paso 2).

- El vigilante de carga tras el clic se crea justo antes del clic: una petición de primera parte que ya estuviera abierta antes no cuenta en
  `pendingRequestCount`. Solo puede dar un falso «completa», nunca una acusación.
- El delta de peticiones usa el índice previo al clic; si el tracker retira una entrada anterior por un bloqueo tardío, el corte puede perder
  una petición posterior. Solo falsos negativos.
- Una captura AX `incomplete` (presupuesto de nodos o de texto de los controles) se trata como `capture_failed`: no se localiza sobre un árbol
  truncado. Desde 2026-12-18 la proyección de controles reduce ese caso a páginas con más de 512 botones o enlaces.
- Una segunda navegación tras el clic no reinicia `pageLoad`; sus peticiones sí se cuentan.
- `PageLoadWatch.markLoaded()` (aditivo) da la página por cargada para acciones que no navegan; el banner que se cierra no emite `load`.

## Paso 2a: cableado con flag (2026-12-17)

Cablea de punta a punta la petición de `afterReject`, detrás de una bandera propia, apagada por defecto en código; activa en producción (Compose `:-true`) desde 2026-12-18. **No cambia el informe
publicado**: el procesador valida la observación y descarta `afterReject` (el anotador solo lee lo previo al consentimiento). El
paso 2b decidirá cómo se anota en el informe.

- **Bandera** `DS_PUBLIC_AUDIT_V2_BROWSER_REJECT_ENABLED`: `true` o `false` estrictos. Por defecto en código `false`; en Compose de producción `:-true` desde 2026-12-18 (decisión explícita del desarrollador). Rollback: fijar `false` en el Compose y redesplegar; con `false` el informe vuelve a ser el anterior. Solo tiene efecto si
  `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED=true`. Un valor inválido aborta el arranque antes de abrir recursos
  (`public_audit_v2_browser_reject_flag_invalid` en el worker; mismo patrón en el coordinador). Se lee en el worker (composición
  y registro del procesador) y en el coordinador (arranque del runner).
- **Worker**: con la bandera activa, el procesador pide `afterReject: true` en la entrada del cliente; con ella apagada la entrada
  no contiene la clave (idéntica a hoy). La expectativa de la salida exige el bloque solo si se pidió.
- **Coordinador (frontera de confianza)**: si recibe `afterReject: true` con su propia bandera apagada, responde con el fallo
  cerrado `after_reject_disabled` y no lanza ningún recurso Docker.
- **Ejecutor**: `main()` registra la fábrica `createPublicAuditV2RejectAfterObserve`; sin petición de `afterReject` no se usa.
- **Contrato del tipo `afterReject.applied`**: añade `observedAt` (ISO canónico, fin de la lectura posterior al clic). El
  validador rechaza su ausencia o un formato no canónico con `after_reject_observed_at_invalid` o `after_reject_shape_invalid`.
- **Compose**: `DS_PUBLIC_AUDIT_V2_BROWSER_REJECT_ENABLED` con `:-true` en coordinador y worker desde 2026-12-18 (antes `:-false`, valor con el que se cerró este paso); la política de Compose lo verifica.
- **Estado de producción (2026-12-18)**: bandera activada. Limitación vigente: el respaldo con Luna (paso 6) no está implementado. Si el localizador determinista no encuentra un control de rechazo claro, el informe no publica fase «tras rechazar» (`control_not_found`) y no se afirma nada sobre el sitio.

### Criterios de aceptación del paso 2a

1. Con la bandera apagada, la entrada del worker, la salida del coordinador y el informe son idénticos a los de hoy (pruebas de
   cliente, procesador, coordinador y recorrido por socket).
2. Con la bandera activa en worker y coordinador, una observación con `afterReject` atraviesa el socket y llega al procesador,
   que no la publica (prueba de recorrido).
3. El coordinador con la bandera apagada rechaza `afterReject: true` con `after_reject_disabled` sin ejecutar la operación.
4. Una entrada que pide `afterReject` sin bloque en la salida falla con `observation_after_reject_missing`.
5. `observedAt` es obligatorio en el bloque `applied` y sigue el formato canónico.
6. La política de Compose (`scripts/test-development-security-compose-policy.mjs`) exige el flag con `:-false` en ambos servicios.

### Pendiente (paso 2b)

- Decidir cómo se anota `afterReject` en el informe (sin reglas de cumplimiento aún: pasos 3 a 5).
- Validación con Chromium real del clic y del flag activo en el entorno de laboratorio.

## INC56 · Búsqueda del control de rechazo concluida (2026-12-25)

Regla del desarrollador (2026-12-25): «hemos buscado bien y no hay control» es una comprobación **completa**; «la búsqueda
falló» es **incompleta con su motivo**. Sustituye, solo para estos casos, al «caso fronterizo abierto» de
[`public-audit-v2-consent-not-applicable.md`](public-audit-v2-consent-not-applicable.md) (sección 20).

- **Búsqueda concluida.** `afterReject.status = control_not_found` con la carga `pageLoad = complete`. El paso solo devuelve
  ese estado si la captura fue `complete`, se pudo leer el árbol de los candidatos sin rol y ningún marco hijo sin examinar
  puede alojar el aviso.
- **Búsqueda fallida (incompleta, como hasta ahora).** Captura `failed` o `incomplete` (incluido el tope de texto o de nodos),
  lectura fallida de los candidatos sin rol (`capture_failed`), marco hijo que menciona cookies o que no se puede leer
  (`capture_failed`, porque el localizador no examina marcos), `control_ambiguous`, `click_not_applied`, `click_uncertain`,
  `reading_failed`, paso no ejecutado o `pageLoad = incomplete`.
- **Efecto con la búsqueda concluida.** La observación esencial no exige la lectura posterior al rechazo. La etapa `consent`
  queda completa si además el consentimiento está decidido (`applicable`, `not_applicable`) o es `indeterminate` solo por
  tecnología sin catalogar (`unrecognized_*`). `rejected` sigue `unavailable`.
- **Sin efecto jurídico.** No crea hallazgos, no acredita ausencia de aviso, no activa topes ni suma puntos. Los hallazgos
  y topes de otras reglas no cambian.
- **Tecnología sin catalogar.** Figura en el informe como hecho («clave no reconocida #N»). No se clasifica sin fuente
  verificable y, por sí sola, no deja incompleto el informe. La cabecera de la etapa conserva el literal del dictamen 16.
- **Causa publicada.** `rejected` nunca se publica `observed`. El informe declara una limitación del control
  `DS-CONSENT-01`, según lo que el detector de aviso vio en las dos cargas de la etapa (textos provisionales, pendientes del
  abogado):
  - `consent_notice_not_located` (en ambas cargas, sin truncado ni marco inaccesible, sin más señal que un diálogo genérico
    y sin ningún control en contenedor de cookies): «No se encontró aviso de consentimiento. Este
    resultado no acredita que el sitio carezca de él.»
  - `consent_reject_option_not_located` (algún control en un contenedor de consentimiento que menciona cookies, criterio Q13): «No se encontró opción de rechazo en el aviso.»
  - `consent_reject_control_not_located` (no se sabe): «No se localizó ningún control de rechazo en la primera capa. Este
    resultado no acredita que el sitio carezca de aviso de consentimiento.»
  - Si el detector ve un control de rechazo que el paso no localizó, la búsqueda **no** concluye.
  La web muestra ese texto en la fase `rejected`, con la leyenda «Buscamos un control para rechazar.».
- **Límite declarado.** El localizador usa un vocabulario cerrado: un control con un nombre no listado se informa como no
  localizado, nunca como inexistente.
- **Criterios de aceptación.**
  1. `control_not_found`, `pageLoad` completa, etapa `applicable`: observación esencial `complete` y sin hallazgo nuevo.
  2. Lo mismo con `indeterminate / unrecognized_undeclared`.
  3. `indeterminate` por otro motivo, o cualquier otro estado de `afterReject`, o `pageLoad` incompleta: `incomplete`.
  4. Fallo del lector sin rol o marco hijo con cookies o ilegible, sin control localizado: `capture_failed`.
  5. La web muestra el texto de la causa solo en ese caso.
