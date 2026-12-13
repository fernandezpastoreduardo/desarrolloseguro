import { describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import type { PublicAuditCausalValidationV2 } from "@desarrolloseguro/persistence/public-audit-reports";
import {
  createPublicAuditWorkerCompositionV2,
  type PublicAuditWorkerCompositionDependenciesV2,
} from "./public-audit-worker-composition-v2.js";

const causalValidation: PublicAuditCausalValidationV2 = {
  causalRuleRefs: Object.freeze(["requested_url_unavailable_404_v1"]),
  validateCausalGroup: () => true,
};

describe("createPublicAuditWorkerCompositionV2", () => {
  it("leaves the public loop disabled without constructing public stores or processor", () => {
    const createJobStore = vi.fn();
    const createReportStore = vi.fn();
    const createProcessor = vi.fn();
    const createLoop = vi.fn();

    const composition = createPublicAuditWorkerCompositionV2({ enabled: false }, {
      createJobStore, createReportStore, createProcessor, createLoop,
    } as unknown as PublicAuditWorkerCompositionDependenciesV2);

    expect(composition).toBeNull();
    expect(createJobStore).not.toHaveBeenCalled();
    expect(createReportStore).not.toHaveBeenCalled();
    expect(createProcessor).not.toHaveBeenCalled();
    expect(createLoop).not.toHaveBeenCalled();
  });

  it("wires only public stores and trusted causal validation into one V2 loop", async () => {
    const events: string[] = [];
    const pool = { query: vi.fn() } as unknown as Pool;
    const jobStore = { claimNext: vi.fn() };
    const reportStore = { publishV2UnderLease: vi.fn() };
    const processor = vi.fn(() => ({ execute: vi.fn() }));
    const loop = { run: vi.fn(async () => { events.push("run"); }) };
    let composedDependencies: unknown;
    const createJobStore = vi.fn(() => { events.push("job-store"); return jobStore; });
    const createReportStore = vi.fn(() => { events.push("report-store"); return reportStore; });
    const createLoop = vi.fn((dependencies) => {
      events.push("loop");
      composedDependencies = dependencies;
      return loop;
    });
    const dependencies = {
      pool,
      causalValidation,
      createProcessor: processor,
      createJobStore,
      createReportStore,
      createLoop,
      loopOptions: { idleDelayMs: 17 },
    } as unknown as PublicAuditWorkerCompositionDependenciesV2;

    const composition = createPublicAuditWorkerCompositionV2({ enabled: true }, dependencies);
    expect(composition).not.toBeNull();
    expect(events).toEqual(["job-store", "report-store", "loop"]);
    expect(createJobStore).toHaveBeenCalledWith(pool);
    expect(createReportStore).toHaveBeenCalledWith(pool);
    expect(composedDependencies).toEqual(expect.objectContaining({
      jobStore,
      reportStore,
      causalValidation,
      createProcessor: processor,
      idleDelayMs: 17,
    }));
    expect(processor).not.toHaveBeenCalled();

    await composition!.run(new AbortController().signal);
    expect(events.at(-1)).toBe("run");
  });

  it("fails closed when enabled without the trusted causal validator", () => {
    expect(() => createPublicAuditWorkerCompositionV2({ enabled: true }, {
      pool: {} as Pool,
      createProcessor: () => ({ execute: vi.fn() }),
    } as PublicAuditWorkerCompositionDependenciesV2)).toThrow("public_audit_worker_composition_v2_configuration_invalid");
  });
});
