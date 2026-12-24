import { describe, expect, it } from "vitest";
import { l1CapReasonV3 } from "./public-audit-l1-cap-verification-v3.js";

const stage = (status: "applicable" | "indeterminate" | "not_applicable", motive: string) =>
  ({ status, motive }) as Parameters<typeof l1CapReasonV3>[0] & object;

// Dictamen 10 §3 y spec §8.6 (decisión del abogado): 39 con ausencia de mecanismo visible verificada y reproducible;
// 50 con mecanismo visible o con resultado indeterminado; «política no localizada» y lo demás, sin tope.
describe("tope del control 5 (L1): motivo según la comprobación de la etapa de consentimiento", () => {
  it("ausencia de mecanismo visible comprobada y reproducible en dos cargas: tope 39", () => {
    expect(l1CapReasonV3(stage("applicable", "unexempt_cookies_normal_flow"), true)).toBe("no_notice_non_exempt_cookies");
  });

  it("mecanismo visible comprobado (consent_control_located): tope 50, con o sin reproducibilidad", () => {
    expect(l1CapReasonV3(stage("applicable", "consent_control_located"), true))
      .toBe("non_exempt_installation_visible_or_indeterminate");
    expect(l1CapReasonV3(stage("applicable", "consent_control_located"), null))
      .toBe("non_exempt_installation_visible_or_indeterminate");
  });

  it("resultado visual indeterminado: tope 50 (dictamen 10 §3)", () => {
    expect(l1CapReasonV3(stage("indeterminate", "ambiguous_consent_control"), true))
      .toBe("non_exempt_installation_visible_or_indeterminate");
    expect(l1CapReasonV3(stage("indeterminate", "loads_discordant"), null))
      .toBe("non_exempt_installation_visible_or_indeterminate");
  });

  it("ausencia sin reproducibilidad (cargas discordantes, nulas o sin cookies no exentas): sin tope", () => {
    expect(l1CapReasonV3(stage("applicable", "unexempt_cookies_normal_flow"), null)).toBeNull();
    expect(l1CapReasonV3(stage("applicable", "unexempt_cookies_normal_flow"), false)).toBeNull();
  });

  it("«política de cookies no localizada» no es ausencia de mecanismo visible: ni 39 ni 50 (dictamen 39 §5)", () => {
    expect(l1CapReasonV3(stage("applicable", "cookie_policy_not_located"), true)).toBeNull();
    expect(l1CapReasonV3(stage("applicable", "cookie_policy_not_located"), null)).toBeNull();
  });

  it("sin etapa publicada o no aplicable: sin tope", () => {
    expect(l1CapReasonV3(undefined, true)).toBeNull();
    expect(l1CapReasonV3(stage("not_applicable", "no_unexempt_cookies_two_loads"), true)).toBeNull();
  });
});
