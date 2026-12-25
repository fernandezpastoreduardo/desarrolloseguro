# Catálogo de rastreadores para el motor V2 (E4-0)

Estado: primer lote implementado en `apps/desarrollo-seguro/worker/src`. Está conectado al pipeline de hechos del navegador mediante `public-audit-v2-tracker-recognition-annotator.ts`, pero la observación del navegador no está registrada en producción. La UI no lee el nombre del catálogo: solo publica el identificador del proveedor.

## Alcance

- Clasificar hostnames y cookies observados como pertenecientes a proveedores de seguimiento.
- Dos fuentes: una curación propia de proveedores frecuentes y una semilla de dominios importada.
- Módulos puros: sin red, sin estado mutable, sin E/S en tiempo de ejecución.

Fuera de alcance: decidir si una cookie o un host implica tratamiento de datos, medir tráfico, bloquear peticiones o interpretar consentimiento.

## Fuentes y licencia

- Semilla: The Block List Project, lista `tracking.txt` (`https://raw.githubusercontent.com/blocklistproject/Lists/master/tracking.txt`), descargada el 2026-12-16. SHA-256 fijado: `f1de1c81739ce2480b1dea890e9be6a1212008b19318b585102cc64e7013b0f1`. La descarga es manual; el script rechaza cualquier otro fichero con `sha256_mismatch`.
- Licencia: Unlicense según el LICENSE del repositorio. La cabecera del fichero descargado indica `License: MIT`; ese aviso de origen se conserva en la cabecera de `privacy-tracker-seed-v1-data.ts` y no se resuelve aquí. Sin atribución en la interfaz.
- Curación propia: cada `sourceUrl` debe responder 200 o redirigir a 200 en la fecha de revisión.

## Reglas

1. La semilla vive en `src/privacy-tracker-seed-v1-data.ts`, generado por `scripts/generate-privacy-tracker-seed.mjs`. Nunca se edita a mano.
2. El script recibe el fichero descargado como argumento. No hace peticiones de red.
3. Un dominio de la semilla es una línea de la cadena, en minúsculas, válido por sintaxis, sin duplicados y ordenado. Se descartan IP, `localhost`, entradas con puerto o ruta y líneas malformadas.
4. Coincidencia de hostnames por sufijo con límite de etiqueta: `api.tracker.com` coincide con `tracker.com`; `nottracker.com` no.
5. Un hostname se normaliza a minúsculas, sin punto final. Cualquier entrada que no sea string o no sea un hostname válido devuelve "no coincide" y nunca lanza.
6. Prioridad: la curación propia gana a la semilla. La semilla clasifica como `unclassified_tracker` y sin proveedor.
7. Una cookie se reconoce solo si su nombre coincide con un patrón curado (exacto o prefijo con `*`, distingue mayúsculas) y además:
   - su dominio pertenece a los hostnames del proveedor; o
   - el nombre está en `firstPartyNames`, el llamador indica el hostname del sitio y el dominio de la cookie es ese sitio o un ancestro con al menos dos etiquetas.
   - Matomo no define `firstPartyNames`: la versión autoalojada usa los mismos nombres y atribuiría cookies de sitios ajenos. Meta Pixel no incluye `www.facebook.com` entre sus hostnames.
8. Un `cookieNames` vacío significa que no hay nombres verificados en la fuente oficial; no se inventan.
9. Los datos curados deben tener `sourceUrl` https y `sourceVerifiedAt` (fecha de la última comprobación de la fuente). Los campos de referencia (`referenceProvider`, `referencePurpose`, `referenceDuration`) describen lo que dice la fuente y son distintos de lo observado en la sesión; no los rellena el clasificador.
10. `pendingVerificationCookieNames` documenta nombres que aparecen en una fuente sin acreditar que sean cookies; no clasifican.
11. La atribución publicable (`privacy-tracker-attribution.ts`) es una función pura que devuelve el texto admitido por el dictamen n.º 13, 5.c para la evidencia declarada por el llamador. No está conectada al informe.
12. `classifyTrackerHost` devuelve `providerId`, categoría y dominio coincidente para hosts curados. Reconocer un host o un nombre de cookie no prueba transmisión de datos.

## Criterios de aceptación

