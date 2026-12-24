import { Pool } from "pg";
import { describe, expect, it } from "vitest";
import { isSafePostgresTestTarget, POSTGRES_TEST_OPT_IN } from "./postgres-test-safety.js";
import {
  DEVELOPMENT_SECURITY_MIGRATION_COUNT,
  runDevelopmentSecurityMigrations,
} from "./run-migrations.js";

// Integración PostgreSQL: el runner real contra una base efímera de pruebas (DS_TEST_DATABASE_URL), con el mismo
// control de seguridad que el resto de *.postgres.spec.ts. Sin la variable o sin la opción de aislamiento, se omite.
const DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const describePostgres = isSafePostgresTestTarget(DATABASE_URL, process.env[POSTGRES_TEST_OPT_IN])
  ? describe
  : describe.skip;

// Hueco del registro: 100 (FC1) entre 099 y 106, y 106/107 de main. 101-105 no están registradas.
const GAP_VERSIONS = [
  "100_public_audit_failure_category_closed_paths",
  "106_public_audit_failure_stage",
  "107_public_audit_recent_report_gate",
] as const;

async function ledger(pool: Pool): Promise<string[]> {
  const result = await pool.query<{ version: string }>(
    "SELECT version FROM ds_schema_migrations ORDER BY version",
  );
  return result.rows.map((row) => row.version);
}

// Los roles son de clúster y sobreviven a DROP SCHEMA. Las migraciones dan GRANT a ds_read y ds_worker; el
// aprovisionador los crea como NOLOGIN (ensureRole de provision-database.ts). Aquí se crean igual, si faltan.
const MIGRATION_ROLES = ["ds_read", "ds_worker", "ds_api", "ds_migrator"] as const;

async function resetSchema(pool: Pool): Promise<void> {
  for (const role of MIGRATION_ROLES) {
    await pool.query(
      `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${role}') THEN CREATE ROLE ${role} NOLOGIN; END IF; END $$`,
    );
  }
  await pool.query("DROP SCHEMA IF EXISTS public CASCADE");
  await pool.query("CREATE SCHEMA public");
}

describePostgres.sequential("runDevelopmentSecurityMigrations en PostgreSQL 19 efímero", () => {
  it("aplica el registro completo sobre una base vacía; una segunda ejecución no aplica nada", async () => {
    const pool = new Pool({ connectionString: DATABASE_URL });
    try {
      await resetSchema(pool);

      await runDevelopmentSecurityMigrations(pool);
      const afterFirst = await ledger(pool);
      expect(afterFirst).toHaveLength(DEVELOPMENT_SECURITY_MIGRATION_COUNT);
      for (const version of GAP_VERSIONS) expect(afterFirst).toContain(version);

      await runDevelopmentSecurityMigrations(pool);
      expect(await ledger(pool)).toEqual(afterFirst);
    } finally {
      await pool.end();
    }
  });

  it("aplica incrementalmente sobre una base que ya tiene 099 y no tiene 100, 106 ni 107", async () => {
    const pool = new Pool({ connectionString: DATABASE_URL });
    try {
      await resetSchema(pool);
      await runDevelopmentSecurityMigrations(pool);

      // Estado «base con 099»: sin 100/106/107 en el registro y sin la columna que añade 106.
      // 100 y 107 son CREATE OR REPLACE de funciones (repetibles); 106 usa ADD COLUMN IF NOT EXISTS.
      await pool.query("DELETE FROM ds_schema_migrations WHERE version = ANY($1)", [[...GAP_VERSIONS]]);
      await pool.query("ALTER TABLE public.ds_public_audit_jobs DROP COLUMN IF EXISTS failure_stage CASCADE");
      const before = await ledger(pool);
      expect(before).toHaveLength(DEVELOPMENT_SECURITY_MIGRATION_COUNT - GAP_VERSIONS.length);

      await runDevelopmentSecurityMigrations(pool);

      const after = await ledger(pool);
      expect(after).toHaveLength(DEVELOPMENT_SECURITY_MIGRATION_COUNT);
      for (const version of GAP_VERSIONS) expect(after).toContain(version);
      const column = await pool.query(
        "SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ds_public_audit_jobs' AND column_name = 'failure_stage'",
      );
      expect(column.rowCount).toBe(1);
    } finally {
      await pool.end();
    }
  });
});
