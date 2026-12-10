import { parsePublicAuditFindingsV1, type PublicAuditFindingV1 } from "./public-audit-findings-v1.js";

export const PUBLIC_AUDIT_RUBRIC_VERSION_V1 = "public-audit-rubric-v1" as const;
const MAX_GROUPS = 2_000;
const MAX_ORGANIZATIONS = 100_000;
const MAX_SCALE_PENALTY = 30;
const FINDING_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const REFERENCE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u;

export type PublicAuditFactGroupV1 = {
  factGroupRef: string;
  findingIds: readonly string[];
  evidenceRefs: readonly string[];
  scaleBasis?: "tracking_or_data_distribution";
  /** One entry per distinct, evidence-attributed organization; hosts/IPs alone do not qualify. */
  verifiedOrganizations?: ReadonlyArray<{ organizationRef: string; evidenceRefs: readonly string[] }>;
};

export type PublicAuditRubricInputV1 = {
  essentialObservationStatus: "complete" | "incomplete" | "failed";
  findings: readonly PublicAuditFindingV1[];
  factGroups: readonly PublicAuditFactGroupV1[];
  evidenceRefs: readonly string[];
  sourceRefs: readonly string[];
};

export type PublicAuditRubricGroupResultV1 = {
  factGroupRef: string;
  severity: "none" | "low" | "moderate" | "grave" | "critical";
  consequencePenalty: number;
  scalePenalty: number;
  findingIds: string[];
};

export type PublicAuditRubricResultV1 = {
  rubricVersion: typeof PUBLIC_AUDIT_RUBRIC_VERSION_V1;
  score: number | null;
  reasonCode: "essential_observation_incomplete" | null;
  groups: PublicAuditRubricGroupResultV1[];
  severityCaps: Array<{ severity: "grave" | "critical"; maximum: 50 | 39 }>;
};

/** Deterministic ethical score calculation; this module neither assigns evidence nor certifies. */
export function calculatePublicAuditRubricV1(input: PublicAuditRubricInputV1): PublicAuditRubricResultV1 {
  try {
    const findings = validateInput(input);
    const groups = input.factGroups.map((group) => evaluateFactGroup(group, findings));
    const credited = groups.filter((group) => group.severity !== "none");
    const caps = collectSeverityCaps(credited);
    if (input.essentialObservationStatus !== "complete") {
      return {
        rubricVersion: PUBLIC_AUDIT_RUBRIC_VERSION_V1,
        score: null,
        reasonCode: "essential_observation_incomplete",
        groups,
        severityCaps: caps,
      };
    }
    const penalties = credited.reduce((sum, group) => sum + group.consequencePenalty + group.scalePenalty, 0);
    const maximum = caps.reduce((cap, item) => Math.min(cap, item.maximum), 100);
    return {
      rubricVersion: PUBLIC_AUDIT_RUBRIC_VERSION_V1,
      score: Math.min(Math.max(100 - penalties, 0), maximum),
      reasonCode: null,
      groups,
      severityCaps: caps,
    };
  } catch {
    throw new Error("public_audit_rubric_invalid");
  }
}

