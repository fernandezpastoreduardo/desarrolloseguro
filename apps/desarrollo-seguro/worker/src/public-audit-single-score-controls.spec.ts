/** Constructor de la lista de controles (`public-audit-v2-single-score.md` §2 y §5). Hechos sintéticos. */
import type { PublicAuditFindingV1 } from "@desarrolloseguro/core";
import { assessPublicAuditSingleScoreV1 } from "@desarrolloseguro/core/public-audit-single-score-v1";
import { describe, expect, it } from "vitest";
import { buildPublicAuditSingleScoreControls, type PublicAuditSingleScoreControlsInput } from "./public-audit-single-score-controls.js";

const MEASURED = { P1: true, P2: true, P3: true, P4: true, L1: true, L2: true, L3: true } as const;
const NOTHING_MEASURED = { P1: false, P2: false, P3: false, P4: false, L1: false, L2: false, L3: false } as const;
const CONSENT = { status: "applicable", motive: "consent_control_located" } as const;
const NOTICE = { visible: "yes", options: ["accept", "reject"], loadsAgree: true, trackingOrder: "tracking_after_notice" } as const;
/** Sin aviso en dos cargas. */
const NO_NOTICE = { visible: "no", options: [], loadsAgree: true, trackingOrder: "tracking_without_notice" } as const;

type Group = PublicAuditSingleScoreControlsInput["rubricGroups"][number];

