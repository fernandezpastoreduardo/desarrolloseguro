# Rediseño del sitio: «escáner vivo»

Estado: **plan aprobado en dirección; T1 y T2 completadas y aprobadas; T3a, T3b, T3a–T8 completadas; T9 y T10 completadas; rediseño cerrado.**
Fecha: 2026-12-15. Rama de trabajo: `feat/uxui`.

Este documento es la especificación y el plan de ejecución. Está escrito para
que un agente con menos contexto (p. ej. Haiku) pueda ejecutar **una tarea cada
vez**, sin inferir decisiones de producto. Si algo no está aquí, **no lo
decidas: pregunta al usuario** (AGENTS.md §10 y §11).

## 1. Decisiones ya tomadas por el usuario

| # | Decisión | Fuente |
|---|----------|--------|
| D1 | Dirección estética «escáner vivo inmersivo»: oscuro profundo, glow turquesa, navegador escaneado en directo, cinta de hallazgos, bento de cinco lentes, revelado al hacer scroll. | Elección explícita tras dos propuestas rechazadas (genérica y editorial sobria: «quiero efecto wow, no anticuado ni manido»). |
| D2 | Se aplica a **todo el sitio**: las 15 páginas estáticas de `desarrollo-seguro/` y la interfaz `/app/` (cabecera, pie y vistas del analizador). | Usuario. |
| D3 | **Oscuro por defecto**, con **versión clara seleccionable en todas las páginas**. | Usuario. |
| D4 | El campo de URL de la home **lanza el análisis**: envía a `/app/?url=<valor>` y `/app/` arranca solo (comportamiento ya existente para `?url=`). | Usuario (opción A). |
| D5 | Se conservan el logotipo/isotipo actual y el turquesa oscuro `#00645f`. | AGENTS.md canon §2. |
| D6 | Paleta clara de la lámina T1 aprobada (resuelve P1). | Usuario, 2026-12-15. |
| D8 | **Primera visita sin cookie `ds-theme`: se sigue `prefers-color-scheme`** del sistema (`light` → claro; `dark` o sin preferencia → oscuro). Una elección explícita del botón (cookie) prevalece siempre sobre el sistema. Resuelve P2. | Usuario, 2026-12-15. |
| D9 | **Tipografía: solo pila del sistema**, sin archivos de fuente: texto `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`; datos/etiquetas `ui-monospace, "SF Mono", Menlo, Consolas, monospace`. Prohibido `@font-face` y fuentes remotas. Resuelve P3. | Usuario, 2026-12-15. |
| D10 | **Lighthouse mide también las páginas estáticas** (home primero; después el resto) en móvil y escritorio, **como dato informativo durante el rediseño**: se ejecuta y se informa en cada tarea, pero no bloquea el push. Pasa a bloqueante (≥ 96 en Rendimiento, Accesibilidad y Buenas prácticas) al cerrar el rediseño en T10; antes de eso, cualquier resultado < 96 se reporta al usuario con su causa. `/app/` mantiene su gate bloqueante actual sin cambios. Resuelve P6. | Usuario, 2026-12-15. |
| D11 | **Copy de la home: se usa tal cual el de la lámina** `references/home-escaner-vivo-v3.html` en T5–T7 (sin reescribirlo ni «mejorarlo»), con dos ajustes obligatorios: dominios de ejemplo `*.example` y etiqueta visible «Ejemplo» en la escena. Es provisional: el usuario lo revisará después de implementar; no se considera copy definitivo en `doc/`. Resuelve P4. | Usuario, 2026-12-15. |
| D12 | **Vistas interiores: lámina antes de implementar.** Una lámina por tipo de vista (página de contenido —Qué hacemos, Personas, Empresas, Sello, Verificar, Privacidad, Política—; listado —Actualidad—; artículo; vistas del informe en `/app/`), en `agentic-guidelines/desarrollo-seguro/references/`, con ambos temas. Ninguna vista se implementa hasta que su lámina esté aprobada por el usuario. Resuelve P5. | Usuario, 2026-12-16. |
| D7 | **Los indicadores de infracción conservan en el tema claro exactamente el rojo del oscuro** (`#ff6a55` y sus derivados: sellos «Infracción acreditada», puntos y líneas hacia destinos de datos, cruces de la cinta, filas y etiquetas de incumplimiento). No se oscurecen ni se ajustan por contraste en claro. Es una excepción consciente a la regla de contraste de §4.6 solo para estos indicadores; todo texto que no sea un indicador de infracción sigue obligado a AA. **Modificación para los chips del informe V2 (`/app/v2/`) y de la home estática:** en claro, solo su **texto** pasa a `#8a1d0e` (`--ds-danger-ink`, AA); borde y relleno conservan el rojo del oscuro y el tema oscuro no cambia. **`/app/` (V1) queda intacto, sin este arreglo** (usuario, 2026-12-24): sus chips siguen con `#ffb9ae` en claro, que no cumple AA. | Usuario, 2026-12-15; modificada por el desarrollador, 2026-12-24. |

Referencia visual obligatoria: [`references/home-escaner-vivo-v3.html`](references/home-escaner-vivo-v3.html)
(ábrela en un navegador; es un prototipo, **no** código de producción: no
copies su CSS en línea ni su `<script>` en bloque).

## 2. Decisiones pendientes (bloquean la tarea indicada)

Ninguna a 2026-12-16 (P1–P6 resueltas en D6–D12). Cualquier duda nueva: pregunta **una por turno** al usuario.

## 3. Estado actual relevante (comprobado)

- HTML estático: `desarrollo-seguro/*.html` y `desarrollo-seguro/actualidad/*.html`.
  La lista de páginas y assets publicados está en
  `apps/desarrollo-seguro/web/scripts/build-public-site-assets.mjs`
  (`htmlPages`, `publicScripts`, `publicAssets`). Un asset nuevo que no se
  añada ahí **no se publica**.
- SCSS estático: entrada `desarrollo-seguro/styles.scss`, parciales en
  `desarrollo-seguro/styles/` (`_tokens.scss`, `_foundation.scss`,
  `_navigation.scss`, `_home*.scss`, `_motion.scss`, …). Se compila a
  `/app/site.css`.
- `/app/` (React): cabecera/pie compartidos en
  `apps/desarrollo-seguro/web/src/public-navigation/`; portal en
  `src/public-scan-portal/`. `getTargetUrlFromLocation()` en
  `public-scan-portal.tsx` ya lee `?url=`.
- Tema: `desarrollo-seguro/theme.js`. Cookie `ds-theme` con
  `Path=/desarrollo-seguro` → **`/app/` no la ve**. Por defecto hoy es claro
  (`data-theme` ausente = claro, `data-theme="dark"` = oscuro). Test:
  `scripts/test-public-theme-cookies.mjs` (afirma «theme defaults to light»).
- CSP en `<meta>` de cada HTML estático con `form-action 'none'` → un
  `<form>` hacia `/app/` hoy queda bloqueado.
- Tests de páginas: `scripts/test-public-site-pages.mjs`; e2e con Playwright
  en `apps/desarrollo-seguro/web/e2e/`.
- Lighthouse: `scripts/lighthouse-lab.mjs` mide solo `https://127.0.0.1:<port>/app/`.

## 4. Requisitos transversales (aplican a todas las tareas)

1. **Sin dependencias nuevas** (§9). Nada de librerías de animación, 3D,
   iconos ni fuentes remotas. CSS/SCSS + SVG inline + JS propio mínimo.
2. **SCSS únicamente** (§8). Nada de `<style>` en línea en el HTML de
   producción; `style-src` mantiene lo que ya hay.
3. **SOLID / un archivo por responsabilidad** (§3): un parcial SCSS por
   bloque de la home; un módulo JS por comportamiento (escritura del campo,
   revelado por scroll, brillo del cursor). Nada de un `home.js` que lo haga todo.
