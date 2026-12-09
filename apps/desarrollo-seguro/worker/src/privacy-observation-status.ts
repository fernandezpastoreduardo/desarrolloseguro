export type PrivacyFlowStatus = "evaluated" | "unknown" | "not_applicable";
export type PrivacyObservationStatus = "complete" | "partial" | "unknown";

export type PrivacyObservationStatusInput = {
  flows: readonly { status: PrivacyFlowStatus; withdrawal?: { status: PrivacyFlowStatus } }[];
  informationNoticeAcknowledgement?: { status: PrivacyFlowStatus };
  requestCount: number;
  budgetExceeded: boolean;
  overflow: boolean;
  vendorControlsComplete?: boolean;
  policyLinkVisitComplete?: boolean;
};

export function resolvePrivacyObservationStatus(input: PrivacyObservationStatusInput): PrivacyObservationStatus {
  if (!Number.isSafeInteger(input.requestCount) || input.requestCount < 0) return "unknown";
  const flowsComplete = input.flows.length === 3 && input.flows.every(({ status }) =>
    status === "evaluated" || status === "not_applicable",
  ) && input.flows.every(({ withdrawal }) => withdrawal === undefined ||
    withdrawal.status === "evaluated" || withdrawal.status === "not_applicable");
  const informationNoticeComplete = input.informationNoticeAcknowledgement === undefined ||
    input.informationNoticeAcknowledgement.status === "evaluated" ||
    input.informationNoticeAcknowledgement.status === "not_applicable";
  if (
    flowsComplete && informationNoticeComplete && !input.budgetExceeded && !input.overflow &&
    input.vendorControlsComplete !== false && input.policyLinkVisitComplete !== false
  ) return "complete";
  return input.requestCount > 0 ? "partial" : "unknown";
}
