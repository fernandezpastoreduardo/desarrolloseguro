import { describe, expect, it } from "vitest";
import {
  isPublicAuditV2ConsentControlVisible,
  PUBLIC_AUDIT_V2_REJECT_MIN_TARGET_CSS_PX,
  type PublicAuditV2RejectControlMeasure,
} from "./public-audit-v2-consent-reject-visibility.js";

const VIEWPORT = { width: 1280, height: 800 };

function measure(overrides: Partial<PublicAuditV2RejectControlMeasure> = {}): PublicAuditV2RejectControlMeasure {
  return {
    box: { x: 100, y: 100, width: 120, height: 40 },
    opacity: 1,
    visibility: "visible",
    centerCovered: false,
    ...overrides,
  };
}

describe("isPublicAuditV2ConsentControlVisible", () => {
  it("acepta un control visible completo", () => {
    expect(isPublicAuditV2ConsentControlVisible(measure(), VIEWPORT)).toBe(true);
  });

  it("umbral de tamaño: 23×23 no cuenta y 24×24 sí", () => {
    expect(PUBLIC_AUDIT_V2_REJECT_MIN_TARGET_CSS_PX).toBe(24);
    expect(isPublicAuditV2ConsentControlVisible(measure({ box: { x: 0, y: 0, width: 23, height: 23 } }), VIEWPORT)).toBe(false);
    expect(isPublicAuditV2ConsentControlVisible(measure({ box: { x: 0, y: 0, width: 24, height: 24 } }), VIEWPORT)).toBe(true);
  });

  it("umbral de tamaño: una dimensión por debajo de 24 basta para no contar", () => {
    expect(isPublicAuditV2ConsentControlVisible(measure({ box: { x: 0, y: 0, width: 200, height: 23.9 } }), VIEWPORT)).toBe(false);
    expect(isPublicAuditV2ConsentControlVisible(measure({ box: { x: 0, y: 0, width: 23.9, height: 200 } }), VIEWPORT)).toBe(false);
  });

  it("caja fuera del viewport no cuenta", () => {
    expect(isPublicAuditV2ConsentControlVisible(measure({ box: { x: 1280, y: 0, width: 120, height: 40 } }), VIEWPORT)).toBe(false);
    expect(isPublicAuditV2ConsentControlVisible(measure({ box: { x: 0, y: -40, width: 120, height: 40 } }), VIEWPORT)).toBe(false);
  });

  it("caja que solo toca el borde del viewport no intersecta", () => {
    expect(isPublicAuditV2ConsentControlVisible(measure({ box: { x: -120, y: 0, width: 120, height: 40 } }), VIEWPORT)).toBe(false);
  });

  it("caja parcialmente dentro del viewport sí intersecta", () => {
    expect(isPublicAuditV2ConsentControlVisible(measure({ box: { x: -100, y: 0, width: 120, height: 40 } }), VIEWPORT)).toBe(true);
  });

  it("opacidad 0 no cuenta", () => {
    expect(isPublicAuditV2ConsentControlVisible(measure({ opacity: 0 }), VIEWPORT)).toBe(false);
  });

  it("opacidad mayor que 0 cuenta", () => {
    expect(isPublicAuditV2ConsentControlVisible(measure({ opacity: 0.01 }), VIEWPORT)).toBe(true);
  });

  it("opacidad no numérica no cuenta (fail-closed)", () => {
    expect(isPublicAuditV2ConsentControlVisible(measure({ opacity: Number.NaN }), VIEWPORT)).toBe(false);
  });

  it.each(["hidden", "collapse"])("visibility %s no cuenta", (visibility) => {
    expect(isPublicAuditV2ConsentControlVisible(measure({ visibility }), VIEWPORT)).toBe(false);
  });

  it("tapado en su punto central no cuenta", () => {
    expect(isPublicAuditV2ConsentControlVisible(measure({ centerCovered: true }), VIEWPORT)).toBe(false);
  });

  it("sin viewport no cuenta (fail-closed)", () => {
    expect(isPublicAuditV2ConsentControlVisible(measure(), null)).toBe(false);
  });

  it("caja de área cero no cuenta", () => {
    expect(isPublicAuditV2ConsentControlVisible(measure({ box: { x: 10, y: 10, width: 0, height: 0 } }), VIEWPORT)).toBe(false);
  });
});
