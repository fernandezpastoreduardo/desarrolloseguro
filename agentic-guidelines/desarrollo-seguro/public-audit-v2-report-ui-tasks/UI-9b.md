### UI-9b · Apertura automática del informe

- **Objetivo:** al terminar el análisis, el informe se abre solo y de forma accesible (D-UI-3).
- **Archivos:** `public-audit-v2/progress/*`, `public-audit-v2-page.tsx`, componente de cabecera del informe (o el `h1` actual si UI-10 no se ha fusionado) y e2e.
- **Reglas:**
  - con `complete` o `incomplete`, `history.replaceState` a la URL del informe (`buildReportHref`) y carga sin recargar la página;
  - al pintarse, foco en el `h1` del informe (`tabIndex={-1}`, sin contorno de foco persistente si la lámina lo indica);
  - región `aria-live="polite"` con «El análisis ha terminado. Se muestra el informe de <dominio>.»;
  - la región de aviso permanece montada y solo anuncia tras cargar el informe validado; una apertura manual no mueve el foco ni anuncia;
  - si falla la carga, se presenta el error sin anunciar un informe mostrado;
  - con `failed` no hay redirección;
  - «Atrás» no vuelve a un análisis terminado.
- **Aceptación:** e2e: `running` → `incomplete` → URL del informe, `document.activeElement` es el `h1` y el aviso existe una vez; prueba unitaria del aviso; capturas.
