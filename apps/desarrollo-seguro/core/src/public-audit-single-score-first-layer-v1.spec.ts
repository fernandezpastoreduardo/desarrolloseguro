/** Control L4: rechazo claro y equivalente en la primera capa (spec `public-audit-v2-single-score.md` §11). */
import { describe, expect, it } from "vitest";
import {
  parsePublicAuditPublishedSingleScoreV1,
  publicAuditSingleScoreFirstLayerVerdictV1,
  publishPublicAuditSingleScoreV1,
  type PublicAuditSingleScoreFirstLayerFactsV1,
} from "./public-audit-published-single-score-v1.js";
import {
  PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V1,
  assessPublicAuditSingleScoreV1,
  type PublicAuditSingleScoreControlV1,
} from "./public-audit-single-score-v1.js";

type Notice = NonNullable<PublicAuditSingleScoreFirstLayerFactsV1["consentNotice"]>;
const notice = (rejection: "clear" | "functional_only" | "technical_only" | "necessary_only" | "unclear" | "none",
  extra: Partial<Notice> = {}, readComplete = true): Notice => ({
  visible: "yes", loadsAgree: true, trackingOrder: "no_tracking_cookies",
  options: rejection === "clear" ? ["accept", "reject"] : ["accept", "configure"],
  firstLayer: { readComplete, rejection, acknowledgeOnly: false }, ...extra,
});
const facts = (consentNotice: Notice | undefined, extra: Partial<PublicAuditSingleScoreFirstLayerFactsV1> = {}):
  PublicAuditSingleScoreFirstLayerFactsV1 => ({
  ...(consentNotice === undefined ? {} : { consentNotice }),
  consentStageStatus: "applicable", concordantRejections: 0, substituteLoads: ["not_exercised", "not_exercised"],
  substituteCountedInL2: false, rejectBehindConfigure: false, substituteExclusionExplained: false, l2Failed: false, ...extra,
});
const verdict = publicAuditSingleScoreFirstLayerVerdictV1;
const failed = { status: "failed", deduction: 25 };
const na = { status: "not_applicable", deduction: 0 };
const ne = (observation?: string) => ({ status: "not_evaluated", deduction: 0, ...(observation === undefined ? {} : { observation }) });

describe("L4: casos", () => {
  it("aceptar sin rechazo en la primera capa: fallado −25", () => {
    expect(verdict(facts(notice("none")))).toEqual(failed);
  });
  it("con rechazo claro: superado", () => {
    expect(verdict(facts(notice("clear")))).toEqual({ status: "passed", deduction: 0 });
  });
  it("rechazo solo tras «Configurar», acreditado por la entrada explícita", () => {
    expect(verdict(facts(notice("none"), { rejectBehindConfigure: true })))
      .toEqual({ ...failed, observation: "reject_only_behind_configure" });
  });
  it.each([
    ["sin medir", undefined, ne()],
    ["cargas discordantes", notice("none", { loadsAgree: false }), ne()],
    ["aviso indeterminado", notice("none", { visible: "undetermined" }), ne()],
    ["sin aviso", notice("none", { visible: "no", options: [] }), na],
    ["pago para rechazar", notice("none", { options: ["accept", "pay"] }), na],
    ["sin aceptar (solo configurar)", notice("none", { options: ["configure"] }), na],
    ["informativo", notice("none", { options: [], firstLayer: { readComplete: true, rejection: "none", acknowledgeOnly: true } }), na],
    ["sin opciones reconocidas", notice("none", { options: [] }), ne()],
    ["aviso no leído entero", notice("none", {}, false), ne("first_layer_not_read")],
    ["texto de rechazo no reconocido", notice("unclear"), ne("first_layer_unclear")],
  ])("%s", (_name, value, expected) => {
    expect(verdict(facts(value as Notice | undefined))).toEqual(expected);
  });
  it("un rechazo aplicado que la primera capa no muestra es una contradicción: no evaluado", () => {
    expect(verdict(facts(notice("none"), { concordantRejections: 1 }))).toEqual(ne("first_layer_unclear"));
  });
  it.each(["functional", "technical", "necessary"] as const)("sustituto «solo %s»: decide la prueba en las dos cargas", (kind) => {
    const value = notice(`${kind}_only`);
    expect(verdict(facts(value))).toEqual(ne(`substitute_${kind}_not_exercised`));
    expect(verdict(facts(value, { substituteLoads: ["tracking_continued", "not_exercised"] })))
      .toEqual(ne(`substitute_${kind}_not_exercised`));
    expect(verdict(facts(value, { substituteLoads: ["tracking_continued", "tracking_continued"] })))
      .toEqual({ ...failed, observation: `substitute_${kind}_continued_tracking` });
    expect(verdict(facts(value, { substituteLoads: ["nothing_remained", "nothing_remained"] })))
      .toEqual({ status: "passed", deduction: 0 });
    expect(verdict(facts(value, { substituteLoads: ["nothing_remained", "tracking_continued"] })))
      .toEqual(ne("substitute_discordant"));
  });
  it("el aviso leído entero explica que el sustituto excluye todo lo no necesario: no aplica", () => {
    expect(verdict(facts(notice("necessary_only"), { substituteExclusionExplained: true }))).toEqual(na);
    expect(verdict(facts(notice("necessary_only", {}, false), { substituteExclusionExplained: true })))
      .toEqual(ne("first_layer_not_read"));
  });
  it("si el sustituto ya resta en L2, L4 lo indica sin sumar", () => {
    expect(verdict(facts(notice("technical_only"), {
      substituteLoads: ["tracking_continued", "tracking_continued"], substituteCountedInL2: true, l2Failed: true,
    }))).toEqual({ status: "failed", deduction: 0, observation: "substitute_counted_in_l2" });
  });
});

