import type { PUBLIC_AUDIT_V2_PROGRESS_STAGES } from "@desarrolloseguro/core";
import type { PublicAuditFailureCodeV1 } from "@desarrolloseguro/persistence/public-audit-job-store";
import type { PublicAuditProcessorFailureV2 } from "./public-audit-worker-loop-v2.js";

type ProgressStage = (typeof PUBLIC_AUDIT_V2_PROGRESS_STAGES)[number];
type StageFailure = Pick<PublicAuditProcessorFailureV2, "failureCode" | "stage">;

const CAPTURE: StageFailure = { failureCode: "capture_failed", stage: "capture" };
const failure = (failureCode: PublicAuditFailureCodeV1, stage: StageFailure["stage"]): StageFailure => ({ failureCode, stage });

/** How a processor that stops without reporting a failure of its own is closed, by the phase it had reached. */
const FAILURES: Record<ProgressStage, StageFailure> = {
  target_resolution: CAPTURE,
  navigation: CAPTURE,
  capture: CAPTURE,
  consent: failure("consent_incomplete", "capture"), // consent is observed while capturing
  deterministic_checks: failure("deterministic_check_failed", "deterministic_checks"),
  luna_analysis: failure("luna_unavailable", "luna"),
  assembly: failure("report_validation_failed", "assembly"),
};

export function stageFailureV2(lastStage: ProgressStage | undefined): StageFailure {
  return lastStage === undefined ? CAPTURE : FAILURES[lastStage];
}
