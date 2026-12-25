import { describe, expect, it } from "vitest";
import {
  PRIVACY_LEGAL_CONTROL_IDS_V3,
  PRIVACY_LEGAL_CONTROLS_V3,
  controlCountsV3,
} from "./public-audit-privacy-legal-controls-v3.js";
import { assessPublicAuditScoreV3WithSecurity } from "./public-audit-score-v3-security-v1.js";

const ALL_MEASURED = Object.fromEntries(PRIVACY_LEGAL_CONTROL_IDS_V3.map((id) => [id, true])) as Record<
  (typeof PRIVACY_LEGAL_CONTROL_IDS_V3)[number],
  boolean
>;

describe("controles de privacidad y cumplimiento legal (dictamen 37, punto 1)", () => {
  it("privacidad tiene 4 controles (P1–P4) y cumplimiento legal 3 (L1–L3)", () => {
    expect(PRIVACY_LEGAL_CONTROL_IDS_V3).toEqual(["P1", "P2", "P3", "P4", "L1", "L2", "L3"]);
    expect(controlCountsV3(ALL_MEASURED)).toEqual({
      privacy: { measured: 4, total: 4 },
      legal: { measured: 3, total: 3 },
    });
  });

  it("P2 y P4 son controles de apoyo: no penalizan por sí solos", () => {
    expect(PRIVACY_LEGAL_CONTROLS_V3.P2.penalizes).toBe(false);
    expect(PRIVACY_LEGAL_CONTROLS_V3.P4.penalizes).toBe(false);
    expect(PRIVACY_LEGAL_CONTROLS_V3.P1.penalizes).toBe(true);
    expect(PRIVACY_LEGAL_CONTROLS_V3.P3.penalizes).toBe(true);
  });

  it("cada regla medida cuenta aunque no tenga hallazgo; una regla no medida no cuenta", () => {
    expect(controlCountsV3({ ...ALL_MEASURED, P1: false, L2: false })).toEqual({
      privacy: { measured: 3, total: 4 },
      legal: { measured: 2, total: 3 },
    });
  });

  it("crédito parcial: privacidad 80 con 2 de 4 controles medidos pesa 17,5 de 35", () => {
    // (17,5·80 + 35·100 + 10·100 + 20·100) / (17,5 + 35 + 10 + 20) = 7900 / 82,5 = 95,76 → 96
    const result = assessPublicAuditScoreV3WithSecurity({
      essentialObservation: "complete",
      capReasons: [],
      dimensions: {
        privacy: { status: "scored", score: 80, evaluatedControls: 2, totalControls: 4 },
        legal: { status: "scored", score: 100, evaluatedControls: 3, totalControls: 3 },
        performance: { status: "scored", score: 100, evaluatedControls: 1, totalControls: 1 },
        security: { status: "scored", score: 100, evaluatedControls: 6, totalControls: 6 },
      },
    });
    expect(result).toMatchObject({ score: 96, provisional: true, sealAllowed: false });
  });

  it("un control que no aplica sale del total sin contar como medido ni pendiente", () => {
    expect(controlCountsV3({ ...ALL_MEASURED, P3: false }, ["P3"])).toEqual({
      privacy: { measured: 3, total: 3 }, legal: { measured: 3, total: 3 },
    });
  });
});
