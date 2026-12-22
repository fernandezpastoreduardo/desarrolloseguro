import { createRoot } from "react-dom/client";
import { ACCESSIBILITY_CASES, type AccessibilityCaseId } from "../../src/public-audit-v2/report/blocks/accessibility-fixtures.js";
import type { PublicAuditReport } from "../../src/public-audit-v2/report/report-block.js";
import { REPORT_BLOCKS } from "../../src/public-audit-v2/report/report-block-registry.js";
import "../../src/app-theme.scss";
import "../../src/public-audit-v2/report/public-audit-report.scss";

// Montaje del bloque de accesibilidad a través del registro real del informe (F2), solo para capturas y e2e.
// El fixture completo de informe arrastra módulos de Node; basta un informe V2 mínimo porque solo se ejecuta el bloque registrado.
// Parámetros: ?case=issues|clean|noeval|unconfirmed|single|none|altonly|singular|allnoeval|oneLink|empty. El tema lo decide colorScheme.
const params = new URLSearchParams(location.search);
const requested = params.get("case") ?? "issues";
const rows = requested in ACCESSIBILITY_CASES ? ACCESSIBILITY_CASES[requested as AccessibilityCaseId]() : [];

const block = REPORT_BLOCKS.find(({ id }) => id === "accessibility");
if (block === undefined) throw new Error("accessibility_block_not_registered");
const report = { policyVersion: "public-audit-published-report-v2", accessibilityMeasurements: rows } as unknown as PublicAuditReport;

const preferLight = window.matchMedia("(prefers-color-scheme: light)").matches;
document.documentElement.setAttribute("data-theme", preferLight ? "light" : "dark");

const root = document.getElementById("root");
if (root === null) throw new Error("harness_root_missing");
createRoot(root).render(
  <div className="ds-audit-report">
    <main className="ds-audit-report__main" aria-label="Prueba aislada del bloque de accesibilidad">
      <div className="ds-audit-report__columns">{block.render(report)}</div>
    </main>
  </div>,
);
