import assert from "node:assert/strict";
import test from "node:test";
import { POSTGRES_INTEGRATION_STEPS, runPostgresIntegration } from "./run-postgres-integration.mjs";

test("runs provisioner suites separately before restoring runtime roles", () => {
  const names = POSTGRES_INTEGRATION_STEPS.map(({ name }) => name);
  assert.deepEqual(names, [
    "build core",
    "build persistence",
    "development provisioner contract",
    "production provisioner contract",
    "provision runtime roles and schema",
    "provider catalog PostgreSQL integration",
    "scan store PostgreSQL integration",
    "public audit V2 worker persistence",
    "public audit evidence retention PostgreSQL",
    "public audit V2 failure category retention PostgreSQL",
    "public audit report retention with linked jobs PostgreSQL",
    "public audit V2 queue lease PostgreSQL",
    "worker PostgreSQL integration",
    "public audit V2 admission PostgreSQL integration",
    "public audit report link retention journey PostgreSQL",
    "public audit V2 queue consumer PostgreSQL integration",
    "scan admission hostname canonicality PostgreSQL",
    "public audit V2 recent report gate PostgreSQL (migración 101)",
    "public audit V2 queue ahead PostgreSQL (migración 102)",
    "public audit admission hardening PostgreSQL (migración 103)",
    "public audit stale domain purge PostgreSQL (migración 104)",
    "public audit visual evidence PostgreSQL (migración 105)",
    "public audit V2 failure stage PostgreSQL (migración 108)",
    "public audit report rectification PostgreSQL",
    "suppressions reapplied after restore PostgreSQL",
  ]);
  assert.notEqual(
    POSTGRES_INTEGRATION_STEPS[2].args,
    POSTGRES_INTEGRATION_STEPS[3].args,
  );
  assert.equal(POSTGRES_INTEGRATION_STEPS[4].env.DS_DATABASE_NAME,
    "development_security_test_runtime");
  assert.deepEqual(POSTGRES_INTEGRATION_STEPS[7].args.slice(-1), [
    "src/public-audit-v2-worker-store.postgres.spec.ts",
  ]);
  assert.deepEqual(POSTGRES_INTEGRATION_STEPS[8].args.slice(-2), [
    "vitest.postgres.config.ts",
    "src/public-audit-evidence-retention-store.postgres.spec.ts",
  ]);
  assert.deepEqual(POSTGRES_INTEGRATION_STEPS[9].args.slice(-2), [
    "vitest.postgres.config.ts",
    "src/public-audit-failure-category-retention.postgres.spec.ts",
  ]);
  assert.deepEqual(POSTGRES_INTEGRATION_STEPS[10].args.slice(-2), [
    "vitest.postgres.config.ts",
    "src/public-audit-report-retention.postgres.spec.ts",
  ]);
  assert.deepEqual(POSTGRES_INTEGRATION_STEPS[11].args.slice(-2), [
    "vitest.postgres.config.ts",
    "src/public-audit-v2-queue-lease.postgres.spec.ts",
  ]);
  assert.deepEqual(POSTGRES_INTEGRATION_STEPS[12].args.slice(-4), [
    "src/transport-v1-postgres.integration.postgres.spec.ts",
    "src/internal-audit-postgres.integration.postgres.spec.ts",
    "src/scan-job-processor.postgres.spec.ts",
    "src/scan-classic-evidence.postgres.spec.ts",
  ]);
  assert.deepEqual(POSTGRES_INTEGRATION_STEPS[13].args.slice(-2), [
    "vitest.postgres.config.ts",
    "src/public-audit-admission-v2/public-audit-v2-admission.postgres.spec.ts",
  ]);
  assert.deepEqual(POSTGRES_INTEGRATION_STEPS[14].args.slice(-2), [
    "vitest.postgres.config.ts",
    "src/public-audit-read-v2/public-audit-v2-retention-journey.postgres.spec.ts",
  ]);
  assert.deepEqual(POSTGRES_INTEGRATION_STEPS[15].args.slice(-2), [
    "vitest.postgres.config.ts",
    "src/public-audit-v2-queue-consumer.postgres.spec.ts",
  ]);
  assert.deepEqual(POSTGRES_INTEGRATION_STEPS[16].args.slice(-1), [
    "src/scan-admission-hostname.postgres.spec.ts",
  ]);
  assert.deepEqual(POSTGRES_INTEGRATION_STEPS[23].args.slice(-1), [
    "src/public-audit-report-rectification.postgres.spec.ts",
  ]);
  assert.deepEqual(POSTGRES_INTEGRATION_STEPS[24].args.slice(-1), [
    "src/suppression-restore.postgres.spec.ts",
  ]);
});

test("rejects an absent isolated-cluster opt-in before running suites", () => {
  assert.throws(
    () => runPostgresIntegration([], {
      DS_TEST_DATABASE_URL: "postgresql://localhost/development_security_test_admin",
    }),
    { message: "postgres_test_isolation_opt_in_required" },
  );
});

test("rejects a missing database URL before running suites", () => {
  assert.throws(
    () => runPostgresIntegration([], { DS_TEST_POSTGRES_ISOLATED: "1" }),
    { message: "postgres_test_database_url_required" },
  );
});
