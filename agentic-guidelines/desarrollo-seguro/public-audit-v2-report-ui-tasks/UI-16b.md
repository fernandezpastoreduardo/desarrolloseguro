### UI-16b · Vista «Consultar historial»

- **Archivos:** `public-audit-v2-page.tsx` (o un componente de historial extraído), `public-audit-v2-routes.ts`, sus SCSS y specs.
- **Reglas (D-UI-10, spec §6.3):**
  - vista propia con su `h1` y la ruta fijada en la lámina;
  - formulario de dominio;
  - lista con fecha, estado llano y «Evaluación global: N de 100» o «Sin nota» con su motivo (D-UI-7);
  - sin informes: explicación y enlace a «Solicitar análisis»;
  - las rutas con `audit-host` y `audit-report` no cambian.
- **Aceptación:** pruebas de vacío, error y lista; e2e del recorrido historial → informe; capturas.
- **Estado:** implementada. `/app/v2/?view=history` y `?audit-host=` abren `PublicAuditV2HistoryView` (h1 «Consulta el historial de una web», formulario «Buscar informes», lista con fecha y hora de Madrid, estado llano y «Evaluación global: N de 100» o «Sin nota · no se pudo comprobar lo suficiente», vacío con enlace a «Solicitar análisis»). Presentador puro y copy en `copy/history-view-copy.ts`; `public-audit-v2-page.tsx` solo carga datos. Rutas sin cambios. El historial no trae códigos de motivo de nota, así que el motivo es la frase única de la lámina.