4. **Sin peticiones externas, sin cookies nuevas, sin analítica.** Los
   únicos datos que salen son la URL que la persona envía a `/app/`.
5. **`prefers-reduced-motion: reduce`**: se desactivan todas las
   animaciones y transiciones; el contenido queda visible y estático
   (detecciones visibles, anillo relleno, sin cinta en movimiento).
6. **Accesibilidad**: contraste AA en ambos temas (texto normal ≥ 4.5:1), salvo la excepción D7;
   animaciones decorativas con `aria-hidden="true"`; la escena del escáner
   tiene un texto alternativo único (p. ej. «Ejemplo ilustrativo de
   análisis de una web ficticia»); foco visible; nada esencial depende de hover.
7. **Datos de ejemplo**: solo dominios reservados `*.example`; la escena
   lleva una etiqueta visible «Ejemplo». No se nombra ninguna web real.
   Cifras y precepto del ejemplo deben ser coherentes (art. 22.2 LSSI-CE para
   cookies sin consentimiento; organismo AEPD) — ver
   `agentic-guidelines/legal-evidence-and-sanctions.md`.
8. **Rendimiento**: animaciones solo con `transform`/`opacity`/`filter`
   ligeros; nada de `backdrop-filter` en elementos grandes que se animan;
   el JS se carga con `defer`; imágenes con `width/height`, WebP + JPEG,
   `loading="lazy"` fuera del primer pantallazo.
9. **Tests al día en la misma tarea** (§31): si cambias copy, estructura,
   estilos o tema, actualiza los tests que expresan el contrato anterior
   **antes** de ejecutar la suite.
10. **No cambies** navegación (5 destinos, mismo orden), rutas, ni
    comportamiento del analizador salvo lo descrito aquí.

## 5. Tareas

Cada tarea = una unidad revisable = un commit (código + tests + doc juntos,
§28). **No empieces la siguiente sin que el usuario lo indique** (§17).

Formato: Objetivo · Archivos · Pasos · Aceptación · Verificación · Fuera de alcance.

---

### T1 — Lámina clara (prototipo, sin código de producción)

- **Objetivo**: validar la paleta clara antes de tocar SCSS.
- **Archivos**: `agentic-guidelines/desarrollo-seguro/references/home-escaner-vivo-v3.html`.
- **Pasos**:
  1. Pasar los colores a variables CSS bajo `:root` (oscuro) y
     `[data-theme="light"]` (claro).
  2. Añadir un botón «Modo claro/oscuro» en la cabecera de la lámina que
     alterne el atributo.
  3. Proponer paleta clara: fondo papel cálido (`#f7f1e8` actual o similar),
     tinta `#202322`, turquesa `#00645f` para acentos, glow reducido; el
     escáner sigue siendo una «pantalla» oscura dentro de la página clara.
  4. Comprobar contraste AA de cada par texto/fondo y anotarlo en un
     comentario al final del archivo.
- **Aceptación**: ambos temas se ven completos; el usuario aprueba (resuelve P1).
- **Verificación**: captura headless de ambos temas
  (`Google Chrome --headless=new --screenshot`), sin abrir ventanas visibles (§30).
- **Fuera de alcance**: cualquier archivo fuera de `references/`.

### T2 — Especificación cerrada

- **Objetivo**: con P1–P3 respondidas, actualizar este documento: tabla de
  tokens definitiva (nombre SCSS → valor oscuro → valor claro), fuente,
  regla de primera visita.
- **Archivos**: este documento.
- **Resultado**: ver §8.
- **Aceptación**: el usuario lo aprueba. Ninguna fila de §2 que bloquee T3–T4 queda abierta.

### T3a — Tokens y selector de tema en las páginas estáticas

- **Objetivo**: las 15 páginas estáticas usan los tokens de §8 en ambos
  temas, con el nuevo modelo de tema. Sin maquetación nueva (la estructura y
  disposición actuales se mantienen; solo cambian colores, tipografía D9 y
  tokens no temáticos de §8.3/§8.9).
- **Archivos**:
  - `desarrollo-seguro/styles/_tokens.scss`: solo tokens no temáticos de §8.3
    con las resoluciones de §8.9 (5–8). Eliminar `$paper`, `$ink`,
    `$turquoise`, `$coral` cuando ya no se usen.
  - Nuevo `desarrollo-seguro/styles/_themes.scss`: emite las custom properties
    `--ds-*` de §8.1 en `:root` (oscuro) y `[data-theme="light"]`, y las de
    §8.2 y `--ds-logo-tile`. Único archivo con colores literales. Importado el
    primero en `desarrollo-seguro/styles.scss`.
  - Resto de parciales de `desarrollo-seguro/styles/`: sustituir colores
    literales y variables de color por `var(--ds-*)`. Eliminar las reglas
    `[data-theme="dark"]` (el oscuro es ahora el defecto); lo que deba cambiar
    en claro, va por token, no por reglas duplicadas.
  - `desarrollo-seguro/theme.js`: `data-theme="light"` explícito para claro;
    ausencia = oscuro. Sin cookie válida, aplicar D8 con
    `matchMedia("(prefers-color-scheme: light)")` antes del primer pintado (el
    script sigue en `<head>` sin `defer`). No escribir cookie hasta que la
    persona pulse el botón. Etiquetas del botón invertidas en consecuencia.
  - Cookie: `THEME_COOKIE_PATH` pasa a `/`. Al escribir, expirar también la
    antigua con `Max-Age=0; Path=/desarrollo-seguro`. Al leer, si coexisten,
    prevalece la de path `/` (en `document.cookie` aparece primero la de path
    más largo: no confiar en el orden; leer todas las apariciones y aplicar la
    regla explícitamente).
  - `scripts/test-public-theme-cookies.mjs`: actualizar aserciones (defecto
    según sistema, path `/`, expiración de la antigua, sin escritura sin clic,
    cookie prevalece sobre sistema, valores no válidos ignorados).
  - `scripts/test-public-site-pages.mjs`: actualizar si afirma colores,
    clases o textos del botón de tema.
  - `desarrollo-seguro/politica-de-privacidad.html` (y `privacidad.html` si
    lo describe): actualizar la descripción de la cookie `ds-theme` (path `/`,
    valores, cuándo se crea).
- **Aceptación**:
  - Sin cookie y sistema en claro → claro; sistema en oscuro o sin
    preferencia → oscuro. Con cookie, manda la cookie.
  - Sin pulsar el botón no se crea cookie.
  - Indicadores de infracción con el mismo rojo en ambos temas (D7); en los chips del informe V2 y de la home, el texto en claro es `#8a1d0e` (`/app/` V1 no cambia).
  - Ningún color literal fuera de `_themes.scss` (comprobar con grep de
    `#[0-9a-fA-F]{3,8}` y `rgba?\(` en `desarrollo-seguro/styles/`).
  - Las 15 páginas se ven correctas en ambos temas (capturas headless
    1440 px y 390 px de: index, metodologia, para-personas, actualidad, un
    artículo, verificar).
- **Verificación**: `node scripts/test-public-theme-cookies.mjs`,
  `node scripts/test-public-site-pages.mjs`, build de los assets públicos.
- **Fuera de alcance**: `/app/` (T3b); maquetación nueva (T4+).
- **Tamaños tipográficos en vistas existentes**: las vistas aún no rediseñadas
  usan `$type-section-legacy` (32 px) y `$type-display-legacy` (56 px). La
  escala nueva (`$type-h1`, `$type-h2`) solo se aplica a vistas rediseñadas;
  al rediseñar cada vista, sustituir los `-legacy` y eliminarlos al final (T10).
- **Nota de transición**: entre T3a y T3b, `/app/` sigue con su tema propio.
  No se publica (push) T3a sin T3b salvo que el usuario lo decida.

### T3b — Migración de `/app/` a los tokens y al tema compartido

