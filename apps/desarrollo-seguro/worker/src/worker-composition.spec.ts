import { describe, expect, it, vi } from "vitest";

const poolConstructed = vi.fn();
vi.mock("pg", () => ({ Pool: vi.fn(function Pool() { poolConstructed(); return { end: vi.fn(), query: vi.fn() }; }) }));

import { createScanWorker } from "./worker-composition.js";

describe("createScanWorker V2 flag", () => {
  it("aborts startup before opening any resource when V2 is enabled without a real processor", () => {
    expect(() => createScanWorker({ DS_PUBLIC_AUDIT_V2_WORKER_ENABLED: "true" }))
      .toThrow("public_audit_v2_processor_unavailable");
    expect(poolConstructed).not.toHaveBeenCalled();
  });

  it("aborts startup on an invalid flag", () => {
    expect(() => createScanWorker({ DS_PUBLIC_AUDIT_V2_WORKER_ENABLED: "yes" }))
      .toThrow("public_audit_v2_worker_flag_invalid");
    expect(poolConstructed).not.toHaveBeenCalled();
  });
});
