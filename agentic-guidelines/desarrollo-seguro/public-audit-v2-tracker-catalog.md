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