- **Objetivo**: `/app/` usa los mismos tokens y la misma preferencia de tema.
- **Archivos** (inventario §8.5): `public-scan-portal.scss`,
  `public-audit-v2-page.scss`, `public-audit-report.scss`,
  `first-entry-notice.scss`, `public-navigation.scss`.
  - Sustituir la paleta navy y los literales por `var(--ds-*)`; reemplazar
    los `--ds-*` y `$ds-*`/`$site-*` propios que colisionan (§8.9.9).
    `/app/` debe cargar las custom properties de `_themes.scss` (reutilizar el
    mismo parcial, no copiarlo).
  - Extraer `apps/desarrollo-seguro/web/src/theme-preference/theme-preference.ts`
    (+ `.spec.ts`): leer cookie / sistema (D8), aplicar `data-theme`, escribir
    cookie con las mismas reglas que `theme.js`. Los componentes que hoy
    hacen `useState(false)` para `darkTheme` lo usan en su lugar.
  - Actualizar specs de `public-navigation` y del portal que afirmen el
    tema por defecto claro o clases/colores antiguos.
- **Aceptación**: mismas reglas de tema que T3a; cambiar el tema en una
  página estática se respeta en `/app/` y viceversa; sin literales de color
  en esos SCSS; informes y modales legibles en ambos temas.
- **Verificación**: vitest de `apps/desarrollo-seguro/web`, e2e de cambio de
  tema entre `/desarrollo-seguro/` y `/app/`, capturas de `/app/` con un
  informe de fixture en ambos temas, Lighthouse de `/app/` (gate bloqueante actual).
- **Fuera de alcance**: maquetación nueva de `/app/`.

### T4 — Cabecera y pie compartidos con el nuevo estilo

- **Objetivo**: cabecera flotante translúcida y pie de la lámina, en todas las
  páginas estáticas **y** `/app/` (mismo aspecto, misma estructura que hoy).
- **Archivos**: `desarrollo-seguro/styles/_navigation.scss` (estáticas),
  `apps/desarrollo-seguro/web/src/public-navigation/public-navigation.scss` (app).
  El HTML de cabecera/pie **no cambia** de estructura (mismos enlaces, mismos
  `aria-*`, menú móvil `<dialog>`).
- **Detalles**: isotipo sobre pieza clara redondeada (`--ds-logo-tile`) en
  ambos temas (§8.9.1); «Analizar una web» como botón turquesa degradado; enlace activo con
  fondo sutil.
- **Aceptación**: aspecto equivalente en estáticas y `/app/` en ambos temas;
  menú móvil operativo; foco visible.
- **Verificación**: tests de `public-navigation`, `test-public-site-pages.mjs`,
  capturas headless escritorio (1440) y móvil (390) en ambos temas.

### T5 — Hero de la home con formulario que lanza el análisis

- **Objetivo**: titular, campo de URL funcional y escena del escáner.
- **Archivos**:
  - `desarrollo-seguro/index.html`: sustituir la sección `home-hero`.
  - Formulario sin JS obligatorio:
    `<form class="home-scan-form" action="/app/" method="get" role="search">`
    con `<label>` visible o accesible, `<input type="text" name="url"
    inputmode="url" autocomplete="url" required maxlength="2048">` y
    `<button type="submit">Analizar</button>`. `type="text"` (no `url`)
    porque `/app/` acepta direcciones sin esquema.
  - **CSP solo de `index.html`**: `form-action 'none'` → `form-action 'self'`.
    El resto de páginas lo mantienen.
  - Escena del escáner: SVG/HTML estático con clases; animaciones en un nuevo
    `desarrollo-seguro/styles/_home-scanner.scss`. Marcada `aria-hidden`
    salvo su etiqueta «Ejemplo».
  - Texto que se escribe solo en el campo: **no** — el campo es real y
    editable; el efecto de escritura va como `placeholder` rotatorio en
    `desarrollo-seguro/home-placeholder-rotator.js` (respeta reduced-motion;
    se detiene al enfocar). Añadirlo a `publicScripts`.
  - Contador del anillo: CSS puro (`stroke-dashoffset`); el número final se
    escribe en el HTML (sin contar con JS).
  - Sustituir/retirar `_home-hero.scss`.
- **Aceptación**:
  - Enviar un dominio público navega a `/app/?url=<dominio>` y el análisis
    arranca (comportamiento existente). Los placeholders `*.example` son solo
    pistas visuales: `/app/` rechaza dominios reservados, y es correcto.
  - Funciona sin JS. Vacío → validación nativa, no navega.
  - Con reduced-motion, la escena queda estática y legible.
- **Verificación**: e2e Playwright (envío del formulario → `/app/?url=` →
  estado de análisis iniciado, con la API simulada como en los e2e
  existentes); `test-public-site-pages.mjs` actualizado (nueva CSP de la
  home, nuevo script); capturas.
- **Fuera de alcance**: cambios en `/app/` o en su lectura de `?url=`.

### T6 — Cinta de hallazgos y bento «Cinco lentes»

- **Archivos**: `index.html`; nuevos `_home-ticker.scss`, `_home-lenses.scss`;
  `desarrollo-seguro/pointer-glow.js` (brillo que sigue al cursor en las
  celdas; sin efecto en táctil ni con reduced-motion).
- **Reglas**: cinta duplicada en HTML con la segunda copia `aria-hidden`;
  pausa al hover/foco. Mini visualizaciones en SVG inline.
- **Aceptación**: legible en 390 px (bento en una columna); copy según D11.

### T7 — Cómo funciona, públicos, servicios y llamada final

- **Archivos**: `index.html`; nuevos `_home-steps.scss`, `_home-audiences.scss`,
  `_home-services.scss`, `_home-cta.scss`; `desarrollo-seguro/scroll-reveal.js`
  (IntersectionObserver; sin JS o con reduced-motion todo visible desde el inicio).
- **Reglas**: la llamada final repite el mismo formulario de T5 (mismo
  componente HTML y estilos, no una copia divergente). Retirar los parciales
  `_home-areas.scss`, `_home-project.scss`, `_home-community.scss` si quedan
  sin uso, y las imágenes que dejen de usarse (y de `publicAssets`).
- **Aceptación**: home completa equivalente a la lámina en ambos temas.

### T8 — Lighthouse y calidad de la home

- **Según D10**: ampliar `scripts/lighthouse-lab.mjs` para medir también
  `/desarrollo-seguro/` (móvil y escritorio), sin orígenes externos, con los
  umbrales en modo **informativo** para las estáticas (el gate de `/app/` no
  cambia). Debe existir un interruptor explícito para volverlo bloqueante en
  T10. Añadir su test en `lighthouse-lab.spec.mjs`.
- **Verificación**: comando Docker de `lighthouse-laboratory.md`; SonarQube
  local según AGENTS.md (Quality Gate `PASSED`).

### T9 — Vistas interiores (una subtarea por vista)

- **Depende de P5.** Una lámina por tipo de vista antes de implementar.
- **Láminas aprobadas (usuario, 2026-12-16)** en `references/`:
  `vista-contenido-v1.html` (páginas de contenido, con variante A «pasos» y
  variante B «texto legal con índice»), `vista-listado-v1.html`
  (Actualidad), `vista-articulo-v1.html` (artículo) y
  `vista-informe-v1.html` (informe de `/app/`).

Reglas comunes a todas las subtareas de T9:

1. **Copy real sin cambios.** Se conserva el texto actual de cada página. De
   la lámina solo se incorporan los rótulos marcados `<!-- copy nuevo -->`
   que sean de producto (no los de anotación de la lámina: «Variante A»,
   «Mismo sistema…», la nota fija «Lámina T9»).
2. **Cabecera y pie reales (T4).** No se copia la cabecera de la lámina (en
   móvil se parte en tres filas); se mantiene la de T4 con su menú móvil.
