import {
  parsePublicAuditLunaInputV2,
  type PublicAuditLunaInputV2,
  type PublicAuditModelAdvisoryV2,
} from "@desarrolloseguro/core";
import type { PublicAuditLunaInvestigationFlowResultV2 } from "./public-audit-luna-investigation-flow-v2.js";
import { projectPublicAuditLunaModelAdvisoriesV2 } from "./public-audit-luna-model-advisories-projector-v2.js";

const DEPENDENCY_KEYS = ["flow", "createId"];

export type PublicAuditRunLunaAnalysisDependenciesV2 = {
  flow: {
    execute(manifest: PublicAuditLunaInputV2, signal: AbortSignal): Promise<PublicAuditLunaInvestigationFlowResultV2>;
  };
  createId(): string;
};

export type PublicAuditRunLunaAnalysisResultV2 = {
  status: "completed" | "cancelled";
  manifest: PublicAuditLunaInputV2;
  investigation: PublicAuditLunaInvestigationFlowResultV2;
  modelAdvisories: PublicAuditModelAdvisoryV2[];
};

/** Connects the sanitized Luna investigation flow to its non-scoring report advisory projection. */
export function createPublicAuditRunLunaAnalysisV2(dependencies: PublicAuditRunLunaAnalysisDependenciesV2): {
  execute(manifestInput: unknown, signal: AbortSignal): Promise<PublicAuditRunLunaAnalysisResultV2>;
} {
  validateDependencies(dependencies);
  return {
    async execute(manifestInput, signal) {
      let manifest: PublicAuditLunaInputV2;
      try {
        manifest = parsePublicAuditLunaInputV2(manifestInput);
      } catch {
        throw new Error("public_audit_run_luna_analysis_v2_manifest_invalid");
      }
      if (!isAbortSignal(signal)) throw new Error("public_audit_run_luna_analysis_v2_signal_invalid");

      let investigation: PublicAuditLunaInvestigationFlowResultV2;
      try {
        investigation = await dependencies.flow.execute(manifest, signal);
      } catch {
        throw new Error("public_audit_run_luna_analysis_v2_investigation_failed");
      }
      if (investigation.action === "cancelled") {
        return { status: "cancelled", manifest, investigation, modelAdvisories: [] };
      }

      let modelAdvisories: PublicAuditModelAdvisoryV2[];
      try {
        modelAdvisories = projectPublicAuditLunaModelAdvisoriesV2(
          investigation,
          manifest,
          dependencies.createId,
        );
      } catch {
        throw new Error("public_audit_run_luna_analysis_v2_advisory_projection_failed");
      }
      return { status: "completed", manifest, investigation, modelAdvisories };
    },
  };
}

function validateDependencies(dependencies: PublicAuditRunLunaAnalysisDependenciesV2): void {
  if (!isRecord(dependencies) || !hasExactKeys(dependencies, DEPENDENCY_KEYS) ||
      !isRecord(dependencies.flow) || !hasExactKeys(dependencies.flow, ["execute"]) ||
      typeof dependencies.flow.execute !== "function" || typeof dependencies.createId !== "function") {
    throw new Error("public_audit_run_luna_analysis_v2_dependencies_invalid");
  }
}

function isAbortSignal(value: unknown): value is AbortSignal {
  return typeof value === "object" && value !== null && typeof (value as AbortSignal).aborted === "boolean" &&
    typeof (value as AbortSignal).addEventListener === "function" &&
    typeof (value as AbortSignal).removeEventListener === "function";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Reflect.ownKeys(value);
  return actual.length === keys.length && actual.every((key) => typeof key === "string" && keys.includes(key));
}
