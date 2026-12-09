import type {
  PublicAuditConsentUiInterpretationV1,
  PublicAuditSourceRegistryV1,
} from "@desarrolloseguro/core";
import { parsePublicAuditConsentUiInterpretationV1 } from "@desarrolloseguro/core";
import type { PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import {
  createPublicAuditLunaConsentUiBrokerV1,
  type PublicAuditLunaConsentUiCaptureRequestV1,
} from "./public-audit-luna-consent-ui-broker-v1.js";
import { PublicAuditLunaResponsesErrorV1 } from "./public-audit-luna-responses-error-v1.js";

export type PublicAuditLunaConsentUiInspectionDependenciesV1 = {
  captureConsentUi: (request: PublicAuditLunaConsentUiCaptureRequestV1) => Promise<PublicAuditConsentUiCaptureV1>;
  interpret: (capture: PublicAuditConsentUiCaptureV1, options: { signal: AbortSignal }) => Promise<PublicAuditConsentUiInterpretationV1>;
};

export type PublicAuditLunaConsentUiInspectionResultV1 =
  | { status: "no_request" }
  | { status: "unsupported_request" }
  | { status: "cancelled" }
  | { status: "capture_unavailable" }
  | { status: "capture_incomplete"; causeCode: string }
  | { status: "interpretation_unavailable"; causeCode: string }
  | { status: "interpreted"; interpretation: PublicAuditConsentUiInterpretationV1 };

/** Runs the one optional visual inspection after an already received Luna response. */
export function createPublicAuditLunaConsentUiInspectionV1(
  dependencies: PublicAuditLunaConsentUiInspectionDependenciesV1,
): {
  execute(
    responseInput: unknown,
    runInput: unknown,
    registry: PublicAuditSourceRegistryV1,
    signal: AbortSignal,
  ): Promise<PublicAuditLunaConsentUiInspectionResultV1>;
} {
  const broker = createPublicAuditLunaConsentUiBrokerV1({ captureConsentUi: dependencies.captureConsentUi });
  return {
    async execute(responseInput, runInput, registry, signal) {
      const brokerResult = await broker.execute(responseInput, runInput, registry, signal);
      if (brokerResult.status !== "consent_ui_captured") return brokerResult;
      if (signal.aborted) return { status: "cancelled" };
      const capture = brokerResult.capture;
      if (capture.status === "incomplete") {
        return { status: "capture_incomplete", causeCode: capture.causeCode ?? "capture_observation_incomplete" };
      }
      if (capture.status !== "complete" || capture.screenshot === null) return { status: "capture_unavailable" };

      try {
        const untrustedInterpretation = await dependencies.interpret(capture, { signal });
        if (signal.aborted) return { status: "cancelled" };
        let interpretation: PublicAuditConsentUiInterpretationV1;
        try {
          interpretation = parsePublicAuditConsentUiInterpretationV1(untrustedInterpretation, capture);
        } catch {
          throw new PublicAuditLunaResponsesErrorV1("response_invalid");
        }
        return { status: "interpreted", interpretation };
      } catch (error) {
        if (signal.aborted) return { status: "cancelled" };
        return {
          status: "interpretation_unavailable",
          causeCode: error instanceof PublicAuditLunaResponsesErrorV1 ? error.code : "transport",
        };
      }
    },
  };
}
