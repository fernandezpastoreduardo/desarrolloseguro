import { parsePublicAuditFindingsV1, type PublicAuditFindingV1 } from "./public-audit-findings-v1.js";

export const PUBLIC_AUDIT_RUBRIC_VERSION_V2 = "public-audit-rubric-v2" as const;

const MAX_GROUPS = 2_000;
const MAX_ORGANIZATIONS_PER_GROUP = 2_000;
const MAX_REFERENCES = 2_000;
const MAX_DISTRIBUTION_PENALTY = 30;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const REFERENCE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u;

export type PublicAuditFactGroupRubricV2 = {
  factGroupRef: string;
  findingIds: readonly string[];
  evidenceRefs: readonly string[];
  scaleBasis?: "tracking_or_data_distribution";
  verifiedOrganizations?: ReadonlyArray<{
    organizationRef: string;
    evidenceRefs: readonly string[];
  }>;
};

export type PublicAuditRubricInputV2 = {
  essentialObservationStatus: "complete" | "incomplete" | "failed";
  findings: readonly PublicAuditFindingV1[];
  factGroups: readonly PublicAuditFactGroupRubricV2[];
  evidenceRefs: readonly string[];
  sourceRefs: readonly string[];
};

export type PublicAuditRubricGroupResultV2 = {
  factGroupRef: string;
  severity: "none" | "low" | "moderate" | "grave" | "critical";
  consequencePenalty: number;
  distributionPenalty: number;
  verifiedOrganizationCount: number;
  findingIds: string[];
};

export type PublicAuditRubricSeverityCapV2 = {
  factGroupRef: string;
  severity: "grave" | "critical";
  maximum: 50 | 39;
};

export type PublicAuditRubricResultV2 = {
  rubricVersion: typeof PUBLIC_AUDIT_RUBRIC_VERSION_V2;
  score: number | null;
  reasonCode: "essential_observation_incomplete" | null;
  groups: PublicAuditRubricGroupResultV2[];
  severityCaps: PublicAuditRubricSeverityCapV2[];
};

/** Calculates the V2 ethics score from validated findings and causal groups only. */
export function calculatePublicAuditRubricV2(input: PublicAuditRubricInputV2): PublicAuditRubricResultV2 {
  try {
    const findings = validateInput(input);
    const groups = input.factGroups.map((group) => evaluateGroup(group, findings));
    const creditedGroups = groups.filter((group) => group.severity !== "none");
    const severityCaps = collectSeverityCaps(creditedGroups);
    if (input.essentialObservationStatus !== "complete") {
      return {
        rubricVersion: PUBLIC_AUDIT_RUBRIC_VERSION_V2,
        score: null,
        reasonCode: "essential_observation_incomplete",
        groups,
        severityCaps,
      };
    }

    const penalties = creditedGroups.reduce((sum, group) =>
      sum + group.consequencePenalty + group.distributionPenalty, 0);
    const maximum = severityCaps.reduce((cap, item) => Math.min(cap, item.maximum), 100);
    return {
      rubricVersion: PUBLIC_AUDIT_RUBRIC_VERSION_V2,
      score: Math.min(Math.max(100 - penalties, 0), maximum),
      reasonCode: null,
      groups,
      severityCaps,
    };
  } catch {
    throw new Error("public_audit_rubric_v2_invalid");
  }
}

function validateInput(input: PublicAuditRubricInputV2): Map<string, PublicAuditFindingV1> {
  if (!isPlainRecord(input) || !hasExactKeys(input, [
    "essentialObservationStatus", "findings", "factGroups", "evidenceRefs", "sourceRefs",
  ]) || !isOneOf(["complete", "incomplete", "failed"] as const, input.essentialObservationStatus) ||
      !Array.isArray(input.findings) || !Array.isArray(input.factGroups) || input.factGroups.length > MAX_GROUPS ||
      !isReferenceList(input.evidenceRefs, MAX_REFERENCES, REFERENCE) ||
      !isReferenceList(input.sourceRefs, MAX_REFERENCES, REFERENCE)) invalid();

  const parsedFindings = parsePublicAuditFindingsV1(input.findings, {
    evidenceRefs: input.evidenceRefs,
    sourceRefs: input.sourceRefs,
  });
  const findings = new Map(parsedFindings.map((finding) => [finding.findingId, finding]));
  const availableEvidence = new Set(input.evidenceRefs);
  const groupRefs = new Set<string>();
  const groupedFindingIds = new Set<string>();

  for (const group of input.factGroups) {
    validateGroup(group, findings, availableEvidence, groupRefs, groupedFindingIds);
  }
  if (parsedFindings.some((finding) => finding.status === "accredited" && !groupedFindingIds.has(finding.findingId))) invalid();
  return findings;
}

