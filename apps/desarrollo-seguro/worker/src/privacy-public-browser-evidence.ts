import type { ScanCheck } from "@desarrolloseguro/persistence";
import type { PrivacyBrowserObservation } from "./privacy-browser-observer.js";
import { projectPrivacyBrowserCheck } from "./privacy-check-projection.js";
import { projectPrivacyPerformanceCheck } from "./privacy-performance-check-projection.js";

/** Composes independent browser-evidence projections into the public scan checks. */
export function mergePrivacyBrowserChecks(
  checks: readonly ScanCheck[],
  observation: PrivacyBrowserObservation,
): ScanCheck[] {
  return checks.map((check) =>
    projectPrivacyBrowserCheck(check, observation) ??
    projectPrivacyPerformanceCheck(check, observation) ??
    check);
}
