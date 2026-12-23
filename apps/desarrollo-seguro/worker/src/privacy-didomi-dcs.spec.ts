import { describe, expect, it } from "vitest";
import {
  classifyDidomiDcs,
  DIDOMI_DCS_TECHNICAL_LITERAL,
  isDidomiDcsCookieName,
  type DidomiDcsUsageEvidence,
} from "./privacy-didomi-dcs.js";

// Literal aprobado (tarea T3, especificación didomi-procedure-custom-domains-v1.md, sección 4).
const APPROVED_DCS_LITERAL =
  "`didomi_dcs` se clasifica como almacenamiento técnico de gestión del consentimiento cuando su contenido y uso observado se limitan a conservar y aplicar las decisiones del usuario.";

describe("DIDOMI_DCS_TECHNICAL_LITERAL", () => {
  it("coincide carácter a carácter con el literal aprobado", () => {
    expect(DIDOMI_DCS_TECHNICAL_LITERAL).toBe(APPROVED_DCS_LITERAL);
  });
});

const exemptEvidence: DidomiDcsUsageEvidence = {
  contentLimitedToConsentState: true,
  usedOnlyByCmp: true,
  advertisingAnalyticsOrTracking: false,
  sharedWithThirdParties: false,
  correlatesUsersAcrossSites: false,
};

describe("classifyDidomiDcs", () => {
  it("es exenta técnica solo con todas las condiciones cumplidas", () => {
    expect(classifyDidomiDcs(exemptEvidence)).toBe("technical_consent_management");
  });

  it.each([
    ["contentLimitedToConsentState", false],
    ["usedOnlyByCmp", false],
    ["advertisingAnalyticsOrTracking", true],
    ["sharedWithThirdParties", true],
    ["correlatesUsersAcrossSites", true],
  ] as const)("una descalificación en %s (%s) quita la exención automática", (field, value) => {
    expect(classifyDidomiDcs({ ...exemptEvidence, [field]: value })).toBe("not_automatically_exempt");
  });

  it("la correlación entre sitios deja de ser exenta aunque el resto cumpla", () => {
    expect(classifyDidomiDcs({ ...exemptEvidence, correlatesUsersAcrossSites: true })).toBe(
      "not_automatically_exempt",
    );
  });

  it("evidencia incompleta sin descalificación es undetermined, nunca exenta", () => {
    expect(classifyDidomiDcs({})).toBe("undetermined");
    expect(classifyDidomiDcs({ ...exemptEvidence, correlatesUsersAcrossSites: undefined })).toBe("undetermined");
  });

  it("una descalificación prevalece sobre evidencia incompleta", () => {
    expect(classifyDidomiDcs({ sharedWithThirdParties: true })).toBe("not_automatically_exempt");
  });
});

describe("isDidomiDcsCookieName", () => {
  it("coincide solo con el nombre exacto", () => {
    expect(isDidomiDcsCookieName("didomi_dcs")).toBe(true);
  });

  it.each(["didomi_dcs2", "Didomi_DCS", "didomi_dcsx", "didomi_token", " didomi_dcs", "didomi_dc"])(
    "no clasifica el nombre cercano %s",
    (name) => {
      expect(isDidomiDcsCookieName(name)).toBe(false);
    },
  );
});
