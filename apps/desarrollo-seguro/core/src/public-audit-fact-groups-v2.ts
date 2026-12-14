export const PUBLIC_AUDIT_FACT_GROUPING_VERSION_V1 = "public-audit-fact-grouping-v1" as const;

const MAX_GROUPS = 2_000;
const MAX_FINDINGS_PER_GROUP = 2_000;
const MAX_EVIDENCE_PER_GROUP = 2_000;
const MAX_ORGANIZATIONS_PER_GROUP = 100_000;
const MAX_CONTEXT_FINDINGS = 2_000;
const MAX_CONTEXT_EVIDENCE = 10_000;
const MAX_RULES = 256;
const REFERENCE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

export type PublicAuditFactGroupV2 = {
  factGroupRef: string;
  causalRuleRef: string;
  findingIds: string[];
  evidenceRefs: string[];
  scaleBasis?: "tracking_or_data_distribution";
  verifiedOrganizations?: Array<{
    organizationRef: string;
    evidenceRefs: string[];
  }>;
};

export type PublicAuditFactGroupsV2Context = {
  findings: readonly {
    findingId: string;
    status: "candidate" | "accredited";
    classification: "technical" | "privacy" | "legal";
    evidenceRefs: readonly string[];
  }[];
  evidenceRefs: readonly string[];
  causalRuleRefs: readonly string[];
};

/**
 * Validates group structure and references only. It does not establish that a
 * registered causal rule proves the relationship represented by a group.
 */
export function parsePublicAuditFactGroupsV2(
  input: unknown,
  context: PublicAuditFactGroupsV2Context,
): PublicAuditFactGroupV2[] {
  try {
    validateContext(context);
    if (!Array.isArray(input) || input.length > MAX_GROUPS) invalid();

    const findings = new Map(context.findings.map((finding) => [finding.findingId, finding]));
    const evidence = new Set(context.evidenceRefs);
    const rules = new Set(context.causalRuleRefs);
    const groupRefs = new Set<string>();
    const groupedFindingIds = new Set<string>();
    const groups = input.map((item) => parseGroup(item, findings, evidence, rules, groupRefs, groupedFindingIds));

    for (const finding of context.findings) {
      if (finding.status === "accredited" && !groupedFindingIds.has(finding.findingId)) invalid();
    }
    return groups;
  } catch {
    throw new Error("public_audit_fact_groups_v2_invalid");
  }
}

function parseGroup(
  input: unknown,
  findings: ReadonlyMap<string, PublicAuditFactGroupsV2Context["findings"][number]>,
  availableEvidence: ReadonlySet<string>,
  availableRules: ReadonlySet<string>,
  groupRefs: Set<string>,
  groupedFindingIds: Set<string>,
): PublicAuditFactGroupV2 {
  if (!isPlainRecord(input)) invalid();
  const hasScale = Object.hasOwn(input, "scaleBasis") || Object.hasOwn(input, "verifiedOrganizations");
  const keys = hasScale
    ? ["factGroupRef", "causalRuleRef", "findingIds", "evidenceRefs", "scaleBasis", "verifiedOrganizations"]
    : ["factGroupRef", "causalRuleRef", "findingIds", "evidenceRefs"];
  if (!hasExactKeys(input, keys) || !isReference(input.factGroupRef) || groupRefs.has(input.factGroupRef) ||
      !isReference(input.causalRuleRef) || !availableRules.has(input.causalRuleRef) ||
      !isReferenceList(input.findingIds, MAX_FINDINGS_PER_GROUP, UUID) || input.findingIds.length === 0 ||
      !isReferenceList(input.evidenceRefs, MAX_EVIDENCE_PER_GROUP, REFERENCE) || input.evidenceRefs.length === 0) invalid();

  const groupEvidence = new Set(input.evidenceRefs as string[]);
  for (const findingId of input.findingIds as string[]) {
    const finding = findings.get(findingId);
    if (!finding || groupedFindingIds.has(findingId) ||
        finding.evidenceRefs.some((reference) => !groupEvidence.has(reference))) invalid();
  }

  let scaleBasis: "tracking_or_data_distribution" | undefined;
  let verifiedOrganizations: PublicAuditFactGroupV2["verifiedOrganizations"];
  if (hasScale) {
    if (input.scaleBasis !== "tracking_or_data_distribution" ||
        !Array.isArray(input.verifiedOrganizations) || input.verifiedOrganizations.length === 0 ||
        input.verifiedOrganizations.length > MAX_ORGANIZATIONS_PER_GROUP) invalid();
    const organizationRefs = new Set<string>();
    verifiedOrganizations = input.verifiedOrganizations.map((organization) => {
      if (!isPlainRecord(organization) || !hasExactKeys(organization, ["organizationRef", "evidenceRefs"]) ||
          !isReference(organization.organizationRef) || organizationRefs.has(organization.organizationRef) ||
          !isReferenceList(organization.evidenceRefs, MAX_EVIDENCE_PER_GROUP, REFERENCE) ||
          organization.evidenceRefs.length === 0 ||
          organization.evidenceRefs.some((reference) => !availableEvidence.has(reference) || !groupEvidence.has(reference))) invalid();
      organizationRefs.add(organization.organizationRef);
      return {
        organizationRef: organization.organizationRef,
        evidenceRefs: [...organization.evidenceRefs],
      };
    });
    if (!(input.findingIds as string[]).some((findingId) => {
      const finding = findings.get(findingId);
      return finding?.status === "accredited" && finding.classification === "privacy";
    })) invalid();
    scaleBasis = "tracking_or_data_distribution";
  }

  groupRefs.add(input.factGroupRef as string);
  for (const findingId of input.findingIds as string[]) groupedFindingIds.add(findingId);
  return {
    factGroupRef: input.factGroupRef as string,
    causalRuleRef: input.causalRuleRef as string,
    findingIds: [...input.findingIds as string[]],
    evidenceRefs: [...input.evidenceRefs as string[]],
    ...(scaleBasis === undefined ? {} : { scaleBasis, verifiedOrganizations }),
  };
}

