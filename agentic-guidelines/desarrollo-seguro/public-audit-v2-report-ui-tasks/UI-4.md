### UI-4 · Separador de etiquetas en «Estados de consentimiento»

- **Objetivo:** corregir «Observación con perjuicioObservada». Las etiquetas de resultado, estado y causa de una observación se concatenan sin separador en `apps/desarrollo-seguro/web/src/public-scan-portal/public-audit-report-consent-section.tsx`.
- **Pasos:** prueba roja que exija que el texto accesible de cada observación separe resultado, estado y causa (por ejemplo, con « · » o con elementos separados); arreglo mínimo; sin cambiar el copy de `public-audit-report-copy.ts`.
- **Aceptación:** la prueba pasa; solo cambian ese componente y su prueba; captura del bloque en móvil.
