import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  evaluatePublicAuditEvidenceArtifactCandidateV1,
  PUBLIC_AUDIT_EVIDENCE_ARTIFACT_POLICY_VERSION,
} from "./public-audit-evidence-artifact-policy-v1.js";

const RUN_ID = "123e4567-e89b-42d3-a456-426614174000";
const EVIDENCE_REF = "123e4567-e89b-42d3-a456-426614174001";
const otherEvidenceRef = "123e4567-e89b-42d3-a456-426614174002";
const otherRunId = "123e4567-e89b-42d3-a456-426614174003";

function evaluate(input: unknown, evidenceRefs: readonly string[] = [EVIDENCE_REF], runId = RUN_ID) {
  return evaluatePublicAuditEvidenceArtifactCandidateV1(input, { runId, evidenceRefs });
}

function candidate(overrides: Record<string, unknown> = {}) {
  return {
    policyVersion: PUBLIC_AUDIT_EVIDENCE_ARTIFACT_POLICY_VERSION,
    runId: RUN_ID,
    evidenceRef: EVIDENCE_REF,
    consentPhase: "before_consent",
    capturedAt: "2026-12-09T10:00:00.000Z",
    artifactKind: "http_response_body",
    mediaType: "text/html; charset=utf-8",
    formatVersion: "http-response-body-v1",
    collectorVersion: "browser-collector-1",
    provenance: "site_observed",
    directlyRelevant: true,
    bytes: new TextEncoder().encode("<main>Public policy page</main>"),
    ...overrides,
  };
}

describe("public audit evidence artifact admission v1", () => {
  it("retains an admissible body byte-for-byte and calculates its digest", () => {
    const bytes = new TextEncoder().encode("<main>Public policy page</main>");
    const original = Uint8Array.from(bytes);
    const result = evaluate(candidate({ bytes }));
    bytes.fill(0);

    expect(result.decision).toBe("retain_candidate");
    if (result.decision !== "retain_candidate") return;
    expect(result.artifact.bytes).toEqual(original);
    expect(result.artifact.byteLength).toBe(original.byteLength);
    expect(result.artifact.sha256).toBe(createHash("sha256").update(original).digest("hex"));
    expect(result.artifact).not.toHaveProperty("url");
  });

  it.each([
    ["token", "<p>access_token=synthetic-secret-value</p>"],
    ["password", "<input name=\"password\" value=\"synthetic-secret-value\">"],
    ["bearer", "<p>Authorization: Bearer abcdefghijklmnopqrstuvwxyz</p>"],
    ["email", "<p>contacto@example.org</p>"],
    ["phone", "<p>+34 612 345 678</p>"],
    ["identifier", "<p>DNI 12345678Z</p>"],
    ["url query", '<a href="https://example.test/page?session=synthetic-token">link</a>'],
    ["root url query", '<a href="https://example.test?session=synthetic-token">link</a>'],
  ])("returns metadata only when a %s pattern is present", (_label, body) => {
    const result = evaluate(candidate({
      bytes: new TextEncoder().encode(body),
    }));

    expect(result.decision).toBe("metadata_only");
    if (result.decision !== "metadata_only") return;
    expect(result.reasonCode).toBe("sensitive_pattern_detected");
    expect(result).not.toHaveProperty("bytes");
    expect(JSON.stringify(result)).not.toContain(body);
  });

  it("requires a linked evidence reference and valid UUID run identity", () => {
    expect(evaluate(candidate(), [otherEvidenceRef]))
      .toMatchObject({ decision: "rejected", reasonCode: "evidence_reference_unlinked" });
    expect(evaluate(candidate({ runId: "bad" })))
      .toMatchObject({ decision: "rejected", reasonCode: "candidate_invalid" });
    expect(evaluate(candidate({ runId: otherRunId })))
      .toMatchObject({ decision: "rejected", reasonCode: "run_mismatch" });
  });

  it("accepts exactly 1 MiB and rejects a body one byte larger", () => {
    const atLimit = new Uint8Array(1024 * 1024).fill(0x61);
    const overLimit = new Uint8Array(1024 * 1024 + 1).fill(0x61);
    expect(evaluate(candidate({ bytes: atLimit })).decision)
      .toBe("retain_candidate");
    expect(evaluate(candidate({ bytes: overLimit })))
      .toMatchObject({ decision: "rejected", reasonCode: "artifact_too_large" });
  });

  it.each([
    { artifactKind: "cookie_values" },
    { mediaType: "application/octet-stream" },
    { mediaType: "text/html; charset=iso-8859-1" },
    { provenance: "unknown" },
    { directlyRelevant: false },
    { capturedAt: "2026-12-09T10:00:00Z" },
    { extraSecret: "synthetic-secret" },
  ])("rejects unsupported or malformed candidate metadata: %o", (override) => {
    expect(evaluate(candidate(override)).decision)
      .toBe("rejected");
  });

  it("requires synthetic provenance for request bodies and site provenance for observed bodies", () => {
    const syntheticRequest = candidate({
      artifactKind: "http_request_body",
      mediaType: "application/x-www-form-urlencoded",
      formatVersion: "http-request-body-v1",
      provenance: "auditor_synthetic",
      bytes: new TextEncoder().encode("email=ds-audit-marker-123e4567"),
    });
    const observedRequest = { ...syntheticRequest, provenance: "site_observed" };
    const syntheticResponse = candidate({ provenance: "auditor_synthetic" });

    expect(evaluate(syntheticRequest).decision)
      .toBe("retain_candidate");
    expect(evaluate(observedRequest))
      .toMatchObject({ decision: "rejected", reasonCode: "provenance_invalid" });
    expect(evaluate(syntheticResponse))
      .toMatchObject({ decision: "rejected", reasonCode: "provenance_invalid" });
  });

  it.each([
    ["http_request_body", "http-request-body-v1", "application/json", "auditor_synthetic"],
    ["http_response_body", "http-response-body-v1", "text/css", "site_observed"],
    ["websocket_frame", "websocket-frame-v1", "application/json", "site_observed"],
    ["send_beacon_body", "send-beacon-body-v1", "text/plain", "site_observed"],
  ])("accepts the closed artifact kind %s", (artifactKind, formatVersion, mediaType, provenance) => {
    const result = evaluate(candidate({
      artifactKind,
      formatVersion,
      mediaType,
      provenance,
      bytes: new TextEncoder().encode("DS_AUDIT_MARKER_123e4567"),
    }));

    expect(result.decision).toBe("retain_candidate");
  });

  it.each(["before_consent", "rejected", "accepted", "withdrawn"])(
    "accepts the declared consent phase %s",
    (consentPhase) => {
      expect(evaluate(candidate({ consentPhase })).decision).toBe("retain_candidate");
    },
  );

  it("rejects invalid UTF-8 and does not expose input values in errors", () => {
    const invalidUtf8 = new Uint8Array([0xc3, 0x28]);
    const result = evaluate(candidate({
      bytes: invalidUtf8,
      evidenceRef: "synthetic-secret-reference",
    }));

    expect(result).toMatchObject({ decision: "rejected", reasonCode: "candidate_invalid" });
    expect(JSON.stringify(result)).not.toContain("synthetic-secret-reference");
  });
});