3. **Estilos.** Un parcial SCSS por tipo de vista, con los tokens de
   `_themes.scss`/`_tokens.scss`; ningún color literal fuera de
   `_themes.scss`. Si falta un token, se añade a `_themes.scss` en ambos
   temas. Los indicadores de infracción usan el rojo del oscuro también en
   claro (D7). Las vistas rediseñadas dejan de usar `$type-*-legacy`.
4. **Interacción.** El brillo de tarjetas y la aparición al desplazar
   reutilizan `pointer-glow.js` y `scroll-reveal.js` de la home; respetan
   `prefers-reduced-motion` y el contenido es visible sin JavaScript.
5. **Sin capas decorativas de la lámina que penalicen rendimiento**: la
   rejilla y la aurora de fondo solo si ya existen en el sistema de la home
   y sin animaciones adicionales.
6. **Pictogramas** SVG en línea, `aria-hidden="true"`, con el trazo de la
   lámina (`stroke` del acento; rojo solo donde signifique infracción o
   fuga de datos). Para páginas sin pictograma en la lámina se dibujan con
   el mismo lenguaje: 112×72, trazo 2, sin texto.
7. **Tests al día (§31).** Se actualizan en la misma subtarea las
   aserciones de `scripts/test-public-site-pages.mjs` y los e2e que
   describan el marcado anterior.
8. **Clases y parciales huérfanos se eliminan** en la subtarea que deja de
   usarlos.
9. Verificación de §6 (pasos 1–6) por subtarea; capturas 1440 y 390 en
   claro y oscuro de cada página tocada, sin desbordamiento horizontal.

Subtareas, en este orden (un commit cada una, con su documentación):
(T9c–T9f se implementaron en paralelo y comparten el test de páginas y
`_motion.scss`, por lo que van en un único commit.)

- **T9a · Públicos** (`para-personas.html`, `para-empresas.html`): plantilla
  de contenido de la lámina (cabecera de página en dos columnas con la foto
  actual, tarjetas numeradas con pictograma en rejilla de dos columnas,
  `callout`, fila de llamada a la acción). Los pasos de `para-empresas`
  usan la variante A. Elimina `_audience-hero.scss`.
  **Acepta si**: textos idénticos a los actuales; una sola `h1`; tarjetas
  `article` con `h2`; foto con `alt` actual, `width`/`height` y
  `fetchpriority="high"`; sin desbordamiento a 390 px.
  *Nota de implementación (T9a):* títulos de tarjeta en `$type-feature` (34 px; la lámina usa 30 px) y pictogramas nuevos de `para-empresas` pendientes de revisión visual del usuario.
- **T9b · Qué hacemos** (`metodologia.html`): cabecera de página sin foto
  (texto a ancho de lectura) y pasos con la variante A; el bloque «Cómo
  leer la puntuación» como `callout`.
- **T9c · Privacidad** (`privacidad.html`, `politica-de-privacidad.html`):
  `privacidad` con tarjetas de la plantilla; la política con la variante B
  (índice lateral fijo en escritorio, estático en móvil; enlaces del índice
  a `id` de cada sección, única excepción de anclas autorizada por ser
  navegación dentro de la misma vista).
- **T9d · Sello y verificación** (`sello.html`, `verificar.html`): plantilla
  de contenido; se conserva el visual del sello y todo el comportamiento JS
  de verificación (estados, mensajes y resultados), solo cambia su estilo.
- **T9e · Actualidad (listado)** (`actualidad.html`): artículo destacado en
  horizontal y el resto en rejilla, con las fotos actuales.
- **T9f · Artículo** (los seis de `actualidad/`): portada con titular sobre
  la foto, cuerpo a ancho de lectura, fuentes y «Últimos artículos» al lado
  en escritorio y debajo en móvil.
- **T9g · Informe de `/app/`**: tarjetas con anillo y ventana de detalle de
  la lámina. La tarjeta y su resumen se llaman «Legalidad» (se unifica el
  rótulo «Ética» que quedaba en el resumen). Cada infracción muestra
  conducta, precepto, tipificación, organismo y multa máxima cuando el
  informe trae esos datos; no se inventan datos que el contrato no tenga.
  Hecho: las infracciones siguen en el cuerpo del informe además de en la
  tarjeta (norma 19: un incumplimiento acreditado no se esconde tras un
  clic); los anillos conservan el color por banda porque transmite el
  nivel. «Evaluación ética» se mantiene como marco general del producto;
  los textos de interpretación del motor quedan en `wanna-bes.md`.

### T10 — Documentación humana y cierre

- Antes de volver bloqueante la medición de estáticas, ejecutar el laboratorio
  al menos tres veces: el 2026-12-16 la home móvil dio 83 en una ejecución y
  98 en la siguiente (FCP/LCP/CLS). Si la variación persiste, investigarla y
  estabilizarla antes de activar `LIGHTHOUSE_STATIC_GATE=blocking`.

- Activar el gate bloqueante de Lighthouse para las estáticas (D10) y
  actualizar `lighthouse-laboratory.md`.

- Actualizar `doc/desarrollo-seguro.md` (párrafos de portada, tema y
  hero), y `doc/` de privacidad si cambió la cookie. Limpiar `wanna-bes.md`
  si aplica. Va **en el commit** de la última tarea funcional (sin commits solo de docs).

## 6. Comandos de verificación (en este orden, una vez por tarea)

No uses `pnpm install` ni `pnpm exec` en worktrees incompletos (ver AGENTS.md
«Atajos operativos»). Ejecuta binarios locales directamente.

1. `node scripts/test-public-site-pages.mjs`
2. `node scripts/test-public-theme-cookies.mjs`
3. Vitest de los módulos tocados (`apps/desarrollo-seguro/web`).
4. Build: `vite build` + `node apps/desarrollo-seguro/web/scripts/build-public-site-assets.mjs`.
5. Playwright e2e afectados (con acceso a loopback desde el primer intento).
6. Capturas escritorio/móvil × claro/oscuro, revisadas. **No uses
   `chrome --headless --window-size=390,...` para móvil**: Chrome impone un
   ancho mínimo de ventana y la captura sale recortada aunque la página no
   desborde. Usa Playwright (`playwright-core` de `node_modules/.pnpm`, con
   `executablePath` de Google Chrome) con `viewport: {width: 390}` y
   `colorScheme: "light" | "dark"`, y comprueba
   `document.documentElement.scrollWidth === innerWidth`.
7. En T8 y al cerrar: Lighthouse lab + SonarQube local.

Push solo con todo en verde (§20, §24). Deploy solo si el usuario lo pide.

## 7. Señales de que debes parar y preguntar

- Un cambio te obliga a tocar el comportamiento del analizador más allá de `?url=`.
- Lighthouse < 96 y la única salida es quitar un efecto aprobado.
- Una animación no se puede hacer sin librería.
- El copy de la lámina no encaja con un hecho del producto.

## 8. Tokens definitivos (T2)

Resultado de T2. Valores copiados literalmente de `references/home-escaner-vivo-v3.html` (no recalculados). Cuando la lámina no redeclara una variable en `[data-theme="light"]`, el valor claro es el heredado del `:root` y se marca *(heredado)*. Nada de esta sección se ha aplicado todavía al código: es la entrada de T3.

Cómputo: 63 tokens temáticos `--ds-*` (incluidos `--ds-brand` y `--ds-btn-text`, que son literales), más 19 de zona pantalla y 2 de foto. Cada variable de `:root` de la lámina (salvo `--c`, que se mapea a `--ds-danger` junto con `--bad-tx`) aparece en la columna de origen.

### 8.1 Tokens de color temáticos

