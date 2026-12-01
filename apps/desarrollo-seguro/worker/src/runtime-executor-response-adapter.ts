import { parseScanTargetUrl, type ScanFailureCode, type ScanFailureDiagnostic } from "@desarrolloseguro/core";
import type { ScanExecutorResult } from "./public-policy-document-boundary.js";
import {
  parseTransportV1ExecutorResponse,
  type TransportV1ExecutorDiagnostic,
  type TransportV1ExecutorRequest,
} from "./transport-v1-executor-protocol.js";

export type RuntimeExecutorResponseOutcome =
  | { kind: "success"; result: ScanExecutorResult }
  | {
      kind: "failure";
      failureCode: ScanFailureCode;
      diagnostic?: TransportV1ExecutorDiagnostic;
      failureDiagnostic?: ScanFailureDiagnostic;
    };

export function adaptRuntimeExecutorResponse(
  input: unknown,
  context: Pick<TransportV1ExecutorRequest, "requestId" | "profileVersion" | "targetUrl">,
): RuntimeExecutorResponseOutcome {
  const expectedTargetPath = context.targetUrl === undefined
    ? "/"
    : parseScanTargetUrl(context.targetUrl).targetPath;
  const response = parseTransportV1ExecutorResponse(
    input,
    context.requestId,
    context.profileVersion,
    expectedTargetPath,
  );

  if ("errorCode" in response) {
    return {
      kind: "failure",
      failureCode: response.errorCode === "request_invalid" ? "transport_failed" : response.errorCode,
      ...(response.diagnostic === undefined ? {} : { diagnostic: response.diagnostic }),
      ...(response.failureDiagnostic === undefined ? {} : { failureDiagnostic: response.failureDiagnostic }),
    };
  }

  return { kind: "success", result: response.result };
}
