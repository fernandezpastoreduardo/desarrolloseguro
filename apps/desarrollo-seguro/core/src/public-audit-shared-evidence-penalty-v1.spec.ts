import { describe, expect, it } from "vitest";
import { sumPenaltiesOnSharedEvidenceV1 } from "./public-audit-shared-evidence-penalty-v1.js";

/**
 * SEC4W-2, punto 4 (REV2 F3, dictamen 37 punto 1): se funden solo grupos que describen el mismo hecho, es decir, con
 * el mismo conjunto de filas de evidencia. La unión transitiva por filas compartidas no funde hechos distintos.
 */
describe("penalización compartida por hechos idénticos (SEC4W, REV2 F3)", () => {
  it("mismas cookies en dos controles: una sola penalización de 50", () => {
    expect(sumPenaltiesOnSharedEvidenceV1([
      { evidenceRefs: ["cookie-a", "cookie-b"], penalty: 50 },
      { evidenceRefs: ["cookie-b", "cookie-a"], penalty: 50 },
    ])).toBe(50);
  });

  it("grupos con filas distintas que se solapan no se funden: penalizan cada uno", () => {
    expect(sumPenaltiesOnSharedEvidenceV1([
      { evidenceRefs: ["row-1", "row-2"], penalty: 50 },
      { evidenceRefs: ["row-1"], penalty: 50 },
    ])).toBe(100);
  });

  it("la cadena A-B-C no funde A con C por transitividad", () => {
    expect(sumPenaltiesOnSharedEvidenceV1([
      { evidenceRefs: ["row-1"], penalty: 50 },
      { evidenceRefs: ["row-1", "row-2"], penalty: 50 },
      { evidenceRefs: ["row-2"], penalty: 50 },
    ])).toBe(150);
  });

  it("grupos sin filas compartidas penalizan cada uno y un grupo sin filas no se funde con otro", () => {
    expect(sumPenaltiesOnSharedEvidenceV1([
      { evidenceRefs: ["row-1"], penalty: 30 },
      { evidenceRefs: ["row-2"], penalty: 20 },
      { evidenceRefs: [], penalty: 10 },
      { evidenceRefs: [], penalty: 10 },
    ])).toBe(70);
  });
});
