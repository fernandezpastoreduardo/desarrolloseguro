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

- Solo primera parte, salvo `_GRECAPTCHA` en los dominios de su proveedor.
- Nombres genéricos (`sessionid`, `SESSION`, sesión de Rails, `SESS…` de Drupal, `cc_cookie`): solo si la cookie es
  HttpOnly o de sesión del navegador.
- `cart`, `cart_currency`, `localization` (Shopify) y `form_key` (Magento): solo con otra clave de la plataforma en la
  misma carga.
- `ServerID` no se reconoce por el nombre (ver punto 2). La sesión de Joomla tiene un nombre aleatorio: no se reconoce.

Pendiente del abogado: la lista completa y, en particular, si reCAPTCHA (`_GRECAPTCHA`, `_grecaptcha`) puede tratarse como
exenta. Las URL de fuente se citan de memoria técnica y deben comprobarse antes de publicar el catálogo.

## 2. Nombre y contenido (preferencias)

El nombre solo no basta. Se valoran las claves con nombre de tema (`theme`, `color-scheme`, `color-mode`, `dark-mode`),
de idioma (`lang`, `language`, `locale`, `idioma`, `i18nextLng`, `pll_language`) y `ServerID`.

Criterio de la central (dictamen 23): no se exige plazo, sino persistencia limitada a recordar la elección (finalidad). Una
clave es «preferencia de la web, según lo observado» (no se llama exenta ni técnica) solo si **consta** todo:

| Condición | Regla | Código si falta |
|---|---|---|
| Valor de una lista cerrada, sin identificador | `light`, `dark`; `true`/`false` si el nombre dice `dark`; `es`, `en`, `ca`, `eu`, `gl`, `fr`, `de`, `it`, `pt` (con región) | `value_not_preference` |
| Primera parte | dominio del sitio | `not_first_party` |
| No enviada en ninguna petición de las cargas, tampoco a la primera parte | URL, cuerpo, cabecera Cookie y nombres de cabecera; si no se pudo recoger todo, falta | `sent_in_request` |
| Correspondencia visible | idioma igual a `html[lang]`; tema oscuro con marca en `html`/`body`; claro con marca o control de tema | `no_visible_match` |
| Sin cambios entre las dos cargas | misma categoría en ambas; si en una no se pudo valorar, falta | `not_stable_between_loads` |

La persistencia se muestra como dato y no descalifica: `localStorage` «sin caducidad»; cookie de sesión, de un año o menos,
o de más de un año (se dice).

Consecuencia del criterio de envío: el navegador manda las cookies de primera parte en cada petición posterior a su
creación, así que una preferencia en cookie casi nunca pasa; en la práctica pasan las de almacenamiento web.

`ServerID`: no es una preferencia. Valor corto de etiqueta de servidor (`s1`, `web02`), cookie de sesión, primera parte y
no enviado a terceros (enviarse a su propio sitio es su función).

- El valor se lee solo en memoria en el ejecutor. La observación transporta nombre, dominio, códigos, persistencia y la
  categoría de la lista cerrada (dictamen 24 §3), que solo sirve para comparar las cargas y no se publica ni se guarda.
- El catálogo de rastreadores va antes, y una clave declarada de seguimiento no pasa.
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
- Atribución, no exención: técnica → `declared_technical` (sigue indeterminada) y nota `site_declares_technical`;
  preferencias → nota `site_declares_preferences`; si el sitio llama técnica a un rastreador del catálogo, nota
  `site_technical_contradicts_catalog` y manda lo observado.
- No cubierto: explicaciones en texto libre («la clave X sirve para…») sin categoría reconocida.

Pendiente del abogado: el texto adaptado de la discrepancia y la plantilla 1.b aplicada a «preferencias».
