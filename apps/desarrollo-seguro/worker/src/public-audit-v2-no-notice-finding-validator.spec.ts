import { describe, expect, it } from "vitest";
import type { PublicAuditRunV2 } from "@desarrolloseguro/core";
import { completeAbsenceFactsV2, allAbsentLoadsV2 } from "./public-audit-v2-absence-fixtures.js";
import type { PublicAuditV2AbsenceCombinationInputV2 } from "./public-audit-v2-absence-combiner.js";
import {
  evaluatePublicAuditV2NoNoticeFindingsV2,
  type PublicAuditV2NoNoticeFindingOutputV2,
} from "./public-audit-v2-no-notice-finding.js";
import { combinePublicAuditV2Absence } from "./public-audit-v2-absence-combiner.js";
import { validatePublicAuditV2NoNoticeFindingV2, type PublicAuditV2NoNoticeValidationInputV2 } from "./public-audit-v2-no-notice-finding-validator.js";

const AT = "2026-12-21T10:00:05.000Z";
const ID = "11111111-1111-4111-8111-111111111111";
const ANALYTICS = { catalogVersion: "synthetic-catalog-v1", origin: "curated", providerId: "synthetic-analytics", category: "analytics" };
const row = (evidenceRef: string, changes: Record<string, unknown> = {}) => ({
  kind: "cookie", evidenceRef, branch: "reject", phase: "before_consent", checkpoint: "initial", observedAt: AT,
  hostname: "stats.example.net", name: "_sa", secure: true, httpOnly: false, sameSite: "none", session: false,
  setBy: "unknown", firstParty: false, recognition: ANALYTICS, ...changes,
});
const run = (...evidence: unknown[]) => ({ deterministicMeasurements: { evidence } }) as unknown as PublicAuditRunV2;

const ABSENCE: PublicAuditV2AbsenceCombinationInputV2 = {
  deterministic: "absent_untruncated",
  trackingStorageBeforeChoice: true,
  facts: completeAbsenceFactsV2(),
  visual: { status: "analyzed", analysis: { loads: allAbsentLoadsV2(), stageBudgetExhausted: false } },
};
const INPUT: PublicAuditV2NoNoticeValidationInputV2 = { absence: ABSENCE, run: run(row("ev-reject"), row("ev-accept", { branch: "accept_withdraw" })) };

function publish(): PublicAuditV2NoNoticeFindingOutputV2 {
  return evaluatePublicAuditV2NoNoticeFindingsV2(
    { combination: combinePublicAuditV2Absence(INPUT.absence), run: INPUT.run },
    () => ID,
  );
}

/** Copia profunda de lo publicado para alterar un único campo. */
function clone(output: PublicAuditV2NoNoticeFindingOutputV2): PublicAuditV2NoNoticeFindingOutputV2 {
  return structuredClone(output);
}

describe("validador causal del hallazgo de ausencia de aviso", () => {
  it("acepta lo publicado cuando se recalcula desde la misma medición y combinación", () => {
    expect(validatePublicAuditV2NoNoticeFindingV2(publish(), INPUT)).toBe(true);
  });

  it.each<[string, (output: PublicAuditV2NoNoticeFindingOutputV2) => void]>([
    ["severidad", (output) => { output.findings[0].severity = "critical"; }],
    ["evidencias", (output) => { output.findings[0].evidenceRefs = ["ev-reject"]; }],
    ["texto del título", (output) => { output.copy!.title = "Instalación de cookies sin consentimiento"; }],
    ["texto del descargo", (output) => {
      const [first, ...rest] = output.copy!.specificDisclaimer;
      output.copy!.specificDisclaimer = [`${first} `, ...rest];
    }],
    ["tope", (output) => { output.scoreCaps = [{ source: "absence_without_visible_mechanism", value: 50 }]; }],
    ["cuantía de la consecuencia", (output) => { output.legalConsequences[0].provisions[0].sanction.maximumAmount = 150_000; }],
    ["hallazgo inventado", (output) => { output.findings = []; }],
  ])("rechaza un hallazgo alterado en %s", (_name, alter) => {
    const output = clone(publish());
    alter(output);
    expect(validatePublicAuditV2NoNoticeFindingV2(output, INPUT)).toBe(false);
  });

  it("rechaza un hallazgo publicado cuando la medición ya no sostiene la instalación", () => {
    const changed: PublicAuditV2NoNoticeValidationInputV2 = { ...INPUT, run: run(row("ev-reject", { recognition: null })) };
    expect(validatePublicAuditV2NoNoticeFindingV2(publish(), changed)).toBe(false);
  });

  it("rechaza un hallazgo publicado cuando la combinación ya no es accredited_absence", () => {
    const presentAbsence = { ...ABSENCE, facts: completeAbsenceFactsV2({ nonExemptCookiesBeforeChoice: 0 }) };
    expect(validatePublicAuditV2NoNoticeFindingV2(publish(), { ...INPUT, absence: presentAbsence })).toBe(false);
  });
});
