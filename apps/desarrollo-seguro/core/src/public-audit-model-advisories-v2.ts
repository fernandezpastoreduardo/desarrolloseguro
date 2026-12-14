export const PUBLIC_AUDIT_MODEL_ADVISORIES_VERSION_V2 = "public-audit-model-advisories-v2" as const;

const CATEGORIES = ["tracking_after_rejection", "consent_state_change", "destination_identity",
  "technical_behavior", "other_candidate"] as const;
const SUMMARY_CODES = ["external_request_after_rejection", "storage_after_rejection",
  "consent_signal_inconsistent", "destination_requires_review", "technical_result_requires_review",
  "evidence_needs_context"] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const REFERENCE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u;
const MAX_ADVISORIES = 100;
const MAX_EVIDENCE_REFS = 3_200;
const MAX_SOURCE_REFS = 500;

export type PublicAuditModelAdvisoryV2 = {
  advisoryRef: string;
  category: (typeof CATEGORIES)[number];
  summaryCode: (typeof SUMMARY_CODES)[number];
  evidenceRefs: string[];
  sourceRefs: string[];
};

export type PublicAuditModelAdvisoryContextV2 = {
  evidenceRefs: readonly string[];
  sourceRefs: readonly string[];
};

/** Validates model-generated leads as non-scoring report data with local references only. */
export function parsePublicAuditModelAdvisoriesV2(
  input: unknown,
  context: PublicAuditModelAdvisoryContextV2,
): PublicAuditModelAdvisoryV2[] {
  try {
    if (!Array.isArray(input) || input.length > MAX_ADVISORIES || !isRecord(context) ||
        !Array.isArray(context.evidenceRefs) || !Array.isArray(context.sourceRefs)) invalid();
    const availableEvidence = new Set(context.evidenceRefs);
    const availableSources = new Set(context.sourceRefs);
    const advisoryRefs = new Set<string>();
    return input.map((item) => {
      if (!isRecord(item) || !hasExactKeys(item, ["advisoryRef", "category", "summaryCode", "evidenceRefs", "sourceRefs"]) ||
          typeof item.advisoryRef !== "string" || !UUID.test(item.advisoryRef) || advisoryRefs.has(item.advisoryRef) ||
          !isOneOf(CATEGORIES, item.category) || !isOneOf(SUMMARY_CODES, item.summaryCode)) invalid();
      const evidenceRefs = parseReferences(item.evidenceRefs, MAX_EVIDENCE_REFS, availableEvidence);
      const sourceRefs = parseReferences(item.sourceRefs, MAX_SOURCE_REFS, availableSources);
      if (evidenceRefs.length === 0) invalid();
      advisoryRefs.add(item.advisoryRef);
      return { advisoryRef: item.advisoryRef, category: item.category, summaryCode: item.summaryCode,
        evidenceRefs, sourceRefs };
    });
  } catch {
    throw new Error("public_audit_model_advisories_v2_invalid");
  }
}

function parseReferences(input: unknown, maximum: number, available: ReadonlySet<unknown>): string[] {
  if (!Array.isArray(input) || input.length > maximum) invalid();
  const found = new Set<string>();
  return input.map((reference) => {
    if (typeof reference !== "string" || !REFERENCE.test(reference) || !available.has(reference) || found.has(reference)) invalid();
    found.add(reference);
    return reference;
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  const keys = Object.keys(value);
  return keys.length === expected.length && expected.every((key) => Object.hasOwn(value, key));
}

function isOneOf<const Values extends readonly string[]>(values: Values, value: unknown): value is Values[number] {
  return typeof value === "string" && values.includes(value);
}

function invalid(): never {
  throw new Error("invalid_public_audit_model_advisory");
}
