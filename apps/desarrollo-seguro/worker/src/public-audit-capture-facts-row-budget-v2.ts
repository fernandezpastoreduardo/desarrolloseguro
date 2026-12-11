import type {
  PublicAuditCaptureBranchV2,
  PublicAuditCapturePhaseV2,
} from "@desarrolloseguro/core";

export const PUBLIC_AUDIT_CAPTURE_FACTS_ROW_LIMIT_V2 = 400;

export type PublicAuditCaptureFactSourceV2 = "network" | "tls";

export type PublicAuditCaptureFactsRowBudgetSnapshotV2 = {
  analysisId: string;
  navigationEvents: number;
  rows: Record<PublicAuditCaptureFactSourceV2, Record<PublicAuditCaptureBranchV2, number>>;
};

export interface PublicAuditCaptureFactsRowBudgetV2 {
  readonly analysisId: string;
  reserveNavigationEvent(): boolean;
  reserveSourceRow(
    source: PublicAuditCaptureFactSourceV2,
    branch: PublicAuditCaptureBranchV2,
    phase: PublicAuditCapturePhaseV2,
  ): boolean;
  snapshot(): PublicAuditCaptureFactsRowBudgetSnapshotV2;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const BRANCHES: readonly PublicAuditCaptureBranchV2[] = ["reject", "accept_withdraw"];
const PHASES: readonly PublicAuditCapturePhaseV2[] = ["before_consent", "rejected", "accepted", "after_withdrawal"];
const SOURCES: readonly PublicAuditCaptureFactSourceV2[] = ["network", "tls"];

/** Shares insertion quotas across every observer/checkpoint belonging to one analysis. */
export function createPublicAuditCaptureFactsRowBudgetV2(
  analysisId: string,
): PublicAuditCaptureFactsRowBudgetV2 {
  if (!UUID.test(analysisId)) throw new Error("public_audit_capture_facts_row_budget_identity_invalid");

  let navigationEvents = 0;
  const phaseSourceRows = new Map<string, number>();
  const branchSourceRows = new Map<string, number>();
  const sourceRows: Record<PublicAuditCaptureFactSourceV2, Record<PublicAuditCaptureBranchV2, number>> = {
    network: { reject: 0, accept_withdraw: 0 },
    tls: { reject: 0, accept_withdraw: 0 },
  };

  return {
    analysisId,

    reserveNavigationEvent(): boolean {
      if (navigationEvents >= PUBLIC_AUDIT_CAPTURE_FACTS_ROW_LIMIT_V2) return false;
      navigationEvents += 1;
      return true;
    },

    reserveSourceRow(source, branch, phase): boolean {
      if (!SOURCES.includes(source) || !BRANCHES.includes(branch) || !PHASES.includes(phase)) {
        throw new Error("public_audit_capture_facts_row_budget_attribution_invalid");
      }
      const phaseKey = `${source}\u0000${branch}\u0000${phase}`;
      const branchKey = `${source}\u0000${branch}`;
      const phaseCount = phaseSourceRows.get(phaseKey) ?? 0;
      const branchCount = branchSourceRows.get(branchKey) ?? 0;
      // Core FactsV2 currently caps source rows at 400 per branch in aggregate.
      // Keep that aggregate ceiling as well as the executor's branch/phase ceiling.
      if (phaseCount >= PUBLIC_AUDIT_CAPTURE_FACTS_ROW_LIMIT_V2 ||
          branchCount >= PUBLIC_AUDIT_CAPTURE_FACTS_ROW_LIMIT_V2) return false;
      phaseSourceRows.set(phaseKey, phaseCount + 1);
      branchSourceRows.set(branchKey, branchCount + 1);
      sourceRows[source][branch] += 1;
      return true;
    },

    snapshot(): PublicAuditCaptureFactsRowBudgetSnapshotV2 {
      return {
        analysisId,
        navigationEvents,
        rows: {
          network: { ...sourceRows.network },
          tls: { ...sourceRows.tls },
        },
      };
    },
  };
}
