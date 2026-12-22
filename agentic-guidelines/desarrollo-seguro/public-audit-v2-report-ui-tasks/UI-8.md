### UI-8 · Presentador del progreso

- **Objetivo:** modelo puro «trabajo → pasos» para la vista de progreso.
- **Archivos:** `public-audit-v2/progress/progress-presenter.ts` (con su spec) y `public-audit-v2/progress/progress-copy.ts`.
- **Reglas (spec §6.1, D-UI-1):**
  - siete pasos en el orden de `PUBLIC_AUDIT_V2_STAGES`;
  - los anteriores al actual, «Superado», sin afirmar resultado;
  - el actual traduce `code` según la spec §4.4;
  - los siguientes, «Pendiente»;
  - `queued` → todos «Pendiente»;
  - `complete` e `incomplete` → señal `openReport` con `reportId`;
  - `failed` → motivo llano de `ERROR_LABELS` y sin señal de apertura;
  - sin porcentajes ni estimaciones de tiempo; el tiempo transcurrido se calcula solo desde `startedAt`.
- **Copy:** nombres de paso y frase por paso en lenguaje llano (D-UI-6). Son propuesta hasta la lámina aprobada: márcalos como tales en el informe.
- **Aceptación:** tabla de casos que cubre cada `state` × `code` × etapa y cada `errorCode`.
