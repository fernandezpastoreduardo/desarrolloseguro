import type {
  PublicAuditRunV2,
  PublicAuditPublishedEvidenceV1,
  PublicAuditCaptureDeterministicFactsV2,
} from "@desarrolloseguro/core";
import { requireValidatedPublicAuditCaptureBundleV2 } from "./public-audit-capture-bundle-v2.js";
import {
  assemblePublicAuditRunV2,
  type PublicAuditRunAssemblerV2Input,
} from "./public-audit-run-assembler-v2.js";
import { projectPublicAuditRunEvidenceV2 } from "./public-audit-run-evidence-projection-v2.js";

const INPUT_KEYS = [
  "bundle", "navigationEvents", "runId", "hostname", "startedAt", "completedAt", "status", "profileVersion",
  "deterministicRulesVersion", "lunaModelVersion", "stages", "consentStates", "sources", "observations", "coverage",
];
const OPTIONAL_INPUT_KEYS = ["transportHttpHomepage"];

export type PublicAuditRunComposerV2Input = Omit<
  PublicAuditRunAssemblerV2Input,
  "navigationEvents" | "deterministicMeasurements"
> & {
  navigationEvents: unknown;
  /** Hechos `transport_http_homepage` (tarea 2 del hallazgo B). Ausente: la run no cambia. */
  transportHttpHomepage?: readonly unknown[];
};

export type PublicAuditRunComposerV2Result = {
  run: PublicAuditRunV2;
  captureFacts: PublicAuditCaptureDeterministicFactsV2;
  evidence: PublicAuditPublishedEvidenceV1[];
  recipientObservationStatus: "unknown";
  dataFlows: [];
};

/** Composes one correlated capture bundle into the validated Run and its published deterministic evidence. */
export function composePublicAuditRunV2(input: PublicAuditRunComposerV2Input): PublicAuditRunComposerV2Result {
  try {
    if (!isRecord(input) || !hasExactKeys(input, INPUT_KEYS, OPTIONAL_INPUT_KEYS)) invalid();
    const { transportHttpHomepage, ...assemblerFields } = input;
    const bundle = requireValidatedPublicAuditCaptureBundleV2(input.bundle);
    const projection = projectPublicAuditRunEvidenceV2({
      bundle,
      navigationEvents: input.navigationEvents,
      startedAt: input.startedAt,
      completedAt: input.completedAt,
      ...(transportHttpHomepage === undefined ? {} : { transportHttpHomepage }),
    });
    const runInput: PublicAuditRunAssemblerV2Input = {
      ...assemblerFields,
      navigationEvents: projection.navigationEvents,
      deterministicMeasurements: projection.deterministicMeasurements,
    };
    const run = assemblePublicAuditRunV2(runInput);
    return {
      run,
      captureFacts: bundle.deterministicFacts,
      evidence: projection.evidence,
      recipientObservationStatus: projection.recipientObservationStatus,
      dataFlows: projection.dataFlows,
    };
  } catch {
    throw new Error("public_audit_run_composer_v2_invalid");
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

/** Claves exigidas más las opcionales presentes; una clave opcional nunca se añade vacía. */
function hasExactKeys(value: Record<string, unknown>, keys: readonly string[], optional: readonly string[] = []): boolean {
  const actual = Reflect.ownKeys(value);
  return actual.every((key) => typeof key === "string" && (keys.includes(key) || optional.includes(key))) &&
    keys.every((key) => Object.hasOwn(value, key));
}

function invalid(): never {
  throw new Error("public_audit_run_composer_v2_invalid");
}
