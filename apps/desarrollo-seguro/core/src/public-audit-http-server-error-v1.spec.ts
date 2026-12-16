import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1 } from "./public-audit-causal-rule-catalog-v1.js";
import { resolvePublicAuditFindingCopyV1 } from "./public-audit-published-copy-v1.js";
import {
  PUBLIC_AUDIT_HTTP_SERVER_ERROR_RULE_V1,
  evaluatePublicAuditHttpServerErrorFindingV1,
} from "./public-audit-http-server-error-v1.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";

const ID = "11111111-1111-4111-8111-111111111111";
const http = (evidenceRef: string, changes: Record<string, unknown> = {}) => ({
  kind: "http", evidenceRef, branch: "reject", phase: "before_consent", checkpoint: "initial", resourceType: "document",
  transition: "initial", statusCode: 503, responseOutcome: "completed", ...changes,
});
const run = (...evidence: unknown[]) => ({ deterministicMeasurements: { evidence } }) as unknown as PublicAuditRunV2;

describe("homepage 5xx finding", () => {
  it("credits one confirmed technical moderate finding citing both branches", () => {
    expect(evaluatePublicAuditHttpServerErrorFindingV1(
      run(http("a"), http("b", { branch: "accept_withdraw", statusCode: 500 })), ID)).toEqual({
      findingId: ID, findingCode: "http_server_error", classification: "technical", phase: "before_consent",
      status: "accredited", severity: "moderate", certainty: "confirmed", evidenceRefs: ["a", "b"],
      sourceRefs: [], legalBasisRefs: [],
    });
  });

  it.each([
    ["a 200 answer", { statusCode: 200 }],
    ["a 404 answer", { statusCode: 404 }],
    ["a 600 status", { statusCode: 600 }],
    ["a redirect destination", { transition: "redirect_destination" }],
    ["a non-document resource", { resourceType: "image" }],
    ["a later consent phase", { phase: "rejected" }],
    ["a failed response", { responseOutcome: "failed" }],
  ])("credits nothing for %s", (_name, changes) => {
    expect(evaluatePublicAuditHttpServerErrorFindingV1(run(http("a", changes)), ID)).toBeNull();
  });

  it("credits nothing without evidence and registers the rule and copy", () => {
    expect(evaluatePublicAuditHttpServerErrorFindingV1(run(), ID)).toBeNull();
    expect(PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1).toContain(PUBLIC_AUDIT_HTTP_SERVER_ERROR_RULE_V1);
    expect(resolvePublicAuditFindingCopyV1("http_server_error").title.length).toBeGreaterThan(0);
  });
});
