import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchExplicitPublicPolicyDocument } from "./public-policy-explicit-document-fetcher.js";
import type { PublicPolicyFetchDocument } from "./public-policy-document-fetch-contract.js";

afterEach(() => vi.useRealTimers());

describe("fetchExplicitPublicPolicyDocument", () => {
  it("passes the exact GET target, abort signal, and timeout to the adapter", async () => {
    const fetchDocument = vi.fn<PublicPolicyFetchDocument>(async () => ({
      statusCode: 200,
      contentType: "text/html; charset=utf-8",
      html: "<p>Policy</p>",
      requestsCount: 1,
      bytesCount: 13,
      redirectCount: 0,
    }));
    const signal = new AbortController().signal;

    const result = await fetchExplicitPublicPolicyDocument({
      fetchDocument,
      hostname: "provider.example.net",
      path: "/privacy",
      documentRole: "provider_document",
      signal,
      timeoutMs: 250,
    });

    expect(fetchDocument).toHaveBeenCalledOnce();
    const [request] = fetchDocument.mock.calls[0] ?? [];
    expect(request).toMatchObject({
      method: "GET",
      hostname: "provider.example.net",
      path: "/privacy",
      timeoutMs: 250,
    });
    expect(request?.signal).not.toBe(signal);
    expect(request?.signal.aborted).toBe(false);
    expect(result).toMatchObject({ receipt: { fetchStatus: "fetched" }, requestsCount: 1, bytesCount: 13 });
  });

  it("records adapter failures without exposing their error details", async () => {
    const fetchDocument: PublicPolicyFetchDocument = async () => { throw new Error("private adapter detail"); };

    await expect(fetchExplicitPublicPolicyDocument({
      fetchDocument,
      hostname: "provider.example.net",
      path: "/privacy",
      documentRole: "provider_document",
      signal: new AbortController().signal,
      timeoutMs: 250,
    })).resolves.toEqual({
      receipt: { fetchStatus: "failed", sha256: null, failureCode: "auditor_error" },
      requestsCount: 0,
      bytesCount: 0,
    });
  });

  it("classifies a fetch aborted by its timeout as budget exhausted", async () => {
    vi.useFakeTimers();
    const fetchDocument: PublicPolicyFetchDocument = ({ signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(new Error("request aborted")), { once: true });
    });

    const pending = fetchExplicitPublicPolicyDocument({
      fetchDocument,
      hostname: "provider.example.net",
      path: "/privacy",
      documentRole: "provider_document",
      signal: new AbortController().signal,
      timeoutMs: 25,
    });
    await vi.advanceTimersByTimeAsync(25);

    await expect(pending).resolves.toEqual({
      receipt: { fetchStatus: "failed", sha256: null, failureCode: "budget_exhausted" },
      requestsCount: 0,
      bytesCount: 0,
    });
  });
});
