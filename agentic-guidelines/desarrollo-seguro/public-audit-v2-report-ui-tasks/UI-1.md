### UI-1 · Mover el informe V2 a `public-audit-v2/report/`

- **Objetivo:** que todo lo exclusivo de V2 viva bajo `apps/desarrollo-seguro/web/src/public-audit-v2/`, para cambiarlo sin riesgo para V1.
- **Pasos:**
  1. Repite el `grep` de importadores de la spec §2.3 y confirma que ningún archivo de V1 importa los módulos a mover.
  2. Haz `git mv` de `public-scan-portal/public-audit-report*` (tsx, ts, scss, specs y fixture) y de `public-audit-model-advisory-copy-v2.ts` a `public-audit-v2/report/`, conservando los nombres.
  3. Actualiza los imports, incluidos los de `public-audit-v2/*.ts(x)` y sus specs.
  4. Sin cambios de lógica, copy ni estilos.
- **Aceptación:**
  - `git diff -M --stat` solo muestra renombrados y cambios de import;
  - el mismo número de pruebas en verde antes y después (anota ambas cifras);
  - `public-scan-portal.tsx` y los componentes de V1 sin cambios.
- **No tocar:** `report-evidence-format.ts`, `public-date-format.ts` ni ningún módulo que use V1.
