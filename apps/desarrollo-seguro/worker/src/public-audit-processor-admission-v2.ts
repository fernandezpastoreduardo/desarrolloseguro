import { normalizeHostname, parseScanTargetUrl } from "@desarrolloseguro/core";
import type { PublicAuditProcessorClaimV2 } from "./public-audit-worker-loop-v2.js";
import type { PublicAuditProcessorV2AdmissionResult } from "./public-audit-processor-v2.js";
import { authorizePrivacyTarget } from "./privacy-egress-policy.js";

const CLAIM_KEYS = ["jobId", "analysisId", "hostname", "profileVersion", "targetUrl", "leaseToken"];
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

export type PublicAuditProcessorAdmissionV2Input = {
  claim: PublicAuditProcessorClaimV2;
  requestId: string;
  signal: AbortSignal;
  deadlineAt: number;
  markCleanupRequired(): void;
};

export type PublicAuditProcessorAdmissionV2Dependencies = {
  now(): number;
};

/** Validates the local public target contract; it performs no lookup, network access, or resource allocation. */
export function createPublicAuditProcessorAdmissionV2(
  dependencies: PublicAuditProcessorAdmissionV2Dependencies,
): { execute(input: PublicAuditProcessorAdmissionV2Input): Promise<PublicAuditProcessorV2AdmissionResult> } {
  if (!isRecord(dependencies) || !hasExactKeys(dependencies, ["now"]) || typeof dependencies.now !== "function") invalid();
  return {
    async execute(input) {
      try {
        validateInput(input);
        const now = dependencies.now();
        if (!Number.isFinite(now) || now < 0 || input.deadlineAt <= now) invalid();

        const target = parseScanTargetUrl(input.claim.targetUrl);
        if (target.targetUrl !== input.claim.targetUrl || target.hostname !== input.claim.hostname) invalid();
        const authorized = authorizePrivacyTarget(input.claim.targetUrl);
        if (authorized.hostname !== input.claim.hostname) invalid();

        return {
          requestedUrl404Context: {
            requestId: input.requestId,
            targetUrl: input.claim.targetUrl,
            openedTargetUrls: {
              reject: input.claim.targetUrl,
              accept_withdraw: input.claim.targetUrl,
            },
          },
        };
      } catch {
        throw new Error("public_audit_processor_admission_v2_rejected");
      }
    },
  };
}

function validateInput(input: unknown): asserts input is PublicAuditProcessorAdmissionV2Input {
  if (!isRecord(input) || !hasExactKeys(input, ["claim", "requestId", "signal", "deadlineAt", "markCleanupRequired"]) ||
      !isRecord(input.claim) || !hasExactKeys(input.claim, CLAIM_KEYS) ||
      typeof input.claim.jobId !== "string" || !UUID_V4.test(input.claim.jobId) ||
      typeof input.claim.analysisId !== "string" || input.claim.jobId !== input.claim.analysisId ||
      !UUID_V4.test(input.claim.analysisId) || typeof input.claim.leaseToken !== "string" ||
      !UUID_V4.test(input.claim.leaseToken) ||
      input.claim.profileVersion !== "public-audit-v1" || typeof input.claim.hostname !== "string" ||
      typeof input.claim.targetUrl !== "string" || !isCanonicalHostname(input.claim.hostname) ||
      typeof input.requestId !== "string" || !UUID_V4.test(input.requestId) || !isAbortSignal(input.signal) || input.signal.aborted ||
      typeof input.deadlineAt !== "number" || !Number.isFinite(input.deadlineAt) || input.deadlineAt <= 0 ||
      typeof input.markCleanupRequired !== "function") invalid();
}

function isCanonicalHostname(hostname: string): boolean {
  try { return normalizeHostname(hostname) === hostname; }
  catch { return false; }
}

function isAbortSignal(value: unknown): value is AbortSignal {
  return isRecord(value) && typeof value.aborted === "boolean" &&
    typeof value.addEventListener === "function" && typeof value.removeEventListener === "function";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null ||
      typeof AbortSignal !== "undefined" && value instanceof AbortSignal);
}

function hasExactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  const keys = Reflect.ownKeys(value);
  return keys.length === expected.length && keys.every((key) => typeof key === "string" && expected.includes(key));
}

function invalid(): never {
  throw new Error("public_audit_processor_admission_v2_rejected");
}
