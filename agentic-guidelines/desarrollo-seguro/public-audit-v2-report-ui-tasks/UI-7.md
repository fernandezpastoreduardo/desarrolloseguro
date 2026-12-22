### UI-7 · Registro de bloques

- **Objetivo:** introducir el contrato `ReportBlockDefinition` de la spec §4.1 sin ningún cambio visible.
- **Archivos:**
  - `public-audit-v2/report/report-block-registry.ts` y su spec;
  - `public-audit-v2/report/report-view.tsx`, que compone la cabecera actual y los bloques del registro;
  - adaptación de `public-audit-report.tsx` para delegar en él.
- **Pasos:** envuelve cada sección actual en una definición (`id`, `order`, `select`, `Component`) con el **orden actual**. `select` devuelve `null` cuando la sección hoy no se pinta (por ejemplo, estado del navegador sin evidencia).
- **Aceptación:**
  - pruebas del registro: ids únicos, orden estable, `null` → no se pinta;
  - el DOM del informe con cada fixture es idéntico al anterior (comparación de `container.innerHTML` antes y después).
