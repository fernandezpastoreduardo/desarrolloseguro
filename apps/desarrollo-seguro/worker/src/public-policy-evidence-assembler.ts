import { createHash } from "node:crypto";
import type { ProviderEvidenceSource, ProviderStatement } from "@desarrolloseguro/core";
import type { PublicPolicyLink } from "./public-policy-link-extractor.js";
import type { PublicPolicyClassification } from "./public-policy-classification-contract.js";

export type DeclaredServiceAccumulator = Map<string, {
  purposes: Set<string>;
  siteStatements: ProviderStatement[];
}>;

export type PublicPolicyLegalContextAccumulator = {
  dataOrigin?: import("@desarrolloseguro/core").ProviderLegalEvidenceContext["dataOrigin"];
  dataOriginConflict?: boolean;
  controllerEvidence?: ProviderEvidenceSource[];
  jurisdictionEvidence?: ProviderEvidenceSource[];
};

export const MAX_CLASSIFIED_IDS = 30;
const MAX_SITE_STATEMENTS = 30;
const MAX_SITE_EXCERPT_LENGTH = 500;
const SITE_SOURCE_VERSION = "public-policy-source-v1";
const MAX_SITE_STATEMENT_BYTES = 20 * 1024;
const IDENTIFIER = /^[a-z0-9][a-z0-9_-]{0,31}$/u;
const FACT_IDENTIFIER = /^[a-z][a-z0-9_]{0,47}$/u;

export function mergeClassification(
  input: PublicPolicyClassification,
  providers: Set<string>,
  providersWithPurpose: Set<string>,
  purposes: Set<string>,
  categories: Set<string>,
  declaredServices: DeclaredServiceAccumulator,
): void {
  if (input.accessDenied !== undefined && typeof input.accessDenied !== "boolean") {
    throw new Error("public_policy_classification_invalid");
  }
  const documentProviders = normalizeIdentifiers(input.providerIds);
  const documentProvidersWithPurpose = normalizeIdentifiers(input.providersWithPurpose);
  if (documentProvidersWithPurpose.some((provider) => !documentProviders.includes(provider))) {
    throw new Error("public_policy_classification_invalid");
  }
  for (const provider of documentProviders) providers.add(provider);
  for (const provider of documentProvidersWithPurpose) providersWithPurpose.add(provider);
  for (const purpose of normalizeIdentifiers(input.purposeIds)) purposes.add(purpose);
  for (const category of normalizeIdentifiers(input.categories)) categories.add(category);
  for (const item of input.declaredServices ?? []) {
    if (typeof item.providerId !== "string" || !IDENTIFIER.test(item.providerId)) {
      throw new Error("public_policy_classification_invalid");
    }
    const providerService = declaredServices.get(item.providerId) ?? { purposes: new Set<string>(), siteStatements: [] };
    for (const purpose of normalizeIdentifiers(item.purposeIds)) providerService.purposes.add(purpose);
    declaredServices.set(item.providerId, providerService);
  }
  if (
    providers.size > MAX_CLASSIFIED_IDS ||
    providersWithPurpose.size > MAX_CLASSIFIED_IDS ||
    purposes.size > MAX_CLASSIFIED_IDS ||
    categories.size > MAX_CLASSIFIED_IDS ||
    declaredServices.size > MAX_CLASSIFIED_IDS ||
    [...declaredServices.values()].some(({ purposes: servicePurposes }) => servicePurposes.size > MAX_CLASSIFIED_IDS)
  ) throw new Error("public_policy_classification_invalid");
}

export function mergeSiteStatements(
  classification: PublicPolicyClassification,
  link: PublicPolicyLink,
  capturedAt: Date,
  declaredServices: DeclaredServiceAccumulator,
): void {
  const statements = classification.siteStatements ?? [];
  if (!Array.isArray(statements) || statements.length > MAX_SITE_STATEMENTS ||
      !Number.isFinite(capturedAt.getTime())) throw new Error("public_policy_classification_invalid");
  const documentTitle = sanitizeDocumentTitle(classification.documentTitle, link.kind);
  const source = {
    sourceId: createPolicySourceId(link),
    version: SITE_SOURCE_VERSION,
    title: documentTitle,
    url: `https://${link.hostname}${link.path}`,
    capturedAt: capturedAt.toISOString(),
    documentKind: link.kind,
    sourceKind: "audited_site" as const,
  };
  for (const candidate of statements) {
    if (typeof candidate !== "object" || candidate === null ||
        !IDENTIFIER.test(candidate.providerId) || !FACT_IDENTIFIER.test(candidate.factId) ||
        typeof candidate.value !== "boolean" || candidate.basis !== "explicit_claim" ||
        typeof candidate.excerpt !== "string" || candidate.excerpt.length === 0 ||
        candidate.excerpt.length > MAX_SITE_EXCERPT_LENGTH || containsSensitiveExcerpt(candidate.excerpt)) {
      throw new Error("public_policy_classification_invalid");
    }
    const providerService = declaredServices.get(candidate.providerId) ?? { purposes: new Set<string>(), siteStatements: [] };
    const statementCount = [...declaredServices.values()].reduce((total, service) => total + service.siteStatements.length, 0);
    if (statementCount >= MAX_SITE_STATEMENTS || providerService.siteStatements.length >= MAX_SITE_STATEMENTS) continue;
    const statement: ProviderStatement = {
      factId: candidate.factId,
      value: candidate.value,
      basis: candidate.basis,
      source: { ...source, excerpt: candidate.excerpt },
    };
    providerService.siteStatements.push(statement);
    declaredServices.set(candidate.providerId, providerService);
    const serializedEvidence = [...declaredServices.entries()].map(([providerId, service]) => ({
      providerId,
      purposeIds: [...service.purposes],
      ...(service.siteStatements.length ? { siteStatements: service.siteStatements } : {}),
    }));
    if (Buffer.byteLength(JSON.stringify(serializedEvidence), "utf8") > MAX_SITE_STATEMENT_BYTES) {
      providerService.siteStatements.pop();
      if (providerService.siteStatements.length === 0 && providerService.purposes.size === 0) {
        declaredServices.delete(candidate.providerId);
      }
    }
  }
}

