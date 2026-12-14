import type { PublicPolicyDocumentResponse } from "./public-policy-response-policy.js";

export type PublicPolicyDocumentRequest = {
  method: "GET";
  hostname: string;
  path: string;
  signal: AbortSignal;
  timeoutMs: number;
};

/** A transport adapter for one public policy document request. */
export type PublicPolicyFetchDocument = (
  request: PublicPolicyDocumentRequest,
) => Promise<PublicPolicyDocumentResponse>;
