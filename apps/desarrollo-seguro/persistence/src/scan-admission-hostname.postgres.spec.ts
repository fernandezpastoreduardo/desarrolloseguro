import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PostgresScanStore } from "./scan-store.js";
import { runDevelopmentSecurityMigrations } from "./run-migrations.js";
import { isSafePostgresTestTarget } from "./postgres-test-safety.js";

// Recorrido real: un host no canónico no llega a ds_domains ni a ds_scan_jobs
// por ninguna vía de admisión, y los hosts canónicos siguen entrando.
const TEST_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const TEST_POSTGRES_ISOLATED = process.env.DS_TEST_POSTGRES_ISOLATED;
const TEST_PROFILE = "domain-v5";
const VALID_HOSTNAMES = ["d10-valid.example.net", "xn--maana-pta.es"];
const MALFORMED_HOSTNAMES = [
  "Example.NET",
  " d10-valid.example.net ",
  "d10-valid.example.net.",
  "D10-Valid.Example.net",
  "mañana.es",
  "127.0.0.1",
  "example.localhost",
  "https://d10-valid.example.net",
];

const describePostgres = isSafePostgresTestTarget(TEST_DATABASE_URL, TEST_POSTGRES_ISOLATED)
  ? describe
  : describe.skip;

describePostgres.sequential("PostgresScanStore admission hostname canonicality", () => {
  let pool: Pool;
  let store: PostgresScanStore;

  beforeAll(async () => {
    if (!TEST_DATABASE_URL) return;
    pool = new Pool({ connectionString: TEST_DATABASE_URL });
    store = new PostgresScanStore(pool);
    await runDevelopmentSecurityMigrations(pool);
  });

  afterAll(async () => {
    if (pool) await pool.end();
  });

  beforeEach(async () => {
    if (!pool) return;
    await pool.query("TRUNCATE ds_scan_metrics, ds_check_results, ds_scan_runs, ds_scan_jobs, ds_domains CASCADE");
  });

  async function countRows(): Promise<{ domains: number; jobs: number }> {
    const result = await pool.query<{ domains: number; jobs: number }>(
      `SELECT (SELECT count(*)::int FROM ds_domains) AS domains,
              (SELECT count(*)::int FROM ds_scan_jobs) AS jobs`,
    );
    return result.rows[0]!;
  }

  it.each(MALFORMED_HOSTNAMES)("does not insert the malformed hostname %j through any admission path", async (hostname) => {
    await expect(store.ensureDomain(hostname, "on_demand", TEST_PROFILE))
      .rejects.toMatchObject({ code: "scan_hostname_not_canonical" });
    await expect(store.ensureFreshScan({ hostname, profileVersion: TEST_PROFILE, trigger: "requested" }))
      .rejects.toMatchObject({ code: "scan_hostname_not_canonical" });
    await expect(store.requestOnDemandScan(hostname))
      .rejects.toMatchObject({ code: "scan_hostname_not_canonical" });
    await expect(store.requestOnDemandScan(hostname, `https://${hostname.trim().replace(/\.$/u, "")}/`))
      .rejects.toMatchObject({ code: "scan_hostname_not_canonical" });
    expect(await countRows()).toEqual({ domains: 0, jobs: 0 });
  });

  it("keeps admitting canonical hostnames end to end after the malformed attempts", async () => {
    for (const hostname of MALFORMED_HOSTNAMES) {
      await expect(store.ensureDomain(hostname, "on_demand", TEST_PROFILE)).rejects.toThrow();
    }
    expect(await countRows()).toEqual({ domains: 0, jobs: 0 });

    for (const hostname of VALID_HOSTNAMES) {
      await expect(store.ensureDomain(hostname, "on_demand", TEST_PROFILE)).resolves.toBeUndefined();
      const queued = await store.ensureFreshScan({ hostname, profileVersion: TEST_PROFILE, trigger: "requested" });
      expect(queued.kind).toBe("queued");
    }

    await expect(store.requestOnDemandScan(VALID_HOSTNAMES[0]!)).resolves.toBeDefined();

    const domains = await pool.query<{ hostname: string }>("SELECT hostname FROM ds_domains ORDER BY hostname");
    expect(domains.rows.map((row) => row.hostname)).toEqual([...VALID_HOSTNAMES].sort());
    const jobs = await pool.query<{ hostname: string }>("SELECT DISTINCT hostname FROM ds_scan_jobs ORDER BY hostname");
    expect(jobs.rows.map((row) => row.hostname)).toEqual([...VALID_HOSTNAMES].sort());
  });
});
