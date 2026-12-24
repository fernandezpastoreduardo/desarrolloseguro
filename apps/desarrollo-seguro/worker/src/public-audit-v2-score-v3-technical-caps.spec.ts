import { describe, expect, it } from "vitest";
import type { PublicAuditFindingV1 } from "@desarrolloseguro/core";
import { buildPublicAuditScoreV3PublicationSource } from "./public-audit-v2-score-v3-source.js";

function finding(findingId: string, findingCode: string, status: "accredited" | "candidate" = "accredited"): PublicAuditFindingV1 {
  return {
    findingId, findingCode, status, classification: "technical", phase: "before_consent",
    severity: "grave", certainty: "confirmed", evidenceRefs: [], sourceRefs: [], legalBasisRefs: [],
  };
}

const EXPIRED = "c1000000-0000-4000-8000-000000000001";
const HTTP = "c1000000-0000-4000-8000-000000000002";

describe("buildPublicAuditScoreV3PublicationSource: technical caps (tarea c)", () => {
  it("caps the score with the expired certificate finding when its cap conditions hold (dictamen 24 §1.3)", () => {
    const source = buildPublicAuditScoreV3PublicationSource({
      factGroups: [], rubricGroups: [], findings: [finding(EXPIRED, "tls_certificate_expired")],
      tlsCapEligibleFindingIds: [EXPIRED],
    });
    expect(source.activeFindings).toEqual([{ findingRef: EXPIRED, capReason: "tls_certificate_expired" }]);
  });

  it("publishes the expired certificate finding without cap when its conditions are not met", () => {
    const source = buildPublicAuditScoreV3PublicationSource({
      factGroups: [], rubricGroups: [], findings: [finding(EXPIRED, "tls_certificate_expired")],
    });
    expect(source.activeFindings).toEqual([]);
  });

  it("caps the score with the accredited plain-http finding (variant A)", () => {
    const source = buildPublicAuditScoreV3PublicationSource({
      factGroups: [], rubricGroups: [], findings: [finding(HTTP, "https_redirect_missing")],
    });
    expect(source.activeFindings).toEqual([{ findingRef: HTTP, capReason: "https_redirect_missing" }]);
  });

  it("keeps both technical caps as separate active findings; the rubric applies the lowest (50)", () => {
    const source = buildPublicAuditScoreV3PublicationSource({
      factGroups: [], rubricGroups: [],
      findings: [finding(EXPIRED, "tls_certificate_expired"), finding(HTTP, "https_redirect_missing")],
      tlsCapEligibleFindingIds: [EXPIRED],
    });
    expect(source.activeFindings).toHaveLength(2);
    expect(source.activeFindings.map(({ capReason }) => capReason)).toEqual(["tls_certificate_expired", "https_redirect_missing"]);
  });

  it("does not cap with a candidate finding", () => {
    const source = buildPublicAuditScoreV3PublicationSource({
      factGroups: [], rubricGroups: [], findings: [finding(HTTP, "https_redirect_missing", "candidate")],
    });
    expect(source.activeFindings).toEqual([]);
  });

  it("does not cap with a moderate-severity accredited finding", () => {
    const moderate: PublicAuditFindingV1 = { ...finding("e1", "tls_certificate_expired"), severity: "moderate" };
    const source = buildPublicAuditScoreV3PublicationSource({ factGroups: [], rubricGroups: [], findings: [moderate] });
    expect(source.activeFindings).toEqual([]);
  });

  it("does not cap with other technical findings", () => {
    const source = buildPublicAuditScoreV3PublicationSource({
      factGroups: [], rubricGroups: [], findings: [finding("d1", "security_header_hsts_absent")],
    });
    expect(source.activeFindings).toEqual([]);
  });

  it("without the findings input there is no technical cap (flags off)", () => {
    const source = buildPublicAuditScoreV3PublicationSource({ factGroups: [], rubricGroups: [] });
    expect(source.activeFindings).toEqual([]);
  });
});
