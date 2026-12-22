import { describe, expect, it } from "vitest";
import {
  applyEvidenceHoldLiftedV1,
  applyEvidenceHoldPlacedV1,
  applyEvidencePublicationV1,
  applyEvidenceWithdrawalV1,
  createEvidenceRetentionRecordV1,
  effectiveEvidenceExpiryV1,
  isEvidenceExpiredAtV1,
  parseEvidenceRetentionRecordV1,
  PublicAuditEvidenceRetentionRecordErrorV1,
  serializeEvidenceRetentionRecordV1,
} from "./public-audit-evidence-retention-record-v1.js";

const RUN_ID = "123e4567-e89b-42d3-a456-426614174000";
const EVIDENCE_REF = "123e4567-e89b-42d3-a456-000000000100";
const CAPTURED_AT = "2026-12-09T10:00:00.000Z";
const SIDECAR_EXPIRES_AT = "2027-01-08T10:00:00.000Z";

function expectCode(action: () => unknown, code: string): void {
  try {
    action();
  } catch (error) {
    expect(error).toBeInstanceOf(PublicAuditEvidenceRetentionRecordErrorV1);
    expect((error as PublicAuditEvidenceRetentionRecordErrorV1).code).toBe(code);
    return;
  }
  throw new Error(`expected ${code}`);
}

const empty = () => createEvidenceRetentionRecordV1(RUN_ID, EVIDENCE_REF);

describe("evidence retention record transitions", () => {
  it("publishes a candidate and rejects a second publication", () => {
    const published = applyEvidencePublicationV1(empty(), CAPTURED_AT, {
      clase: "candidato_publicado",
      publishedAt: "2026-12-10T00:00:00.000Z",
    });
    expect(published.publication).toEqual({
      clase: "candidato_publicado",
      publishedAt: "2026-12-10T00:00:00.000Z",
      withdrawnAt: null,
    });
    expectCode(() => applyEvidencePublicationV1(published, CAPTURED_AT, {
      clase: "acreditado_publicado",
      publishedAt: "2026-12-11T00:00:00.000Z",
    }), "already_published");
  });

  it("rejects publication before capture and withdrawal before publication", () => {
    expectCode(() => applyEvidencePublicationV1(empty(), CAPTURED_AT, {
      clase: "candidato_publicado",
      publishedAt: "2026-12-08T00:00:00.000Z",
    }), "invalid_transition");
    const published = applyEvidencePublicationV1(empty(), CAPTURED_AT, {
      clase: "acreditado_publicado",
      publishedAt: "2026-12-10T00:00:00.000Z",
    });
    expectCode(() => applyEvidenceWithdrawalV1(published, CAPTURED_AT, "2026-12-09T12:00:00.000Z"), "invalid_transition");
  });

  it("requires a published evidence to withdraw it, and only once", () => {
    expectCode(() => applyEvidenceWithdrawalV1(empty(), CAPTURED_AT, "2027-02-01T00:00:00.000Z"), "not_published");
    const withdrawn = applyEvidenceWithdrawalV1(
      applyEvidencePublicationV1(empty(), CAPTURED_AT, { clase: "candidato_publicado", publishedAt: "2026-12-10T00:00:00.000Z" }),
      CAPTURED_AT,
      "2027-02-01T00:00:00.000Z",
    );
    expect(withdrawn.publication?.withdrawnAt).toBe("2027-02-01T00:00:00.000Z");
    expectCode(() => applyEvidenceWithdrawalV1(withdrawn, CAPTURED_AT, "2027-03-01T00:00:00.000Z"), "already_withdrawn");
  });

  it("places a hold once and lifts only an active hold with reason and review date", () => {
    const active = applyEvidenceHoldPlacedV1(empty(), CAPTURED_AT, "2026-12-12T00:00:00.000Z");
    expect(active.hold).toEqual({ status: "active", placedAt: "2026-12-12T00:00:00.000Z", lastReviewedAt: "2026-12-12T00:00:00.000Z" });
    expectCode(() => applyEvidenceHoldPlacedV1(active, CAPTURED_AT, "2026-12-13T00:00:00.000Z"), "hold_already_recorded");
    expectCode(() => applyEvidenceHoldLiftedV1(empty(), CAPTURED_AT, {
      liftedAt: "2027-01-01T00:00:00.000Z", reason: "x", legalReviewDate: "2027-01-01T00:00:00.000Z",
    }), "hold_not_active");
    const lifted = applyEvidenceHoldLiftedV1(active, CAPTURED_AT, {
      liftedAt: "2027-01-02T00:00:00.000Z", reason: "revisión jurídica", legalReviewDate: "2029-01-01T00:00:00.000Z",
    });
    expect(lifted.hold?.status).toBe("lifted");
    expectCode(() => applyEvidenceHoldLiftedV1(lifted, CAPTURED_AT, {
      liftedAt: "2027-01-03T00:00:00.000Z", reason: "x", legalReviewDate: "2029-01-01T00:00:00.000Z",
    }), "hold_not_active");
  });

  it("rejects a hold placed before the capture", () => {
    expectCode(() => applyEvidenceHoldPlacedV1(empty(), CAPTURED_AT, "2026-12-01T00:00:00.000Z"), "invalid_transition");
  });
});