| Custom property | Rol | Oscuro (defecto) | Claro (`[data-theme="light"]`) | Origen en lámina |
|---|---|---|---|---|
| `--ds-bg` | Fondo de página | `#030a0a` | `#f7f1e8` | `--bg` |
| `--ds-bg-alt` | Fondo alterno (sin uso en la lámina, duda 4) | `#071413` | `#efe7da` | `--bg2` |
| `--ds-grid-line` | Rejilla decorativa de fondo | `rgba(255,255,255,.09)` | `rgba(32,35,34,.06)` | `--grid` |
| `--ds-aurora` | Halo de fondo, tramo principal | `rgba(0,100,95,.55)` | `rgba(0,100,95,.14)` | `--aurora-a` |
| `--ds-aurora-soft` | Halo de fondo, tramo suave | `rgba(19,163,151,.18)` | `rgba(19,163,151,.06)` | `--aurora-b` |
| `--ds-cursor-glow` | Brillo que sigue al cursor | `rgba(95,242,222,.08)` | `rgba(0,100,95,.06)` | `--cursor` |
| `--ds-header` | Cabecera flotante translúcida | `rgba(5,16,15,.6)` | `rgba(255,253,248,.72)` | `--header-bg` |
| `--ds-surface` | Tarjeta, inicio del degradado | `rgba(255,255,255,.04)` | `#fffdf8` | `--card-a` |
| `--ds-surface-end` | Tarjeta, final del degradado | `rgba(255,255,255,.01)` | `#fffdf8` | `--card-b` |
| `--ds-surface-muted` | Panel secundario | `rgba(255,255,255,.02)` | `#fffdf8` | `--panel` |
| `--ds-band` | Franja de hallazgos (cinta) | `rgba(255,255,255,.02)` | `rgba(32,35,34,.03)` | `--ticker-bg` |
| `--ds-row` | Fila de tabla | `rgba(255,255,255,.03)` | `rgba(32,35,34,.03)` | `--row` |
| `--ds-note` | Nota fija inferior | `rgba(5,16,15,.8)` | `rgba(255,253,248,.92)` | `--note-bg` |
| `--ds-field` | Campo de entrada | `#061110` | `#fffdf8` | `--field` |
| `--ds-step-bg` | Caja del número de paso | `#061110` | `#fffdf8` | `--k-bg` |
| `--ds-cta-bg` | Fondo de la llamada final | `#040d0c` | `#fffdf8` | `--cta-bg` |
| `--ds-border` | Borde neutro | `rgba(255,255,255,.09)` | `rgba(32,35,34,.12)` | `--bd` |
| `--ds-fill` | Relleno suave (píldora, botón secundario, enlace activo) | `rgba(255,255,255,.05)` | `rgba(32,35,34,.05)` | `--gl` |
| `--ds-accent-border` | Borde de insignia y de acento | `rgba(95,242,222,.3)` | `rgba(0,100,95,.35)` | `--badge-bd` |
| `--ds-hover-border` | Borde en hover de celdas y servicios | `rgba(95,242,222,.35)` | `rgba(0,100,95,.35)` | `--cell-hover` |
| `--ds-cell-glow` | Brillo de celdas (bento) | `rgba(95,242,222,.12)` | `rgba(0,100,95,.08)` | `--cell-glow` |
| `--ds-icon-from` | Icono de servicio, inicio | `rgba(95,242,222,.2)` | `rgba(0,100,95,.12)` | `--ic-a` |
| `--ds-icon-to` | Icono de servicio, final | `rgba(0,100,95,.2)` | `rgba(0,100,95,.06)` | `--ic-b` |
| `--ds-icon-border` | Borde del icono de servicio | `rgba(95,242,222,.3)` | `rgba(0,100,95,.3)` | `--ic-bd` |
| `--ds-step-border` | Borde de la caja de paso | `rgba(95,242,222,.4)` | `rgba(0,100,95,.4)` | `--k-bd` |
| `--ds-step-glow` | Brillo de la caja de paso | `rgba(95,242,222,.2)` | `rgba(0,100,95,.12)` | `--k-glow` |
| `--ds-card-shadow` | Sombra de tarjeta de servicio | `rgba(0,100,95,.25)` | `rgba(0,100,95,.12)` | `--sv-shadow` |
| `--ds-cta-border` | Borde de la llamada final | `rgba(95,242,222,.25)` | `rgba(0,100,95,.25)` | `--cta-bd` |
| `--ds-cta-spin` | Destello giratorio del borde de la llamada final | `rgba(95,242,222,.12)` | `rgba(0,100,95,.06)` | `--cta-spin` |
| `--ds-cta-glow` | Brillo de la llamada final | `rgba(0,100,95,.8)` | `rgba(0,100,95,.1)` | `--cta-glow` |
| `--ds-tile-glow` | Halo del logotipo | `rgba(95,242,222,.25)` | `rgba(0,100,95,.15)` | `--tile-glow` |
| `--ds-text` | Texto principal | `#e8f3f1` | `#202322` | `--tx` |
| `--ds-text-muted` | Texto secundario | `#8aa5a1` | `#5a5e5b` | `--mu` |
| `--ds-accent` | Acento: etiquetas, iconos, énfasis | `#5ff2de` | `#00645f` | `--t3` |
| `--ds-accent-strong` | Acento sólido: hub, degradados, fondos de marca | `#00645f` | `#0b7f76` | `--t` |
| `--ds-accent-soft` | Acento suave (sin uso en la lámina, duda 4) | `#13a397` | `#13a397 *(heredado)*` | `--t2` (sin redeclarar en claro) |
| `--ds-brand` | Turquesa de marca (D5), igual en ambos temas | `#00645f` | `#00645f` | Literal `#00645f` de la lámina, sin variable |
| `--ds-title-1` | Degradado del titular, tramo 1 | `#fff` | `#00645f` | `--grad-1` |
| `--ds-title-2` | Degradado del titular, tramo 2 | `#5ff2de` | `#0b8077` | `--grad-2` |
| `--ds-title-3` | Degradado del titular, tramo 3 | `#13a397` | `#00645f` | `--grad-3` |
| `--ds-title-4` | Degradado del titular, tramo 4 | `#fff` | `#00645f` | `--grad-4` |
| `--ds-net-line` | Líneas de la red (escena) | `rgba(95,242,222,.33)` | `rgba(0,100,95,.4)` | `--net-line` |
| `--ds-net-node` | Nodos de la red (escena) | `#0b1a19` | `#fffdf8` | `--net-node` |
| `--ds-bar-from` | Barras de gráfico, inicio | `#5ff2de` | `#0b8077` | `--bar-a` |
| `--ds-bar-to` | Barras de gráfico, final | `#00645f` | `#00645f` | `--bar-b` |
| `--ds-btn-from` | Botón primario, inicio | `#0e8379` | `#00756e` | `--btn-a` |
| `--ds-btn-to` | Botón primario, final | `#00645f` | `#00645f` | `--btn-b` |
| `--ds-btn-text` | Texto del botón primario | `#ffffff` | `#ffffff` | Literal `#fff` en `.btn`, sin variable |
| `--ds-btn-glow` | Sombra del botón primario | `rgba(0,180,165,.35)` | `rgba(0,100,95,.22)` | `--btn-glow` |
| `--ds-btn-glow-hover` | Sombra del botón primario en hover | `rgba(0,200,185,.5)` | `rgba(0,100,95,.32)` | `--btn-glow-h` |
| `--ds-btn-ring` | Anillo interior del botón primario | `rgba(95,242,222,.35)` | `rgba(255,255,255,.2)` | `--btn-ring` |
| `--ds-btn-ring-hover` | Anillo interior del botón primario en hover | `rgba(95,242,222,.6)` | `rgba(255,255,255,.35)` | `--btn-ring-h` |
| `--ds-ok-bg` | Fondo de hallazgo correcto | `rgba(95,242,222,.06)` | `rgba(0,100,95,.06)` | `--ok-bg` |
| `--ds-ok-border` | Borde de hallazgo correcto | `rgba(95,242,222,.18)` | `rgba(0,100,95,.25)` | `--ok-bd` |
| `--ds-ok-chip-text` | Texto de chip correcto | `#bff9ef` | `#00514d` | `--ok-chip-tx` |
| `--ds-ok-chip-border` | Borde de chip correcto | `rgba(95,242,222,.4)` | `rgba(0,100,95,.4)` | `--ok-chip-bd` |
| `--ds-danger` | Color de infracción (D7: igual en ambos temas) | `#ff6a55` | `#ff6a55 *(heredado)*` | `--bad-tx` (sin redeclarar en claro) |
| `--ds-danger-bg` | Fondo de chip o fila de infracción (D7) | `rgba(255,106,85,.07)` | `rgba(255,106,85,.07) *(heredado)*` | `--bad-bg` (sin redeclarar en claro) |
| `--ds-danger-border` | Borde de infracción (D7) | `rgba(255,106,85,.3)` | `rgba(255,106,85,.3) *(heredado)*` | `--bad-bd` (sin redeclarar en claro) |
| `--ds-danger-chip-text` | Texto del sello legal de `/app/` (V1), sin el arreglo de claro | `#ffb9ae` | `#ffb9ae *(heredado)*` | `--bad-chip-tx` (sin redeclarar en claro) |
| `--ds-danger-chip-border` | Borde de chip de infracción (D7) | `rgba(255,106,85,.4)` | `rgba(255,106,85,.4) *(heredado)*` | `--bad-chip-bd` (sin redeclarar en claro) |
| `--ds-danger-glow` | Halo del sello de infracción (D7) | `rgba(255,106,85,.25)` | `rgba(255,106,85,.25) *(heredado)*` | `--stamp-glow` (sin redeclarar en claro) |
| `--ds-danger-inset` | Relleno interior del sello de infracción (D7) | `rgba(255,106,85,.15)` | `rgba(255,106,85,.15) *(heredado)*` | `--stamp-inset` (sin redeclarar en claro) |
| `--ds-danger-ink` | Texto de los chips de infracción del informe V2 y de la home (D7 modificada) | `#ffb9ae` | `#8a1d0e` | `--bad-chip-tx` en oscuro |
| `--ds-error-ink` | Texto y borde de los mensajes de error (no es un indicador de infracción: fuera de D7, obligado a AA) | `#ffb9ae` | `#8a1d0e` | — |

