### UI-14a · Datos y destinatarios, y seguridad de la conexión

- **Archivos:** `report/blocks/data-flows-*`, `report/blocks/connection-security-*` y sus specs.
- **Reglas:**
  - titular llano: qué es un destinatario y qué comprueba cada medición (DNS, certificado, respuesta del servidor, cabeceras), con estado por comprobación;
  - los códigos (`A`, `AAAA`, HTTP, nombres de cabecera) solo dentro de `TechnicalDetails` cerrado, en lenguaje técnico (D-UI-6, D-UI-8).
- **Aceptación:** pruebas por estado; vocabulario en verde.
- **Estado:** implementada. `report/blocks/data-flows-*` y `connection-security-*` (presentador puro, bloque sobre `ReportBlock`, SCSS y specs) más `check-row-list` (filas medido/no medido); `public-audit-report-data-section.tsx` y `-measurements-section.tsx` quedan como puntos de entrada. Las citas de fuente son texto sin ancla; DNS, A/AAAA, HTTP y cabeceras solo en el detalle técnico cerrado.
