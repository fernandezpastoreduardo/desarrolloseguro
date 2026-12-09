import {
  PUBLIC_AUDIT_PHASES_V1,
  type PublicAuditPhaseV1,
  type PublicAuditRunV1,
} from "./public-audit-contract-v1.js";
import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";
import { parsePublicAuditRunWithSourcesV1 } from "./public-audit-run-source-binding-v1.js";
import type {
  PublicAuditSourceRegistryV1,
  PublicAuditSourceV1,
} from "./public-audit-source-registry-v1.js";

export const PUBLIC_AUDIT_LUNA_RESPONSE_VERSION = "public-audit-luna-response-v1" as const;

const RECHECKABLE_CONTROLS = ["DS-DNS-01", "DS-TLS-01", "DS-TLS-02", "DS-HTTP-01", "DS-HDR-01"] as const;

export type PublicAuditLunaToolRequestV1 =
  | {
    kind: "inspect_consent_ui";
  }
  | {
    kind: "recheck_control";
    controlId: (typeof RECHECKABLE_CONTROLS)[number];
    hostname: string;
    phase: PublicAuditPhaseV1;
  }
  | {
    kind: "retrieve_registered_source";
    sourceRef: string;
    version: string;
  };

export type PublicAuditLunaResponseV1 = {
  policyVersion: typeof PUBLIC_AUDIT_LUNA_RESPONSE_VERSION;
  findings: PublicAuditFindingV1[];
  toolRequest: PublicAuditLunaToolRequestV1 | null;
};

/** Validate Luna's structured decision and restrict each requested action to the bound run. */
export function parsePublicAuditLunaResponseV1(
  input: unknown,
  runInput: unknown,
  registry: PublicAuditSourceRegistryV1,
): PublicAuditLunaResponseV1 {
  try {
    if (!isRecord(input) || !hasExactKeys(input, ["policyVersion", "findings", "toolRequest"]) ||
        input.policyVersion !== PUBLIC_AUDIT_LUNA_RESPONSE_VERSION) invalid();
    const bound = parsePublicAuditRunWithSourcesV1(runInput, input.findings, registry);
    return {
      policyVersion: PUBLIC_AUDIT_LUNA_RESPONSE_VERSION,
      findings: bound.findings,
      toolRequest: parseToolRequest(input.toolRequest, bound.run, bound.sources),
    };
  } catch {
    throw new Error("public_audit_luna_response_invalid");
  }
}

function parseToolRequest(
  input: unknown,
  run: PublicAuditRunV1,
  sources: readonly PublicAuditSourceV1[],
): PublicAuditLunaToolRequestV1 | null {
  if (input === null) return null;
  if (!isRecord(input) || typeof input.kind !== "string") invalid();
  if (input.kind === "inspect_consent_ui") {
    if (!hasExactKeys(input, ["kind"])) invalid();
    return { kind: "inspect_consent_ui" };
  }
  if (input.kind === "recheck_control") {
    if (!hasExactKeys(input, ["kind", "controlId", "hostname", "phase"]) ||
        !isOneOf(RECHECKABLE_CONTROLS, input.controlId) ||
        typeof input.hostname !== "string" || !observedHostnames(run).has(input.hostname) ||
        !isOneOf(PUBLIC_AUDIT_PHASES_V1, input.phase)) invalid();
    return {
      kind: "recheck_control",
      controlId: input.controlId,
      hostname: input.hostname,
      phase: input.phase,
    };
  }
  if (input.kind === "retrieve_registered_source") {
    if (!hasExactKeys(input, ["kind", "sourceRef", "version"]) ||
        typeof input.sourceRef !== "string" || typeof input.version !== "string" ||
        !sources.some((source) => source.sourceRef === input.sourceRef && source.version === input.version)) invalid();
    return {
      kind: "retrieve_registered_source",
      sourceRef: input.sourceRef,
      version: input.version,
    };
  }
  return invalid();
}

function observedHostnames(run: PublicAuditRunV1): ReadonlySet<string> {
  return new Set([
    run.hostname,
    run.finalHostname,
    ...run.redirectChain.flatMap(({ fromHostname, toHostname }) => [fromHostname, toHostname]),
  ]);
}

function hasExactKeys(record: Record<string, unknown>, required: readonly string[]): boolean {
  const keys = Object.keys(record);
  return keys.length === required.length && required.every((key) => Object.hasOwn(record, key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOneOf<const T extends readonly string[]>(values: T, value: unknown): value is T[number] {
  return typeof value === "string" && values.includes(value);
}

function invalid(): never {
  throw new Error("invalid_luna_response");
}
