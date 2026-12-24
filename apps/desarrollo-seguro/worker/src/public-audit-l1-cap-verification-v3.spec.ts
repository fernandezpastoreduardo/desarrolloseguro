import { describe, expect, it } from "vitest";
import { l1CapVerifiedV3 } from "./public-audit-l1-cap-verification-v3.js";

const stage = (status: "applicable" | "indeterminate" | "not_applicable", motive: string) =>
  ({ status, motive }) as Parameters<typeof l1CapVerifiedV3>[0] & object;

describe("tope del control 5 (L1): solo con ausencia de mecanismo visible y reproducibilidad", () => {
  it("verificado: etapa aplicable sin control visible y cookies no exentas en dos cargas concordantes", () => {
    expect(l1CapVerifiedV3(stage("applicable", "unexempt_cookies_normal_flow"), true)).toBe(true);
    expect(l1CapVerifiedV3(stage("applicable", "cookie_policy_not_located"), true)).toBe(false);
  });

  it("sin comprobación: un control de consentimiento visible no es ausencia de mecanismo", () => {
    expect(l1CapVerifiedV3(stage("applicable", "consent_control_located"), true)).toBe(false);
  });

  it("sin reproducibilidad: cargas discordantes, no determinadas o sin cookies no exentas", () => {
    expect(l1CapVerifiedV3(stage("applicable", "unexempt_cookies_normal_flow"), null)).toBe(false);
    expect(l1CapVerifiedV3(stage("applicable", "unexempt_cookies_normal_flow"), false)).toBe(false);
  });

  it("sin etapa publicada o indeterminada, el tope no se aplica", () => {
    expect(l1CapVerifiedV3(undefined, true)).toBe(false);
    expect(l1CapVerifiedV3(stage("indeterminate", "loads_discordant"), true)).toBe(false);
    expect(l1CapVerifiedV3(stage("not_applicable", "no_unexempt_cookies_two_loads"), true)).toBe(false);
  });
});