function validateGroup(
  input: PublicAuditFactGroupRubricV2,
  findings: ReadonlyMap<string, PublicAuditFindingV1>,
  availableEvidence: ReadonlySet<string>,
  groupRefs: Set<string>,
  groupedFindingIds: Set<string>,
): void {
  if (!isPlainRecord(input)) invalid();
  const hasDistribution = Object.hasOwn(input, "scaleBasis") || Object.hasOwn(input, "verifiedOrganizations");
  const expectedKeys = hasDistribution
    ? ["factGroupRef", "findingIds", "evidenceRefs", "scaleBasis", "verifiedOrganizations"]
    : ["factGroupRef", "findingIds", "evidenceRefs"];
  if (!hasExactKeys(input, expectedKeys) || !isReference(input.factGroupRef) || groupRefs.has(input.factGroupRef) ||
      !isReferenceList(input.findingIds, MAX_REFERENCES, UUID) || input.findingIds.length === 0 ||
      !isReferenceList(input.evidenceRefs, MAX_REFERENCES, REFERENCE) || input.evidenceRefs.length === 0 ||
      input.evidenceRefs.some((reference) => !availableEvidence.has(reference))) invalid();

  const groupEvidence = new Set(input.evidenceRefs);
  for (const findingId of input.findingIds) {
    const finding = findings.get(findingId);
    if (!finding || groupedFindingIds.has(findingId) ||
        finding.evidenceRefs.some((reference) => !groupEvidence.has(reference))) invalid();
  }

  if (hasDistribution) {
    validateDistribution(input, findings, availableEvidence, groupEvidence);
  }

  groupRefs.add(input.factGroupRef);
  for (const findingId of input.findingIds) groupedFindingIds.add(findingId);
}

function validateDistribution(
  group: PublicAuditFactGroupRubricV2,
  findings: ReadonlyMap<string, PublicAuditFindingV1>,
  availableEvidence: ReadonlySet<string>,
  groupEvidence: ReadonlySet<string>,
): void {
  const organizations = group.verifiedOrganizations;
  if (group.scaleBasis !== "tracking_or_data_distribution" || !Array.isArray(organizations) ||
      organizations.length === 0 || organizations.length > MAX_ORGANIZATIONS_PER_GROUP ||
      !group.findingIds.some((findingId) => {
        const finding = findings.get(findingId);
        return finding?.status === "accredited" && finding.classification === "privacy";
      })) invalid();

  const organizationRefs = new Set<string>();
  for (const organization of organizations) {
    if (!isPlainRecord(organization) || !hasExactKeys(organization, ["organizationRef", "evidenceRefs"]) ||
        !isReference(organization.organizationRef) || organizationRefs.has(organization.organizationRef) ||
        !isReferenceList(organization.evidenceRefs, MAX_REFERENCES, REFERENCE) || organization.evidenceRefs.length === 0 ||
        organization.evidenceRefs.some((reference) => !availableEvidence.has(reference) || !groupEvidence.has(reference))) invalid();
    organizationRefs.add(organization.organizationRef);
  }
}

function evaluateGroup(
  group: PublicAuditFactGroupRubricV2,
  findings: ReadonlyMap<string, PublicAuditFindingV1>,
): PublicAuditRubricGroupResultV2 {
  const groupFindings = group.findingIds.map((findingId) => findings.get(findingId)).filter(isFinding);
  const credited = groupFindings.filter((finding) => finding.status === "accredited" && finding.certainty === "confirmed");
  const severities = credited.map((finding) =>
    finding.classification === "legal" ? moreSevere("grave", finding.severity) : finding.severity);
  const severity = mostSevere(severities);
  const consequencePenalty = penaltyForSeverity(severity);
  const verifiedOrganizationCount = group.verifiedOrganizations?.length ?? 0;
  const distributionPenalty = severity === "none" || verifiedOrganizationCount === 0
    ? 0
    : Math.min(Math.max(verifiedOrganizationCount - 1, 0) * 2, MAX_DISTRIBUTION_PENALTY);
  return {
    factGroupRef: group.factGroupRef,
    severity,
    consequencePenalty,
    distributionPenalty,
    verifiedOrganizationCount,
    findingIds: [...group.findingIds],
  };
}

function collectSeverityCaps(groups: readonly PublicAuditRubricGroupResultV2[]): PublicAuditRubricSeverityCapV2[] {
  const caps: PublicAuditRubricSeverityCapV2[] = [];
  for (const group of groups) {
    if (group.severity === "critical") {
      caps.push({ factGroupRef: group.factGroupRef, severity: "critical", maximum: 39 });
    } else if (group.severity === "grave") {
      caps.push({ factGroupRef: group.factGroupRef, severity: "grave", maximum: 50 });
    }
  }
  return caps.sort((left, right) => compareReferences(left.factGroupRef, right.factGroupRef));
}

function penaltyForSeverity(severity: PublicAuditRubricGroupResultV2["severity"]): number {
  switch (severity) {
    case "low": return 3;
    case "moderate": return 8;
    case "grave": return 50;
    case "critical": return 61;
    case "none": return 0;
  }
}

function mostSevere(severities: readonly PublicAuditRubricGroupResultV2["severity"][]): PublicAuditRubricGroupResultV2["severity"] {
  const priority: readonly PublicAuditRubricGroupResultV2["severity"][] = ["none", "low", "moderate", "grave", "critical"];
  return severities.reduce((highest, current) => priority.indexOf(current) > priority.indexOf(highest) ? current : highest, "none");
}

function moreSevere(
  left: PublicAuditRubricGroupResultV2["severity"],
  right: PublicAuditRubricGroupResultV2["severity"],
): PublicAuditRubricGroupResultV2["severity"] {
  return mostSevere([left, right]);
}

function compareReferences(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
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

function isFinding(input: PublicAuditFindingV1 | undefined): input is PublicAuditFindingV1 {
  return input !== undefined;
}

function invalid(): never {
  throw new Error("invalid_public_audit_rubric_v2");
}