describe("evidence retention record parsing", () => {
  const published = applyEvidencePublicationV1(empty(), CAPTURED_AT, {
    clase: "candidato_publicado",
    publishedAt: "2026-12-10T00:00:00.000Z",
  });
  const expected = { runId: RUN_ID, evidenceRef: EVIDENCE_REF, capturedAt: CAPTURED_AT };

  it("round-trips a serialized record", () => {
    const parsed = parseEvidenceRetentionRecordV1(JSON.parse(serializeEvidenceRetentionRecordV1(published)), expected);
    expect(parsed).toEqual(published);
  });

  it("returns null for wrong identity, extra keys, or a record with neither publication nor hold", () => {
    const json = JSON.parse(serializeEvidenceRetentionRecordV1(published)) as Record<string, unknown>;
    expect(parseEvidenceRetentionRecordV1({ ...json, runId: "123e4567-e89b-42d3-a456-426614174999" }, expected)).toBeNull();
    expect(parseEvidenceRetentionRecordV1({ ...json, extra: true }, expected)).toBeNull();
    expect(parseEvidenceRetentionRecordV1({ ...json, publication: null, hold: null }, expected)).toBeNull();
    expect(parseEvidenceRetentionRecordV1("not-an-object", expected)).toBeNull();
  });

  it("throws on a published state that violates the regime", () => {
    const json = JSON.parse(serializeEvidenceRetentionRecordV1(published)) as Record<string, unknown>;
    expectCode(() => parseEvidenceRetentionRecordV1({
      ...json,
      publication: { clase: "candidato_publicado", publishedAt: "2026-12-10T00:00:00.000Z", withdrawnAt: "2026-12-09T00:00:00.000Z" },
    }, expected), "invalid_transition");
  });
});

describe("effective expiry for purge", () => {
  it("uses the sidecar expiry when there is no record (decided 2026-12-22)", () => {
    expect(effectiveEvidenceExpiryV1({ sidecarExpiresAt: SIDECAR_EXPIRES_AT, capturedAt: CAPTURED_AT, record: null }))
      .toBe(SIDECAR_EXPIRES_AT);
  });

  it("never expires a published evidence that is not withdrawn", () => {
    const record = applyEvidencePublicationV1(empty(), CAPTURED_AT, { clase: "acreditado_publicado", publishedAt: "2026-12-10T00:00:00.000Z" });
    expect(effectiveEvidenceExpiryV1({ sidecarExpiresAt: SIDECAR_EXPIRES_AT, capturedAt: CAPTURED_AT, record })).toBeNull();
  });

  it("applies withdrawal plus 12 months for candidates and 36 months for accredited findings", () => {
    const candidate = applyEvidenceWithdrawalV1(
      applyEvidencePublicationV1(empty(), CAPTURED_AT, { clase: "candidato_publicado", publishedAt: "2026-12-10T00:00:00.000Z" }),
      CAPTURED_AT, "2027-02-01T00:00:00.000Z",
    );
    expect(effectiveEvidenceExpiryV1({ sidecarExpiresAt: SIDECAR_EXPIRES_AT, capturedAt: CAPTURED_AT, record: candidate }))
      .toBe("2028-02-01T00:00:00.000Z");
    const accredited = applyEvidenceWithdrawalV1(
      applyEvidencePublicationV1(empty(), CAPTURED_AT, { clase: "acreditado_publicado", publishedAt: "2026-12-10T00:00:00.000Z" }),
      CAPTURED_AT, "2027-02-01T00:00:00.000Z",
    );
    expect(effectiveEvidenceExpiryV1({ sidecarExpiresAt: SIDECAR_EXPIRES_AT, capturedAt: CAPTURED_AT, record: accredited }))
      .toBe("2030-02-01T00:00:00.000Z");
  });

  it("never expires an active hold and expires a lifted hold at the later date", () => {
    const active = applyEvidenceHoldPlacedV1(empty(), CAPTURED_AT, "2026-12-12T00:00:00.000Z");
    expect(effectiveEvidenceExpiryV1({ sidecarExpiresAt: SIDECAR_EXPIRES_AT, capturedAt: CAPTURED_AT, record: active })).toBeNull();
    const lifted = applyEvidenceHoldLiftedV1(active, CAPTURED_AT, {
      liftedAt: "2027-01-02T00:00:00.000Z", reason: "revisión jurídica", legalReviewDate: "2029-01-01T00:00:00.000Z",
    });
    expect(effectiveEvidenceExpiryV1({ sidecarExpiresAt: SIDECAR_EXPIRES_AT, capturedAt: CAPTURED_AT, record: lifted }))
      .toBe("2029-01-01T00:00:00.000Z");
  });

  it("treats expiry as reached exactly at the instant and never when null", () => {
    expect(isEvidenceExpiredAtV1(null, "2999-01-01T00:00:00.000Z")).toBe(false);
    expect(isEvidenceExpiredAtV1(SIDECAR_EXPIRES_AT, "2027-01-08T09:59:59.999Z")).toBe(false);
    expect(isEvidenceExpiredAtV1(SIDECAR_EXPIRES_AT, SIDECAR_EXPIRES_AT)).toBe(true);
  });
});
