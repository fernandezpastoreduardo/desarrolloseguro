import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";
import type { PublicAuditSourceV1 } from "./public-audit-source-registry-v1.js";

const MAX_LEGAL_CONSEQUENCES = 2_000;
const MAX_PROVISIONS = 64;
const MAX_MONEY = 1_000_000_000_000;
const LEGAL_CODE = /^[a-z][a-z0-9]*(?:[-_][a-z0-9]+){0,15}$/u;
const ARTICLE = /^\d{1,4}(?:\.\d{1,4}){0,4}(?:\.[a-z])?(?:\([a-z0-9]{1,4}\))*$/iu;

export type PublicAuditPublishedSanctionV1 = {
  currency: string;
  minimumAmount: number | null;
  maximumAmount: number | null;
  percentageOfTurnover: number | null;
  conditionCodes: Array<"greater_of_fixed_or_turnover" | "turnover_based" | "subject_to_national_law" | "case_specific_factors" | "not_specified_in_source">;
};

export type PublicAuditPublishedLegalConsequenceV1 = {
  findingId: string;
  conductCode: string;
  provisions: Array<{
    lawCode: string;
    version: string;
    article: string;
    classification: "infringement" | "administrative_offence" | "civil_liability" | "other";
    competentAuthority: { code: string; sourceRefs: string[] };
    actionRouteCode: "ex_officio_or_complaint" | "complaint" | "administrative_procedure" | "unknown";
    sanction: PublicAuditPublishedSanctionV1;
    sourceRefs: string[];
    reviewedAt: string;
  }>;
};

export function parsePublicAuditPublishedLegalConsequencesV1(
  input: unknown,
  findings: readonly PublicAuditFindingV1[],
  sources: readonly PublicAuditSourceV1[],
): PublicAuditPublishedLegalConsequenceV1[] {
  try {
    if (!Array.isArray(input) || input.length > MAX_LEGAL_CONSEQUENCES) invalid();
    const sourcesByRef = new Map(sources.map((source) => [source.sourceRef, source]));
    const accreditedLegalFindings = findings.filter((finding) => finding.classification === "legal" && finding.status === "accredited");
    const results = input.map((item) => parseConsequence(item, accreditedLegalFindings, sourcesByRef));
    if (new Set(results.map(({ findingId }) => findingId)).size !== results.length ||
        accreditedLegalFindings.some((finding) => !results.some((result) => result.findingId === finding.findingId))) invalid();
    return results;
  } catch {
    throw new Error("public_audit_published_legal_consequences_invalid");
  }
}

function parseConsequence(
  input: unknown,
  legalFindings: readonly PublicAuditFindingV1[],
  sourcesByRef: ReadonlyMap<string, PublicAuditSourceV1>,
): PublicAuditPublishedLegalConsequenceV1 {
  if (!isRecord(input)) invalid();
  exact(input, ["findingId", "conductCode", "provisions"]);
  if (typeof input.findingId !== "string" || !legalFindings.some((finding) => finding.findingId === input.findingId) ||
      typeof input.conductCode !== "string" || !LEGAL_CODE.test(input.conductCode) ||
      !Array.isArray(input.provisions) || input.provisions.length === 0 || input.provisions.length > MAX_PROVISIONS) invalid();
  const provisions = input.provisions.map((provision) => parseProvision(provision, sourcesByRef));
  if (new Set(provisions.map(({ lawCode, article, version }) => `${lawCode}:${version}:${article}`)).size !== provisions.length) invalid();
  return { findingId: input.findingId, conductCode: input.conductCode, provisions };
}

