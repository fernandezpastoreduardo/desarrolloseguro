import { PUBLIC_AUDIT_PERFORMANCE_PARTIAL_LOWER_BOUND_KEYS_V1 } from "@desarrolloseguro/core/public-audit-performance-measurement-v1";
import { KEY_POINTS_COPY } from "../../../copy/key-points-copy.js";
import type { PublicAuditReport } from "../../report-block.js";
import { ratePerformanceMetric } from "../performance-rating.js";
import type { KeyFact } from "./key-fact.js";

/** (f) Contenido principal lento en móvil, solo si el informe ya lo valora «Mala» (una cota inferior no se valora). */
export function selectSpeedFact(report: PublicAuditReport): KeyFact | null {
  const rows = "performanceMeasurements" in report ? report.performanceMeasurements ?? [] : [];
  const mobile = rows.find(({ profile }) => profile === "mobile");
  const lcp = mobile?.metrics.lcpMs ?? null;
  if (mobile === undefined || lcp === null) return null;
  const lowerBounds: readonly string[] = PUBLIC_AUDIT_PERFORMANCE_PARTIAL_LOWER_BOUND_KEYS_V1;
  const rated = mobile.status === "measured" || (mobile.status === "measured_partial" && !lowerBounds.includes("lcpMs"));
  if (!rated || ratePerformanceMetric("lcpMs", lcp, "mobile") !== "poor") return null;
  const seconds = (Math.round(lcp / 100) / 10).toFixed(1).replace(".", ",");
  return { id: "slow-content", pictogram: "gauge", tag: null, title: null, sentences: [KEY_POINTS_COPY.slowContent(seconds)] };
}