function validateContext(context: PublicAuditFactGroupsV2Context): void {
  if (!isPlainRecord(context) || !hasExactKeys(context, ["findings", "evidenceRefs", "causalRuleRefs"]) ||
      !Array.isArray(context.findings) || context.findings.length > MAX_CONTEXT_FINDINGS ||
      !isReferenceList(context.evidenceRefs, MAX_CONTEXT_EVIDENCE, REFERENCE) ||
      !isReferenceList(context.causalRuleRefs, MAX_RULES, REFERENCE)) invalid();
  const findingIds = new Set<string>();
  const availableEvidence = new Set(context.evidenceRefs);
  for (const finding of context.findings) {
    if (!isPlainRecord(finding) || !hasExactKeys(finding, ["findingId", "status", "classification", "evidenceRefs"]) ||
        typeof finding.findingId !== "string" || !UUID.test(finding.findingId) || findingIds.has(finding.findingId) ||
        !isOneOf(["candidate", "accredited"] as const, finding.status) ||
        !isOneOf(["technical", "privacy", "legal"] as const, finding.classification) ||
        !isReferenceList(finding.evidenceRefs, MAX_EVIDENCE_PER_GROUP, REFERENCE) ||
        finding.evidenceRefs.some((reference) => !availableEvidence.has(reference)) ||
        finding.status === "accredited" && finding.evidenceRefs.length === 0) invalid();
    findingIds.add(finding.findingId);
  }
}

function isReferenceList(input: unknown, maximum: number, pattern: RegExp): input is string[] {
  return Array.isArray(input) && input.length <= maximum && input.every((item) =>
    typeof item === "string" && pattern.test(item)) && new Set(input).size === input.length;
}

function isReference(input: unknown): input is string {
  return typeof input === "string" && REFERENCE.test(input);
}

function isOneOf<const Values extends readonly string[]>(values: Values, input: unknown): input is Values[number] {
  return typeof input === "string" && values.includes(input);
}

function isPlainRecord(input: unknown): input is Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return false;
  const prototype = Object.getPrototypeOf(input);
  return prototype === Object.prototype || prototype === null;
}

function hasExactKeys(input: Record<string, unknown>, expected: readonly string[]): boolean {
  const keys = Reflect.ownKeys(input);
  return keys.length === expected.length && keys.every((key) =>
    typeof key === "string" && expected.includes(key));
}

function invalid(): never {
  throw new Error("invalid_public_audit_fact_groups_v2");
}
