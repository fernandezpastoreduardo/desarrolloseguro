# Claves reconocidas por la etapa de consentimiento (CLAVES)

Encargo de la central (decisión del desarrollador, 2026-12-25). Muchas webs quedan «No concluyente» solo porque una
clave no se reconoce. Afecta únicamente a D10 de `public-audit-v2-consent-not-applicable.md`: qué cookies y claves dejan
de contar como «no reconocidas». No cambia D5 (rastreadores), la nota ni lo observado.

## Invariante

Ninguna tecnología de seguimiento queda como técnica. El catálogo de rastreadores se consulta antes que cualquier otra
regla, y una clave que la política del sitio declara de seguimiento sigue contando aunque esté en el catálogo técnico.

## 1. Catálogo técnico con fuente oficial

Código: `worker/src/public-audit-v2-technical-cookie-catalog.ts` (amplía INC56) más las cookies de sesión de C6
(`core/src/public-audit-recognized-session-cookies-v1.ts`), que no se repiten. Cada entrada cita su fuente.

- Solo primera parte.
- Nombres genéricos (`sessionid`, `SESSION`, `SESS…` de Drupal, `cc_cookie`): solo si la cookie es
  HttpOnly o de sesión del navegador.
- `cart`, `cart_currency`, `localization` (Shopify) y `form_key` (Magento): solo con otra clave de la plataforma en la
  misma carga.
- `ServerID` no se reconoce por el nombre (ver punto 2). Las sesiones de Joomla y de Rails tienen un nombre que elige cada
  sitio: no se reconocen.

### Comprobación de las fuentes (consulta: 2026-12-25)

Regla de la central: la URL existe, es documentación oficial o código fuente oficial en una versión etiquetada, y dice o
define eso de esa clave; si no, fuera. Cada entrada lleva la fecha en `reviewedAt` y, si es código, la versión en la URL.

Vuelven por su código: `.AspNetCore.Mvc.CookieTempDataProvider` y `.AspNetCore.Identity.Application` (aspnetcore v9.0.0),
`_<app>_session` (rails v8.0.2), `wc_cart_hash_*` y `wc_fragments_*` (WooCommerce 9.5.1), `PrestaShop-*` (8.2.0),
`mage-translation-*` (Magento 2.3.4; ya no en 2.4.7), `joomla_user_state` (5.2.0), `cookie_notice_accepted` (2.5.5),
`moove_gdpr_popup` (4.15.0), `tarteaucitron` (v1.19.0), `cookielawinfo-checkbox-non-necessary` (1.9.4), y en C6
`laravel_session` (laravel v11.6.1) y `express:sess` (cookie-session 1.3.3).

Fuera: `secure_customer_sig`, `osano_consentmanager`, `osano_consentmanager_uuid` (sin código fuente público),
`_rails_session` en C6 (el código define el patrón, no ese nombre) y `CFTOKEN` (pendiente de una buena fuente).
`cmplz_*` e `_iub_cs-*` siguen estrechados.

`cookielawinfo-checkbox-{necessary,functional,performance,analytics,advertisement,others}`, `CookieLawInfoConsent` y
`viewed_cookie_policy`: documentadas por CookieYes como de la versión anterior de su plugin.

### Reconocidas con exención no determinada: reCAPTCHA

`_GRECAPTCHA` y `_grecaptcha` **no son técnicas**. No cuentan como no exentas ni como «sin catalogar», no acusan ni
restan, y por sí solas no permiten «no aplica»: la etapa queda `indeterminate` con motivo
`recognized_exemption_undetermined`. Se nombran en la nota `recaptcha_exemption_undetermined`. Solo primera parte o los
dominios de reCAPTCHA; si la política del sitio las declara de seguimiento, siguen el camino de las no reconocidas.
`rc::a` y `rc::c` siguen «no reconocidas»: ninguna documentación oficial consultada las nombra.

`wpEmojiSettingsSupports` no se añade: no se ha encontrado documentación oficial de WordPress que la describa.

Pendiente del abogado: la lista completa y si reCAPTCHA puede tratarse como exenta.

## 2. Nombre y contenido (preferencias)

El nombre solo no basta. Se valoran las claves con nombre de tema (`theme`, `color-scheme`, `color-mode`, `dark-mode`),
de idioma (`lang`, `language`, `locale`, `idioma`, `i18nextLng`, `pll_language`) y `ServerID`.

