import { describe, expect, it } from "vitest";
import { PRIVACY_CRITERIA, assessPrivacy, type PrivacyAssessment } from "@desarrolloseguro/core/privacy-score";
import {
  getPrivacyAssessmentScoreLabel,
  getPrivacyCriterionEvidenceSummary,
  getPrivacyCriterionStatusLabel,
  getPrivacyCriterionVisualStatus,
  isConsentNotRequired,
} from "./privacy-criterion-presenter.js";

function assessment(overrides: Partial<PrivacyAssessment> = {}): PrivacyAssessment {
  return {
    ...assessPrivacy({
      criteria: PRIVACY_CRITERIA.map(({ id }) => ({ id, status: "unknown", findings: [] })),
      evidence: {
        cookieNames: [],
        providers: [],
        domains: [],
        cookieAudit: {
          catalog: [],
          initial: null,
          accept: { status: "unknown", beforeChoice: null, afterChoice: null, afterReload: null },
          reject: { status: "unknown", beforeChoice: null, afterChoice: null, afterReload: null },
        },
      },
    }),
    ...overrides,
  };
}

function noConsentRequiredAssessment(): PrivacyAssessment {
  const result = assessment();
  const initial = {
    capturedAtMs: 1,
    complete: true,
    cookieCount: 0,
    matchedCookieCount: 0,
    cookies: [],
  };
  return {
    ...result,
    assessedCriteria: 1,
    unknownCriteria: 0,
    notApplicableCriteria: 4,
    score: 100,
    criteria: result.criteria.map((criterion) => criterion.id === "preference-before-tracking"
      ? { ...criterion, status: "evaluated", deduction: 0, awarded: criterion.weight }
      : { ...criterion, status: "not_applicable", deduction: null, awarded: null }),
    evidence: {
      ...result.evidence,
      cookieAudit: {
        catalog: [],
        initial,
        accept: { status: "not_applicable", beforeChoice: initial, afterChoice: initial, afterReload: initial },
        reject: { status: "not_applicable", beforeChoice: initial, afterChoice: initial, afterReload: initial },
        informationNoticeAcknowledgement: { status: "evaluated", beforeChoice: initial, afterChoice: initial, afterReload: initial },
      },
    },
  };
}

