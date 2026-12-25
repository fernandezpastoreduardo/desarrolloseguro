import { createRoot } from "react-dom/client";
import { PerformanceBlock } from "../../src/public-audit-v2/report/blocks/performance-block.js";
import { PERFORMANCE_CASES, type PerformanceCaseId } from "../../src/public-audit-v2/report/blocks/performance-fixtures.js";
import { buildPerformanceModel } from "../../src/public-audit-v2/report/blocks/performance-presenter.js";
import "../../src/app-theme.scss";
import "../../src/public-audit-v2/report/public-audit-report.scss";

// Montaje aislado del bloque de rendimiento para capturas y e2e (F1): el bloque no está en el registro del informe.
// Parámetros: ?case=both|partial|budget|failed|none|absent. El tema lo decide la preferencia del navegador (colorScheme).
const params = new URLSearchParams(location.search);
const requested = params.get("case") ?? "both";
const caseId = requested in PERFORMANCE_CASES ? (requested as PerformanceCaseId) : null;
const model = caseId === null ? null : buildPerformanceModel(PERFORMANCE_CASES[caseId]());

const preferLight = window.matchMedia("(prefers-color-scheme: light)").matches;
document.documentElement.setAttribute("data-theme", preferLight ? "light" : "dark");

const root = document.getElementById("root");
if (root === null) throw new Error("harness_root_missing");
createRoot(root).render(
  <div className="ds-audit-report">
    <main className="ds-audit-report__main" aria-label="Prueba aislada del bloque de rendimiento">
      <div className="ds-audit-report__columns">{model === null ? null : <PerformanceBlock model={model} />}</div>
    </main>
  </div>,
);
