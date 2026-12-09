import {
  parsePublicAuditRunV1,
  type PublicAuditRunV1,
} from "./public-audit-contract-v1.js";
import {
  parsePublicAuditFindingsV1,
  type PublicAuditFindingV1,
} from "./public-audit-findings-v1.js";
import {
  resolvePublicAuditSourcesV1,
  type PublicAuditSourceRegistryV1,
  type PublicAuditSourceV1,
} from "./public-audit-source-registry-v1.js";

export type PublicAuditRunWithSourcesV1 = {
  run: PublicAuditRunV1;
  sources: PublicAuditSourceV1[];
  findings: PublicAuditFindingV1[];
};

/** Bind one parsed public run and its findings to the run's exact registry snapshot. */
export function parsePublicAuditRunWithSourcesV1(
  runInput: unknown,
  findingsInput: unknown,
  registry: PublicAuditSourceRegistryV1,
): PublicAuditRunWithSourcesV1 {
  const run = parsePublicAuditRunV1(runInput);
  const sources = resolvePublicAuditSourcesV1(run.sources, registry);
  const evidenceRefs = [...new Set(run.observations.flatMap(({ evidenceRefs: refs }) => refs))];
  const findings = parsePublicAuditFindingsV1(findingsInput, {
    evidenceRefs,
    sourceRefs: run.sources.map(({ sourceRef }) => sourceRef),
  });
  return { run, sources, findings };
}
