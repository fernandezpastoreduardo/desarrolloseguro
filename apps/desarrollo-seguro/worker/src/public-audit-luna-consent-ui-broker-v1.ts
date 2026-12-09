import {
  parsePublicAuditLunaResponseV1,
  type PublicAuditSourceRegistryV1,
} from "@desarrolloseguro/core";
import type { PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";

export type PublicAuditLunaConsentUiCaptureRequestV1 = {
  runId: string;
  phase: "before_consent";
  signal: AbortSignal;
};

export type PublicAuditLunaConsentUiBrokerDependenciesV1 = {
  captureConsentUi: (request: PublicAuditLunaConsentUiCaptureRequestV1) => Promise<PublicAuditConsentUiCaptureV1>;
};

export type PublicAuditLunaConsentUiBrokerResultV1 =
  | { status: "no_request" }
  | { status: "unsupported_request" }
  | { status: "cancelled" }
  | { status: "capture_unavailable" }
  | { status: "consent_ui_captured"; capture: PublicAuditConsentUiCaptureV1 };

/** Resolves one validated consent inspection against caller-owned run context. */
export function createPublicAuditLunaConsentUiBrokerV1(
  dependencies: PublicAuditLunaConsentUiBrokerDependenciesV1,
): {
  execute(
    responseInput: unknown,
    runInput: unknown,
    registry: PublicAuditSourceRegistryV1,
    signal: AbortSignal,
  ): Promise<PublicAuditLunaConsentUiBrokerResultV1>;
} {
  return {
    async execute(responseInput, runInput, registry, signal) {
      if (!isAbortSignal(signal)) invalid();
      if (signal.aborted) return { status: "cancelled" };

      let response;
      try {
        response = parsePublicAuditLunaResponseV1(responseInput, runInput, registry);
      } catch {
        invalid();
      }

      const request = response.toolRequest;
      if (request === null) return { status: "no_request" };
      if (request.kind !== "inspect_consent_ui") return { status: "unsupported_request" };
      const runId = readRunId(runInput);

      let capture: PublicAuditConsentUiCaptureV1;
      try {
        capture = await dependencies.captureConsentUi({ runId, phase: "before_consent", signal });
      } catch {
        return signal.aborted ? { status: "cancelled" } : { status: "capture_unavailable" };
      }
      if (signal.aborted) return { status: "cancelled" };
      if (capture.phase !== "before_consent" || capture.status === "failed") {
        return { status: "capture_unavailable" };
      }
      return { status: "consent_ui_captured", capture };
    },
  };
}

function readRunId(value: unknown): string {
  if (!isRecord(value) || typeof value.runId !== "string") invalid();
  return value.runId;
}

function isAbortSignal(value: unknown): value is AbortSignal {
  return typeof value === "object" && value !== null && typeof (value as AbortSignal).aborted === "boolean" &&
    typeof (value as AbortSignal).addEventListener === "function" &&
    typeof (value as AbortSignal).removeEventListener === "function";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalid(): never {
  throw new Error("public_audit_luna_consent_ui_broker_input_invalid");
}
