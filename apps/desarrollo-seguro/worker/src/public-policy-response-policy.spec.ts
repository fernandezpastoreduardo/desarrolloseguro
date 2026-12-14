import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  classifyPublicPolicyExplicitDocumentReceipt,
  classifyPublicPolicySiteResponse,
  isAccessDeniedPublicPolicyStatus,
  isUnavailablePublicPolicyStatus,
  isValidPublicPolicyDocumentResponse,
  type PublicPolicyFetchFailureCode,
  type PublicPolicyDocumentResponse,
} from "./public-policy-response-policy.js";
import { PUBLIC_POLICY_CRAWL_LIMITS } from "./public-policy-crawl-budget.js";

function response(overrides: Partial<PublicPolicyDocumentResponse> = {}): PublicPolicyDocumentResponse {
  return {
    statusCode: 200,
    contentType: "text/html; charset=utf-8",
    html: "<html></html>",
    requestsCount: 1,
    bytesCount: 13,
    redirectCount: 0,
    ...overrides,
  };
}

describe("public policy response policy", () => {
  it("accepts only the bounded response contract and known failure codes", () => {
    expect(isValidPublicPolicyDocumentResponse(response())).toBe(true);
    expect(isValidPublicPolicyDocumentResponse(response({ extra: true } as never))).toBe(false);
    expect(isValidPublicPolicyDocumentResponse(response({ statusCode: 99 }))).toBe(false);
    expect(isValidPublicPolicyDocumentResponse(response({ requestsCount: -1 }))).toBe(false);
    expect(isValidPublicPolicyDocumentResponse(response({ failureCode: "unknown" as never }))).toBe(false);
    expect(isValidPublicPolicyDocumentResponse({
      contentType: "",
      html: "",
      requestsCount: 0,
      bytesCount: 0,
      redirectCount: 0,
      failureCode: "tls_failure",
    })).toBe(true);
    expect(isValidPublicPolicyDocumentResponse({
      contentType: "text/html",
      html: "",
      requestsCount: 0,
      bytesCount: 0,
      redirectCount: 0,
    })).toBe(false);
    expect(isValidPublicPolicyDocumentResponse(response({
      contentType: "x".repeat(128),
      requestsCount: PUBLIC_POLICY_CRAWL_LIMITS.requests,
      bytesCount: PUBLIC_POLICY_CRAWL_LIMITS.bytes,
      redirectCount: PUBLIC_POLICY_CRAWL_LIMITS.redirectsPerDocument + 1,
    }))).toBe(true);
    expect(isValidPublicPolicyDocumentResponse(response({ contentType: "x".repeat(129) }))).toBe(false);
    expect(isValidPublicPolicyDocumentResponse(response({ requestsCount: PUBLIC_POLICY_CRAWL_LIMITS.requests + 1 }))).toBe(false);
    expect(isValidPublicPolicyDocumentResponse(response({ bytesCount: PUBLIC_POLICY_CRAWL_LIMITS.bytes + 1 }))).toBe(false);
    expect(isValidPublicPolicyDocumentResponse(response({ redirectCount: PUBLIC_POLICY_CRAWL_LIMITS.redirectsPerDocument + 2 }))).toBe(false);
    expect(isValidPublicPolicyDocumentResponse(response({ failureCode: "auditor_error" as PublicPolicyFetchFailureCode }))).toBe(true);
  });

  it("classifies status groups without widening denial or unavailability", () => {
    expect([401, 403, 429, 451].every(isAccessDeniedPublicPolicyStatus)).toBe(true);
    expect(isAccessDeniedPublicPolicyStatus(404)).toBe(false);
    expect([404, 410].every(isUnavailablePublicPolicyStatus)).toBe(true);
    expect(isUnavailablePublicPolicyStatus(500)).toBe(false);
    expect(classifyPublicPolicySiteResponse(response({ statusCode: 403 }), { timedOutByCrawler: false }))
      .toEqual({ kind: "access_denied" });
    expect(classifyPublicPolicySiteResponse(response({ statusCode: 503 }), { timedOutByCrawler: false }))
      .toEqual({ kind: "unavailable" });
  });

  it("keeps site-fetch failure and crawler-timeout semantics distinct", () => {
    expect(classifyPublicPolicySiteResponse(response({ failureCode: "request_timeout" }), { timedOutByCrawler: false }))
      .toEqual({ kind: "failure", failureCode: "request_timeout", budgetExhausted: false, stopCrawl: false });
    expect(classifyPublicPolicySiteResponse(response({ failureCode: "request_timeout" }), { timedOutByCrawler: true }))
      .toEqual({ kind: "failure", failureCode: "request_timeout", budgetExhausted: true, stopCrawl: false });
    expect(classifyPublicPolicySiteResponse(response({ redirectCount: 4, failureCode: "tls_failure" }), { timedOutByCrawler: false }))
      .toEqual({ kind: "failure", failureCode: "redirect_limit_exceeded", budgetExhausted: true, stopCrawl: true });
    expect(classifyPublicPolicySiteResponse(response({ bytesCount: 1_048_577 }), { timedOutByCrawler: false }))
      .toEqual({ kind: "failure", failureCode: "response_too_large", budgetExhausted: false, stopCrawl: true });
  });

  it("creates explicit-document receipts separately from site-level status", () => {
    const body = "<html>provider policy</html>";
    const fetched = classifyPublicPolicyExplicitDocumentReceipt(
      response({ html: body, bytesCount: Buffer.byteLength(body) }),
      "audited_site_policy",
    );
    expect(fetched).toEqual({
      receipt: {
        fetchStatus: "fetched",
        sha256: createHash("sha256").update(body, "utf8").digest("hex"),
      },
      requestsCount: 1,
      bytesCount: Buffer.byteLength(body),
    });
    expect(classifyPublicPolicyExplicitDocumentReceipt(response({ statusCode: 403 }), "provider_document"))
      .toEqual({
        receipt: { fetchStatus: "unavailable", sha256: null },
        requestsCount: 1,
        bytesCount: 13,
      });
    expect(classifyPublicPolicyExplicitDocumentReceipt({ malformed: true }, "provider_document"))
      .toEqual({
        receipt: { fetchStatus: "failed", sha256: null, failureCode: "auditor_error" },
        requestsCount: 0,
        bytesCount: 0,
      });

    const providerBody = "<html><body><p>We may collect personal data to provide our services.</p></body></html>";
    const providerReceipt = classifyPublicPolicyExplicitDocumentReceipt(
      response({ html: providerBody, bytesCount: Buffer.byteLength(providerBody) }),
      "provider_document",
    );
    expect(providerReceipt.receipt).toEqual({
      fetchStatus: "fetched",
      sha256: createHash("sha256").update(providerBody, "utf8").digest("hex"),
      documentedFacts: [{
        factId: "provider_receives_personal_data",
        value: true,
        excerpt: "We may collect personal data to provide our services.",
      }],
    });
    expect(providerReceipt.requestsCount).toBe(1);
    expect(providerReceipt.bytesCount).toBe(Buffer.byteLength(providerBody));
  });
});