function validateInput(input: PublicAuditRubricInputV1): Map<string, PublicAuditFindingV1> {
  if (typeof input !== "object" || input === null || Array.isArray(input) ||
      !isOneOf(["complete", "incomplete", "failed"], input.essentialObservationStatus) ||
      !isArray(input.findings) || !isArray(input.factGroups) || input.factGroups.length > MAX_GROUPS ||
      !validRefs(input.evidenceRefs) || !validRefs(input.sourceRefs)) invalid();
  const parsedFindings = parsePublicAuditFindingsV1(input.findings, {
    evidenceRefs: input.evidenceRefs,
    sourceRefs: input.sourceRefs,
  });
  const findings = new Map(parsedFindings.map((finding) => [finding.findingId, finding]));
  const groupedFindingIds = new Set<string>();
  const groupRefs = new Set<string>();
  for (const group of input.factGroups) {
    if (typeof group.factGroupRef !== "string" || !REFERENCE.test(group.factGroupRef) ||
        groupRefs.has(group.factGroupRef) || !isArray(group.findingIds) || group.findingIds.length === 0 ||
        group.findingIds.some((findingId) => typeof findingId !== "string" || !FINDING_ID.test(findingId)) ||
        new Set(group.findingIds).size !== group.findingIds.length ||
        !validRefs(group.evidenceRefs) || group.evidenceRefs.length === 0 ||
        group.evidenceRefs.some((ref) => !input.evidenceRefs.includes(ref)) ||
        group.verifiedOrganizations !== undefined &&
          (!isArray(group.verifiedOrganizations) || group.verifiedOrganizations.length > MAX_ORGANIZATIONS ||
            group.verifiedOrganizations.some((organization) => typeof organization.organizationRef !== "string" ||
              !REFERENCE.test(organization.organizationRef) || !validRefs(organization.evidenceRefs) ||
              organization.evidenceRefs.length === 0 || organization.evidenceRefs.some((ref) =>
                !input.evidenceRefs.includes(ref) || !group.evidenceRefs.includes(ref))) ||
            new Set(group.verifiedOrganizations.map(({ organizationRef }) => organizationRef)).size !== group.verifiedOrganizations.length)) invalid();
    if (group.scaleBasis !== undefined && group.scaleBasis !== "tracking_or_data_distribution" ||
        (group.verifiedOrganizations !== undefined && group.verifiedOrganizations.length > 0) !==
          (group.scaleBasis === "tracking_or_data_distribution")) invalid();
    groupRefs.add(group.factGroupRef);
    for (const findingId of group.findingIds) {
      const finding = findings.get(findingId);
      if (finding === undefined || groupedFindingIds.has(findingId) ||
          !finding.evidenceRefs.every((ref) => group.evidenceRefs.includes(ref))) invalid();
      groupedFindingIds.add(findingId);
    }
    if (group.verifiedOrganizations !== undefined && group.verifiedOrganizations.length > 0 &&
        !group.findingIds.some((findingId) => {
          const finding = findings.get(findingId);
          return finding?.status === "accredited" && finding.classification === "privacy";
        })) invalid();
  }
  if ([...findings.values()].some((finding) => finding.status === "accredited" && !groupedFindingIds.has(finding.findingId))) invalid();
  return findings;
}

function evaluateFactGroup(group: PublicAuditFactGroupV1, findings: ReadonlyMap<string, PublicAuditFindingV1>): PublicAuditRubricGroupResultV1 {
  const groupFindings = group.findingIds.map((findingId) => findings.get(findingId)).filter(isFinding);
  const accredited = groupFindings.filter((finding) => finding.status === "accredited" && finding.certainty === "confirmed");
  const severity = mostSevere(accredited.map((finding) => finding.classification === "legal" ? "grave" : finding.severity));
  const consequencePenalty = severity === "critical" ? 61 : severity === "grave" ? 50 :
    severity === "moderate" ? 8 : severity === "low" ? 3 : 0;
  const scalePenalty = severity === "none" || group.verifiedOrganizations === undefined
    ? 0
    : Math.min(Math.max(group.verifiedOrganizations.length - 1, 0) * 2, MAX_SCALE_PENALTY);
  return {
    factGroupRef: group.factGroupRef,
    severity,
    consequencePenalty,
    scalePenalty,
    findingIds: [...group.findingIds],
  };
}

function mostSevere(severities: readonly string[]): PublicAuditRubricGroupResultV1["severity"] {
  if (severities.includes("critical")) return "critical";
  if (severities.includes("grave")) return "grave";
  if (severities.includes("moderate")) return "moderate";
  if (severities.includes("low")) return "low";
  return "none";
}

function collectSeverityCaps(groups: readonly PublicAuditRubricGroupResultV1[]): PublicAuditRubricResultV1["severityCaps"] {
  const severities = new Set(groups.map(({ severity }) => severity));
  return [
    ...(severities.has("grave") ? [{ severity: "grave" as const, maximum: 50 as const }] : []),
    ...(severities.has("critical") ? [{ severity: "critical" as const, maximum: 39 as const }] : []),
  ];
}

function validRefs(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= 2_000 && value.every((ref) => typeof ref === "string" && REFERENCE.test(ref)) &&
    new Set(value).size === value.length;
}

function isArray(value: unknown): boolean {
  return Array.isArray(value);
}

function isFinding(value: PublicAuditFindingV1 | undefined): value is PublicAuditFindingV1 {
  return value !== undefined;
}

function isOneOf<const T extends readonly string[]>(values: T, value: unknown): value is T[number] {
  return typeof value === "string" && values.includes(value);
}

function invalid(): never {
  throw new Error("invalid_public_audit_rubric");
}
