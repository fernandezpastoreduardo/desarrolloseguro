
export const PUBLIC_AUDIT_SCORE_VERSION_V2 = "public-audit-score-v2" as const;

const MAX_GROUPS = 2_000;
const FACT_GROUP_REF = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u;
const REASON_CODES = [
  "essential_observation_incomplete",
  "required_evidence_missing",
  "evidence_uncertain",
  "source_unavailable",
  "assessment_incomplete",
] as const;

type RubricGroupCapInputV2 = Readonly<{
  factGroupRef: string;
  severity: "none" | "low" | "moderate" | "grave" | "critical";
}>;

export type PublicAuditScoreCapV2 = {
  factGroupRef: string;
  severity: "grave" | "critical";
  maximum: 50 | 39;
};

export type PublicAuditScoreV2 =
  | {
      policyVersion: typeof PUBLIC_AUDIT_SCORE_VERSION_V2;
      rubricVersion: string;
      state: "scored";
      value: number;
      reasonCodes: [];
      severityCaps: PublicAuditScoreCapV2[];
    }
  | {
      policyVersion: typeof PUBLIC_AUDIT_SCORE_VERSION_V2;
      rubricVersion: string;
      state: "not_evaluable";
      value: null;
      reasonCodes: (typeof REASON_CODES)[number][];
      severityCaps: PublicAuditScoreCapV2[];
    };

/** Parses the V2 score summary against groups from a validated, recalculated rubric. */
export function parsePublicAuditScoreV2(
  input: unknown,
  essentialObservationStatus: "complete" | "incomplete" | "failed",
  rubricGroups: readonly RubricGroupCapInputV2[],
): PublicAuditScoreV2 {
  try {
    if (!isPlainRecord(input) || !hasExactKeys(input, [
      "policyVersion", "rubricVersion", "state", "value", "reasonCodes", "severityCaps",
    ]) || input.policyVersion !== PUBLIC_AUDIT_SCORE_VERSION_V2 ||
        typeof input.rubricVersion !== "string" || !isVersion(input.rubricVersion) ||
        !Array.isArray(rubricGroups) || rubricGroups.length > MAX_GROUPS) invalid();

    const expectedCaps = capsFromRubricGroups(rubricGroups);
    const reasonCodes = parseReasonCodes(input.reasonCodes);
    const severityCaps = parseSeverityCaps(input.severityCaps, expectedCaps);
    if (!sameCaps(severityCaps, expectedCaps)) invalid();

    if (input.state === "scored") {
      if (essentialObservationStatus !== "complete" || !Number.isInteger(input.value) ||
          (input.value as number) < 0 || (input.value as number) > 100 || reasonCodes.length !== 0 ||
          severityCaps.some(({ maximum }) => (input.value as number) > maximum)) invalid();
      return {
        policyVersion: PUBLIC_AUDIT_SCORE_VERSION_V2,
        rubricVersion: input.rubricVersion,
        state: "scored",
        value: input.value as number,
        reasonCodes: [],
        severityCaps,
      };
    }

    const essentialObservationIncomplete = essentialObservationStatus !== "complete";
    if (input.state !== "not_evaluable" || input.value !== null || reasonCodes.length === 0 ||
        reasonCodes.includes("essential_observation_incomplete") !== essentialObservationIncomplete) invalid();
    return {
      policyVersion: PUBLIC_AUDIT_SCORE_VERSION_V2,
      rubricVersion: input.rubricVersion,
      state: "not_evaluable",
      value: null,
      reasonCodes,
      severityCaps,
    };
  } catch {
    throw new Error("public_audit_score_v2_invalid");
  }
}

function capsFromRubricGroups(
  groups: readonly RubricGroupCapInputV2[],
): PublicAuditScoreCapV2[] {
  const refs = new Set<string>();
  const caps: PublicAuditScoreCapV2[] = [];
  for (const group of groups) {
    if (!isPlainRecord(group) || typeof group.factGroupRef !== "string" ||
        !FACT_GROUP_REF.test(group.factGroupRef) || refs.has(group.factGroupRef)) invalid();
    refs.add(group.factGroupRef);
    if (group.severity === "grave") {
      caps.push({ factGroupRef: group.factGroupRef, severity: "grave", maximum: 50 });
    } else if (group.severity === "critical") {
      caps.push({ factGroupRef: group.factGroupRef, severity: "critical", maximum: 39 });
    } else if (!isOneOf(["none", "low", "moderate"] as const, group.severity)) {
      invalid();
    }
  }
  return caps.sort(compareGroupRefs);
}

function parseSeverityCaps(input: unknown, expected: readonly PublicAuditScoreCapV2[]): PublicAuditScoreCapV2[] {
  if (!Array.isArray(input) || input.length > MAX_GROUPS) invalid();
  const seen = new Set<string>();
  const caps = input.map((item) => {
    if (!isPlainRecord(item) || !hasExactKeys(item, ["factGroupRef", "severity", "maximum"]) ||
        typeof item.factGroupRef !== "string" || !FACT_GROUP_REF.test(item.factGroupRef) ||
        seen.has(item.factGroupRef) || !isOneOf(["grave", "critical"] as const, item.severity) ||
        item.maximum !== (item.severity === "critical" ? 39 : 50)) invalid();
    const expectedCap = expected.find(({ factGroupRef }) => factGroupRef === item.factGroupRef);
    if (!expectedCap || expectedCap.severity !== item.severity || expectedCap.maximum !== item.maximum) invalid();
    seen.add(item.factGroupRef);
    return {
      factGroupRef: item.factGroupRef,
      severity: item.severity,
      maximum: item.maximum,
    } as PublicAuditScoreCapV2;
  });
  return caps.sort(compareGroupRefs);
}

function compareGroupRefs(left: PublicAuditScoreCapV2, right: PublicAuditScoreCapV2): number {
  return left.factGroupRef < right.factGroupRef ? -1 : left.factGroupRef > right.factGroupRef ? 1 : 0;
}

function sameCaps(left: readonly PublicAuditScoreCapV2[], right: readonly PublicAuditScoreCapV2[]): boolean {
  return left.length === right.length && left.every((cap, index) => {
    const expected = right[index];
    return expected !== undefined && cap.factGroupRef === expected.factGroupRef &&
      cap.severity === expected.severity && cap.maximum === expected.maximum;
  });
}

function parseReasonCodes(input: unknown): (typeof REASON_CODES)[number][] {
  if (!Array.isArray(input) || input.length > REASON_CODES.length ||
      input.some((item) => !isOneOf(REASON_CODES, item)) || new Set(input).size !== input.length) invalid();
  return input as (typeof REASON_CODES)[number][];
}

function isVersion(input: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/u.test(input);
}

function isOneOf<const Values extends readonly string[]>(values: Values, input: unknown): input is Values[number] {
  return typeof input === "string" && values.includes(input);
}

function isPlainRecord(input: unknown): input is Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return false;
  const prototype = Object.getPrototypeOf(input);
  return prototype === Object.prototype || prototype === null;
}

function hasExactKeys(input: unknown, expected: readonly string[]): input is Record<string, unknown> {
  if (!isPlainRecord(input)) return false;
  const keys = Reflect.ownKeys(input);
  return keys.length === expected.length && keys.every((key) =>
    typeof key === "string" && expected.includes(key));
}

function invalid(): never {
  throw new Error("invalid");
}