function group(ref: string, causalRuleRef: string, penalty: number, severity: Group["severity"] = "grave", findingIds = [`f-${ref}`]) {
  return {
    fact: { factGroupRef: ref, causalRuleRef, evidenceRefs: [`e-${ref}`] },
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
    consentNotice: NOTICE,
    nonExemptCookiesBeforeChoice: false,
    noticeVisualEvidencePerLoad: false,
    concordantRejections: 1,
    substituteLoads: ["not_exercised", "not_exercised"],
    substituteCountedInL2: false,
    rejectBehindConfigure: false,
    substituteExclusionExplained: false, substituteExclusionScope: "unknown",
    tlsCapEligibleFindingIds: [],
    clarity: { status: "not_applicable", deduction: 0 },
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
      P1: "passed", P2: "passed", P3: "passed", P4: "passed", P5: "not_applicable", P6: "not_applicable", P7: "not_applicable", L1: "passed", L2: "passed", L3: "passed", L4: "not_evaluated",
      C1: "not_evaluated", C2: "not_evaluated", C3: "not_evaluated", C4: "not_evaluated", C5: "not_evaluated",
      C6: "not_evaluated", R1: "not_evaluated", A1: "not_evaluated", T1: "not_evaluated",
    });
  });

  it.each(["functional", "technical", "necessary"] as const)("«solo %s» sin REJ2: L4 no evaluado y publica qué faltó", (kind) => {
    const result = build([], {
      concordantRejections: 0, afterRejectObserved: false,
      consentNotice: { ...NOTICE, options: ["accept", "configure"],
        firstLayer: { readComplete: true, rejection: `${kind}_only`, acknowledgeOnly: false } },
    });
    expect(result.controls.find(({ controlId }) => controlId === "L4"))
      .toEqual({ controlId: "L4", status: "not_evaluated", deduction: 0, observation: `substitute_${kind}_not_exercised` });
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
    const result = build([], {
      measured: NOTHING_MEASURED, nonExemptCookiesBeforeChoice: null, afterRejectObserved: false,
      consentStage: undefined, consentNotice: undefined, clarity: { status: "not_evaluated", deduction: 0 },
    });
    // P6 y P7 sin lo publicado de las cargas no tienen nada observado.
    expect(result.controls.filter(({ controlId }) => controlId !== "P6" && controlId !== "P7")
      .every(({ status }) => status === "not_evaluated")).toBe(true);
    expect(result.consentResolved).toBe(false);
  });

  it("P2 y P4 con candidato: evaluados sin resta y con la marca de indicio", () => {
    const result = build([group("b", "tracker_request_after_reject_v1", 0, "none")]);
    expect(result.controls.find(({ controlId }) => controlId === "P4"))
      .toEqual({ controlId: "P4", status: "passed", deduction: 0, observation: "candidate" });
    expect(scoreOf(result).dimensions.privacy).toEqual({ status: "scored", score: 100 });
  });

  it.each([
    ["sin aviso en dos cargas", { visible: "no", options: [], loadsAgree: true }, "not_applicable"],
    ["sin aviso pero cargas discordantes", { visible: "no", options: [], loadsAgree: false }, "not_evaluated"],
    ["aviso sin rechazar", { visible: "yes", options: ["accept", "configure"], loadsAgree: true }, "not_applicable"],
    ["aviso sin opciones reconocidas", { visible: "yes", options: [], loadsAgree: true }, "not_evaluated"],
    ["rechazar exige pagar", { visible: "yes", options: ["accept", "pay"], loadsAgree: true, trackingOrder: "tracking_after_notice" }, "not_evaluated"],
    ["búsqueda no concluyente", { visible: "undetermined", options: [], loadsAgree: false }, "not_evaluated"],
    ["sin medir", undefined, "not_evaluated"],
    ["había rechazo y no se aplicó", { visible: "yes", options: ["accept", "reject"], loadsAgree: true }, "not_evaluated"],
  ] as const)("rechazo no observado, %s: L2 y P2–P4 «%s»", (_name, consentNotice, expected) => {
    expect(statusOf(build([], { afterRejectObserved: false, consentNotice: consentNotice as never })))
      .toMatchObject({ P1: "passed", P2: expected, P3: expected, P4: expected, L2: expected });
  });

  it.each([
    ["aviso visible", "yes", true, true, "passed"],
    ["ausencia en dos cargas sin cookies no exentas", "no", true, false, "passed"],
    ["ausencia con cookies no exentas y sin hallazgo", "no", true, true, "not_evaluated"],
    ["ausencia con cargas discordantes", "no", false, false, "not_evaluated"],
    ["aviso sin determinar", "undetermined", true, false, "not_evaluated"],
  ] as const)("L3, %s", (_name, visible, loadsAgree, nonExemptCookiesBeforeChoice, expected) => {
    const consentNotice = { visible, options: [], loadsAgree, trackingOrder: "undetermined" as const };
    expect(statusOf(build([], { consentNotice, nonExemptCookiesBeforeChoice })).L3).toBe(expected);
  });

  it("heraldo.es: aviso visto y sin rechazo gratuito → solo L2 no evaluado; Legal se puntúa con L1 y L3", () => {
    const result = build([], { afterRejectObserved: false, consentNotice: { visible: "yes", options: ["accept", "pay"], loadsAgree: true, trackingOrder: "tracking_after_notice" } });
    expect(statusOf(result)).toMatchObject({ L1: "passed", L2: "not_evaluated", L3: "passed" });
    expect(scoreOf(result).dimensions.legal).toEqual({ status: "scored", score: 100 });
  });

  it("etapa de consentimiento «no aplica» sin aviso medido: no hay nada que rechazar", () => {
    const result = build([], { afterRejectObserved: false, consentNotice: undefined,
      consentStage: { status: "not_applicable", motive: "no_unexempt_cookies_two_loads" } });
    expect(statusOf(result)).toMatchObject({ P2: "not_applicable", P3: "not_applicable", P4: "not_applicable", L2: "not_applicable" });
  });

  it("L3 sin hecho de aviso: no evaluado", () => {
    expect(statusOf(build([], { consentNotice: undefined })).L3).toBe("not_evaluated");
  });

  it("sin aviso no hay tope sin imagen por carga; con ella, 39 con el primer hallazgo de L1", () => {
    const groups = [group("a", "tracker_storage_before_choice_v1", 25, "grave", ["z", "f1"])];
    expect(build(groups).caps).toEqual([]);
    for (const consentStage of [CONSENT, undefined]) {
      expect(build(groups, { consentNotice: NO_NOTICE, consentStage }).caps).toEqual([]);
      expect(build(groups, { consentNotice: NO_NOTICE, consentStage, noticeVisualEvidencePerLoad: true }).caps)
        .toEqual([{ reason: "no_notice_non_exempt_cookies", findingRef: "f1" }]);
    }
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
    // P6 y P7 sin lo publicado de las cargas no tienen nada observado.
    expect(result.controls.filter(({ controlId }) => controlId !== "P6" && controlId !== "P7")
      .every(({ status }) => status === "not_evaluated")).toBe(true);
    expect(result.caps).toEqual([]);
  });

  it("los topes se activan solos con sus entradas: evidencia visual por carga (39) y dos rechazos concordantes (50)", () => {
    const stored = group("a", "tracker_storage_before_choice_v1", 50);
    const rejected = group("b", "tracker_storage_after_reject_v1", 50);
    expect(build([stored], { consentNotice: NO_NOTICE }).caps).toEqual([]);
    expect(statusOf(build([stored], { consentNotice: NO_NOTICE }))).toMatchObject({ L1: 0, L3: 50 });
    const visual = build([stored], { consentNotice: NO_NOTICE, noticeVisualEvidencePerLoad: true });
    expect(visual.caps).toMatchObject([{ reason: "no_notice_non_exempt_cookies" }]);
    expect(statusOf(visual)).toMatchObject({ L1: 0, L3: 50 });
    expect(build([rejected]).caps).toEqual([]);
    expect(build([rejected], { concordantRejections: 2 }).caps).toMatchObject([{ reason: "rejection_not_respected_accredited" }]);
  });
});

