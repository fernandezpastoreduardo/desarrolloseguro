### P-3b · Pantalla de espera: estado final antes de abrir el informe

- **Objetivo:** que, al terminar el trabajo con informe en una transición en vivo, la pantalla muestre un momento las 7 fases «Superado» y el panel «Terminado / Informe listo» antes de la apertura automática del informe (UI-9b, sin cambios).
- **Archivos:** `progress/report-opening.ts` (hook y constante `FINAL_STATE_HOLD_MS`), `progress/progress-page.tsx`, `progress-view.tsx`, `stage-now.tsx`, sus specs, `e2e/public-audit-v2-progress.spec.ts` y `e2e/public-audit-v2-journey.spec.ts`.
- **Reglas y aceptación:** spec §16 (P-3b).
- **Estado:** implementada (feat/v2-progress-p3b-final-hold). Espera de 1500 ms (valor por defecto pendiente de confirmar) solo en la transición en vivo; carga ya terminada abre en el acto; el enlace «Abrir el informe» abre en el acto y cancela el temporizador; temporizador limpiado al desmontar o cambiar de trabajo. Corrige además el texto invisible del botón «Abrir el informe» (`.ds-audit-v2 a` ganaba en especificidad a `.ds-stage-now__action`).
