/** Regla P5 del dictamen 49 (spec `public-audit-v2-session-replay-request-evidence.md`, tramo 3). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parsePublicAuditPublicReportV2 } from "./public-audit-published-report-v2.js";
import {
  clarityP5VerdictV1,
  parseOptionalPublishedClarityBeforeChoiceV1,
  type PublicAuditClarityLoadV1,
} from "./public-audit-clarity-before-choice-v1.js";
import { parsePublicAuditPublishedSingleScoreV1, publishPublicAuditSingleScoreV1 } from "./public-audit-published-single-score-v1.js";
import {
  PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V1,
  PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V4,
  type PublicAuditSingleScoreControlIdV1,
  type PublicAuditSingleScoreControlV1,
} from "./public-audit-single-score-v1.js";

const ALL = ["page_url", "page_title", "browser_device", "page_content", "user_session_ids"] as const;
const full: PublicAuditClarityLoadV1 = { requestObserved: true, categories: [...ALL] };
const silent: PublicAuditClarityLoadV1 = { requestObserved: false, categories: null };
const clarityRow = {
  type: "third_party_request", phase: "before_consent", outcome: "blocked", documentedEndpoint: "clarity_collect",
  recognition: null,
};
const tagRow = {
  type: "third_party_request", phase: "before_consent", outcome: "completed",
  recognition: { providerId: "microsoft-clarity" },
};
const clarity = (...loads: PublicAuditClarityLoadV1[]) => ({ version: 1 as const, loads });
const stored = (...loads: PublicAuditClarityLoadV1[]) => ({ ...clarity(...loads), evidence: "stored" as const });

describe("P5: intento o comunicación con Microsoft Clarity antes de elegir", () => {
  it("resta 50 con dos cargas limpias, cada una con las cinco categorías", () => {
    expect(clarityP5VerdictV1(stored(full, full), [clarityRow])).toEqual({ status: "failed", deduction: 50 });
  });

  it("sin evidencia guardada no resta y lo distingue", () => {
    expect(clarityP5VerdictV1(clarity(full, full), [clarityRow]))
      .toEqual({ status: "not_evaluated", deduction: 0, observation: "evidence_not_stored" });
  });

  it.each([
    ["una sola carga", clarity(full)],
    ["cargas discordantes", clarity(full, silent)],
    ["falta una categoría", clarity(full, { requestObserved: true, categories: ALL.slice(1) })],
    ["cuerpo ilegible", clarity(full, { requestObserved: true, categories: null })],
    ["sin cargas publicadas", undefined],
  ])("no evaluado y sin resta con %s", (_case, value) => {
    expect(clarityP5VerdictV1(value, [clarityRow])).toEqual({ status: "not_evaluated", deduction: 0 });
  });

  it("no evaluado con solo la carga del script, sin envío leído", () => {
    expect(clarityP5VerdictV1(undefined, [tagRow])).toEqual({ status: "not_evaluated", deduction: 0 });
  });

  it.each([
    ["sin filas", []],
    ["petición fallida", [{ ...tagRow, outcome: "failed" }]],
    ["solo tras rechazar", [{ ...clarityRow, phase: "rejected" }]],
    ["otro proveedor", [{ ...tagRow, recognition: { providerId: "hotjar" } }]],
  ])("no aplica sin petición a Clarity: %s", (_case, rows) => {
    expect(clarityP5VerdictV1(undefined, rows)).toEqual({ status: "not_applicable", deduction: 0 });
  });

  it("valida el campo publicado y rechaza formas abiertas", () => {
    expect(parseOptionalPublishedClarityBeforeChoiceV1({})).toEqual({});
    expect(parseOptionalPublishedClarityBeforeChoiceV1({ clarityBeforeChoice: clarity(full, silent) }))
      .toEqual({ clarityBeforeChoice: clarity(full, silent) });
    for (const value of [
      clarity(), clarity(full, full, full), clarity(silent, silent),
      clarity({ requestObserved: false, categories: ["page_url"] }),
      clarity({ requestObserved: true, categories: ["page_url", "page_url"] }),
      clarity({ requestObserved: true, categories: ["valor"] as never }),
      { version: 2, loads: [full] },
      { version: 1, loads: [{ ...full, url: "https://example.org" }] },
    ]) {
      expect(() => parseOptionalPublishedClarityBeforeChoiceV1({ clarityBeforeChoice: value })).toThrow();
    }
  });
});

describe("P5 y P1 no restan dos veces", () => {
  it.each([["el proveedor", "microsoft-clarity"], ["un host suyo", "k.clarity.ms"]])(
    "si P1 ya puntúa %s, P5 falla sin restar", (_case, key) => {
      expect(clarityP5VerdictV1(stored(full, full), [], new Set([key]))).toEqual({ status: "failed", deduction: 0 });
    });

  it("otro proveedor cubierto no le quita la resta", () => {
    expect(clarityP5VerdictV1(stored(full, full), [], new Set(["google-analytics"]))).toEqual({ status: "failed", deduction: 50 });
  });
});

describe("«Metodología V4»: 20 controles; V3 se conserva con 17 o 16", () => {
  const controls = (ids: readonly PublicAuditSingleScoreControlIdV1[]): PublicAuditSingleScoreControlV1[] =>
    ids.map((controlId) => controlId === "P5"
      ? { controlId, status: "failed", deduction: 50 }
      : { controlId, status: controlId === "A1" || controlId === "T1" ? "not_evaluated" : "passed", deduction: 0 });
  const publish = (ids: readonly PublicAuditSingleScoreControlIdV1[]) => publishPublicAuditSingleScoreV1(
    { essentialObservation: "complete", consentResolved: true, controls: controls(ids), caps: [] },
    { noticeVisualEvidencePerLoad: false, concordantRejections: 0 });

  it("P5 resta 50 solo en Privacidad y sin tope", () => {
    const score = publish(PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V1);
    expect(PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V1).toHaveLength(20);
    expect(score).toMatchObject({ rubricVersion: "public-audit-rubric-v5", methodology: "Metodología V4",
      policyVersion: "public-audit-score-v4", appliedCap: null });
    expect(score.dimensions).toMatchObject({ privacy: { status: "scored", score: 50 }, legal: { status: "scored", score: 100 } });
  });

  it.each([
    ["17 controles (con L4)", PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V4, "public-audit-score-v4"],
    ["16 controles (sin L4)", PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V4.filter((id) => id !== "L4"), "public-audit-score-v3"],
  ])("una lista sin P5 de %s sigue siendo la rúbrica V4 y su nombre", (_case, ids, policyVersion) => {
    expect(publish(ids)).toMatchObject({ rubricVersion: "public-audit-rubric-v4", methodology: "Metodología V3",
      policyVersion, value: 100 });
  });

  it.each([
    ["v5", PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V1, "public-audit-rubric-v5"],
    ["v4 de 17 controles", PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V4, "public-audit-rubric-v4"],
    ["v4 de 16 controles", PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V4.filter((id) => id !== "L4"), "public-audit-rubric-v4"],
  ] as const)("el lector lee un informe %s", (_case, ids, rubricVersion) => {
    const firstLayer = ids.some((id) => id === "L4") ? { substituteLoads: ["not_exercised", "not_exercised"] as const,
      substituteCountedInL2: false, rejectBehindConfigure: false, substituteExclusionExplained: false,
      substituteExclusionScope: "unknown" as const } : {};
    const published = publishPublicAuditSingleScoreV1(
      { essentialObservation: "complete", consentResolved: true, caps: [], controls: ids.map((controlId) => ({
        controlId, deduction: 0,
        status: ["P5", "P6", "P7"].includes(controlId) ? "not_applicable" as const
          : ["L4", "R1", "A1", "T1"].includes(controlId) ? "not_evaluated" as const : "passed" as const })) },
      { noticeVisualEvidencePerLoad: false, concordantRejections: 0, ...firstLayer });
    expect(parsePublicAuditPublishedSingleScoreV1(structuredClone(published), {
      rubricVersion, essentialObservation: "complete", consentStageStatus: "applicable",
      factGroups: [], rubricGroups: [], findings: [],
      ...(rubricVersion === "public-audit-rubric-v5"
        ? { clarity: { status: "not_applicable" as const, deduction: 0 }, beforeChoice: {
          P6: { status: "not_applicable" as const, deduction: 0 }, P7: { status: "not_applicable" as const, deduction: 0 } } }
        : {}),
    })).toEqual(published);
  });
});

describe("informe ya publicado con «Metodología V3»", () => {
  const { report } = JSON.parse(readFileSync(
    new URL("../../test-fixtures/public-audit-v2-browser-aggregate-single-score-v4.json", import.meta.url), "utf8",
  )) as { report: Record<string, unknown> & { score: Record<string, unknown> } };

  it("se lee sin recalcular y sin P5", () => {
    const parsed = parsePublicAuditPublicReportV2(structuredClone(report));
    expect(parsed.rubricVersion).toBe("public-audit-rubric-v4");
    expect(parsed.score).toEqual(report.score);
  });

  it("no admite el dato de Clarity ni el nombre de la versión nueva", () => {
    const clarityBeforeChoice = { version: 1, loads: [{ requestObserved: true, categories: null }] };
    expect(() => parsePublicAuditPublicReportV2({ ...structuredClone(report), clarityBeforeChoice })).toThrow();
    expect(() => parsePublicAuditPublicReportV2({
      ...structuredClone(report), score: { ...structuredClone(report.score), rubricVersion: "public-audit-rubric-v5" },
    })).toThrow();
  });
});
