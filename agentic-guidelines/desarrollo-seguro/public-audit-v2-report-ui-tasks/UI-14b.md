### UI-14b · Cobertura, «Cómo se hizo» y fuentes

- **Archivos:** `report/blocks/coverage-*`, `report/blocks/method-*`, `report/blocks/sources-*` y sus specs.
- **Reglas:**
  - «Qué se pudo comprobar y qué no» como lista medido/no medido;
  - cronología, redirecciones, navegaciones y versiones de reglas y rúbrica dentro de `TechnicalDetails` cerrado;
  - fuentes con enlace externo `rel="noopener noreferrer"` y aviso de sitio externo.
- **Aceptación:** pruebas; el texto de límites conocidos no cambia.
- **Estado:** implementada (feat/v2-report-ui-14b): bloques coverage-*, method-* y sources-* sobre `ReportBlock`; cronología, redirecciones, navegaciones y versiones en `TechnicalDetails` cerrado; fuentes con `noopener noreferrer`, aviso de sitio externo y enlace al historial.
