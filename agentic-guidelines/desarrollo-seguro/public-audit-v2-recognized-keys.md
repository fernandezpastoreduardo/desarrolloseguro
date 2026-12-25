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
