import {
  parsePublicAuditNavigationEventsV1,
  type PublicAuditDeterministicMeasurementsV1,
  type PublicAuditNavigationEventsV1,
  type PublicAuditPublishedEvidenceV1,
} from "@desarrolloseguro/core";
import {
  requireValidatedPublicAuditCaptureBundleV2,
  type PublicAuditCaptureBundleV2,
} from "./public-audit-capture-bundle-v2.js";
import { projectPublicAuditDeterministicMeasurementsV2 } from "./public-audit-deterministic-measurements-projector-v2.js";
import { projectPublicAuditPublishedEvidenceV2 } from "./public-audit-published-evidence-projector-v2.js";

const INPUT_KEYS = ["bundle", "navigationEvents", "startedAt", "completedAt"];
const OPTIONAL_INPUT_KEYS = ["transportHttpHomepage"];

export type PublicAuditRunEvidenceProjectionV2Input = {
  bundle: PublicAuditCaptureBundleV2;
  navigationEvents: unknown;
  startedAt: string;
  completedAt: string;
  /** Hechos `transport_http_homepage` (tarea 2 del hallazgo B). Ausente: las mediciones no cambian. */
  transportHttpHomepage?: readonly unknown[];
};

export type PublicAuditRunEvidenceProjectionV2 = {
  navigationEvents: PublicAuditNavigationEventsV1;
  deterministicMeasurements: PublicAuditDeterministicMeasurementsV1;
  evidence: PublicAuditPublishedEvidenceV1[];
  recipientObservationStatus: "unknown";
  dataFlows: [];
};

/** Composes validated capture facts into the measurements and public evidence used by a V2 report. */
export function projectPublicAuditRunEvidenceV2(
  input: PublicAuditRunEvidenceProjectionV2Input,
): PublicAuditRunEvidenceProjectionV2 {
  try {
    if (!isRecord(input) || !hasExactKeys(input, INPUT_KEYS, OPTIONAL_INPUT_KEYS) || !isCanonicalUtc(input.startedAt) ||
        !isCanonicalUtc(input.completedAt) || Date.parse(input.startedAt) > Date.parse(input.completedAt)) invalid();
    const bundle = requireValidatedPublicAuditCaptureBundleV2(input.bundle);
    const navigationEvents = parsePublicAuditNavigationEventsV1(input.navigationEvents, {
      requestedHostname: bundle.requestedHostname,
      startedAt: input.startedAt,
      completedAt: input.completedAt,
    });
    const deterministicMeasurements = projectPublicAuditDeterministicMeasurementsV2({
      startedAt: input.startedAt,
      completedAt: input.completedAt,
      facts: bundle.deterministicFacts,
      navigationEvents,
      ...(input.transportHttpHomepage === undefined ? {} : { transportHttpHomepage: input.transportHttpHomepage }),
    });
    const publishedEvidence = projectPublicAuditPublishedEvidenceV2(
      bundle.deterministicFacts,
      deterministicMeasurements,
    );
    return {
      navigationEvents,
      deterministicMeasurements,
      evidence: publishedEvidence.evidence,
      recipientObservationStatus: "unknown",
      dataFlows: [],
    };
  } catch {
    throw new Error("public_audit_run_evidence_projection_v2_invalid");
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[], optional: readonly string[] = []): boolean {
  const actual = Reflect.ownKeys(value);
  return actual.every((key) => typeof key === "string" && (keys.includes(key) || optional.includes(key))) &&
    keys.every((key) => Object.hasOwn(value, key));
}

function isCanonicalUtc(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

function invalid(): never {
  throw new Error("public_audit_run_evidence_projection_v2_invalid");
}
