import { describe, expect, it } from "vitest";
import { l1CapReasonV3 } from "./public-audit-l1-cap-verification-v3.js";

const stage = (status: "applicable" | "indeterminate" | "not_applicable", motive: string) =>
  ({ status, motive }) as Parameters<typeof l1CapReasonV3>[0] & object;

// Dictamen 40 C4 (prevalece sobre SEC4W-7): la indeterminación NO activa tope. Solo un hallazgo ACREDITADO activa tope:
// 39 con ausencia de mecanismo visible verificada y reproducible; 50 con mecanismo visible acreditado (consent_control_located).
// Candidato, no concluyente, política no localizada, no evaluada o sin etapa evaluable ⇒ sin tope.
describe("tope del control 5 (L1): motivo según la comprobación de la etapa de consentimiento", () => {
  it("ausencia de mecanismo visible comprobada y reproducible en dos cargas: tope 39", () => {
    expect(l1CapReasonV3(stage("applicable", "unexempt_cookies_normal_flow"), true)).toBe("no_notice_non_exempt_cookies");
  });

  it("mecanismo visible acreditado (consent_control_located): tope 50, con o sin reproducibilidad", () => {
    expect(l1CapReasonV3(stage("applicable", "consent_control_located"), true))
      .toBe("non_exempt_installation_visible_or_indeterminate");
    expect(l1CapReasonV3(stage("applicable", "consent_control_located"), null))
      .toBe("non_exempt_installation_visible_or_indeterminate");
  });

  it("candidato: dos controles candidatos a rechazar sin determinar cuál es (ambiguous_consent_control): sin tope", () => {
    expect(l1CapReasonV3(stage("indeterminate", "ambiguous_consent_control"), true)).toBeNull();
    expect(l1CapReasonV3(stage("indeterminate", "ambiguous_consent_control"), null)).toBeNull();
  });

  it("no concluyente (cargas discordantes, observación truncada o carga incompleta): sin tope", () => {
    expect(l1CapReasonV3(stage("indeterminate", "loads_discordant"), null)).toBeNull();
    expect(l1CapReasonV3(stage("indeterminate", "loads_discordant"), true)).toBeNull();
    expect(l1CapReasonV3(stage("indeterminate", "observation_truncated"), true)).toBeNull();
    expect(l1CapReasonV3(stage("indeterminate", "page_load_incomplete"), null)).toBeNull();
  });

  it("ausencia sin reproducibilidad (cargas discordantes, nulas o sin cookies no exentas): sin tope", () => {
    expect(l1CapReasonV3(stage("applicable", "unexempt_cookies_normal_flow"), null)).toBeNull();
    expect(l1CapReasonV3(stage("applicable", "unexempt_cookies_normal_flow"), false)).toBeNull();
  });

  it("«política de cookies no localizada» no es ausencia de mecanismo visible: ni 39 ni 50 (dictamen 39 §5)", () => {
    expect(l1CapReasonV3(stage("applicable", "cookie_policy_not_located"), true)).toBeNull();
    expect(l1CapReasonV3(stage("applicable", "cookie_policy_not_located"), null)).toBeNull();
    expect(l1CapReasonV3(stage("indeterminate", "cookie_policy_not_located"), true)).toBeNull();
  });

  it("no evaluada (sin etapa publicada), no aplicable o sin etapa evaluable: sin tope", () => {
    expect(l1CapReasonV3(undefined, true)).toBeNull();
    expect(l1CapReasonV3(stage("not_applicable", "no_unexempt_cookies_two_loads"), true)).toBeNull();
    expect(l1CapReasonV3(stage("not_applicable", "unexempt_cookies_normal_flow"), true)).toBeNull();
  });
});