Los mensajes de error usan `--ds-error-ink`, nunca `--ds-status-fail-ink`, que en claro conserva el valor del oscuro por D7 y no se lee sobre crema. Lo comprueba `apps/desarrollo-seguro/web/e2e/error-message-contrast.spec.ts` en claro y oscuro, a 390 y 1440 px; en el aviso de la casilla de autorización exige además un borde de al menos 3:1 con la página y con su relleno.

Reglas: todo `--ds-danger*` es idéntico en oscuro y claro (D7), salvo las tintas `--ds-danger-ink` y `--ds-danger-text`. Ningún componente debe escribir un color literal que tenga token. `--ds-brand` existe en ambos temas (D5).

### 8.2 Zona pantalla (siempre oscura)

La lámina redeclara estas variables en `.browser,.score,.ext,.ac` con los mismos valores en ambos temas. Cualquier zona futura que represente la pantalla del escáner (escena, informe de ejemplo) usa exactamente este conjunto `--ds-screen-*`, sin redeclarar tokens generales.

| Custom property | Valor (ambos temas) | Origen en lámina |
|---|---|---|
| `--ds-screen-text` | `#e8f3f1` | `--tx` en `.browser,.score,.ext,.ac` |
| `--ds-screen-text-muted` | `#8aa5a1` | `--mu` en la zona |
| `--ds-screen-accent` | `#5ff2de` | `--t3` en la zona |
| `--ds-screen-fill` | `rgba(255,255,255,.05)` | `--gl` en la zona |
| `--ds-screen-border` | `rgba(255,255,255,.09)` | `--bd` en la zona |
| `--ds-screen-surface` | `linear-gradient(180deg,#0b1a19,#06100f)` | fondo literal de `.browser` |
| `--ds-screen-float` | `rgba(10,22,21,.8)` | fondo literal de `.ext` (con `backdrop-filter`) |
| `--ds-screen-panel` | `rgba(6,17,16,.85)` | fondo literal de `.score` |
| `--ds-screen-track` | `#ffffff14` | `.score .trk` |
| `--ds-screen-beam` | `linear-gradient(180deg,transparent,rgba(95,242,222,.12) 70%,rgba(95,242,222,.7) 99%,#fff)` | `.beam` (literal) |
| `--ds-screen-hit-text` | `#ffc2b8` | `.hit.bad` (literal). **D7** |
| `--ds-screen-hit-bg` | `rgba(255,106,85,.12)` | `.hit.bad` (literal). **D7** |
| `--ds-screen-hit-border` | `rgba(255,106,85,.5)` | `.hit.bad` (literal). **D7** |
| `--ds-screen-dot-danger` | `#ff6a5522` | `.e1 .dot`, `.e2 .dot` (literal). **D7** |
| `--ds-screen-ok-text` | `#c9fff6` | `.hit.ok` (literal) |
| `--ds-screen-ok-bg` | `rgba(95,242,222,.1)` | `.hit.ok` (literal) |
| `--ds-screen-ok-border` | `rgba(95,242,222,.45)` | `.hit.ok` (literal) |
| `--ds-screen-dot-ok` | `#5ff2de22` | `.e3 .dot` (literal) |
| `--ds-screen-photo-text` | `#c3d6d3` | `--mu` que `.ac` sobrescribe sobre la zona |
| `--ds-photo-shade` | `rgba(3,10,10,.95)` | `--ac-shade` (`.ac:after`), declarado en `.ac` |
| `--ds-photo-tint` | `rgba(0,100,95,.55)` | `--ac-tint` (`.ac:after`), declarado en `.ac` |

Literales de sombra de la escena (`0 40px 120px rgba(0,0,0,.6)`, `0 0 80px rgba(0,100,95,.25)`, etc.) y el degradado de `.h`: sin token en esta propuesta; se decidirán en T5 con la escena.

### 8.3 Tokens no temáticos (SCSS)

Variables SCSS de `desarrollo-seguro/styles/_tokens.scss` (estado actual y acción). Las custom properties de color pasan a `_themes.scss` (T3).