describe("L4: nota y versiones publicadas", () => {
  const controls = (ids: readonly string[]): PublicAuditSingleScoreControlV1[] => ids.map((controlId) => ({
    controlId: controlId as PublicAuditSingleScoreControlV1["controlId"],
    status: controlId === "A1" || controlId === "T1" || controlId === "R1" ? "not_evaluated" : controlId === "L4" ? "failed" : "passed",
    deduction: controlId === "L4" ? 25 : 0,
  }));
  const input = (ids: readonly string[]) =>
    ({ essentialObservation: "complete" as const, consentResolved: true, controls: controls(ids), caps: [] });

  it("L4 resta 25 en Cumplimiento legal, sin tope", () => {
    const result = assessPublicAuditSingleScoreV1(input(PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V1));
    expect(result.dimensions.legal).toEqual({ status: "scored", score: 75 });
    expect(result.appliedCap).toBeNull();
  });

  it("un informe «score-v3» de 16 controles (NOTA1) se sigue leyendo igual", () => {
    const ids = PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V1.filter((id) => id !== "L4");
    const old = publishPublicAuditSingleScoreV1(input(ids), { noticeVisualEvidencePerLoad: false, concordantRejections: 0 });
    expect(old.policyVersion).toBe("public-audit-score-v3");
    expect(old.consentInputs).toEqual({ noticeVisualEvidencePerLoad: false, concordantRejections: 0 });
    expect(parsePublicAuditPublishedSingleScoreV1(structuredClone(old), {
      essentialObservation: "complete", consentStageStatus: "applicable", factGroups: [], rubricGroups: [], findings: [],
    })).toEqual(old);
  });

  it("el lector rechaza un L4 que las entradas publicadas no sostienen", () => {
    const report = publishPublicAuditSingleScoreV1(input(PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V1), {
      noticeVisualEvidencePerLoad: false, concordantRejections: 0, substituteLoads: ["not_exercised", "not_exercised"],
      substituteCountedInL2: false, rejectBehindConfigure: false, substituteExclusionExplained: false,
    });
    expect(report.policyVersion).toBe("public-audit-score-v4");
    const context = { essentialObservation: "complete" as const, consentStageStatus: "applicable",
      factGroups: [], rubricGroups: [], findings: [] };
    expect(parsePublicAuditPublishedSingleScoreV1(structuredClone(report), { ...context, consentNotice: notice("none") }))
      .toEqual(report);
    expect(() => parsePublicAuditPublishedSingleScoreV1(structuredClone(report), { ...context, consentNotice: notice("clear") }))
      .toThrow("public_audit_published_single_score_invalid");
  });
});
