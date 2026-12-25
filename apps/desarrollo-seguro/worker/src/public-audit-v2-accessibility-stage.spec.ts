import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1 } from "@desarrolloseguro/core";
import { runPublicAuditV2AccessibilityStage } from "./public-audit-v2-accessibility-stage.js";
import { loadResultFixture } from "./public-audit-v2-accessibility-confirmation-fixtures.js";
import type { AccessibilityLoadRunnerV1 } from "./public-audit-v2-accessibility-profile-measurement.js";

const OBSERVED_AT = "2026-12-24T10:00:00.000Z";
const TARGET = "https://example.test/";

const cleanRunner: AccessibilityLoadRunnerV1 = async (profile, loadNumber, codes) =>
  codes.map((code) => loadResultFixture(profile, loadNumber, code, "evaluated_pass"));

describe("runPublicAuditV2AccessibilityStage", () => {
  it("devuelve dos filas, móvil y escritorio, en ese orden, listas para accessibilityMeasurements", async () => {
    const result = await runPublicAuditV2AccessibilityStage({ targetUrl: TARGET, observedAt: () => OBSERVED_AT, runLoad: cleanRunner });
    expect(result.accessibilityMeasurements.map((row) => row.profile)).toEqual(["mobile", "desktop"]);
    expect(result.accessibilityMeasurements.every((row) => row.status === "measured")).toBe(true);
  });

  it("un fallo de un perfil no oculta ni cancela el otro y la etapa no lanza", async () => {
    const runner: AccessibilityLoadRunnerV1 = async (profile, loadNumber, codes) => {
      if (profile === "desktop") throw new Error("launch_failed");
      return cleanRunner(profile, loadNumber, codes);
    };
    const result = await runPublicAuditV2AccessibilityStage({ targetUrl: TARGET, observedAt: () => OBSERVED_AT, runLoad: runner });
    const [mobile, desktop] = result.accessibilityMeasurements;
    expect(mobile?.status).toBe("measured");
    expect(desktop?.status).toBe("not_measured_failed");
    expect(result.accessibilityMeasurements).toHaveLength(2);
    expect(PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1.length).toBe(6);
  });
});
