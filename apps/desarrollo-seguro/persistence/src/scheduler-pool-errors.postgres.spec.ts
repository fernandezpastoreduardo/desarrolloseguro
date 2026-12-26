import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { runCertificationSchedulerEntry } from "./certification-scheduler.js";
import { isSafePostgresTestTarget, POSTGRES_TEST_OPT_IN } from "./postgres-test-safety.js";
import { runRetentionSchedulerEntry } from "./retention-scheduler.js";

const TEST_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
// Solo para superar la validación de la configuración: el pool real se crea contra la base de pruebas.
const CONFIGURED_URL =
  "postgresql://ds_retention:synthetic@development-security-database:5432/desarrollo_seguro";

const describePostgres = isSafePostgresTestTarget(TEST_DATABASE_URL, process.env[POSTGRES_TEST_OPT_IN])
  ? describe
  : describe.skip;

describePostgres("planificadores cuando PostgreSQL termina su conexión", () => {
  let directory: string;
  let admin: Pool;

  beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), "ds-pool-errors-"));
    writeFileSync(join(directory, "url"), `${CONFIGURED_URL}\n`, { mode: 0o600 });
    admin = new Pool({ connectionString: TEST_DATABASE_URL, max: 1 });
  });

  afterAll(async () => {
    await admin.end();
    rmSync(directory, { recursive: true, force: true });
  });

  describe.each([
    ["retention_scheduler", runRetentionSchedulerEntry, "retention_cycle"],
    ["certification_scheduler", runCertificationSchedulerEntry, "certification_audit_cycle"],
  ] as const)("%s cuando PostgreSQL termina su conexión", (processName, runEntry, cycle) => {
    it("sigue vivo y registra el corte sin datos de conexión", async () => {
      const applicationName = `ds-test-${processName}`;
      const controller = new AbortController();
      const lines: string[] = [];
      const pool = new Pool({ connectionString: TEST_DATABASE_URL, max: 1, application_name: applicationName });
      const exit = runEntry(
        { DS_RETENTION_DATABASE_URL_FILE: join(directory, "url") },
        {
          signal: controller.signal,
          stdout: (line) => lines.push(line),
          stderr: (line) => lines.push(line),
          createPool: () => pool,
        },
      );
      await vi.waitFor(() => expect(lines.join("")).toContain(cycle), { timeout: 10_000 });
      // Una consulta fallida descarta su conexión; esta correcta deja una en reposo, haya o no esquema.
      await pool.query("SELECT 1");

      const terminated = await admin.query(
        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = $1",
        [applicationName],
      );
      expect(terminated.rowCount).toBe(1);

      await vi.waitFor(() => expect(lines.join("")).toContain("ds_database_pool_error"), { timeout: 10_000 });
      const line = lines.find((candidate) => candidate.includes("ds_database_pool_error")) ?? "";
      expect(JSON.parse(line)).toMatchObject({
        process: processName, connectionState: "idle", cause: "server_error", code: "57P01",
      });
      expect(line).not.toMatch(/postgres(ql)?:|password|127\.0\.0\.1|development_security/u);

      controller.abort();
      await expect(exit).resolves.toBe(0);
    });
  });
});
