import { describe, expect, it } from "vitest";
import { applyPublicAuditV2ScoreCaps, buildPublicAuditV2ScoreCapsV2 } from "./public-audit-v2-absence-score-caps.js";

describe("topes de puntuación de la ausencia de aviso y de la regla A", () => {
  it("sin hallazgo ni regla A no hay topes y la nota no cambia", () => {
    const caps = buildPublicAuditV2ScoreCapsV2({ accreditedAbsence: false, trackingStorageBeforeChoice: false });
    expect(caps).toEqual([]);
    expect(applyPublicAuditV2ScoreCaps(88, caps)).toBe(88);
  });

  it("el tope 50 y el 39 no se acumulan: el mínimo prevalece en cualquier orden", () => {
    const caps = buildPublicAuditV2ScoreCapsV2({ accreditedAbsence: true, trackingStorageBeforeChoice: true });
    expect(applyPublicAuditV2ScoreCaps(100, caps)).toBe(39);
    expect(applyPublicAuditV2ScoreCaps(100, [...caps].reverse())).toBe(39);
  });

  it("solo el tope de la regla A limita a 50", () => {
    const caps = buildPublicAuditV2ScoreCapsV2({ accreditedAbsence: false, trackingStorageBeforeChoice: true });
    expect(applyPublicAuditV2ScoreCaps(77, caps)).toBe(50);
    expect(applyPublicAuditV2ScoreCaps(40, caps)).toBe(40);
  });
});