export function mergeLegalContextClaims(
  classification: PublicPolicyClassification,
  link: PublicPolicyLink,
  capturedAt: Date,
  context: PublicPolicyLegalContextAccumulator,
): void {
  const claims = classification.legalContextClaims ?? [];
  if (!Array.isArray(claims) || claims.length > MAX_SITE_STATEMENTS || !Number.isFinite(capturedAt.getTime())) {
    throw new Error("public_policy_classification_invalid");
  }
  const title = sanitizeDocumentTitle(classification.documentTitle, link.kind);
  const baseSource = {
    sourceId: createPolicySourceId(link),
    version: SITE_SOURCE_VERSION,
    title,
    url: `https://${link.hostname}${link.path}`,
    capturedAt: capturedAt.toISOString(),
    documentKind: link.kind,
    sourceKind: "audited_site" as const,
  };
  for (const claim of claims) {
    if (typeof claim !== "object" || claim === null || Array.isArray(claim) ||
        Object.getPrototypeOf(claim) !== Object.prototype || typeof claim.excerpt !== "string" ||
        claim.excerpt.length === 0 || claim.excerpt.length > MAX_SITE_EXCERPT_LENGTH || containsSensitiveExcerpt(claim.excerpt)) {
      throw new Error("public_policy_classification_invalid");
    }
    const keys = Reflect.ownKeys(claim).map(String);
    const expectedKeys = claim.kind === "data_origin" ? ["kind", "value", "excerpt"] : ["kind", "excerpt"];
    if (keys.length !== expectedKeys.length || expectedKeys.some((key) => !Object.hasOwn(claim, key)) ||
        keys.some((key) => !expectedKeys.includes(key))) throw new Error("public_policy_classification_invalid");
    const evidence = { ...baseSource, excerpt: claim.excerpt };
    if (claim.kind === "data_origin" &&
        (claim.value === "obtained_from_subject" || claim.value === "not_obtained_from_subject")) {
      if (context.dataOriginConflict) continue;
      if (context.dataOrigin && context.dataOrigin.value !== claim.value) {
        delete context.dataOrigin;
        context.dataOriginConflict = true;
        continue;
      }
      const sources = [...(context.dataOrigin?.evidence ?? [])];
      if (sources.length < 5) sources.push(evidence);
      context.dataOrigin = { value: claim.value, evidence: sources };
    } else if (claim.kind === "audited_entity_is_controller") {
      const sources = context.controllerEvidence ?? (context.controllerEvidence = []);
      if (sources.length < 5) sources.push(evidence);
    } else if (claim.kind === "aepd_jurisdiction_is_established") {
      const sources = context.jurisdictionEvidence ?? (context.jurisdictionEvidence = []);
      if (sources.length < 5) sources.push(evidence);
    } else {
      throw new Error("public_policy_classification_invalid");
    }
  }
}

function createPolicySourceId(link: PublicPolicyLink): string {
  const url = `https://${link.hostname}${link.path}`;
  const digest = createHash("sha256").update(url).digest("hex").slice(0, 32);
  return `policy-${digest}`;
}

function sanitizeDocumentTitle(value: unknown, kind: PublicPolicyLink["kind"]): string {
  const fallback: Record<PublicPolicyLink["kind"], string> = {
    privacy: "Información de privacidad",
    cookies: "Información sobre cookies",
    terms: "Términos y condiciones",
    legal: "Aviso legal",
  };
  if (typeof value !== "string") return fallback[kind];
  const title = value.replace(/\s+/gu, " ").trim().slice(0, 200);
  return title && !containsSensitiveExcerpt(title) ? title : fallback[kind];
}

function containsSensitiveExcerpt(value: string): boolean {
  return /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b|\b(?:sk|key|token)[-_][A-Z0-9_-]{12,}\b/iu.test(value);
}

function normalizeIdentifiers(input: unknown): string[] {
  if (!Array.isArray(input) || input.length > MAX_CLASSIFIED_IDS) {
    throw new Error("public_policy_classification_invalid");
  }
  const values = new Set<string>();
  for (const value of input) {
    if (typeof value !== "string" || !IDENTIFIER.test(value)) {
      throw new Error("public_policy_classification_invalid");
    }
    values.add(value);
  }
  return [...values];
}
