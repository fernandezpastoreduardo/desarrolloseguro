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
- Sin fuente oficial verificada para una entrada, esta no se incorpora y queda como pendiente de catálogo. Estado (2026-12-22): `_epik`, `_derived_epik` y `_pin_aem` quedan en `src/privacy-tracker-pending-cookies.ts` como `pending_official_source`, sin entrada de curación porque la spec no fija su dominio ni su fuente. `_pinterest_ct_ua` ya estaba restringida a `ct.pinterest.com`. `ttp` sigue sin reconocerse.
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
