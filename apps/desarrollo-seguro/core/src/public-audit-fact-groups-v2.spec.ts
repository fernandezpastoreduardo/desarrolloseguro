import { describe, expect, it } from "vitest";
import {
  parsePublicAuditFactGroupsV2,
  type PublicAuditFactGroupV2,
  type PublicAuditFactGroupsV2Context,
} from "./public-audit-fact-groups-v2.js";

const ACCREDITED_ID = "123e4567-e89b-42d3-a456-426614174220";
const CANDIDATE_ID = "123e4567-e89b-42d3-a456-426614174221";
const EVIDENCE_ONE = "evidence:one";
const EVIDENCE_TWO = "evidence:two";
const RULE = "requested_url_unavailable_404_v1";

describe("public audit fact groups v2 parser", () => {
  it("parses a structurally valid group and returns defensive copies", () => {
    const group = makeGroup();
    const parsed = parsePublicAuditFactGroupsV2([group], context());

    expect(parsed).toEqual([group]);
    expect(parsed[0]).not.toBe(group);
    expect(parsed[0]?.findingIds).not.toBe(group.findingIds);
    expect(parsed[0]?.evidenceRefs).not.toBe(group.evidenceRefs);
  });

  it("accepts evidenced organization scale as an optional paired structure", () => {
    const group: PublicAuditFactGroupV2 = {
      ...makeGroup(),
      evidenceRefs: [EVIDENCE_ONE, EVIDENCE_TWO],
      scaleBasis: "tracking_or_data_distribution",
      verifiedOrganizations: [
        { organizationRef: "org:one", evidenceRefs: [EVIDENCE_ONE] },
        { organizationRef: "org:two", evidenceRefs: [EVIDENCE_TWO] },
      ],
    };

    expect(parsePublicAuditFactGroupsV2([group], context({ classification: "privacy" }))).toEqual([group]);
  });

  it("requires every accredited finding to belong to one group", () => {
    expect(() => parsePublicAuditFactGroupsV2([], context())).toThrow();
    expect(() => parsePublicAuditFactGroupsV2([makeGroup()], context({ includeCandidate: false }))).not.toThrow();
  });

  it("rejects additional keys and malformed structural identifiers", () => {
    expect(() => parsePublicAuditFactGroupsV2([{ ...makeGroup(), extra: true }], context())).toThrow();
    expect(() => parsePublicAuditFactGroupsV2([{ ...makeGroup(), factGroupRef: "contains space" }], context())).toThrow();
    expect(() => parsePublicAuditFactGroupsV2([{ ...makeGroup(), findingIds: ["not-a-uuid"] }], context())).toThrow();
  });

  it("rejects unknown rules and references outside the report context", () => {
    expect(() => parsePublicAuditFactGroupsV2([{ ...makeGroup(), causalRuleRef: "unknown_rule" }], context())).toThrow();
    expect(() => parsePublicAuditFactGroupsV2([{ ...makeGroup(), evidenceRefs: ["missing:evidence"] }], context())).toThrow();
    expect(() => parsePublicAuditFactGroupsV2([{
      ...makeGroup(),
      evidenceRefs: [EVIDENCE_ONE],
      findingIds: [CANDIDATE_ID],
    }], context())).toThrow();
  });

  it("rejects extra context keys and duplicated context identifiers", () => {
    expect(() => parsePublicAuditFactGroupsV2([makeGroup()], { ...context(), extra: true } as never)).toThrow();
    expect(() => parsePublicAuditFactGroupsV2([makeGroup()], context({ duplicateFinding: true }))).toThrow();
    expect(() => parsePublicAuditFactGroupsV2([makeGroup()], context({ duplicateEvidence: true }))).toThrow();
  });

  it("rejects duplicated group refs, finding ids, and evidence refs", () => {
    const group = makeGroup();
    expect(() => parsePublicAuditFactGroupsV2([group, { ...group, findingIds: [CANDIDATE_ID] }], context())).toThrow();
    expect(() => parsePublicAuditFactGroupsV2([{ ...group, findingIds: [ACCREDITED_ID, ACCREDITED_ID] }], context())).toThrow();
    expect(() => parsePublicAuditFactGroupsV2([{ ...group, evidenceRefs: [EVIDENCE_ONE, EVIDENCE_ONE] }], context())).toThrow();
  });

  it("rejects malformed or duplicate organization attribution", () => {
    const base = makeGroup();
    const scale = {
      ...base,
      scaleBasis: "tracking_or_data_distribution" as const,
      verifiedOrganizations: [{ organizationRef: "org:one", evidenceRefs: [EVIDENCE_ONE] }],
    };
    expect(() => parsePublicAuditFactGroupsV2([{
      ...base,
      scaleBasis: "tracking_or_data_distribution",
    }], context())).toThrow();
    expect(() => parsePublicAuditFactGroupsV2([{
      ...base,
      scaleBasis: "tracking_or_data_distribution",
      verifiedOrganizations: [],
    }], context())).toThrow();
    expect(() => parsePublicAuditFactGroupsV2([{
      ...scale,
      verifiedOrganizations: [
        { organizationRef: "org:one", evidenceRefs: [EVIDENCE_ONE] },
        { organizationRef: "org:one", evidenceRefs: [EVIDENCE_TWO] },
      ],
    }], context())).toThrow();
    expect(() => parsePublicAuditFactGroupsV2([{
      ...scale,
      verifiedOrganizations: [{ organizationRef: "org:one", evidenceRefs: ["missing:evidence"] }],
    }], context())).toThrow();
  });

  it("does not claim to verify the causal relationship behind an allowlisted rule", () => {
    const group = makeGroup();
    const parsed = parsePublicAuditFactGroupsV2([group], context());

    expect(parsed[0]?.causalRuleRef).toBe(RULE);
    // Causal proof is deliberately a separate C3 domain-validator responsibility.
  });
});

function makeGroup(): PublicAuditFactGroupV2 {
  return {
    factGroupRef: "fact-group:one",
    causalRuleRef: RULE,
    findingIds: [ACCREDITED_ID],
    evidenceRefs: [EVIDENCE_ONE],
  };
}

function context(options: { includeCandidate?: boolean; classification?: "technical" | "privacy" | "legal"; duplicateFinding?: boolean; duplicateEvidence?: boolean } = {}): PublicAuditFactGroupsV2Context {
  return {
    findings: [
      { findingId: ACCREDITED_ID, status: "accredited", classification: options.classification ?? "technical", evidenceRefs: [EVIDENCE_ONE] },
      ...(options.includeCandidate === false ? [] : [{
        findingId: CANDIDATE_ID,
        status: "candidate" as const,
        classification: "privacy" as const,
        evidenceRefs: [EVIDENCE_TWO],
      }]),
      ...(options.duplicateFinding ? [{
        findingId: ACCREDITED_ID,
        status: "candidate" as const,
        classification: "technical" as const,
        evidenceRefs: [EVIDENCE_ONE],
      }] : []),
    ],
    evidenceRefs: options.duplicateEvidence ? [EVIDENCE_ONE, EVIDENCE_ONE] : [EVIDENCE_ONE, EVIDENCE_TWO],
    causalRuleRefs: [RULE],
  };
}
