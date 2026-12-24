import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { PostgresScanAdmissionStore } from "./scan-admission-store.js";

function makeStore(rows: Record<string, unknown>[] = []) {
  const query = vi.fn().mockResolvedValue({ rows });
  return { store: new PostgresScanAdmissionStore({ query } as unknown as Pool), query };
}

describe("PostgresScanAdmissionStore", () => {
  it("creates a domain with the supplied enrollment and profile", async () => {
    const { store, query } = makeStore();
    await expect(store.ensureDomain("example.net", "on_demand", "domain-v5")).resolves.toBeUndefined();
    expect(query).toHaveBeenCalledWith(
      `INSERT INTO ds_domains(hostname, enrollment, profile_version)
       VALUES($1, $2, $3)
       ON CONFLICT(hostname) DO NOTHING`,
      ["example.net", "on_demand", "domain-v5"],
    );
  });

  it.each([
    [{ outcome: "cached", entity_id: "report-id" }, { kind: "cached", reportId: "report-id" }],
    [{ outcome: "queued", entity_id: "job-id" }, { kind: "queued", jobId: "job-id" }],
    [{ outcome: "running", entity_id: "job-id" }, { kind: "running", jobId: "job-id" }],
    [{ outcome: "rate_limited", entity_id: null }, { kind: "rate_limited" }],
    [{ outcome: "capacity_reached", entity_id: null }, { kind: "capacity_reached" }],
    [{ outcome: "unavailable", entity_id: null }, { kind: "unavailable" }],
  ])("maps SQL admission %#", async (row, expected) => {
    const { store } = makeStore([row]);
    await expect(store.ensureFreshScan({
      hostname: "example.net",
      profileVersion: "domain-v5",
      trigger: "requested",
    })).resolves.toEqual(expected);
  });

  it("uses the unchanged fresh-admission function and arguments", async () => {
    const { store, query } = makeStore([{ outcome: "queued", entity_id: "job-id" }]);
    await store.ensureFreshScan({ hostname: "example.net", profileVersion: "domain-v5", trigger: "requested" });
    expect(query).toHaveBeenCalledWith(
      "SELECT outcome, entity_id FROM ds_ensure_fresh_scan($1, $2, $3)",
      ["example.net", "domain-v5", "requested"],
    );
  });

  it("keeps the hostname-only on-demand admission contract", async () => {
    const { store, query } = makeStore([{ outcome: "queued", entity_id: "job-id" }]);
    await expect(store.requestOnDemandScan("example.net")).resolves.toEqual({ kind: "queued", jobId: "job-id" });
    expect(query).toHaveBeenCalledWith("SELECT outcome, entity_id FROM ds_request_on_demand_scan($1)", ["example.net"]);
  });

  it("preserves URL path and query for target admission", async () => {
    const { store, query } = makeStore([{ outcome: "queued", entity_id: "job-id" }]);
    await expect(store.requestOnDemandScan("example.net", "https://example.net/jobs?ref=apply"))
      .resolves.toEqual({ kind: "queued", jobId: "job-id" });
    expect(query).toHaveBeenCalledWith(
      "SELECT outcome, entity_id FROM ds_request_on_demand_target_scan($1, $2)",
      ["example.net", "https://example.net/jobs?ref=apply"],
    );
  });

  it("rejects a URL that belongs to another hostname before querying", async () => {
    const { store, query } = makeStore();
    await expect(store.requestOnDemandTargetScan("example.net", "https://other.net/jobs"))
      .rejects.toThrow("invalid_scan_target_url");
    expect(query).not.toHaveBeenCalled();
  });

  it("preserves missing and invalid admission diagnostics", async () => {
    const missing = makeStore();
    await expect(missing.store.ensureFreshScan({
      hostname: "example.net", profileVersion: "domain-v5", trigger: "requested",
    })).rejects.toThrow("scan_admission_result_missing");

    const invalid = makeStore([{ outcome: "queued", entity_id: null }]);
    await expect(invalid.store.ensureFreshScan({
      hostname: "example.net", profileVersion: "domain-v5", trigger: "requested",
    })).rejects.toThrow("invalid_scan_admission_result");
  });

  it.each([
    "Example.NET",
    " example.net ",
    "example.net.",
    "EXAMPLE.net",
    "mañana.es",
    "127.0.0.1",
    "example",
    "",
    "example.net/path",
    "example.localhost",
  ])("rejects non-canonical hostname %j before querying (ensureDomain)", async (hostname) => {
    const { store, query } = makeStore();
    await expect(store.ensureDomain(hostname, "on_demand", "domain-v5"))
      .rejects.toMatchObject({ name: "ScanHostnameError", code: "scan_hostname_not_canonical" });
    expect(query).not.toHaveBeenCalled();
  });

  it("rejects a non-canonical hostname before the fresh-scan function (ensureFreshScan)", async () => {
    const { store, query } = makeStore([{ outcome: "queued", entity_id: "job-id" }]);
    await expect(store.ensureFreshScan({
      hostname: "Example.NET.", profileVersion: "domain-v5", trigger: "requested",
    })).rejects.toMatchObject({ code: "scan_hostname_not_canonical" });
    expect(query).not.toHaveBeenCalled();
  });

  it("rejects a non-canonical hostname before the on-demand functions", async () => {
    const { store, query } = makeStore([{ outcome: "queued", entity_id: "job-id" }]);
    await expect(store.requestOnDemandScan("EXAMPLE.net"))
      .rejects.toMatchObject({ code: "scan_hostname_not_canonical" });
    await expect(store.requestOnDemandTargetScan("example.net.", "https://example.net/jobs"))
      .rejects.toMatchObject({ code: "scan_hostname_not_canonical" });
    expect(query).not.toHaveBeenCalled();
  });
});
