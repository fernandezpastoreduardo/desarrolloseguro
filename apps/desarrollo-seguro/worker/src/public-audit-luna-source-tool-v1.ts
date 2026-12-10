import {
  buildPublicAuditLunaInputV1,
  parsePublicAuditLunaResponseV1,
  type PublicAuditSourceReferenceV1,
  type PublicAuditSourceRegistryV1,
} from "@desarrolloseguro/core";
import {
  createPublicAuditRegisteredSourceReaderV1,
  type PublicAuditRegisteredSourceReadRequestV1,
  type PublicAuditRegisteredSourceReadResultV1,
} from "./public-audit-registered-source-reader-v1.js";
import { buildPublicAuditLunaSourceContextV1 } from "./public-audit-luna-source-context-v1.js";

export type PublicAuditLunaSourceToolBrokerDependenciesV1 = {
  readSource?: (request: PublicAuditRegisteredSourceReadRequestV1) => Promise<PublicAuditRegisteredSourceReadResultV1>;
};

export type PublicAuditLunaSourceToolBrokerResultV1 =
  | { status: "no_request" }
  | { status: "source_retrieved"; source: Extract<PublicAuditRegisteredSourceReadResultV1, { status: "retrieved" }> }
  | { status: "source_unavailable"; reason: Exclude<Extract<PublicAuditRegisteredSourceReadResultV1, { status: "unavailable" }>["reason"], "request_cancelled"> }
  | { status: "unsupported_request" }
  | { status: "cancelled" };

/** Executes one already-validated registered-source request; never accepts a destination. */
export function createPublicAuditLunaSourceToolBrokerV1(
  dependencies: PublicAuditLunaSourceToolBrokerDependenciesV1 = {},
): {
  execute(
    responseInput: unknown,
    runInput: unknown,
    registry: PublicAuditSourceRegistryV1,
    signal: AbortSignal,
  ): Promise<PublicAuditLunaSourceToolBrokerResultV1>;
} {
  const defaultReader = createPublicAuditRegisteredSourceReaderV1();
  const readSource = dependencies.readSource ?? defaultReader;

  return {
    async execute(responseInput, runInput, registry, signal) {
      if (!isAbortSignal(signal)) invalid();
      if (signal.aborted) return { status: "cancelled" };

      let response;
      let runSources: PublicAuditSourceReferenceV1[];
      try {
        response = parsePublicAuditLunaResponseV1(responseInput, runInput, registry);
        const context = buildPublicAuditLunaInput(runInput, registry);
        runSources = context.sources.map(({ sourceRef, version }) => ({ sourceRef, version }));
      } catch {
        invalid();
      }

      const request = response.toolRequest;
      if (request === null) return { status: "no_request" };
      if (request.kind !== "retrieve_registered_source") return { status: "unsupported_request" };
      if (!runSources.some(({ sourceRef, version }) =>
        sourceRef === request.sourceRef && version === request.version)) invalid();

      let result: PublicAuditRegisteredSourceReadResultV1;
      try {
        result = await readSource({
          sourceRef: request.sourceRef,
          version: request.version,
          runSources,
          signal,
        });
      } catch {
        return signal.aborted
          ? { status: "cancelled" }
          : { status: "source_unavailable", reason: "auditor_error" };
      }

      if (signal.aborted) return { status: "cancelled" };
      try {
        buildPublicAuditLunaSourceContextV1(runInput, registry, result);
      } catch {
        return { status: "source_unavailable", reason: "auditor_error" };
      }
      if (result.status === "retrieved") return { status: "source_retrieved", source: result };
      if (result.reason === "request_cancelled") return { status: "cancelled" };
      return { status: "source_unavailable", reason: result.reason };
    },
  };
}

function buildPublicAuditLunaInput(runInput: unknown, registry: PublicAuditSourceRegistryV1) {
  return buildPublicAuditLunaInputV1(runInput, registry);
}

function isAbortSignal(value: unknown): value is AbortSignal {
  return typeof value === "object" && value !== null && typeof (value as AbortSignal).aborted === "boolean" &&
    typeof (value as AbortSignal).addEventListener === "function" &&
    typeof (value as AbortSignal).removeEventListener === "function";
}

function invalid(): never {
  throw new Error("public_audit_luna_source_tool_input_invalid");
}