describe("L1 nunca se supera porque una carga sin verificar no viera cookies de seguimiento", () => {
  const l1 = (trackingOrder: string, nonExemptCookiesBeforeChoice: boolean | null, visible = "yes") => statusOf(build([], {
    consentNotice: { ...NOTICE, visible, trackingOrder } as PublicAuditSingleScoreControlsInput["consentNotice"],
    nonExemptCookiesBeforeChoice,
  })).L1;

  it.each([
    ["orden sin determinar", "undetermined", "yes"],
    ["aviso sin determinar", "undetermined", "undetermined"],
    ["cookie vista antes del aviso", "tracking_before_notice", "yes"],
    ["cookie vista después del aviso", "tracking_after_notice", "yes"],
  ])("sin señal de cookies y con %s: no evaluado", (_name, order, visible) => {
    expect(l1(order, null, visible)).toBe("not_evaluated");
  });

  it("superado con la ausencia establecida: señal negativa o las dos cargas completas sin seguimiento", () => {
    expect(l1("undetermined", false)).toBe("passed");
    expect(l1("no_tracking_cookies", null)).toBe("passed");
  });
});

describe("heraldo.es: aviso «pagar o aceptar»", () => {
  const heraldo = (groups: ReturnType<typeof group>[]) => scoreOf(build(groups, {
    afterRejectObserved: false, concordantRejections: 0,
    consentNotice: { visible: "yes", options: ["accept", "configure", "pay"], loadsAgree: true, trackingOrder: "no_tracking_cookies" },
  }));

  it("sin nada que restar antes de elegir, Privacidad queda sin nota", () => {
    const result = heraldo([]);
    expect(result.dimensions.privacy).toEqual({ status: "not_evaluated" });
  });

  it("con un envío acreditado antes de elegir, Privacidad tiene nota y es provisional", () => {
    const result = heraldo([group("a", "tracker_identifier_before_choice_v1", 50)]);
    expect(result.dimensions.privacy).toEqual({ status: "scored", score: 50 });
    expect(result.provisional).toBe(true);
    expect(result.reasonCode).toBeNull();
  });
});
