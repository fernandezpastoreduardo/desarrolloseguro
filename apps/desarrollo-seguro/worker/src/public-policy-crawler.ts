import { createHash } from "node:crypto";
import { normalizeHostname } from "@desarrolloseguro/core";
import type { ProviderStatement } from "@desarrolloseguro/core";
import type { LookupFunction } from "node:net";
import {
  extractPublicPolicyLinks,
  type PublicPolicyLink,
} from "./public-policy-link-extractor.js";
import {
  createEgressAuthorizedLookup,
  createEgressDestinationAuthorizer,
} from "./egress-destination-policy.js";
import type { PublicDnsResolver } from "./pinned-dns-lookup.js";
import type { PublicPolicyDiscoveredDocument } from "./public-policy-document-boundary.js";
import {
  hasExceededPublicPolicyCrawlBudget,
  hasReachedPublicPolicyPageLimit,
  isPublicPolicyCrawlAdmissionExhausted,
  getPublicPolicyFetchTimeoutMs,
  normalizePublicPolicyCrawlBudget,
  PUBLIC_POLICY_CRAWL_LIMITS,
  type PublicPolicyCrawlBudget,
} from "./public-policy-crawl-budget.js";
import {
  classifyPublicPolicyExplicitDocumentReceipt,
  classifyPublicPolicySiteResponse,
  isAccessDeniedPublicPolicyStatus,
  isUnavailablePublicPolicyStatus,
  isValidPublicPolicyDocumentResponse,
  type PublicPolicyDocumentResponse,
} from "./public-policy-response-policy.js";
import { resolvePublicPolicyOutcome } from "./public-policy-outcome-policy.js";
import {
  MAX_CLASSIFIED_IDS,
  mergeClassification,
  mergeLegalContextClaims,
  mergeSiteStatements,
  type DeclaredServiceAccumulator,
  type PublicPolicyLegalContextAccumulator,
} from "./public-policy-evidence-assembler.js";
import type { PublicPolicyClassification } from "./public-policy-classification-contract.js";
export type { PublicPolicyClassification } from "./public-policy-classification-contract.js";
export { PUBLIC_POLICY_CRAWL_LIMITS } from "./public-policy-crawl-budget.js";
export type { PublicPolicyFetchFailureCode, PublicPolicyDocumentResponse } from "./public-policy-response-policy.js";
const MAX_DISCOVERED_DOCUMENT_LINKS = 40;

export type PublicPolicyDocumentRequest = {
  method: "GET";
  hostname: string;
  path: string;
  signal: AbortSignal;
  timeoutMs: number;
};

export type PublicPolicyEvidence = {
  policyVersion: "public-policy-v1";
  status: "pass" | "fail" | "unknown";
  initialPageInspectable: boolean;
  initialStatusCode: number;
  reasonCode:
    | "disclosure_found"
    | "no_policy_links"
    | "disclosure_missing"
    | "access_denied"
    | "policy_page_unavailable"
    | "auditor_error"
    | "budget_exhausted";
  linksFound: number;
  pagesInspected: number;
  accessDeniedPages: number;
  unavailablePages: number;
  providers: string[];
  providersWithPurpose: string[];
  declaredServices: Array<{
    providerId: string;
    purposeIds: string[];
    siteStatements?: ProviderStatement[];
    legalEvidenceContext?: import("@desarrolloseguro/core").ProviderLegalEvidenceContext;
  }>;
  /** Explicit legal/documentation links found in fetched public-policy HTML. */
  discoveredDocuments: PublicPolicyDiscoveredDocument[];
  purposes: string[];
  categories: string[];
  requestsCount: number;
  bytesCount: number;
};

/**
 * The adapter must use the supplied method/host/path verbatim, pinned public
 * DNS on every socket, no cookies or credentials, no Referer, and must stop
 * rather than follow a redirect to a different hostname.
 */
export type PublicPolicyFetchDocument = (
  request: PublicPolicyDocumentRequest,
) => Promise<PublicPolicyDocumentResponse>;

export type ClassifyPublicPolicyHtml = (
  html: string,
) => PublicPolicyClassification;

