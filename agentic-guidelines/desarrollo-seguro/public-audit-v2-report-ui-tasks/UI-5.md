### UI-5 · Base SCSS

- **Estado:** implementada. Alias en `public-audit-v2/styles/_report-tokens.scss` (espacio, tipografía, formas, anchos y punto de corte de la lámina, todos sobre `t.$*`); las vistas de entrada se centran en `$reading-width`; sin `rem`, sin pila `system-ui` propia y sin colores literales en `public-audit-v2/`.
- **Objetivo:** V2 sobre los tokens del sitio (spec §4.3), con los valores de la lámina aprobada.
- **Archivos:**
  - `public-audit-v2/styles/_report-tokens.scss`, con alias de V2 sobre `t.$*` si hacen falta;
  - `public-audit-v2-page.scss`, `public-audit-v2-admission.scss` y `report/*.scss`;
  - si falta un color, `desarrollo-seguro/styles/_themes.scss`, en ambos temas.
- **Pasos:** sustituye los `rem` y la pila `system-ui` propios por `t.$font-text`, `t.$type-*`, `t.$space-*` y `t.$radius-*`; centra los contenedores de las vistas de entrada.
- **Aceptación:**
  - `grep -E '#[0-9a-fA-F]{3,8}|rgba?\(' apps/desarrollo-seguro/web/src/public-audit-v2` no devuelve nada;
  - no queda ninguna pila `system-ui` propia;
  - capturas antes y después;
  - `node scripts/test-public-site-pages.mjs` y la suite web en verde.
