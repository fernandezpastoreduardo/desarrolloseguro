/** Constructor de la lista de controles (`public-audit-v2-single-score.md` §2 y §5). Hechos sintéticos. */
import type { PublicAuditFindingV1 } from "@desarrolloseguro/core";
import { assessPublicAuditSingleScoreV1 } from "@desarrolloseguro/core/public-audit-single-score-v1";
import { describe, expect, it } from "vitest";
import { buildPublicAuditSingleScoreControls, type PublicAuditSingleScoreControlsInput } from "./public-audit-single-score-controls.js";

const MEASURED = { P1: true, P2: true, P3: true, P4: true, L1: true, L2: true, L3: true } as const;
const NOTHING_MEASURED = { P1: false, P2: false, P3: false, P4: false, L1: false, L2: false, L3: false } as const;
const CONSENT = { status: "applicable", motive: "consent_control_located" } as const;

type Group = PublicAuditSingleScoreControlsInput["rubricGroups"][number];

function group(ref: string, causalRuleRef: string, penalty: number, severity: Group["severity"] = "grave", findingIds = [`f-${ref}`]) {
  return {
    fact: { factGroupRef: ref, causalRuleRef },
    rubric: { factGroupRef: ref, severity, consequencePenalty: penalty, distributionPenalty: 0, findingIds },
  };
}

function build(groups: ReturnType<typeof group>[] = [], extra: Partial<PublicAuditSingleScoreControlsInput> = {}) {
  return buildPublicAuditSingleScoreControls({
    essentialObservation: "complete",
    factGroups: groups.map(({ fact }) => fact),
    rubricGroups: groups.map(({ rubric }) => rubric),
    findings: [],
    measured: MEASURED,
    afterRejectObserved: true,
    consentStage: CONSENT,
    nonExemptCookiesBeforeChoice: false,
    tlsCapEligibleFindingIds: [],
    ...extra,
  });
}

const statusOf = (result: ReturnType<typeof build>) =>
  Object.fromEntries(result.controls.map(({ controlId, status, deduction }) =>
    [controlId, status === "failed" ? deduction : status]));
const scoreOf = (result: ReturnType<typeof build>) => assessPublicAuditSingleScoreV1(result);