- La semilla carga más de 1000 dominios sin duplicados.
- Límites de etiqueta, normalización y entradas hostiles cubiertos por tests.
- Prioridad curado sobre semilla cubierta por tests.
- Cookies reconocidas y no reconocidas (nombre distinto, mayúsculas distintas, dominio ajeno, primera parte sin sitio, TLD desnudo) cubiertas por tests.
- `tsc --noEmit`, `eslint --max-warnings=0 src scripts` y `vitest run src/privacy-tracker` en verde.

## Límites conocidos

- Reconocer un host no prueba qué datos se enviaron ni a quién.
- Los hostnames curados son endpoints de referencia; no se han verificado por inspección de red en este lote.
- Nombres de cookie verificados en documentación oficial (2026-12-16): Meta `_fbp` (propia del sitio), TikTok `_ttp`, `ttcsid_*`, `ttclid` (propias del sitio) y Clarity `_clck`/`_clsk` (propias del sitio, confirmado en la página oficial). Google Analytics `_ga` y `_ga_<container-id>` (patrón `_ga_*`) se reconocen como propias del sitio: la ayuda oficial de GA4 ([Cookie usage on websites](https://support.google.com/analytics/answer/11397207)) declara que sus etiquetas usan cookies de primera parte. Las cookies adicionales de la vinculación con Google Ads no se nombran en esa página y no se registran; `_gid`, `_gat` y `_fbc` tampoco.
- Clarity (2026-12-25): además, las cookies de terceros , ,  y , que la [página oficial de cookies](https://learn.microsoft.com/en-us/clarity/setup-and-installation/clarity-cookies) lista junto a  (se reconocen solo en dominios de , no en ), y la clave  de  del sitio ( en el [código oficial](https://github.com/microsoft/clarity/blob/master/packages/clarity-js/types/data.d.ts)). Sin consentimiento, Clarity no escribe cookies ni  pero sigue enviando peticiones ([Consent Mode](https://learn.microsoft.com/en-us/clarity/setup-and-installation/consent-mode)); esas peticiones solas no acreditan hallazgo (regla B bloqueada; tras rechazar, solo candidato).
- Hotjar (verificado en navegador el 2026-12-16): las cookies del Tracking Code (`_hjSessionUser_*`, `_hjSession_*`, `_hjHasCachedUserAttributes`, `_hjUserAttributesHash`, `_hjCookieTest`, `_hjLocalStorageTest`, `_hjSessionStorageTest`, `_hjTLDTest`, `_hjClosedSurveyInvites`, `_hjDonePolls`, `_hjMinimizedPolls`) se registran como primera parte porque la fuente lo declara literalmente; los hosts `hotjar.com` y `hotjar.io` proceden de su plantilla CSP oficial. Las claves de almacenamiento web (`web_storage`) se reconocen por host como cualquier petición; si el host no reconoce nada, se clasifican por su nombre con la regla de cookie (ver `public-audit-v2-browser-before-choice-facts.md`, «Reconocimiento de rastreador»). Así `_hjSessionStorageTest` en `sessionStorage` del propio sitio se reconoce como Hotjar (dictamen jurídico 2026-12-18: almacenamiento no necesario, genera hallazgo). El catálogo declara la categoría de Hotjar como `heatmap`.
- X Pixel (verificado en navegador el 2026-12-16): hosts `ads-twitter.com`, `ads-api.twitter.com` y `analytics.twitter.com`, literales en la guía oficial de seguimiento de conversiones (script `static.ads-twitter.com/uwt.js` y nota CSP). No se incluyen `platform.twitter.com` ni `t.co`, que también sirven embeds y enlaces. La guía cita una «first-party cookie» para `twclid` sin nombre literal y la página oficial de cookies de X solo describe cookies en dominios de X, así que el píxel no tiene cookies registradas.
- Pinterest (2026-12-21): `_pin_unauth` (primera parte) y `_pinterest_ct_ua` (tercera parte, sobre el dominio `ct.pinterest.com`) en la entrada `pinterest-tag`, según la página oficial "Parámetros de etiquetas y cookies de Pinterest" (categoría publicidad, un año de referencia). TikTok `ttp` pasa a `pendingVerificationCookieNames` hasta verificar una fuente que la identifique como cookie; `_ttp` sigue reconocida por el píxel.
- Ampliación social (2026-12-21, categoría `social`, decisión del desarrollador): las cookies de redes sociales cuentan como seguimiento cuando se instalan en la primera carga limpia. Entradas: LinkedIn (`linkedin-social`: `bcookie`, `bscookie`, `lidc`; host `linkedin.com`), TikTok (`tiktok-social`: `ttwid`, `ttp`; host `tiktok.com`), YouTube (`youtube-embed`: `VISITOR_INFO1_LIVE`, `__Secure-YENID`, `__Secure-ROLLOUT_TOKEN`; host `youtube.com`) y ShareThis (`sharethis`: `_stid`, `_stidv`; host `sharethis.com`). Cada entrada tiene `reviewedAt: "2026-12-21"` y una `sourceUrl` oficial de la que se han extraído los nombres. Criterio de inclusión de nombres: solo los que la fuente oficial declara literalmente en ese proveedor; las cookies con finalidad declarada funcional, de seguridad o de servicio no se registran (TikTok `sid_tt`, `locale`, `default_lang`, `security_verification_ticket`; YouTube `PREF`, `YSC`, `__Secure-YEC`, `AEC`, `__Secure-YNID`). Quedan fuera por no verificarse en fuente oficial: Meta social plugins, X, Pinterest y AddThis. El clasificador T3 no cambia. La versión de curación sigue siendo `v1`, identificada por el nombre del fichero: no hay campo de versión que subir.

## 7. Dictamen #14 — decidido por el abogado, sustituye a la decisión previa (dictamen #14, 2026-12-21)

Resoluciones del dictamen n.º 14 sobre el catálogo de tecnologías. Dictamen completo: [`legal-dictamen-14-texts-catalog-luna.md`](legal-dictamen-14-texts-catalog-luna.md), sección 5. Resumen de la decisión en la spec de política de cookies, sección 17.6.

### 7.1 Incorporación de `_epik`, `_derived_epik` y `_pin_aem`

Favorable a incorporarlas como tecnologías ordinariamente no exentas, sin perjuicio de acreditar su utilización efectiva.

| Cookie | Categoría principal | Finalidad de referencia |
|---|---|---|
| `_epik` | Publicidad | Identificación y atribución de tráfico publicitario |
| `_derived_epik` | Publicidad | Identificación y coincidencia de usuarios |
| `_pin_aem` | Publicidad | Coincidencia mejorada mediante información de clientes sometida a hash |

Reglas de incorporación:

- Cada entrada requiere `sourceUrl` oficial (https) y `reviewedAt`, como el resto de datos curados (regla 9). El dominio de cada entrada se fija con su fuente documental verificada; no se completa por inferencia.
- Sin fuente oficial verificada para una entrada, esta no se incorpora y queda como pendiente de catálogo. Estado (2026-12-23): `_pin_aem` se incorpora como primera parte (sección 9.1). `_epik` y `_derived_epik` se incorporan como primera parte del sitio auditado por decisión del desarrollador de 2026-12-23 (sección 9.2); la lista de pendientes `privacy-tracker-pending-cookies.ts` se retira. `_pinterest_ct_ua` ya estaba restringida a `ct.pinterest.com`. `ttp` sigue sin reconocerse: la [política general de cookies de TikTok](https://www.tiktok.com/legal/page/global/cookie-policy/en) la menciona como cookie propia de un año, pero la comprobación independiente del dictamen n.º 15, 8.3 no está cerrada. En la [Events API de TikTok](https://business-api.tiktok.com/portal/docs) `ttp` es un parámetro, no una cookie.
- `_pin_aem`: aplicar hash a información personal no implica anonimización. No se afirma que la cookie contenga información anónima ni que el sitio transmita correos, teléfonos o nombres por detectar su presencia; eso requiere evidencias técnicas específicas. No se conserva el valor íntegro de la cookie cuando su nombre, dominio, atributos y momento de instalación bastan. Fundamento: art. 22.2 LSSI; arts. 4.1, 4.5, 5 y 6 RGPD.

### 7.2 `_pinterest_ct_ua`: dominio restringido

Decidido por el abogado: `_pinterest_ct_ua` se reconoce solo en `ct.pinterest.com`. Cualquier reconocimiento de esa cookie en otro dominio de Pinterest queda sin efecto, salvo evidencia reproducible posterior. La documentación oficial identifica la cookie como variante de terceros de `_pin_unauth` pero no especifica el dominio.

| Configuración | Decisión |
|---|---|
| Reconocimiento limitado a `ct.pinterest.com` | Aceptable si existe evidencia técnica de esa asociación |
| Ampliación a cualquier dominio de Pinterest | No, sin evidencia adicional |
| Reconocimiento en cualquier dominio por nombre | No |
| Registro interno de coincidencias fuera de `ct.pinterest.com` | Sí |
| Ampliación posterior mediante evidencias reproducibles | Sí |

Si no existe evidencia técnica de la asociación con `ct.pinterest.com`, la entrada se trata como hipótesis de reconocimiento y no como atribución verificada. Esta pérdida de cobertura no bloquea el despliegue.

### 7.3 `ttp` de TikTok: pendiente de verificación literal (conflicto)

Decidido por el abogado, sustituye a la decisión previa: la entrada `ttp` de la ampliación social del 2026-12-21 (`tiktok-social`, con `ttwid`) no se considera cookie reconocida hasta que se conserve el fragmento de la fuente que la identifique expresamente como cookie.

- Fuente primaria admisible: la política general de cookies de TikTok (`https://www.tiktok.com/legal/page/global/cookie-policy/en`). El abogado no pudo acceder a su contenido literal; la comprobación independiente queda pendiente.
- Requisitos para activar `ttp`: identificación literal de `ttp` como cookie; diferenciación respecto de `_ttp`; finalidad documentada (para asignar categoría); dominio o contexto de utilización documentado; URL oficial de origen; fecha de verificación; conservación del fragmento documental relevante.
- No se extrapolan características de `_ttp` a `ttp`. El campo `ttp` de la API de eventos no es prueba de la existencia de una cookie con ese nombre.
- Mientras no se cumplan los requisitos, `ttp` no genera reconocimiento, ni categoría, ni efecto en las reglas de ausencia de aviso. `_ttp` mantiene su entrada por la documentación oficial de relación con campañas publicitarias.

### 7.4 Tarea derivada

Catálogo (tarea de la sección 17.8 de la spec de política de cookies): incorporar `_epik`, `_derived_epik` y `_pin_aem` con fuente verificada; restringir `_pinterest_ct_ua` a `ct.pinterest.com`; retirar el reconocimiento de `ttp` hasta verificar su fuente. Criterio de aceptación: pruebas de cookies reconocidas y no reconocidas para cada una de estas entradas, incluidos los casos de dominio ajeno y de nombre parcial (`_ttp` no reconoce `ttp`).

## 8. Dictamen #15 (dictamen n.º 15, 2026-12-22): `ttp` de TikTok

Fuente: [`legal-dictamen-15-cierre-reservas-piloto-denominacion-sello.md`](legal-dictamen-15-cierre-reservas-piloto-denominacion-sello.md), apartado A.1. Confirma la sección 7.3 y no la modifica.

### 8.1 Tres identificadores distintos

| Identificador | Naturaleza | Tratamiento en el catálogo |
|---|---|---|
| `_ttp` | Cookie documentada por TikTok | Entrada propia, reconocida por la documentación oficial de relación con campañas. |
| `ttp` (cookie) | Denominación cuya identificación específica como cookie **debe verificarse** | **Inerte** hasta completar la comprobación. |
| `ttp` en Events API | Parámetro de comunicación | No acredita por sí mismo la existencia de una cookie homónima. |

La coincidencia de nombres no permite equiparar tecnologías.

### 8.2 Requisitos para activar `ttp` (todos obligatorios)

1. Identificación literal de `ttp` como cookie en documentación oficial de TikTok (fuente primaria admisible: su política general de cookies).
2. Finalidad expresamente documentada, para asignar categoría.
3. Correspondencia con el dominio o contexto de utilización.
4. Fuente y fecha de verificación (`sourceVerifiedAt`).
5. Conservación del fragmento documental.
6. Entrada diferenciada de `_ttp`; no se trasladan características de `_ttp` a `ttp`.

### 8.3 Estado

El abogado no ha podido verificar el contenido actual de la política oficial de TikTok. La reserva **no está cerrada**: `ttp` permanece inerte, sin reconocimiento, sin categoría y sin efecto en la regla de ausencia de aviso. No se recomienda activarla con la sola investigación comunicada por DesarrolloSeguro.

Tarea derivada: `TTP-1` (sección 17.8 de la spec de política de cookies y tabla de tareas del dictamen n.º 15 en la spec de Luna).

## 9. Fuentes oficiales de Pinterest y TikTok (comprobación 2026-12-22)

Definición: una cookie solo se incorpora al catálogo si una fuente oficial del proveedor la nombra literalmente y declara finalidad, naturaleza (primera o tercera parte) y duración. Las fuentes secundarias (guías de consentimiento de terceros) no cuentan. Los fragmentos se copian literales de las páginas descargadas el 2026-12-22; las citas se han extraído del texto plano de la página, sin reescribirlas.

### 9.1 `_pin_aem` (Pinterest): incorporada como primera parte

- Fuente: [Parámetros de etiquetas y cookies de Pinterest](https://help.pinterest.com/en/business/article/pinterest-tag-parameters-and-cookies) y [Coincidencia mejorada automática](https://help.pinterest.com/en-gb/business/article/automatic-enhanced-match).
- Literal (parámetros y cookies): «_pin_aem is a first-party cookie placed by the Pinterest tag in certain regions when an advertiser enables automatic enhanced match.» y «It stores the hashed customer information collected through automatic enhanced match.»
- Literal (coincidencia mejorada): «Depending on the visitor's region, the tag uses either a first-party localStorage entry (_pin_aem_ls) or a first-party cookie (_pin_aem) on your site's domain. Both are first-party to your site, persist for one year and can be deleted by the person at any time».
- Tratamiento: entrada `pinterest-enhanced-match` con `hostnames: []`, `cookieNames` y `firstPartyNames` = `["_pin_aem"]`. Se reconoce solo en el dominio del sitio auditado. No se reconoce en `.pinterest.com` ni en `ct.pinterest.com`. `_pin_aem_ls` (localStorage) no es cookie y no se reconoce. Categoría `advertising`, duración de referencia 1 año. Fundamento: dictamen n.º 14, 7.1 (favorable).

### 9.2 `_epik` y `_derived_epik` (Pinterest): incorporadas como primera parte

- Decisión del desarrollador (2026-12-23): incorporarlas con categoría publicidad, contexto de primera parte (dominio del sitio anunciante) y duración declarada de un año. Esta decisión sustituye al estado pendiente de la versión del 2026-12-22 de esta sección.
- Fuente: [Parámetros de etiquetas y cookies de Pinterest](https://help.pinterest.com/es/business/article/pinterest-tag-parameters-and-cookies), verificada el 2026-12-23 contra el HTML de la página. Literales:
  - «La etiqueta de Pinterest crea y accede a cookies en un contexto propio en el dominio de tu sitio, lo que aumenta la visibilidad del tráfico de Pinterest en tu sitio.»
  - «Las cookies se conservan durante un año desde que instalas la etiqueta, pero la persona puede eliminarlas en cualquier momento.»
  - Por nombre, la misma página lista `_epik` y `_derived_epik` entre las cookies que lee la etiqueta de Pinterest. Su finalidad de referencia es publicitaria (tabla de la sección 7.1).
- Fuente no accesible: la página de la API de conversiones de developers.pinterest.com no pudo leerse en la verificación del 2026-12-23 (bloqueo de acceso), así que no se utiliza como respaldo.
- Tratamiento: entrada curada `pinterest-epik` con `hostnames: []`, `cookieNames` y `firstPartyNames` = `["_epik", "_derived_epik"]`, `referenceDuration: "1 año"`, `sourceVerifiedAt: "2026-12-23"`. Se reconocen solo como primera parte del sitio auditado; no en `.pinterest.com`, `ct.pinterest.com` ni otros dominios.
- Dictamen n.º 22, 3 (2026-12-23), que prevalece sobre la versión anterior de esta sección: publicidad, primera parte, dominio registrable del anunciante, no exentas.
- Condiciones de hallazgo acreditado (todas): nombre exacto de la cookie; dominio del sitio auditado; corroboración de Pinterest Tag en la misma observación (una petición fallida de script no basta); instalación o acceso observado de la cookie; condiciones de la regla de consentimiento (sección 9 del dictamen 22). Hasta cumplirlas, la coincidencia por nombre se presenta como «Tecnología asociada a Pinterest en el catálogo de referencia» (`catalog_match`), no como hallazgo acreditado.
- Duración: «un año» es referencia documental general de la fuente. No es la caducidad individual de `_epik` ni de `_derived_epik`. No se publica una duración individual inequívoca. La caducidad observada sale de la cookie en la observación.
- `ttp` de TikTok no se modifica en esta decisión.

### 9.5 `_ttp` y `ttp` (TikTok): dictamen n.º 22, 3 (2026-12-23)

- `_ttp` es cookie de publicidad (entrada `tiktok-pixel`), con duración declarada de 13 meses. Se reconoce como primera parte en el dominio del sitio anunciante (13 meses declarados) y como tercera parte en `.tiktok.com` (13 meses). El dominio de cookie es el campo `cookieDomains`, separado de `hostnames`: `tiktok.com` sigue siendo de `tiktok-social` para las peticiones (`ttwid`). La duración real sale de la cookie observada.
- `ttp` es un campo de la Events API de TikTok (parámetro), no un nombre de cookie. No clasifica. Como cookie en un dominio arbitrario de anunciante, sigue con reserva: inerte, sin regla general (dictamen n.º 22, 3).
- El fragmento de `ttp` en la [política general de cookies de TikTok](https://www.tiktok.com/legal/page/global/cookie-policy/en) sigue sin verificar independientemente. Especificación de la tarea T2: `agentic-guidelines/desarrollo-seguro/noche/T2-cookie-ttp.md`.
- `ttp` en el propio dominio de TikTok (`.tiktok.com`) sería publicitaria con 1 año según su política; no se registra en esta versión porque implicaría una entrada nueva para `ttp` en `tiktok-social`, que hoy la excluye. Pendiente.

- Fuente: la misma página de parámetros y cookies. Literales: «_epik is placed by the JavaScript tag based on information sent from Pinterest with promoted traffic to help identify the user.» y «_derived_epik is placed by the Pinterest tag when a match is identified when no cookies are present, such as enhanced match.»
- Lo que la fuente no declara: naturaleza de primera o tercera parte y dominio por cookie, y duración propia de cada una. La frase general «The cookies are persistent for one year from when you install the tag» no las menciona por nombre, y la frase «The Pinterest tag creates and accesses cookies in a first-party context on your site domain» tampoco las nombra. Atribuir a ambas la primera parte sería inferencia.
- Tratamiento: permanecen en `privacy-tracker-pending-cookies.ts`. Pregunta pendiente (ver 9.4).

### 9.3 `ttp` (TikTok): sigue inerte

- Fuente: [Política general de cookies de TikTok](https://www.tiktok.com/legal/page/global/cookie-policy/en). Literal: «For example, we use the "ttp" first-party cookie for these purposes and it has a retention period of 1 year.» Los «purposes» de esa frase son: «To show you personalised ads from an advertiser if you have visited their website or app before.» (bajo «Advertising and measurement»).
- Este hallazgo cumple los requisitos 1, 2, 4 y 5 del dictamen n.º 15, 8.2 en la forma en que la fuente lo expresa, pero el dictamen exige una comprobación documental independiente y no admite la activación por la sola investigación de DesarrolloSeguro (8.3). Por eso `ttp` no se activa en esta versión. El fragmento queda registrado aquí para que el abogado lo valore.
- Discrepancias que la fuente deja abiertas: la misma política declara `ttwid` como «maximum of 13 months» (analítica) y «retained for 1 year» (seguridad); `_ttp` mantiene su entrada con 13 meses según la ayuda del píxel.

### 9.4 Preguntas pendientes

1. Dictamen de Luna: ¿el fragmento de la política de cookies de TikTok citado en este apartado satisface el requisito de comprobación documental independiente del dictamen n.º 15, 8.3, de forma que `ttp` pueda activarse como cookie de primera parte con categoría publicidad?
2. Resuelta el 2026-12-23 por decisión del desarrollador: `_epik` y `_derived_epik` son de primera parte del sitio auditado con duración de referencia de un año (sección 9.2).

## 10. Finalidades con fuente oficial atribuible al dominio (decisión del usuario P4, 2026-12-25)

Regla: un proveedor se cataloga con finalidad solo si una fuente oficial suya la describe y el dominio se le puede atribuir de forma comprobable. No hace falta que la página de la finalidad nombre el host: la atribución puede salir de otra fuente oficial o del registro del dominio (RDAP). No se deduce la finalidad de la ruta. Sin fuente, la comunicación sigue como hecho observado: no hay entrada curada y la semilla, si la recoge, la deja `unclassified_tracker`. Las entradas de esta sección no registran nombres de cookie. Páginas leídas el 2026-12-25 con WebFetch, que entrega extractos; los literales son los que devolvió.

| Entrada | Hosts | Categoría y finalidad | Fuente (`sourceUrl`) | Literal |
|---|---|---|---|---|
| `google-ads` | `doubleclick.net`, `googleadservices.com`, `googlesyndication.com` | `advertising` | https://business.safety.google/adscookies/ | «Google uses cookies for advertising, including serving and rendering ads» y «including google.com, doubleclick.net, googlesyndication.com, or googleadservices.com» |
| `permutive` | `edge.permutive.app` | `advertising` | https://docs.permutive.com/sdks/web/javascript-sdk/overview.md | «enables user segmentation, personalization, and ad targeting on your website»; el fragmento de instalación carga `<ORGANIZATION_ID>.edge.permutive.app` |
| `marfeel` | `sdk.mrf.io`, `events.newsroom.bi` | `analytics` | https://www.marfeel.com/docs/analytics/sdk-integrations/cookies-used-by-marfeel | «under the Marfeel-owned domain `events.newsroom.bi`». Apoyo: [alta del SDK](https://www.marfeel.com/docs/analytics/sdk-integrations/adding-the-marfeel-javascript-sdk-to-your-site) (carga desde `sdk.mrf.io`, «automatically tracks an initial PageView») y [CSP](https://www.marfeel.com/docs/analytics/sdk-integrations/enable-marfeel-sdk-on-your-content-security-policy) (lista ambos hosts) |
| `comscore` | `scorecardresearch.com` | `analytics` | https://www.scorecardresearch.com/Principle.aspx | «Comscore's tags are used for market research». La [política de Comscore](https://www.comscore.com/About/Privacy-Policy) añade publicidad basada en intereses fuera de la UE; no se usa |
| `sensic` | `sensic.net` | `analytics` | https://sensic.net/privacypolicy_en.html | «online advertising effectiveness research and media usage research» |
| `metricool` | `tracker.metricool.com` | `analytics` | https://help.metricool.com/en/article/use-of-cookies-in-metricool-6tkmt1/ | «data about the number of visits and pages viewed». La página no escribe el host: se atribuye por ser del dominio `metricool.com` del proveedor. Declara que no usa cookies ni identificadores únicos |
| `cloudflare-web-analytics` | `cloudflareinsights.com` | `analytics` | https://developers.cloudflare.com/web-analytics/data-metrics/data-origin-and-collection/ | «timing metrics - to show customers how their websites perform»; la baliza se carga de `static.cloudflareinsights.com` |
| `amazon-ads` | `amazon-adsystem.com` | `advertising` | https://github.com/amzn/ads-pao-amznjs-gtm-template | «conversion tracking, audience building, and attribution»; la [plantilla](https://raw.githubusercontent.com/amzn/ads-pao-amznjs-gtm-template/main/template.tpl) carga `https://c.amazon-adsystem.com/aat/amzn.js` y el [RDAP del dominio](https://rdap.markmonitor.com/rdap/domain/AMAZON-ADSYSTEM.COM) registra como titular «Amazon Technologies, Inc.» |

`comscore` cubre además `scorecardresearch.net`: el [RDAP del dominio](https://rdap.verisign.com/net/v1/domain/scorecardresearch.net) lo delega en servidores de nombres `*.COMSCORE.COM` (el titular figura oculto). La finalidad es la de las etiquetas ScorecardResearch de la misma fuente.

Sin finalidad atribuible (no se catalogan):

- `jwpltx.com` (JW Player): la [ayuda de JWX](https://docs.jwplayer.com/platform/docs/vdh-upload-videos) solo lo lista para que los cortafuegos no bloqueen vídeos y recursos; no declara finalidad. JWX documenta que el reproductor le envía señales de analítica, pero ninguna fuente leída dice que vayan a `jwpltx.com`, y el proveedor usa varios dominios con funciones distintas.
- Prometeo (clave IndexedDB `PrometeoDatabase`): no se identificó proveedor ni dominio.
- Google Ads `ccm` en `google.com` y `google.es`: la finalidad no se atribuye por la ruta, y esos dominios sirven también otros servicios.
- `experiences.newsroom.bi`, `experiences.mrf.io` y `marfeelexperiments….mrf.io`: la documentación leída no les atribuye finalidad analítica ni publicitaria.
