import type { PublicAuditEvidenceRetentionRowV1 } from "@desarrolloseguro/persistence/public-audit-evidence-retention-store";
import { describe, expect, it } from "vitest";
import {
  effectiveEvidenceExpiryV1,
  isEvidenceExpiredAtV1,
  PublicAuditEvidenceRetentionExpiryErrorV1,
} from "./public-audit-evidence-retention-expiry-v1.js";

const RUN_ID = "123e4567-e89b-42d3-a456-426614174000";
const EVIDENCE_REF = "123e4567-e89b-42d3-a456-426614174100";
const CAPTURED_AT = "2026-12-09T10:00:00.000Z";
const SIDECAR_EXPIRES_AT = "2027-01-08T10:00:00.000Z";

function row(overrides: Partial<PublicAuditEvidenceRetentionRowV1>): PublicAuditEvidenceRetentionRowV1 {
  return {
    runId: RUN_ID, evidenceRef: EVIDENCE_REF, reportId: null, clase: null, publishedAt: null, withdrawnAt: null,
    holdStatus: null, holdPlacedAt: null, holdLiftedAt: null, holdReason: null, holdLegalReviewDate: null,
    ...overrides,
  };
}

const published = (clase: "candidato_publicado" | "acreditado_publicado", withdrawnAt: string | null = null) =>
  row({ reportId: "123e4567-e89b-42d3-a456-426614174900", clase, publishedAt: "2026-12-10T00:00:00.000Z", withdrawnAt });

function expiry(input: PublicAuditEvidenceRetentionRowV1 | null): string | null {
  return effectiveEvidenceExpiryV1({ sidecarExpiresAt: SIDECAR_EXPIRES_AT, capturedAt: CAPTURED_AT, row: input });
}

describe("public audit evidence retention expiry v1", () => {
  it("without a row, the sidecar expiry (30 days) applies", () => {
    expect(expiry(null)).toBe(SIDECAR_EXPIRES_AT);
  });

  it("a sin_hallazgo row with only the sidecar regime expires at the sidecar expiry", () => {
    expect(expiry(row({ holdStatus: "lifted", holdPlacedAt: "2026-12-11T00:00:00.000Z", holdLiftedAt: "2026-12-12T00:00:00.000Z", holdReason: "fin", holdLegalReviewDate: "2026-12-11" })))
      .toBe(SIDECAR_EXPIRES_AT);
  });

  it("a published evidence not withdrawn has no expiry", () => {
    expect(expiry(published("candidato_publicado"))).toBeNull();
    expect(expiry(published("acreditado_publicado"))).toBeNull();
  });

  it("a withdrawn candidate expires 12 months after withdrawal, and a withdrawn accredited one 36 months after", () => {
    expect(expiry(published("candidato_publicado", "2027-02-01T10:00:00.000Z"))).toBe("2028-02-01T10:00:00.000Z");
    expect(expiry(published("acreditado_publicado", "2027-02-01T10:00:00.000Z"))).toBe("2030-02-01T10:00:00.000Z");
  });

  it("an active hold has no expiry, whatever the underlying regime", () => {
    expect(expiry(row({ holdStatus: "active", holdPlacedAt: "2026-12-12T00:00:00.000Z" }))).toBeNull();
    expect(expiry(row({ ...published("candidato_publicado", "2027-02-01T10:00:00.000Z"), holdStatus: "active", holdPlacedAt: "2026-12-12T00:00:00.000Z" })))
      .toBeNull();
  });

  it("a lifted hold expires at the later of the ordinary expiry and the legal review date", () => {
    const lifted = (legalReviewDate: string, withdrawnAt: string | null) => row({
      ...published("candidato_publicado", withdrawnAt),
      holdStatus: "lifted", holdPlacedAt: "2026-12-12T00:00:00.000Z", holdLiftedAt: "2026-12-20T00:00:00.000Z",
      holdReason: "revisión", holdLegalReviewDate: legalReviewDate,
    });
    expect(expiry(lifted("2027-06-01", "2027-02-01T10:00:00.000Z"))).toBe("2028-02-01T10:00:00.000Z");
    expect(expiry(lifted("2027-06-01", null))).toBeNull();
    expect(expiry(row({ holdStatus: "lifted", holdPlacedAt: "2026-12-12T00:00:00.000Z", holdLiftedAt: "2026-12-20T00:00:00.000Z",
      holdReason: "revisión", holdLegalReviewDate: "2027-06-01" }))).toBe("2027-06-01T00:00:00.000Z");
  });

  it("an invalid row fails with a categorical error instead of a default", () => {
    expect(() => expiry(row({ clase: "candidato_publicado", publishedAt: null, reportId: "123e4567-e89b-42d3-a456-426614174900" })))
      .toThrow(PublicAuditEvidenceRetentionExpiryErrorV1);
    expect(() => expiry(row({ clase: null, holdStatus: null }))).toThrow(PublicAuditEvidenceRetentionExpiryErrorV1);
    expect(() => expiry(row({ clase: "candidato_publicado", publishedAt: null, reportId: "123e4567-e89b-42d3-a456-426614174900", holdStatus: "lifted", holdPlacedAt: "2026-12-12T00:00:00.000Z" })))
      .toThrow(PublicAuditEvidenceRetentionExpiryErrorV1);
  });

  it("expiry is reached at the exact instant and not before", () => {
    expect(isEvidenceExpiredAtV1(null, "2999-01-01T00:00:00.000Z")).toBe(false);
    expect(isEvidenceExpiredAtV1(SIDECAR_EXPIRES_AT, "2027-01-08T09:59:59.999Z")).toBe(false);
    expect(isEvidenceExpiredAtV1(SIDECAR_EXPIRES_AT, SIDECAR_EXPIRES_AT)).toBe(true);
  });
});