describe("lista de controles de la nota única", () => {
  it("medidos sin hallazgo: superados; Seguridad y Rendimiento sin medir: no evaluados", () => {
    expect(statusOf(build())).toEqual({
      P1: "passed", P2: "passed", P3: "passed", P4: "passed", L1: "passed", L2: "passed", L3: "passed",
      C1: "not_evaluated", C2: "not_evaluated", C3: "not_evaluated", C4: "not_evaluated", C5: "not_evaluated",
      C6: "not_evaluated", R1: "not_evaluated", A1: "not_evaluated", T1: "not_evaluated",
    });
  });

  it("no respetar el rechazo resta aparte de las cookies previas, aunque sean las mismas cookies", () => {
    const result = build([
      group("a", "tracker_storage_before_choice_v1", 25),
      group("b", "tracker_storage_after_reject_v1", 25),
    ]);
    expect(statusOf(result)).toMatchObject({ L1: 25, L2: 25 });
    expect(scoreOf(result).dimensions.legal).toEqual({ status: "scored", score: 50 });
  });

  it("un candidato en un control que penaliza es «no evaluado»; en P2 y P4 cuenta como evaluado (dictamen 37 p.1)", () => {
    const result = build([
      group("a", "tracker_storage_before_choice_v1", 0, "none"),
      group("b", "tracker_request_after_reject_v1", 0, "none"),
    ]);
    expect(statusOf(result)).toMatchObject({ L1: "not_evaluated", P4: "passed" });
  });

  it("sin medición nada es «superado»", () => {
    const result = build([], { measured: NOTHING_MEASURED, nonExemptCookiesBeforeChoice: null, afterRejectObserved: false, consentStage: undefined });
    expect(result.controls.every(({ status }) => status === "not_evaluated")).toBe(true);
    expect(result.consentResolved).toBe(false);
  });

  it("sin rechazo observado, los controles posteriores al rechazo no se evalúan", () => {
    expect(statusOf(build([], { afterRejectObserved: false })))
      .toMatchObject({ P1: "passed", P2: "not_evaluated", P3: "not_evaluated", P4: "not_evaluated", L2: "not_evaluated" });
  });

  it("con la etapa «no aplica» no hay rechazo: P2, P3, P4 y L2 no aplican", () => {
    const result = build([], { consentStage: { status: "not_applicable", motive: "no_consent_required_observed" } as never });
    expect(statusOf(result)).toMatchObject({ P1: "passed", P2: "not_applicable", P3: "not_applicable", P4: "not_applicable", L2: "not_applicable" });
    expect(result.consentResolved).toBe(true);
  });

  it("L3: con cookies no exentas y mecanismo sin acreditar no se da por superado", () => {
    const unresolved = { status: "indeterminate", motive: "observation_incomplete" } as never;
    expect(statusOf(build([], { nonExemptCookiesBeforeChoice: true, consentStage: unresolved })).L3).toBe("not_evaluated");
    expect(statusOf(build([], { nonExemptCookiesBeforeChoice: true })).L3).toBe("passed");
  });

  it("tope 50 de L1 con mecanismo visible y 39 con ausencia comprobada; sin etapa, ninguno", () => {
    const groups = [group("a", "tracker_storage_before_choice_v1", 25, "grave", ["z", "f1"])];
    expect(build(groups).caps).toEqual([{ reason: "non_exempt_installation_visible_or_indeterminate", findingRef: "f1" }]);
    expect(build(groups, {
      consentStage: { status: "applicable", motive: "unexempt_cookies_normal_flow" } as never, nonExemptCookiesBeforeChoice: true,
    }).caps).toEqual([{ reason: "no_notice_non_exempt_cookies", findingRef: "f1" }]);
    expect(build(groups, { consentStage: undefined }).caps).toEqual([]);
  });

  it("tope TLS solo con hallazgo elegible y, si C1 se midió, con exposición efectiva; la redirección no topa", () => {
    const findings = [
      { findingId: "tls", findingCode: "tls_certificate_expired", status: "accredited", severity: "grave" },
      { findingId: "http", findingCode: "https_redirect_missing", status: "accredited", severity: "grave" },
    ] as unknown as PublicAuditFindingV1[];
    const input = { findings, tlsCapEligibleFindingIds: ["tls"] };
    expect(build([], input).caps).toEqual([{ reason: "tls_certificate_expired", findingRef: "tls" }]);
    const security = (applies: boolean) => ({
      evaluation: "scored" as const, controls: [{ control: "C1" as const, status: "accredited" as const, penalty: 40 }],
      tlsCap: { value: 50 as const, applies, unmetConditions: [] },
    });
    expect(build([], { ...input, security: security(true) }).caps).toHaveLength(1);
    expect(build([], { ...input, security: security(false) }).caps).toEqual([]);
  });

  it("Seguridad: acreditado resta, sin hallazgo supera, candidato y no medido no evaluados", () => {
    const result = build([], { security: { evaluation: "scored", tlsCap: null, controls: [
      { control: "C1", status: "measured_no_finding", penalty: 0 },
      { control: "C2", status: "candidate", penalty: 0 },
      { control: "C3", status: "accredited", penalty: 40 },
      { control: "C4", status: "not_measured", penalty: 0 },
      { control: "C5", status: "accredited", penalty: 14 },
      { control: "C6", status: "not_applicable", penalty: 0 },
    ] } });
    expect(statusOf(result)).toMatchObject({ C1: "passed", C2: "not_evaluated", C3: 40, C4: "not_evaluated", C5: 14, C6: "not_applicable" });
    expect(scoreOf(result).dimensions.security).toEqual({ status: "scored", score: 46 });
  });

  it("Rendimiento: resta 100 menos la media de móvil y escritorio; con una fila sin medir, no evaluado", () => {
    const rows = (mobile: string) => [
      { profile: "mobile", status: mobile, score: 70 }, { profile: "desktop", status: "measured", score: 91 },
    ] as never;
    expect(statusOf(build([], { performanceMeasurements: rows("measured") })).R1).toBe(19);
    expect(statusOf(build([], { performanceMeasurements: rows("not_measured_failed") })).R1).toBe("not_evaluated");
  });

  it("observación esencial fallida: todo no evaluado y sin topes", () => {
    const result = build([group("a", "tracker_storage_before_choice_v1", 25)], { essentialObservation: "failed" });
    expect(result.controls.every(({ status }) => status === "not_evaluated")).toBe(true);
    expect(result.caps).toEqual([]);
  });
});
