import { describe, expect, it } from "vitest";
import {
  parseOptionalPublishedConsentChoiceV2,
  publicAuditConsentChoiceRejectionReproducedV2,
  publicAuditConsentChoiceTechnicalBreachV2,
  type PublicAuditPublishedConsentChoiceV2,
} from "./public-audit-published-consent-choice-v2.js";

const technical: PublicAuditPublishedConsentChoiceV2 = {
  version: 1, choice: "technical_only", buttonLabel: "Solo cookies técnicas", exclusionsExplained: "yes",
  nonNecessaryExcluded: false, excludedScope: "unknown", loads: ["tracking_continued", "tracking_continued"], trackingObserved: true,
  secondLoad: "reproduced",
};
const reject: PublicAuditPublishedConsentChoiceV2 = { ...technical, choice: "reject", buttonLabel: null, exclusionsExplained: null, nonNecessaryExcluded: null, excludedScope: null, loads: null };

describe("consentChoice publicado (REJ2)", () => {
  it("ausente no añade clave; las formas coherentes se conservan", () => {
    expect(parseOptionalPublishedConsentChoiceV2({})).toEqual({});
    for (const consentChoice of [technical, reject]) {
      expect(parseOptionalPublishedConsentChoiceV2({ consentChoice })).toEqual({ consentChoice });
    }
  });

  it.each([
    { ...technical, extra: 1 },
    { ...technical, buttonLabel: null },
    { ...technical, trackingObserved: false },
    { ...reject, buttonLabel: "Rechazar" },
    { ...reject, secondLoad: "not_run" },
    { ...technical, secondLoad: "other" },
  ])("rechaza una forma incoherente: %o", (consentChoice) => {
    expect(() => parseOptionalPublishedConsentChoiceV2({ consentChoice })).toThrow();
  });

  it("solo «técnicas» explicada y reproducida resta; funcionales nunca", () => {
    expect(publicAuditConsentChoiceTechnicalBreachV2(technical)).toBe(true);
    expect(publicAuditConsentChoiceTechnicalBreachV2({ ...technical, choice: "functional_only" })).toBe(false);
    expect(publicAuditConsentChoiceTechnicalBreachV2({ ...technical, exclusionsExplained: "undetermined" })).toBe(false);
    expect(publicAuditConsentChoiceTechnicalBreachV2({ ...technical, secondLoad: "not_read" })).toBe(false);
    expect(publicAuditConsentChoiceRejectionReproducedV2(reject)).toBe(true);
    expect(publicAuditConsentChoiceRejectionReproducedV2(technical)).toBe(false);
  });
});
