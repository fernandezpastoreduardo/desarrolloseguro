import { createRoot } from "react-dom/client";
import { DimensionSummaryBlock } from "../../src/public-audit-v2/report/blocks/dimension-summary-block.js";
import {
  resolveAccessibilityCardState,
  type AccessibilityCardState,
  type AccessibilityMeasurementInput,
} from "../../src/public-audit-v2/report/blocks/dimension-summary-model.js";
import "../../src/app-theme.scss";

// Montaje aislado de la tarjeta «Accesibilidad» del resumen «Notas por partes» (ACC1), solo para e2e y capturas.
// Parámetros: ?case=measured|not-evaluated|not-applicable|legacy. El estado sale de resolveAccessibilityCardState,
// como en el informe real; «legacy» es un informe sin el dato, que debe conservar «Próximamente».
const CASE_ROWS: Readonly<Record<string, readonly AccessibilityMeasurementInput[] | undefined>> = {
  measured: [
    { profile: "mobile", status: "measured" },
    { profile: "desktop", status: "measured" },
  ],
  "not-evaluated": [
    { profile: "mobile", status: "measured" },
    { profile: "desktop", status: "not_measured_failed" },
  ],
  "not-applicable": undefined,
  legacy: undefined,
};

const params = new URLSearchParams(location.search);
const requested = params.get("case") ?? "measured";
const rows = CASE_ROWS[requested];
const state: AccessibilityCardState | undefined =
  requested === "legacy" ? undefined : resolveAccessibilityCardState(rows);

const preferLight = window.matchMedia("(prefers-color-scheme: light)").matches;
document.documentElement.setAttribute("data-theme", preferLight ? "light" : "dark");

const root = document.getElementById("root");
if (root === null) throw new Error("harness_root_missing");
createRoot(root).render(
  <main className="ds-audit-report__main" aria-label="Prueba aislada de la tarjeta de accesibilidad">
    <DimensionSummaryBlock accessibility={state} />
  </main>,
);
