import type { Pool, PoolClient, QueryResult } from "pg";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  assertMigrationOrder,
  DEVELOPMENT_SECURITY_MIGRATION_COUNT,
  runDevelopmentSecurityMigrations,
} from "./run-migrations.js";

describe("runDevelopmentSecurityMigrations", () => {
  let pool: Pool;
  let query: ReturnType<typeof vi.fn>;
  let release: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    query = vi.fn(async (statement: string): Promise<QueryResult> => {
      if (statement.startsWith("SELECT version FROM ds_schema_migrations")) {
        return { rows: [], rowCount: 0, command: "SELECT", oid: 0, fields: [] };
      }
      return { rows: [], rowCount: 1, command: "OK", oid: 0, fields: [] };
    });
    release = vi.fn();
    const client = { query, release } as unknown as PoolClient;
    pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pool;
  });

  it("applies and records every registered migration in one transaction", async () => {
    await runDevelopmentSecurityMigrations(pool);

    const migrationChecks = query.mock.calls.filter(([statement]) =>
      String(statement).startsWith("SELECT version FROM ds_schema_migrations"),
    );
    const migrationRecords = query.mock.calls.filter(([statement]) =>
      String(statement).startsWith("INSERT INTO ds_schema_migrations"),
    );

    expect(migrationChecks).toHaveLength(DEVELOPMENT_SECURITY_MIGRATION_COUNT);
    expect(migrationRecords).toHaveLength(DEVELOPMENT_SECURITY_MIGRATION_COUNT);
    expect(migrationRecords.at(-1)?.[1]).toEqual([
      "115_public_audit_inactivity_keeps_reports",
    ]);
    expect(query).toHaveBeenCalledWith("BEGIN");
    expect(query).toHaveBeenCalledWith("COMMIT");
    expect(release).toHaveBeenCalledOnce();
  });

  it("skips migrations already recorded in the schema ledger", async () => {
    query.mockImplementation(async (statement: string): Promise<QueryResult> => {
      if (statement.startsWith("SELECT version FROM ds_schema_migrations")) {
        return { rows: [{ version: "already_applied" }], rowCount: 1, command: "SELECT", oid: 0, fields: [] };
      }
      return { rows: [], rowCount: 1, command: "OK", oid: 0, fields: [] };
    });

    await runDevelopmentSecurityMigrations(pool);

    expect(query.mock.calls.filter(([statement]) =>
      String(statement).startsWith("INSERT INTO ds_schema_migrations"),
    )).toHaveLength(0);
    expect(query).toHaveBeenCalledWith("COMMIT");
    expect(release).toHaveBeenCalledOnce();
  });

  it("accepts the registry as shipped (strictly increasing, no duplicates)", () => {
    expect(() => assertMigrationOrder([
      { version: "099_a", file: "099_a.sql" },
      { version: "103_b", file: "103_b.sql" },
      { version: "110_c", file: "110_c.sql" },
    ])).not.toThrow();
  });

  it("fails with a clear message when the registry is not strictly increasing", () => {
    expect(() => assertMigrationOrder([
      { version: "105_b", file: "105_b.sql" },
      { version: "103_a", file: "103_a.sql" },
    ])).toThrow(/migration_registry_out_of_order: 103_a \(after 105_b\)/);
  });

  it("accepts the legacy entry deployed after 074 (070_temporary_fresh_report_refresh)", () => {
    expect(() => assertMigrationOrder([
      { version: "074_runtime_broker_startup_diagnostics", file: "074_runtime_broker_startup_diagnostics.sql" },
      { version: "070_temporary_fresh_report_refresh", file: "070_temporary_fresh_report_refresh.sql" },
      { version: "075_generic_www_redirect_evidence", file: "075_generic_www_redirect_evidence.sql" },
    ])).not.toThrow();
  });

  it("still rejects a new entry that goes back below the baseline after the legacy one", () => {
    expect(() => assertMigrationOrder([
      { version: "074_runtime_broker_startup_diagnostics", file: "074_runtime_broker_startup_diagnostics.sql" },
      { version: "070_temporary_fresh_report_refresh", file: "070_temporary_fresh_report_refresh.sql" },
      { version: "073_new_entry", file: "073_new_entry.sql" },
    ])).toThrow(/migration_registry_out_of_order: 073_new_entry \(after 074_runtime_broker_startup_diagnostics\)/);
  });

  it("fails with a clear message when a version is registered twice", () => {
    expect(() => assertMigrationOrder([
      { version: "103_a", file: "103_a.sql" },
      { version: "103_a", file: "103_a.sql" },
    ])).toThrow(/migration_registry_duplicate: 103_a/);
  });

  it("fails when the file name does not match the version", () => {
    expect(() => assertMigrationOrder([
      { version: "103_a", file: "104_a.sql" },
    ])).toThrow(/migration_registry_file_mismatch: 103_a/);
  });

  it("applies a pending lower-numbered migration after a higher one was already applied (second batch)", async () => {
    // Production ledger: 110 was applied in an earlier batch; 106 and 107 are still pending.
    const alreadyApplied = new Set(["110_public_audit_summary_coverage"]);
    query.mockImplementation(async (statement: string, params?: unknown[]): Promise<QueryResult> => {
      if (statement.startsWith("SELECT version FROM ds_schema_migrations")) {
        const version = String(params?.[0]);
        const found = alreadyApplied.has(version);
        return { rows: found ? [{ version }] : [], rowCount: found ? 1 : 0, command: "SELECT", oid: 0, fields: [] };
      }
      return { rows: [], rowCount: 1, command: "OK", oid: 0, fields: [] };
    });

    await runDevelopmentSecurityMigrations(pool);

    const inserted = query.mock.calls
      .filter(([statement]) => String(statement).startsWith("INSERT INTO ds_schema_migrations"))
      .map(([, params]) => (params as string[])[0]);
    expect(inserted).toContain("106_public_audit_report_retention");
    expect(inserted).toContain("107_public_audit_report_retention_hold");
    expect(inserted).not.toContain("110_public_audit_summary_coverage");
    expect(query).toHaveBeenCalledWith("COMMIT");
  });

  it("rolls back and releases the client when a migration fails", async () => {
    query.mockImplementation(async (statement: string): Promise<QueryResult> => {
      if (statement.startsWith("SELECT version FROM ds_schema_migrations")) {
        return { rows: [], rowCount: 0, command: "SELECT", oid: 0, fields: [] };
      }
      if (statement.includes("CREATE TABLE IF NOT EXISTS ds_scan_jobs")) {
        throw new Error("migration_failed");
      }
      return { rows: [], rowCount: 1, command: "OK", oid: 0, fields: [] };
    });

    await expect(runDevelopmentSecurityMigrations(pool)).rejects.toThrow("migration_failed");

    expect(query).toHaveBeenCalledWith("ROLLBACK");
    expect(release).toHaveBeenCalledOnce();
  });
});