| Variable actual | Acción | Valor de la lámina | Nota |
|---|---|---|---|
| `$paper` `#f7f1e8` | Eliminar | → `--ds-bg` claro | También `--paper` en `_foundation.scss` y `$site-paper` en `public-navigation.scss`. |
| `$ink` `#202322` | Eliminar | → `--ds-text` claro | También `--ink` en `_foundation.scss` y `_home-areas.scss`; `$site-ink` en `public-navigation.scss`. |
| `$turquoise` `#00645f` | Eliminar | → `--ds-brand` (ambos temas) | También `--turquoise` y `$site-turquoise`. |
| `$coral` `#b83e31` | Eliminar | No está en la lámina | La infracción es `--ds-danger` `#ff6a55` (D7). Solo se usa como `--coral` en `_foundation.scss` y en `$site-coral`; la lámina no lo usa. |
| `$space-small` `16px` | Conservar | `16px` | Base de gaps de la lámina. |
| `$space-medium` `32px` | Conservar | `32px` | Gaps de la lámina: 7, 8, 10, 12, 16, 22 y 32 px; los intermedios van en duda 7. |
| `$space-large` `64px` | Conservar | `64px` | Las secciones de la lámina usan además 96, 100, 120 y 130 px (duda 7). |
| `$type-body` `18px` | Cambiar valor | `16px` / line-height 1.55 | Cuerpo de la lámina. |
| `$type-small` `14px` | Cambiar valor (pendiente) | `13px` | Meta, eyebrow, píldoras y badges de la lámina. Duda 5. |
| `$type-section` `32px` | Renombrar a `$type-h2` | `clamp(38px,4.4vw,64px)` | Título de sección. |
| `$type-display` `56px` | Renombrar a `$type-h1` | `clamp(48px,6.2vw,92px)`, line-height .95, letter-spacing -.032em | Titular de la home. |
| `$content-width` `1600px` | Cambiar valor (pendiente) | `1280px` (contenedor `.w`); cabecera `1240px` | Duda 8. |
| (nuevo) `$type-lead` | Añadir | `19px` | Entradilla de la lámina. |
| (nuevo) `$type-h3` | Añadir (pendiente) | `22px` celdas y pasos; `21px` servicios | Duda 5. |
| (nuevo) `$type-mono` | Añadir (pendiente) | `12px` (barra de URL, cookies, nota fija) | Mono pequeño de datos. Duda 5. |
| (nuevo) `$radius-md` | Añadir | `12px` | Radios de la lámina: 12, 16, 22, 26, 32 px; también 8, 9, 10, 13, 15, 18 px y `5px 5px 2px 2px` en barras. Duda 6. |
| (nuevo) `$radius-lg` | Añadir | `16px` |  |
| (nuevo) `$radius-xl` | Añadir | `22px` |  |
| (nuevo) `$radius-2xl` | Añadir | `26px` | Tarjeta con foto (`.ac`). |
| (nuevo) `$radius-3xl` | Añadir | `32px` |  |
| (nuevo) `$radius-pill` | Añadir | `999px` | Píldoras. |
| (nuevo) `$motion-fast` | Añadir | `.2s` | Transición de enlaces y de `.theme-toggle` (lámina: `.2s`). |
| (nuevo) `$motion-ease-out` | Añadir | `cubic-bezier(.2,.8,.2,1)` | Revelado, hover de tarjetas, animación de anillo. |
| (nuevo) `$motion-reveal` | Añadir | `.9s` | Revelado por scroll (opacity/transform/filter). |
| (nuevo) `$motion-ease-scan` | Añadir | `cubic-bezier(.6,0,.4,1)` | Barrido del escáner (`scan` 3.6s). |

Duraciones de escena (`fill` 2.4s, `pop` 3.6s, `mq` 40s, `spin` 4s, `shine` 6s, `breathe` 9s, `rot` 12s, `flow` 1.2s, `blink` 1s/1.6s, transición de `.ac img` 1.2s y de la línea de pasos 1.4s): se quedan como valores locales de cada parcial de escena, no como tokens (duda 11). Toda animación se desactiva con `prefers-reduced-motion: reduce`.

### 8.4 Tipografía (D9)

- Texto: `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`
- Datos y etiquetas: `ui-monospace, "SF Mono", Menlo, Consolas, monospace`
- Prohibido `@font-face` y fuentes remotas. La lámina declara `Inter` y `SF Pro Display` como primeras opciones: se retiran por D9 (no son una decisión nueva). `_foundation.scss` usa hoy `Arial` y `system-ui`; `_navigation.scss` usa `system-ui`; el monoespaciado actual es `"SFMono-Regular", Consolas`. Todo se sustituye en T3.

Tamaños que usa la lámina (px): 11.5, 12, 12.5, 13, 13.5, 14, 14.5, 15, 18, 19, 20, 21, 22, 24, 34, 40 y los clamp de h1 y h2. La escala propuesta en §8.3 reduce estos valores a pocos escalones; la consolidación está pendiente (duda 5).

### 8.5 Inventario de /app/ (solo lectura, para T3)

Conteos con `grep` sobre `apps/desarrollo-seguro/web/src`. Literales = ocurrencias de `#hex`, `rgb()`/`rgba()`/`hsl()`, `white`/`black`. `[data-theme]` = líneas. Solo hay cinco SCSS en `/app/`.

| Archivo | Literales | `[data-theme]` | `var(--…)` | Qué migra T3 |
|---|---|---|---|---|
| `public-scan-portal/public-scan-portal.scss` | 93 | 8 | 306 | Declara su propia capa `--ds-*` (`--ds-ink`, `--ds-accent`, `--ds-paper`, `--ds-canvas`, `--ds-muted`, `--ds-line`, etc.) y un bloque `[data-theme="dark"]` con paleta navy (`#111f33`, `#0b1728`). Colisiona con los nombres de §8.1 (`--ds-accent`, `--ds-accent-strong`, `--ds-border`, `--ds-danger`, `--ds-muted`). Usa `var(--ds-danger)` y `var(--ds-border)` sin declararlas en el archivo. Tiene además 18 variables SCSS `$ds-*` propias. |
| `public-audit-v2/public-audit-v2-page.scss` | 30 | 7 | 18 | Variables `--audit-*` (paper, ink, canvas, accent, muted, line) y bloque oscuro en `.ds-audit-v2-shell[data-theme="dark"]`. Migrar a `--ds-*`. |
| `public-scan-portal/public-audit-report.scss` | 26 | 0 | 56 | Usa `--audit-*` y literales sin lógica de tema propia. Migrar a `--ds-*`. |
| `first-entry-notice/first-entry-notice.scss` | 11 | 0 | 6 | Usa `--coral`, `--ink`, `--paper`, `--turquoise` de `_foundation.scss`. Migrar y eliminar esas variables. |
| `public-navigation/public-navigation.scss` | 21 | 11 | 0 | Cuatro SCSS `$site-*` duplicadas (paper, ink, turquoise, coral), literales (`#f7f1e8`, `#171b1a`, `#79cec4`, `#fff`) y bloque `[data-theme="dark"]` de cabecera y pie. Es la cabecera compartida (T4). |

Lógica de tema en TSX de `/app/` (T3): `public-scan-portal/public-scan-portal.tsx:110` y `public-audit-v2/public-audit-v2-shell.tsx:5` arrancan con `useState(false)` y no leen la cookie `ds-theme`; `public-navigation/public-navigation.tsx` recibe `darkTheme` por prop. En estáticos, `desarrollo-seguro/_foundation.scss` define `html[data-theme="dark"]` con `#171b1a`/`#f7f1e8`, otra paleta que la lámina sustituye.

### 8.6 Contraste WCAG 2.x

Ratios calculados con luminancia relativa; los translúcidos se componen sobre su fondo real (página, tarjeta o zona). Umbral: texto normal 4.5:1; texto grande (h1 de 48 px o más) 3:1. Los pares marcados **D7** son indicadores de infracción y quedan como excepción aprobada.

Tema oscuro

| Par texto / fondo | Ratio | Estado |
|---|---|---|
| `--ds-text` / `--ds-bg` | 17.61 | AA |
| `--ds-text` / `--ds-surface` | 16.45 | AA |
| `--ds-text` / `--ds-field` | 16.91 | AA |
| `--ds-text-muted` / `--ds-bg` | 7.59 | AA |
| `--ds-text-muted` / `--ds-surface` | 7.09 | AA |
| `--ds-text-muted` / `--ds-band` | 7.35 | AA |
| `--ds-text-muted` / `--ds-header` | 7.44 | AA |
| `--ds-text-muted` / `--ds-note` | 7.39 | AA |
| `--ds-text-muted` / `--ds-row` | 7.22 | AA |
| `--ds-text-muted` / `--ds-field` | 7.28 | AA |
| `--ds-accent` / `--ds-bg` | 14.49 | AA |
| `--ds-accent` / `--ds-surface` | 13.54 | AA |
| `--ds-danger` / `--ds-bg` | 7.08 | AA; D7 (cumple) |
| `--ds-danger` / `--ds-surface` | 6.61 | AA; D7 (cumple) |
| `--ds-danger-ink` = `--ds-danger-chip-text` / `--ds-danger-bg` (sobre tarjeta) | 10.54 | AA; D7 (cumple) |
| `--ds-ok-chip-text` (`#bff9ef`) / `--ds-ok-bg` (sobre tarjeta) | 14.23 | AA |
| `#ffffff` (`--ds-btn-text`) / `--ds-btn-from` (`#0e8379`) | 4.62 | AA |
| `#ffffff` / `--ds-btn-to` (`#00645f`) | 7.03 | AA |
| `--ds-title-2` (`#5ff2de`) / `--ds-bg`, texto grande | 14.49 | AA (grande) |