describe("privacy criterion presenter", () => {
  it("keeps the existing status labels and only changes the no-consent state when proven", () => {
    const empty = assessment();
    expect(getPrivacyCriterionStatusLabel("pass", empty)).toBe("Configuración observada: correcta para esta comprobación.");
    expect(getPrivacyCriterionStatusLabel("fail", empty)).toBe("Problema detectado");
    expect(getPrivacyCriterionStatusLabel("unknown", empty)).toBe("Sin datos");
    expect(getPrivacyCriterionStatusLabel("not_applicable", empty)).toBe("Sin flujo de consentimiento");
    expect(getPrivacyCriterionVisualStatus("not_applicable", empty)).toBe("not_applicable");

    const notRequired = noConsentRequiredAssessment();
    expect(isConsentNotRequired(notRequired)).toBe(true);
    expect(getPrivacyCriterionStatusLabel("not_applicable", notRequired)).toBe("Verificado · sin cookies en el flujo comprobado");
    expect(getPrivacyCriterionVisualStatus("not_applicable", notRequired)).toBe("pass");
  });

  it("does not infer that consent is unnecessary from incomplete or legacy evidence", () => {
    const complete = noConsentRequiredAssessment();
    const incomplete = {
      ...complete,
      evidence: {
        ...complete.evidence,
        cookieAudit: { ...complete.evidence.cookieAudit!, initial: { ...complete.evidence.cookieAudit!.initial!, complete: false, cookieCount: null } },
      },
    };
    const legacy = { ...complete, policyVersion: "privacy-v1" as const };

    expect(isConsentNotRequired(incomplete)).toBe(false);
    expect(isConsentNotRequired(legacy)).toBe(false);
    expect(getPrivacyCriterionStatusLabel("not_applicable", legacy)).toBe("No evaluado");
  });

  it("preserves privacy-v2 interpretation for historical reports", () => {
    const complete = noConsentRequiredAssessment();
    const cookieAudit = { ...complete.evidence.cookieAudit! };
    delete cookieAudit.informationNoticeAcknowledgement;
    const historical = {
      ...complete,
      policyVersion: "privacy-v2" as const,
      evidence: { ...complete.evidence, cookieAudit },
    };

    expect(isConsentNotRequired(historical)).toBe(true);
    expect(getPrivacyCriterionStatusLabel("not_applicable", historical)).toBe("Seguro · sin cookies no técnicas");
    expect(getPrivacyAssessmentScoreLabel(historical)).toContain("no se requiere consentimiento · sin cookies no técnicas");
    expect(getPrivacyCriterionEvidenceSummary("contextual-excess", historical)).toContain("No se requiere consentimiento.");
  });

  it("does not confuse a clean first visit with an informational notice after which cookies appear", () => {
    const complete = noConsentRequiredAssessment();
    const delayed = {
      ...complete,
      evidence: {
        ...complete.evidence,
        cookieAudit: {
          ...complete.evidence.cookieAudit!,
          informationNoticeAcknowledgement: {
            status: "evaluated" as const,
            beforeChoice: complete.evidence.cookieAudit!.initial,
            afterChoice: { capturedAtMs: 2, complete: true, cookieCount: 1, matchedCookieCount: 1, cookies: [] },
            afterReload: { capturedAtMs: 3, complete: true, cookieCount: 1, matchedCookieCount: 1, cookies: [] },
          },
        },
      },
    };

    expect(isConsentNotRequired(delayed)).toBe(false);
    expect(getPrivacyCriterionEvidenceSummary("preference-before-tracking", delayed)).toContain(
      "Aviso informativo: tras pulsar «Entendido»",
    );
  });

  it("presents the precomputed score and coverage without recalculating them", () => {
    const data = assessment({
      score: 41,
      assessedCriteria: 2,
      unknownCriteria: 1,
      notApplicableCriteria: 2,
      totalCriteria: 5,
    });
    expect(getPrivacyAssessmentScoreLabel(data)).toBe(
      "41/100 · 2 de 5 criterios evaluados · 1 sin resultado · 2 sin flujo de consentimiento",
    );
    expect(getPrivacyAssessmentScoreLabel({ ...data, score: null })).toBe(
      "Sin puntuación · 2 de 5 criterios evaluados · 1 sin resultado · 2 sin flujo de consentimiento",
    );
    expect(getPrivacyAssessmentScoreLabel({ ...data, policyVersion: "privacy-v1" })).toBe(
      "41/100 provisional · 2 de 5 criterios evaluados · 1 sin resultado · 2 no aplican",
    );
    expect(getPrivacyAssessmentScoreLabel(noConsentRequiredAssessment())).toBe(
      "100/100 · 1 de 5 criterios evaluados · 0 sin resultado · sin cookies en el flujo comprobado",
    );
  });

  it("summarizes initial cookie evidence and consent flows with the existing wording", () => {
    const observed = {
      capturedAtMs: 1,
      complete: true,
      cookieCount: 1,
      matchedCookieCount: 1,
      cookies: [{ name: "_ga", domain: ".example.test", secure: true, httpOnly: false, ruleIds: ["analytics"] }],
    };
    const data = assessment({
      evidence: {
        cookieNames: ["_ga"], providers: ["Google Analytics"], domains: ["example.test"],
        cookieAudit: {
          catalog: [],
          initial: observed,
          accept: { status: "evaluated", beforeChoice: observed, afterChoice: observed, afterReload: observed },
          reject: { status: "unknown", beforeChoice: observed, afterChoice: null, afterReload: null },
        },
      },
    });

    expect(getPrivacyCriterionEvidenceSummary("preference-before-tracking", data)).toBe(
      "Primera visita, antes de elegir: 1 cookies observadas; 1 coincidencias de catálogo. Muestras: _ga (.example.test).",
    );
    expect(getPrivacyCriterionEvidenceSummary("contextual-excess", data)).toBe(
      "Aceptación: capturas completadas. antes de elegir: 1 cookies observadas; 1 coincidencias de catálogo. Muestras: _ga (.example.test). después de elegir: 1 cookies observadas; 1 coincidencias de catálogo. Muestras: _ga (.example.test). después de recargar: 1 cookies observadas; 1 coincidencias de catálogo. Muestras: _ga (.example.test).",
    );
    expect(getPrivacyCriterionEvidenceSummary("rejection-persistence", data)).toBe(
      "Rechazo: sin resultado. antes de elegir: 1 cookies observadas; 1 coincidencias de catálogo. Muestras: _ga (.example.test). después de elegir: sin captura. después de recargar: sin captura.",
    );
    expect(getPrivacyCriterionEvidenceSummary("unknown-criterion", data)).toBeNull();
  });

  it("describes unavailable and incomplete snapshots, and no-consent evidence", () => {
    const missing = assessment();
    const withoutAudit = {
      ...missing,
      evidence: { ...missing.evidence, cookieAudit: undefined },
    };
    expect(getPrivacyCriterionEvidenceSummary("preference-before-tracking", missing)).toBe(
      "No se capturó un inventario verificable de la primera visita.",
    );
    expect(getPrivacyCriterionEvidenceSummary("contextual-excess", withoutAudit)).toBe(
      "El informe no contiene capturas de cookies después de aceptar.",
    );

    const noConsent = noConsentRequiredAssessment();
    expect(getPrivacyCriterionEvidenceSummary("contextual-excess", noConsent)).toBe(
      "Inventario de cookies completo: no se observaron cookies en las fases capturadas del flujo.",
    );
    expect(getPrivacyCriterionEvidenceSummary("vendor-controls", noConsent)).toBe(
      "No se observaron cookies durante el flujo comprobado; no se atribuye al sitio un uso posterior no capturado.",
    );
  });
});
