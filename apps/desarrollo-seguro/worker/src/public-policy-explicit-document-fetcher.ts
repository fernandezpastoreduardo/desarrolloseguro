import {
  classifyPublicPolicyExplicitDocumentReceipt,
  type PublicPolicyExplicitDocumentReceipt,
  type PublicPolicyDocumentResponse,
} from "./public-policy-response-policy.js";
import type { PublicPolicyFetchDocument } from "./public-policy-document-fetch-contract.js";
import type { PublicPolicyLink } from "./public-policy-link-extractor.js";

export async function fetchExplicitPublicPolicyDocument(input: {
  fetchDocument: PublicPolicyFetchDocument;
  hostname: string;
  path: string;
  documentRole: PublicPolicyLink["documentRole"];
  signal: AbortSignal;
  timeoutMs: number;
}): Promise<PublicPolicyExplicitDocumentReceipt> {
  const requestController = new AbortController();
  const requestSignal = AbortSignal.any([input.signal, requestController.signal]);
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    requestController.abort();
  }, input.timeoutMs);
  let response: PublicPolicyDocumentResponse;
  try {
    response = await input.fetchDocument({
      method: "GET",
      hostname: input.hostname,
      path: input.path,
      signal: requestSignal,
      timeoutMs: input.timeoutMs,
    });
  } catch {
    clearTimeout(timer);
    return {
      receipt: { fetchStatus: "failed", sha256: null, failureCode: timedOut ? "budget_exhausted" : "auditor_error" },
      requestsCount: 0,
      bytesCount: 0,
    };
  }
  clearTimeout(timer);
  return classifyPublicPolicyExplicitDocumentReceipt(response, input.documentRole);
}
