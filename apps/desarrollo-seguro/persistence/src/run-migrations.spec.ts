import { readFile } from "node:fs/promises";
import type { Pool, PoolClient, QueryResult } from "pg";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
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

describe("seal migration number", () => {
  it("registers the seal without expiry as 113, the name INT5C uses", async () => {
    const source = await readFile(new URL("./run-migrations.ts", import.meta.url), "utf8");

    expect(source).toContain('version: "113_report_badge_without_expiry", file: "113_report_badge_without_expiry.sql"');
    expect(source).not.toContain("114_report_badge_without_expiry");
  });
});