function parseProvision(input: unknown, sourcesByRef: ReadonlyMap<string, PublicAuditSourceV1>): PublicAuditPublishedLegalConsequenceV1["provisions"][number] {
  if (!isRecord(input)) invalid();
  exact(input, ["lawCode", "version", "article", "classification", "competentAuthority", "actionRouteCode", "sanction", "sourceRefs", "reviewedAt"]);
  if (typeof input.lawCode !== "string" || !LEGAL_CODE.test(input.lawCode) ||
      typeof input.version !== "string" || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*-v[1-9][0-9]*$/u.test(input.version) ||
      typeof input.article !== "string" || !ARTICLE.test(input.article) ||
      !isOneOf(["infringement", "administrative_offence", "civil_liability", "other"] as const, input.classification) ||
      !isOneOf(["ex_officio_or_complaint", "complaint", "administrative_procedure", "unknown"] as const, input.actionRouteCode) ||
      !isCanonicalUtc(input.reviewedAt)) invalid();
  const sourceRefs = parseSourceRefs(input.sourceRefs, sourcesByRef);
  if (!sourceRefs.some((ref) => {
    const source = sourcesByRef.get(ref);
    return ref === input.lawCode && source?.kind === "legal_primary" && source.version === input.version;
  })) invalid();
  if (!isRecord(input.competentAuthority)) invalid();
  exact(input.competentAuthority, ["code", "sourceRefs"]);
  if (typeof input.competentAuthority.code !== "string" || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u.test(input.competentAuthority.code)) invalid();
  const authorityRefs = parseSourceRefs(input.competentAuthority.sourceRefs, sourcesByRef);
  if (authorityRefs.length === 0 || !authorityRefs.some((ref) => sourceRefs.includes(ref))) invalid();
  return {
    lawCode: input.lawCode,
    version: input.version,
    article: input.article,
    classification: input.classification,
    competentAuthority: { code: input.competentAuthority.code, sourceRefs: authorityRefs },
    actionRouteCode: input.actionRouteCode,
    sanction: parseSanction(input.sanction),
    sourceRefs,
    reviewedAt: input.reviewedAt,
  };
}

function parseSanction(input: unknown): PublicAuditPublishedSanctionV1 {
  if (!isRecord(input)) invalid();
  exact(input, ["currency", "minimumAmount", "maximumAmount", "percentageOfTurnover", "conditionCodes"]);
  if (typeof input.currency !== "string" || !/^[A-Z]{3}$/u.test(input.currency) || !isNullableMoney(input.minimumAmount) || !isNullableMoney(input.maximumAmount) ||
      !isNullablePercent(input.percentageOfTurnover) ||
      input.minimumAmount !== null && input.maximumAmount !== null && input.minimumAmount > input.maximumAmount ||
      input.minimumAmount === null && input.maximumAmount === null && input.percentageOfTurnover === null ||
      !Array.isArray(input.conditionCodes) || input.conditionCodes.length === 0 || input.conditionCodes.length > 5 ||
      input.conditionCodes.some((code) => !isOneOf([
        "greater_of_fixed_or_turnover", "turnover_based", "subject_to_national_law", "case_specific_factors", "not_specified_in_source",
      ] as const, code)) || new Set(input.conditionCodes).size !== input.conditionCodes.length) invalid();
  return {
    currency: input.currency,
    minimumAmount: input.minimumAmount,
    maximumAmount: input.maximumAmount,
    percentageOfTurnover: input.percentageOfTurnover,
    conditionCodes: input.conditionCodes as PublicAuditPublishedSanctionV1["conditionCodes"],
  };
}

function parseSourceRefs(input: unknown, sourcesByRef: ReadonlyMap<string, PublicAuditSourceV1>): string[] {
  if (!Array.isArray(input) || input.length > 64 || input.some((ref) => typeof ref !== "string" || !sourcesByRef.has(ref)) ||
      new Set(input).size !== input.length) invalid();
  return input as string[];
}

function isNullableMoney(input: unknown): input is number | null {
  return input === null || typeof input === "number" && Number.isFinite(input) && input >= 0 && input <= MAX_MONEY;
}

function isNullablePercent(input: unknown): input is number | null {
  return input === null || typeof input === "number" && Number.isFinite(input) && input > 0 && input <= 100;
}

function isCanonicalUtc(input: unknown): input is string {
  if (typeof input !== "string") return false;
  const timestamp = Date.parse(input);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === input;
}

function isOneOf<const T extends readonly string[]>(values: T, input: unknown): input is T[number] {
  return typeof input === "string" && values.includes(input);
}

function exact(value: Record<string, unknown>, required: string[]): void {
  if (Object.keys(value).length !== required.length || !required.every((key) => Object.hasOwn(value, key))) invalid();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalid(): never {
  throw new Error("invalid_public_audit_published_legal_consequence");
}