export type CollectPublicPolicyEvidenceInput = {
  hostname: unknown;
  html?: unknown;
  links?: readonly PublicPolicyLink[];
  initialPageInspectable: boolean;
  initialStatusCode: number;
  signal: AbortSignal;
  fetchDocument: PublicPolicyFetchDocument;
  classifyHtml: ClassifyPublicPolicyHtml;
  budget?: {
    durationMs: number;
    requests: number;
    bytes: number;
  };
  now?: () => number;
  captureAt?: () => Date;
};

/** A lookup pinned to one discovered HTTPS policy host and its public DNS answers. */
export function createPublicPolicyPinnedLookup(
  hostnameInput: unknown,
  resolver?: PublicDnsResolver,
): LookupFunction {
  const hostname = normalizeHostname(hostnameInput);
  return createEgressAuthorizedLookup(
    hostname,
    443,
    createEgressDestinationAuthorizer(hostname, resolver),
  );
}

/**
 * Follows only policy links visible in the initial document. Raw HTML and link
 * targets are passed only to injected in-process functions and are never part
 * of the returned or persisted evidence object.
 */
export async function collectPublicPolicyEvidence(
  input: CollectPublicPolicyEvidenceInput,
): Promise<PublicPolicyEvidence> {
  const now = input.now ?? Date.now;
  const startedAt = now();
  const empty = createEvidence(0);
  if (input.signal.aborted) {
    return withInitialPage(empty, input, "unknown", "auditor_error");
  }
  if (!Number.isSafeInteger(input.initialStatusCode) || input.initialStatusCode < 100 || input.initialStatusCode > 599 ||
      typeof input.initialPageInspectable !== "boolean") {
    return withInitialPage(empty, input, "unknown", "auditor_error");
  }
  if (isAccessDeniedPublicPolicyStatus(input.initialStatusCode)) {
    const denied = withInitialPage(empty, input, "fail", "access_denied");
    denied.accessDeniedPages = 1;
    return denied;
  }
  if (isUnavailablePublicPolicyStatus(input.initialStatusCode) || input.initialStatusCode >= 500) {
    const unavailable = withInitialPage(empty, input, "fail", "policy_page_unavailable");
    unavailable.unavailablePages = 1;
    return unavailable;
  }
  if (input.initialStatusCode < 200 || input.initialStatusCode >= 300 || !input.initialPageInspectable) {
    return withInitialPage(empty, input, "unknown", "auditor_error");
  }

  let hostname: string;
  try {
    hostname = normalizeHostname(input.hostname);
  } catch {
    return withInitialPage(empty, input, "unknown", "auditor_error");
  }

  let links: readonly PublicPolicyLink[];
  if (input.links !== undefined) {
    if (
      !Array.isArray(input.links) ||
      input.links.length > PUBLIC_POLICY_CRAWL_LIMITS.pages ||
      input.links.some((link) => !isSafeDiscoveredLink(link))
    ) {
      return withInitialPage(empty, input, "unknown", "auditor_error");
    }
    links = input.links;
  } else {
    if (
      typeof input.html !== "string" ||
      Buffer.byteLength(input.html, "utf8") > 256 * 1024
    ) return withInitialPage(empty, input, "unknown", "auditor_error");
    links = extractPublicPolicyLinks(hostname, input.html);
  }
  const evidence = createEvidence(links.filter(({ documentRole }) => documentRole !== "provider_document").length);
  const discoveredDocuments: PublicPolicyDiscoveredDocument[] = [];
  const seenDiscoveredDocuments = new Set<string>();
  const targetReceipts = new Map<string, Pick<PublicPolicyDiscoveredDocument, "fetchStatus" | "sha256" | "failureCode" | "documentedFacts">>();
  for (const link of links) {
    addDiscoveredDocument(discoveredDocuments, seenDiscoveredDocuments, {
      ...link,
      href: link.href ?? publicUrl(link),
      anchorText: link.anchorText ?? "",
      documentRole: link.documentRole ?? "audited_site_policy",
    }, `https://${hostname}/`);
  }
  evidence.discoveredDocuments = discoveredDocuments;
  if (links.length === 0) {
    return withInitialPage(evidence, input, "fail", "no_policy_links");
  }

  let budget: PublicPolicyCrawlBudget;
  try {
    budget = normalizePublicPolicyCrawlBudget(input.budget);
  } catch {
    return withInitialPage(evidence, input, "unknown", "auditor_error");
  }

  const controller = new AbortController();
  const signal = AbortSignal.any([input.signal, controller.signal]);
  const categories = new Set<string>();
  const providers = new Set<string>();
  const providersWithPurpose = new Set<string>();
  const declaredServices: DeclaredServiceAccumulator = new Map();
  const legalContext: PublicPolicyLegalContextAccumulator = {};
  const purposes = new Set<string>();
  let denied = 0;
  let unavailable = 0;
  let hadAuditorError = false;
  let hadBudgetExhaustion = false;
  let fetchAttempts = 0;

  for (const link of links) {
    if (!isSafeDiscoveredLink(link)) {
      hadAuditorError = true;
      break;
    }
    if (signal.aborted) {
      hadAuditorError = input.signal.aborted;
      hadBudgetExhaustion ||= !input.signal.aborted;
      break;
    }
    if (isPublicPolicyCrawlAdmissionExhausted({
      fetchAttempts,
      requestsCount: evidence.requestsCount,
      bytesCount: evidence.bytesCount,
      budget,
    })) {
      hadBudgetExhaustion = true;
      break;
    }
    const timeoutMs = getPublicPolicyFetchTimeoutMs({ startedAtMs: startedAt, currentAtMs: now(), budget });
    if (timeoutMs <= 0) {
      hadBudgetExhaustion = true;
      break;
    }

    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    fetchAttempts += 1;
    let response: PublicPolicyDocumentResponse;
    try {
      response = await input.fetchDocument({
        method: "GET",
        hostname: link.hostname,
        path: link.path,
        signal,
        timeoutMs,
      });
    } catch {
      targetReceipts.set(publicUrl(link), { fetchStatus: "failed", sha256: null, failureCode: "auditor_error" });
      if (controller.signal.aborted && !input.signal.aborted) hadBudgetExhaustion = true;
      else hadAuditorError = true;
      clearTimeout(timeout);
      break;
    }
    clearTimeout(timeout);

    if (getPublicPolicyFetchTimeoutMs({ startedAtMs: startedAt, currentAtMs: now(), budget }) <= 0) {
      targetReceipts.set(publicUrl(link), { fetchStatus: "failed", sha256: null, failureCode: "budget_exhausted" });
      hadBudgetExhaustion = true;
      break;
    }

    if (!isValidPublicPolicyDocumentResponse(response)) {
      targetReceipts.set(publicUrl(link), { fetchStatus: "failed", sha256: null, failureCode: "auditor_error" });
      hadAuditorError = true;
      break;
    }
    evidence.requestsCount += response.requestsCount;
    evidence.bytesCount += response.bytesCount;
    evidence.pagesInspected += 1;
    if (hasExceededPublicPolicyCrawlBudget({
      requestsCount: evidence.requestsCount,
      bytesCount: evidence.bytesCount,
      pagesInspected: evidence.pagesInspected,
    }, budget)) {
      targetReceipts.set(publicUrl(link), { fetchStatus: "failed", sha256: null, failureCode: "budget_exhausted" });
      hadBudgetExhaustion = true;
      break;
    }
    const responseDecision = classifyPublicPolicySiteResponse(response, {
      timedOutByCrawler: controller.signal.aborted && !input.signal.aborted,
    });
    if (responseDecision.kind === "failure") {
      targetReceipts.set(publicUrl(link), { fetchStatus: "failed", sha256: null, failureCode: responseDecision.failureCode });
      if (responseDecision.budgetExhausted) hadBudgetExhaustion = true;
      else hadAuditorError = true;
      if (responseDecision.stopCrawl) break;
      continue;
    }
    if (responseDecision.kind === "access_denied") {
      targetReceipts.set(publicUrl(link), { fetchStatus: "unavailable", sha256: null });
      denied += 1;
      continue;
    }
    if (responseDecision.kind === "unavailable") {
      targetReceipts.set(publicUrl(link), { fetchStatus: "unavailable", sha256: null });
      unavailable += 1;
      evidence.unavailablePages = unavailable;
      continue;
    }

    targetReceipts.set(publicUrl(link), {
      fetchStatus: "fetched",
      sha256: createHash("sha256").update(response.html, "utf8").digest("hex"),
    });
    if (link.documentRole !== "provider_document") {
      for (const discovered of extractPublicPolicyLinks(link.hostname, response.html, link.path)) {
        addDiscoveredDocument(
          discoveredDocuments,
          seenDiscoveredDocuments,
          discovered,
          publicUrl(link),
        );
      }

      try {
        const classification = input.classifyHtml(response.html);
        if (classification.accessDenied === true) denied += 1;
        mergeClassification(classification, providers, providersWithPurpose, purposes, categories, declaredServices);
        const capturedAt = input.captureAt?.() ?? new Date();
        mergeSiteStatements(classification, link, capturedAt, declaredServices);
        mergeLegalContextClaims(classification, link, capturedAt, legalContext);
      } catch {
        hadAuditorError = true;
      }
    }
  }

  for (const document of discoveredDocuments) {
    if (targetReceipts.has(document.href)) continue;
    if (signal.aborted || isPublicPolicyCrawlAdmissionExhausted({
      fetchAttempts,
      requestsCount: evidence.requestsCount,
      bytesCount: evidence.bytesCount,
      budget,
    })) break;
    const timeoutMs = getPublicPolicyFetchTimeoutMs({ startedAtMs: startedAt, currentAtMs: now(), budget });
    if (timeoutMs <= 0) break;
    const url = new URL(document.href);
    fetchAttempts += 1;
    const outcome = await fetchExplicitDocumentReceipt({
      fetchDocument: input.fetchDocument,
      hostname: url.hostname,
      path: url.pathname,
      documentRole: document.documentRole,
      signal,
      timeoutMs,
    });
    evidence.requestsCount += outcome.requestsCount;
    evidence.bytesCount += outcome.bytesCount;
    targetReceipts.set(document.href, outcome.receipt);
    if (hasExceededPublicPolicyCrawlBudget({
      requestsCount: evidence.requestsCount,
      bytesCount: evidence.bytesCount,
    }, budget)) break;
  }

  evidence.accessDeniedPages = denied;
  evidence.discoveredDocuments = discoveredDocuments.map((document) => {
    const receipt = targetReceipts.get(document.href);
    return receipt ? { ...document, ...receipt } : document;
  });
  evidence.unavailablePages = unavailable;
  evidence.providers = [...providers].sort(compareIdentifiers);
  evidence.providersWithPurpose = [...providersWithPurpose].sort(compareIdentifiers);
  evidence.declaredServices = [...declaredServices].map(([providerId, service]) => ({
    providerId,
    purposeIds: [...service.purposes].sort(compareIdentifiers),
    ...(service.siteStatements.length > 0 ? { siteStatements: service.siteStatements } : {}),
      ...(legalContext.dataOrigin || legalContext.controllerEvidence || legalContext.jurisdictionEvidence ? {
      legalEvidenceContext: {
        ...(legalContext.dataOrigin ? { dataOrigin: legalContext.dataOrigin } : {}),
        ...(legalContext.controllerEvidence ? { auditedEntityIsController: { evidence: legalContext.controllerEvidence } } : {}),
        ...(legalContext.jurisdictionEvidence ? { aepdJurisdictionIsEstablished: { evidence: legalContext.jurisdictionEvidence } } : {}),
      },
    } : {}),
  })).sort((left, right) => compareIdentifiers(left.providerId, right.providerId)).slice(0, MAX_CLASSIFIED_IDS);
  evidence.purposes = [...purposes].sort(compareIdentifiers);
  evidence.categories = [...categories].sort(compareIdentifiers);
  if (hasReachedPublicPolicyPageLimit(links.length, evidence.pagesInspected)) {
    hadBudgetExhaustion = true;
  }

  const outcome = resolvePublicPolicyOutcome({
    accessDeniedPages: denied,
    unavailablePages: unavailable,
    budgetExhausted: hadBudgetExhaustion,
    auditorError: hadAuditorError,
    callerAborted: signal.aborted,
    providersCount: providers.size,
    providersWithPurposeCount: providersWithPurpose.size,
    purposesCount: purposes.size,
  });
  return withInitialPage(evidence, input, outcome.status, outcome.reasonCode);
}

