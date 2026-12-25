import { createRoot } from "react-dom/client";
import type { PublicAuditReport } from "../../src/public-audit-v2/report/report-block.js";
import { REPORT_BLOCKS } from "../../src/public-audit-v2/report/report-block-registry.js";
import { TRANSPARENCY_CASES } from "../../src/public-audit-v2/report/blocks/transparency-fixtures.js";
import "../../src/app-theme.scss";
import "../../src/public-audit-v2/report/public-audit-report.scss";

// Montaje del bloque de transparencia a través del registro real del informe, solo para capturas y e2e.
// Parámetros: ?case=full|clean|none|empty. El tema lo decide colorScheme.
const requested = new URLSearchParams(location.search).get("case") ?? "full";
const transparencyMeasurement = requested in TRANSPARENCY_CASES
  ? TRANSPARENCY_CASES[requested as keyof typeof TRANSPARENCY_CASES]() : undefined;

const block = REPORT_BLOCKS.find(({ id }) => id === "transparency");
if (block === undefined) throw new Error("transparency_block_not_registered");
const report = { policyVersion: "public-audit-published-report-v2", transparencyMeasurement } as unknown as PublicAuditReport;

const preferLight = window.matchMedia("(prefers-color-scheme: light)").matches;
document.documentElement.setAttribute("data-theme", preferLight ? "light" : "dark");

const root = document.getElementById("root");
if (root === null) throw new Error("harness_root_missing");
createRoot(root).render(
  <div className="ds-audit-report">
    <main className="ds-audit-report__main" aria-label="Prueba aislada del bloque de transparencia">
      <div className="ds-audit-report__columns">{block.render(report)}</div>
    </main>
  </div>,
);
