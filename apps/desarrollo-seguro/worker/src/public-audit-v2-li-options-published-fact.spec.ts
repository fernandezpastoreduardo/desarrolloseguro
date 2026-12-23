import { describe, expect, it } from "vitest";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import { PUBLIC_AUDIT_V2_LI_APPROVED_TEXTS } from "./public-audit-v2-li-options-fact.js";
import { publishedLegitimateInterestFactOf } from "./public-audit-v2-li-options-published-fact.js";
import type { PublicAuditV2LiPanelReading } from "./public-audit-v2-li-options-types.js";

function observation(legitimateInterestOptions?: PublicAuditV2LiPanelReading, status: "observed" | "failed" = "observed"): PublicAuditV2BrowserObservation {
  return {
    status,
    failureCode: status === "observed" ? null : "navigation_failed",
    requestedHostname: "example.org",
    observedAt: "2026-12-19T10:00:00.000Z",
    pageLoad: status === "observed" ? "complete" : null,
    pendingRequestCount: status === "observed" ? 0 : null,
    cookies: [],
    webStorage: [],
    thirdPartyRequests: [],
    discardedEntries: 0, unreadEntries: 0,
    ...(legitimateInterestOptions === undefined ? {} : { legitimateInterestOptions }),
  };
}

const ACTIVE: PublicAuditV2LiPanelReading = { status: "measured", options: [{ semantics: "direct", state: "active" }] };
const INACTIVE: PublicAuditV2LiPanelReading = { status: "measured", options: [{ semantics: "direct", state: "inactive" }] };

describe("publishedLegitimateInterestFactOf", () => {
  it("publica solo el texto aprobado cuando F0 tiene una opción activa", () => {
    expect(publishedLegitimateInterestFactOf(observation(ACTIVE))).toEqual({
      phase: "F0",
      blockTitle: PUBLIC_AUDIT_V2_LI_APPROVED_TEXTS.blockTitle,
      text: PUBLIC_AUDIT_V2_LI_APPROVED_TEXTS.initialFact,
    });
  });

  it("no publica si todas las opciones están inactivas", () => {
    expect(publishedLegitimateInterestFactOf(observation(INACTIVE))).toBeUndefined();
  });

  it("no publica una lectura no evaluable, ni nunca la trata como inactiva", () => {
    expect(publishedLegitimateInterestFactOf(observation({ status: "not_evaluable", reason: "panel_read_failed" }))).toBeUndefined();
  });

  it("sin lectura pedida o con observación fallida no hay hecho", () => {
    expect(publishedLegitimateInterestFactOf(observation())).toBeUndefined();
    expect(publishedLegitimateInterestFactOf(observation(ACTIVE, "failed"))).toBeUndefined();
  });
});
