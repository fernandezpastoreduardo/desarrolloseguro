### UI-6b · Primitivas visuales

- **Archivos:** `public-audit-v2/ui/{score-ring,metric-tile,pictogram,responsive-table}.{tsx,scss,spec.tsx}`.
- **Reglas:**
  - `ScoreRing`: SVG con texto «Evaluación global: N de 100» (D-UI-7) y estado «Sin nota» con su motivo; sin «%»;
  - `MetricTile`: sin cifra si el estado no es «Medido»;
  - pictogramas: SVG en línea, `aria-hidden`, 112×72, trazo 2;
  - `ResponsiveTable`: apila las filas a 390 px sin desbordar.
- **Aceptación:** pruebas; capturas 390/1440; animaciones desactivadas con `prefers-reduced-motion`.
- **Estado:** implementada. `public-audit-v2/ui/` añade `ScoreRing` (con `score-ring-geometry.ts`), `MetricTile` (unión discriminada `measured` / `not-measured`), `Pictogram` (con `pictogram-shapes.tsx`, los 13 dibujos de la lámina, tonos `accent` y `bad`) y `ResponsiveTable` (celdas con `data-label`, apilado bajo 820 px). Aún no las usa ninguna vista.
