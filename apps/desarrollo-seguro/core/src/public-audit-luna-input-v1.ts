import type { PublicAuditRunV1 } from "./public-audit-contract-v1.js";
import { parsePublicAuditRunWithSourcesV1 } from "./public-audit-run-source-binding-v1.js";
import type {
  PublicAuditSourceRegistryV1,
  PublicAuditSourceV1,
} from "./public-audit-source-registry-v1.js";

export const PUBLIC_AUDIT_LUNA_INPUT_VERSION = "public-audit-luna-input-v1" as const;

type LunaRunProjectionV1 = Pick<PublicAuditRunV1,
  | "runId" | "hostname" | "finalHostname" | "profileVersion" | "deterministicRulesVersion"
  | "startedAt" | "completedAt" | "status" | "redirectChain" | "consentStates"
  | "observations" | "coverage"
>;

export type PublicAuditLunaInputV1 = {
  policyVersion: typeof PUBLIC_AUDIT_LUNA_INPUT_VERSION;
  run: LunaRunProjectionV1;
  sources: PublicAuditSourceV1[];
};

/** Build the allowlisted evidence and source projection for a future Luna adapter. */
export function buildPublicAuditLunaInputV1(
  runInput: unknown,
  registry: PublicAuditSourceRegistryV1,
): PublicAuditLunaInputV1 {
  try {
    const { run, sources } = parsePublicAuditRunWithSourcesV1(runInput, [], registry);
    return {
      policyVersion: PUBLIC_AUDIT_LUNA_INPUT_VERSION,
      run: projectRun(run),
      sources: sources.map((source) => ({ ...source })),
    };
  } catch {
    throw new Error("public_audit_luna_input_invalid");
  }
}

function projectRun(run: PublicAuditRunV1): LunaRunProjectionV1 {
  return {
    runId: run.runId,
    hostname: run.hostname,
    finalHostname: run.finalHostname,
    profileVersion: run.profileVersion,
    deterministicRulesVersion: run.deterministicRulesVersion,
    startedAt: run.startedAt,
    completedAt: run.completedAt,
    status: run.status,
    redirectChain: run.redirectChain.map((redirect) => ({ ...redirect })),
    consentStates: { ...run.consentStates },
    observations: run.observations.map((observation) => ({
      ...observation,
      evidenceRefs: [...observation.evidenceRefs],
      sourceRefs: [...observation.sourceRefs],
    })),
    coverage: {
      ...run.coverage,
      observedControlIds: [...run.coverage.observedControlIds],
      unobserved: run.coverage.unobserved.map((item) => ({ ...item })),
    },
  };
}
