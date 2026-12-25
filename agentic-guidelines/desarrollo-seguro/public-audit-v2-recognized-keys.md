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
de idioma (`lang`, `language`, `locale`, `idioma`, `i18nextLng`, `pll_language`) y `ServerID`. Una preferencia deja de ser
«no reconocida» solo si cumple todo:

| Condición | Regla | Código si falta |
|---|---|---|
| Valor limitado | `light`, `dark`; `true`/`false` si el nombre dice `dark`; `es`, `en`, `ca`, `eu`, `gl`, `fr`, `de`, `it`, `pt` (con región) | `value_not_preference` |
| Primera parte | dominio del sitio | `not_first_party` |
| Sin envío a terceros | contraste con URL y cuerpo de las peticiones observadas a otros hosts; si no se pudo recoger todo, falta | `third_party_sharing_not_excluded` |
| Duración limitada | cookie de sesión o de 366 días como máximo, o `sessionStorage`. `localStorage` no caduca: falta | `duration_unlimited` |
| Correspondencia visible | idioma igual a `html[lang]`; tema oscuro con marca en `html`/`body`; claro con marca o control de tema | `no_visible_match` |

`ServerID`: valor corto de etiqueta de servidor (`s1`, `web02`), cookie de sesión, primera parte y no enviado; sin
correspondencia visible.

- El valor se lee solo en memoria en el ejecutor. La observación transporta nombre, dominio y códigos; nunca el valor.
- El catálogo de rastreadores va antes, y una clave declarada de seguimiento no se exime.
- La etapa publica en `consentStage.notes` los códigos `preference_*` (sin nombres ni valores) cuando no concluye por
  claves sin reconocer. Un informe sin notas es como antes.
- Fallo al leer: no hay valoración y las claves siguen sin reconocer.
- Límite conocido: un reenvío a terceros desde el servidor del propio sitio no es observable.

Pendiente del abogado: los textos de las notas (provisionales), el máximo de 366 días y si una preferencia en
`localStorage`, sin caducidad, puede considerarse de duración limitada. Hoy NO.
