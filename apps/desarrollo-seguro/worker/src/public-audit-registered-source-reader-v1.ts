import { createHash } from "node:crypto";
import { parse } from "parse5";
import type { PublicAuditSourceReferenceV1, PublicAuditSourceV1 } from "@desarrolloseguro/core";
import { PUBLIC_AUDIT_SOURCES_V2, resolvePublicAuditSourcesV1 } from "@desarrolloseguro/core";
import { createPublicPolicyHttpsFetcher } from "./public-policy-https-fetcher.js";
import type { PublicPolicyFetchDocument } from "./public-policy-document-fetch-contract.js";
import { isValidPublicPolicyDocumentResponse } from "./public-policy-response-policy.js";
import type { PublicPolicyDocumentResponse, PublicPolicyFetchFailureCode } from "./public-policy-response-policy.js";
import { PUBLIC_POLICY_CRAWL_LIMITS } from "./public-policy-crawl-budget.js";
import { MAX_POLICY_TEXT_BYTES } from "./public-policy-classifier.js";

const REQUEST_TIMEOUT_MS = 10_000;
const EXCLUDED_ELEMENTS = new Set([
  "canvas", "form", "head", "iframe", "nav", "noscript", "script", "style", "svg", "template", "title",
]);

export type PublicAuditRegisteredSourceReadRequestV1 = PublicAuditSourceReferenceV1 & {
  runSources: readonly PublicAuditSourceReferenceV1[];
  signal: AbortSignal;
};

export type PublicAuditRegisteredSourceReadResultV1 =
  | {
    status: "retrieved";
    sourceRef: string;
    version: string;
    title: string;
    issuer: string;
    jurisdiction: string;
    language: string;
    contentType: "text/html";
    sha256: string;
    untrustedText: string;
  }
  | { status: "unavailable"; reason: "source_not_registered_for_run" | "request_cancelled" | "http_unavailable" | PublicPolicyFetchFailureCode };

export type PublicAuditRegisteredSourceReaderDependenciesV1 = {
  fetchDocument?: PublicPolicyFetchDocument;
};

/** Reads only a catalogued source bound to a run; extracted text remains untrusted and ephemeral. */
export function createPublicAuditRegisteredSourceReaderV1(
  dependencies: PublicAuditRegisteredSourceReaderDependenciesV1 = {},
): (request: PublicAuditRegisteredSourceReadRequestV1) => Promise<PublicAuditRegisteredSourceReadResultV1> {
  const fetchDocument = dependencies.fetchDocument ?? createPublicPolicyHttpsFetcher();
  return async (request) => readRegisteredSource(request, fetchDocument);
}

async function readRegisteredSource(
  request: PublicAuditRegisteredSourceReadRequestV1,
  fetchDocument: PublicPolicyFetchDocument,
): Promise<PublicAuditRegisteredSourceReadResultV1> {
  const source = resolveRunSource(request);
  if (!source) return { status: "unavailable", reason: "source_not_registered_for_run" };
  if (request.signal.aborted) return { status: "unavailable", reason: "request_cancelled" };

  let response: PublicPolicyDocumentResponse;
  try {
    const url = new URL(source.url);
    response = await fetchDocument({
      method: "GET",
      hostname: url.hostname,
      path: `${url.pathname}${url.search}`,
      signal: request.signal,
      timeoutMs: REQUEST_TIMEOUT_MS,
    });
  } catch {
    return { status: "unavailable", reason: "auditor_error" };
  }
  if (request.signal.aborted) return { status: "unavailable", reason: "request_cancelled" };
  return projectResponse(source, response);
}

function resolveRunSource(request: PublicAuditRegisteredSourceReadRequestV1): PublicAuditSourceV1 | undefined {
  try {
    if (!isRecord(request) || !isString(request.sourceRef) || !isString(request.version) ||
        !Array.isArray(request.runSources) || typeof request.signal?.aborted !== "boolean") return undefined;
    const references = resolvePublicAuditSourcesV1(request.runSources, PUBLIC_AUDIT_SOURCES_V2);
    if (!references.some((source) => source.sourceRef === request.sourceRef && source.version === request.version)) return undefined;
    return references.find((source) => source.sourceRef === request.sourceRef && source.version === request.version);
  } catch {
    return undefined;
  }
}

function projectResponse(
  source: PublicAuditSourceV1,
  response: PublicPolicyDocumentResponse,
): PublicAuditRegisteredSourceReadResultV1 {
  if (!isValidPublicPolicyDocumentResponse(response)) return { status: "unavailable", reason: "auditor_error" };
  if (response.failureCode) return { status: "unavailable", reason: response.failureCode };
  if (response.statusCode === undefined) return { status: "unavailable", reason: "auditor_error" };
  if (response.statusCode < 200 || response.statusCode >= 300) {
    return { status: "unavailable", reason: "http_unavailable" };
  }
  if (response.contentType.split(";", 1)[0]?.trim().toLowerCase() !== "text/html") {
    return { status: "unavailable", reason: "unsupported_content_type" };
  }
  if (response.bytesCount > PUBLIC_POLICY_CRAWL_LIMITS.documentBytes ||
      Buffer.byteLength(response.html, "utf8") > PUBLIC_POLICY_CRAWL_LIMITS.documentBytes) {
    return { status: "unavailable", reason: "response_too_large" };
  }
  try {
    const untrustedText = extractVisibleText(response.html);
    if (Buffer.byteLength(untrustedText, "utf8") > MAX_POLICY_TEXT_BYTES) {
      return { status: "unavailable", reason: "response_too_large" };
    }
    return {
      status: "retrieved",
      sourceRef: source.sourceRef,
      version: source.version,
      title: source.title,
      issuer: source.issuer,
      jurisdiction: source.jurisdiction,
      language: source.language,
      contentType: "text/html",
      sha256: createHash("sha256").update(response.html, "utf8").digest("hex"),
      untrustedText,
    };
  } catch {
    return { status: "unavailable", reason: "auditor_error" };
  }
}

function extractVisibleText(html: string): string {
  const root = parse(html);
  const fragments: string[] = [];
  const visit = (node: {
    nodeName?: string;
    value?: string;
    childNodes?: unknown[];
    attrs?: { name: string; value: string }[];
  }): void => {
    const nodeName = node.nodeName?.toLowerCase();
    const attributes = new Map(node.attrs?.map(({ name, value }) => [name.toLowerCase(), value.toLowerCase()]));
    const style = attributes.get("style") ?? "";
    const isHidden = attributes.has("hidden") || attributes.get("aria-hidden") === "true" ||
      /(?:^|;)\s*display\s*:\s*none(?:\s*!important)?\s*(?:;|$)/u.test(style) ||
      /(?:^|;)\s*visibility\s*:\s*hidden(?:\s*!important)?\s*(?:;|$)/u.test(style);
    const isExcluded = isHidden || (nodeName !== undefined && EXCLUDED_ELEMENTS.has(nodeName));
    if (isExcluded) return;
    if (nodeName === "#text" && node.value) fragments.push(node.value);
    for (const child of node.childNodes ?? []) {
      if (typeof child === "object" && child !== null) visit(child);
    }
  };
  visit(root);
  return fragments.join(" ").replace(/\s+/gu, " ").trim();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}