function isSafeDiscoveredLink(link: unknown): link is PublicPolicyLink {
  try {
    if (typeof link !== "object" || link === null || Array.isArray(link) ||
        Object.getPrototypeOf(link) !== Object.prototype ||
        Reflect.ownKeys(link).some((key) => !["hostname", "path", "kind", "href", "anchorText", "documentRole"].includes(String(key))) ||
        Reflect.ownKeys(link).length < 3 || Reflect.ownKeys(link).length > 6 ||
        !Object.hasOwn(link, "hostname") || !Object.hasOwn(link, "path") ||
        !Object.hasOwn(link, "kind")) return false;
    const candidate = link as Record<string, unknown>;
    const hostname = normalizeHostname(candidate.hostname);
    return hostname === candidate.hostname &&
      typeof candidate.path === "string" &&
      candidate.path.startsWith("/") &&
      candidate.path.length <= 512 &&
      !containsUnsafePathCharacter(candidate.path) &&
      typeof candidate.kind === "string" &&
      ["privacy", "cookies", "terms", "legal"].includes(candidate.kind) &&
      (candidate.documentRole === undefined || candidate.documentRole === "audited_site_policy" || candidate.documentRole === "provider_document") &&
      (candidate.href === undefined || candidate.href === `https://${hostname}${candidate.path}`) &&
      (candidate.anchorText === undefined || typeof candidate.anchorText === "string" && candidate.anchorText.length <= 200);
  } catch {
    return false;
  }
}