Pantalla fija (base `#0b1a19`, ambos temas)

| Par texto / fondo | Ratio | Estado |
|---|---|---|
| `--ds-screen-text` / zona | 15.75 | AA |
| `--ds-screen-text-muted` / zona | 6.78 | AA |
| `--ds-screen-accent` / zona | 12.96 | AA |
| `--ds-danger` / zona | 6.33 | AA; D7 (cumple) |
| `--ds-screen-text-muted` / `--ds-screen-float` | 6.96 | AA |
| `--ds-screen-text-muted` / `--ds-screen-panel` | 7.21 | AA |
| `--ds-screen-hit-text` / `--ds-screen-hit-bg` | 10.05 | AA; D7 (cumple) |
| `--ds-screen-ok-text` / `--ds-screen-ok-bg` | 12.90 | AA |
| `--ds-screen-photo-text` / tarjeta con foto | 13.20 (estimado en la lámina, no recalculado) | AA (estimado) |

Tema claro

| Par texto / fondo | Ratio | Estado |
|---|---|---|
| `--ds-text` / `--ds-bg` | 14.12 | AA |
| `--ds-text` / `--ds-surface` (`#fffdf8`) | 15.59 | AA |
| `--ds-text` / `--ds-field` | 15.59 | AA |
| `--ds-text-muted` / `--ds-bg` | 5.87 | AA |
| `--ds-text-muted` / `--ds-surface` | 6.48 | AA |
| `--ds-text-muted` / `--ds-band` | 5.55 | AA |
| `--ds-text-muted` / `--ds-header` | 6.31 | AA |
| `--ds-text-muted` / `--ds-note` | 6.43 | AA |
| `--ds-text-muted` / `--ds-row` | 6.12 | AA |
| `--ds-text-muted` / `--ds-field` | 6.48 | AA |
| `--ds-accent` / `--ds-bg` | 6.26 | AA |
| `--ds-accent` / `--ds-surface` | 6.91 | AA |
| `--ds-danger` / `--ds-bg` | **2.51** | **Bajo 4.5. Excepción D7** |
| `--ds-danger` / `--ds-surface` | **2.77** | **Bajo 4.5. Excepción D7** |
| `--ds-danger-ink` (`#8a1d0e`) / `--ds-danger-bg` (sobre tarjeta; chips del informe V2 y de la home) | 7.70 (mínimo medido en el navegador) | AA; D7 modificada |
| `--ds-danger-chip-text` (`#ffb9ae`) / `--ds-danger-bg` (sobre tarjeta; sello legal de `/app/` V1) | **1.50** | **Bajo 4.5. Excepción D7** |
| `--ds-ok-chip-text` (`#00514d`) / `--ds-ok-bg` (sobre tarjeta) | 8.26 | AA |
| `#ffffff` / `--ds-btn-from` (`#00756e`) | 5.57 | AA |
| `#ffffff` / `--ds-btn-to` (`#00645f`) | 7.03 | AA |
| `--ds-title-1` (`#00645f`) / `--ds-bg`, texto grande | 6.26 | AA (grande) |
| `--ds-title-2` (`#0b8077`) / `--ds-bg`, texto grande | **4.28** | Cumple 3:1 (grande); bajo 4.5. Ajuste opcional A1 |

Resumen: en tema claro hay **cuatro pares bajo 4.5:1**: tres son indicadores de infracción (excepción D7) y uno es el titular en degradado (texto grande, cumple 3:1). **Ningún par de texto normal fuera de D7 queda bajo 4.5:1 en ninguno de los dos temas.** `--ds-accent-strong` claro (`#0b7f76`, 4.34:1 sobre fondo) solo se usa en gráficos y degradados, no como texto. Los valores coinciden con los comentarios de contraste de la lámina salvo el texto del chip de infracción claro: la lámina usa `#ffb9ae`, que no se leía. Desde el 2026-12-24 los chips del informe V2 y de la home usan `#8a1d0e` en claro (`/app/` V1 no cambia); lo comprueba `apps/desarrollo-seguro/web/e2e/infraction-chip-contrast.spec.ts`.

### 8.7 Ajustes propuestos (pendientes de aprobar, no aplicados)

- **A1.** `--ds-title-2` en claro: `#0b8077` → `#097a72` (4.63:1 sobre `#f7f1e8`). Solo si se quiere AA 4.5:1 también para el titular grande. Sin él, cumple el umbral de texto grande.
- Pares D7: se conservan `#ff6a55` y `#ffb9ae`, salvo el texto en claro de los chips del informe V2 y de la home (`#8a1d0e`, desarrollador, 2026-12-24).

### 8.8 Notas de verificación

- Los 63 tokens cubren todas las variables de `:root` de la lámina. `--bg2` (`--ds-bg-alt`) y `--t2` (`--ds-accent-soft`) están declaradas, pero no se usan en la lámina (duda 4).
- Los comentarios de contraste de la lámina coinciden con el cálculo de esta sección dentro de ±0.05, salvo el chip de infracción claro (ver 8.6).
- El ratio de la tarjeta con foto (`.ac`) es estimado: depende de la imagen. Se comprobará con captura en T5.

### 8.9 Resoluciones (aprobadas por el usuario, 2026-12-15)

1. **Pieza del logotipo**: el isotipo va sobre la pieza `#f4efe6` en **ambos temas**, como en la lámina. Crear token fijo `--ds-logo-tile: #f4efe6` (igual en ambos temas).
2. **Texto del chip de infracción en claro**: `#ffb9ae`, igual que en oscuro (D7). `#8f2a20` no se usa. *Modificada el 2026-12-24 por el desarrollador para el informe V2 y la home: `#8a1d0e`; borde, relleno y tema oscuro sin cambios. `/app/` (V1) queda intacto.*
3. **Titular en claro**: se acepta `--ds-title-2` a 4.28:1 (texto grande, umbral 3:1). A1 descartado.
4. **Tokens sin uso**: `--ds-bg-alt` y `--ds-accent-soft` se eliminan.
5. **Escala tipográfica**: se consolida en la propuesta de §8.3; diferencias visuales mínimas aceptadas.
6. **Radios**: se unifican a 12/16/22/26/32 px (más 999 px para píldoras).
7. **Espaciado de sección**: `$space-section: 128px` para todas las secciones.
8. **Ancho de contenedor**: `$content-width: 1280px` (cabecera flotante 1240 px).
9. **Modo oscuro de `/app/`**: se sustituye la paleta navy por la de §8.1. Los `--ds-*` existentes en `/app/` que colisionan se **reemplazan** por los de §8.1 (no conviven dos significados con el mismo nombre). `/app/` debe leer y escribir `ds-theme` como las estáticas (D8).
10. **Animaciones de escena**: valores locales en cada parcial SCSS, no tokens globales.

### 8.10 Extensión de tokens para `/app/` (T3b)

Añadidos en `_themes.scss` para los estados del informe: `--ds-status-{pass,fail,unknown,na}-{bg,ink,border}`, `--ds-shadow`, `--ds-chart-na` y tokens de anillo de puntuación. Los `--ds-status-fail-*` **no se redefinen en claro**: conservan el rojo del oscuro (D7); en `/app/` (V1) los chips «No cumple» conservan `--ds-status-fail-ink`, sin arreglo en claro (usuario, 2026-12-24). `/app/` carga el mismo `_themes.scss` (vía `apps/desarrollo-seguro/web/src/app-theme.scss`) y aplica el tema antes del primer pintado cargando `/desarrollo-seguro/theme.js` en el `<head>` de su `index.html`; la lógica TS equivalente vive en `src/theme-preference/`.