Criterio de la central (dictamen 23): no se exige plazo, sino persistencia limitada a recordar la elección (finalidad). Una
clave es «preferencia de la web, según lo observado» (no se llama exenta ni técnica) solo si **consta** todo:

| Condición | Regla | Código si falta |
|---|---|---|
| Valor de una lista cerrada, sin identificador | `light`, `dark`; `true`/`false` si el nombre dice `dark`; `es`, `en`, `ca`, `eu`, `gl`, `fr`, `de`, `it`, `pt` (con región) | `value_not_preference` |
| Primera parte | dominio del sitio | `not_first_party` |
| No enviada | almacenamiento web: en ninguna petición de las cargas, tampoco a la primera parte; cookie: a ningún tercero (al propio sitio se envía como todas, y se dice). URL, cuerpo, cabecera Cookie y nombres de cabecera; si no se pudo recoger todo, falta | `sent_in_request` |
| Correspondencia visible | idioma igual a `html[lang]`; tema oscuro con marca en `html`/`body`; claro con marca o control de tema | `no_visible_match` |
| Sin cambios entre las dos cargas | misma categoría en ambas; si en una no se pudo valorar, falta | `not_stable_between_loads` |

La persistencia se muestra como dato y no descalifica: `localStorage` «sin caducidad»; cookie de sesión, de un año o menos,
o de más de un año (se dice).

La central aceptó (2026-12-25) que en cookies se exija solo «no enviada a terceros»: el navegador las manda siempre a su
sitio.

`ServerID`: no es una preferencia. Valor corto de etiqueta de servidor (`s1`, `web02`), cookie de sesión, primera parte y
no enviado a terceros (enviarse a su propio sitio es su función).

- El valor se lee solo en memoria en el ejecutor. La observación transporta nombre, dominio, códigos, persistencia y la
  categoría de la lista cerrada (dictamen 24 §3), que solo sirve para comparar las cargas y no se publica ni se guarda.
- El catálogo de rastreadores va antes, y una clave declarada de seguimiento no pasa.
- En «no aplica», el literal A1 (dictamen 16) solo se usa si no se vio ningún aviso ni preferencia. Literales del dictamen 43
  (recibidos de la central):
  - aviso informativo (control visible de informar o cerrar, sin otras señales): `informational_notice_observed`;
  - una sola preferencia como único dato guardado, en cookie o almacenamiento, y sin aviso: `web_preference_is_only_key`;
  - reCAPTCHA: «Tecnología reconocida; no se ha podido determinar su exención con la información observada.»
  Con otras señales de aviso: «indicios de un aviso» (`consent_notice_signals_observed`, aprobado como provisional).
- La etapa publica en `consentStage.notes`: `web_preference_*` siempre que algo pase, y `preference_*` cuando no concluye
  por claves sin reconocer. Sin nombres ni valores.
- Límites conocidos: un reenvío desde el servidor del propio sitio no es observable, y un envío con el valor transformado o
  bajo otro nombre de parámetro puede no detectarse.

Pendiente del abogado: los textos de las notas (provisionales).

## 3. Lo que explica el propio sitio

- Enlace: si no hay ninguno con «cookies», se sigue el de privacidad del propio sitio (aviso o pie antes que otros). Solo
  cuenta si se lee y habla de cookies o almacenamiento local; si no, sigue como «no localizada» (no cambia veredictos).
- Se leen además las categorías «técnica/necesaria/esencial» y «preferencias» por nombre, en tablas y listas (misma
  regla que R3 y R4). El sinónimo es exacto; el texto libre no se interpreta ni se cita.
- Sinónimos técnicos añadidos por el dictamen 34, C1: imprescindible, funcional, personalización, seguridad, sesión,
  consentimiento y gestión del CMP («estrictamente necesaria» ya estaba; «preferencias», que el dictamen también lista,
  conserva su propia atribución). Regla aprobada: «La declaración del sitio se conserva como información atribuida. La
  clasificación de DesarrolloSeguro se basa en la evidencia observada, la documentación disponible y las reglas del
  catálogo.»
- Atribución, no exención: técnica → `declared_technical` (sigue indeterminada) y nota `site_declares_technical`;
  preferencias → nota `site_declares_preferences`; si el sitio llama técnica a un rastreador del catálogo, nota
  `site_technical_contradicts_catalog` y manda lo observado.
- No cubierto: explicaciones en texto libre («la clave X sirve para…») sin categoría reconocida.

Pendiente del abogado: el texto adaptado de la discrepancia y la plantilla 1.b aplicada a «preferencias».