function compareIdentifiers(left: string, right: string): number {
  return left.localeCompare(right, "en");
}

function containsUnsafePathCharacter(path: string): boolean {
  return Array.from(path).some((character) => {
    const codePoint = character.codePointAt(0) ?? 0;
    return character === "?" || character === "#" || character === "\\" ||
      codePoint <= 0x1f || codePoint === 0x7f;
  });
}

function createEvidence(linksFound: number): PublicPolicyEvidence {
  return {
    policyVersion: "public-policy-v1",
    status: "unknown",
    initialPageInspectable: false,
    initialStatusCode: 0,
    reasonCode: "auditor_error",
    linksFound,
    pagesInspected: 0,
    accessDeniedPages: 0,
    unavailablePages: 0,
    providers: [],
    providersWithPurpose: [],
    purposes: [],
    categories: [],
    declaredServices: [],
    discoveredDocuments: [],
    requestsCount: 0,
    bytesCount: 0,
  };
}

function publicUrl(link: Pick<PublicPolicyLink, "hostname" | "path">): string {
  return `https://${link.hostname}${link.path}`;
}

function addDiscoveredDocument(
  documents: PublicPolicyDiscoveredDocument[],
  seen: Set<string>,
  link: PublicPolicyLink,
  sourcePageUrl: string,
): void {
  const href = link.href ?? publicUrl(link);
  const key = `${sourcePageUrl}\n${href}`;
  if (seen.has(key) || documents.length >= MAX_DISCOVERED_DOCUMENT_LINKS) return;
  seen.add(key);
  documents.push({
    href,
    anchorText: (link.anchorText ?? "").replace(/\s+/gu, " ").trim().slice(0, 200),
    kind: link.kind,
    documentRole: link.documentRole ?? "audited_site_policy",
    sourcePageUrl,
    fetchStatus: "not_fetched",
    sha256: null,
  });
}

async function fetchExplicitDocumentReceipt(input: {
  fetchDocument: PublicPolicyFetchDocument;
  hostname: string;
  path: string;
  documentRole: PublicPolicyLink["documentRole"];
  signal: AbortSignal;
  timeoutMs: number;
}): Promise<ReturnType<typeof classifyPublicPolicyExplicitDocumentReceipt>> {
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

function withReason(
  evidence: PublicPolicyEvidence,
  status: PublicPolicyEvidence["status"],
  reasonCode: PublicPolicyEvidence["reasonCode"],
): PublicPolicyEvidence {
  return { ...evidence, status, reasonCode };
}

function withInitialPage(
  evidence: PublicPolicyEvidence,
  input: CollectPublicPolicyEvidenceInput,
  status: PublicPolicyEvidence["status"],
  reasonCode: PublicPolicyEvidence["reasonCode"],
): PublicPolicyEvidence {
  return {
    ...withReason(evidence, status, reasonCode),
    initialPageInspectable: input.initialPageInspectable === true,
    initialStatusCode: Number.isSafeInteger(input.initialStatusCode) ? input.initialStatusCode : 0,
  };
}
