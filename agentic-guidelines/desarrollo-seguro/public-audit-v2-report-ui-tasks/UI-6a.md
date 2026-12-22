### UI-6a · Primitivas de texto y estado

- **Archivos:** `public-audit-v2/ui/{report-block,state-badge,level-badge,plain-explainer,technical-details}.{tsx,scss,spec.tsx}`.
- **Reglas:**
  - spec §4.2 y §4.4;
  - `LevelBadge` usa `--ds-danger*` solo para «Incumplimiento legal acreditado»;
  - `TechnicalDetails` está cerrado por defecto (D-UI-8) y una prueba comprueba que rechaza un modelo de nivel legal acreditado;
  - el copy sale de `public-audit-v2/copy/`.
- **Aceptación:** pruebas de rol, nombre, jerarquía y texto visible por estado; captura de un catálogo de primitivas en ambos temas, con una página de prueba temporal fuera del repo.
