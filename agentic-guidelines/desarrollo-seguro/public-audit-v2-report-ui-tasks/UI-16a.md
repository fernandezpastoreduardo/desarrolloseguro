### UI-16a · Vista «Solicitar análisis»

- **Archivos:** `public-audit-v2-page.tsx`, `public-audit-v2-routes.ts`, `public-audit-v2-admission-section.tsx`, `public-audit-v2-request-form.tsx`, sus SCSS y specs, y `e2e/public-portal.spec.ts`.
- **Reglas (D-UI-10, spec §6.3):**
  - vista propia con su `h1`;
  - pictograma y tres frases llanas sobre qué hace el análisis;
  - sin casilla de autorización (retirada por decisión del desarrollador; la API mantiene `authorized: true` como constante);
  - al admitirse, navega a la vista de progreso (UI-9a);
  - enlace a «Consultar historial»;
  - sin «V2» visible en eyebrows ni títulos;
  - se retira la lista «Análisis de esta sesión».
- **Aceptación:** los e2e y specs que afirman los textos antiguos se actualizan en la misma tarea; capturas.
- **Estado:** implementada. `/app/v2/` abre `PublicAuditV2RequestView` (h1 «Mira qué hace una web con tus datos», tres pasos con pictograma, formulario de dominio sin casilla de autorización (retirada por #287) y enlace «Consultar informes anteriores» a `/app/v2/?view=history`, ruta nueva `view=history` en `public-audit-v2-routes.ts`). Al admitirse navega a la vista de progreso. La vista de historial actual sigue en `public-audit-v2-page.tsx` hasta UI-16b, sin «V2» en el eyebrow y sin la sección de solicitud.
