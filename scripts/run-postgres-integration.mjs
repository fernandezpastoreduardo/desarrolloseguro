import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { validatePostgresTestEnvironment } from "./require-postgres-test-env.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const persistenceFilter = "@desarrolloseguro/persistence";
const vitest = (filter, config, ...specs) => [
  "--filter",
  filter,
  "exec",
  "vitest",
  "run",
  "--config",
  config,
  ...specs,
];

export const POSTGRES_INTEGRATION_STEPS = [
  { name: "build core", args: ["--filter", "@desarrolloseguro/core", "build"] },
  {
    name: "build persistence",
    args: ["--filter", persistenceFilter, "build"],
  },
  {
    name: "development provisioner contract",
    args: vitest(
      persistenceFilter,
      "vitest.postgres.config.ts",
      "src/provision-database.postgres.spec.ts",
    ),
  },
  {
    name: "production provisioner contract",
    args: vitest(
      persistenceFilter,
      "vitest.postgres.config.ts",
      "src/production-provision-database.postgres.spec.ts",
    ),
  },
  {
    name: "provision runtime roles and schema",
    args: ["--filter", persistenceFilter, "provision-database"],
    env: {
      DS_PROVISION_ADMIN_URL: process.env.DS_TEST_DATABASE_URL,
      DS_DATABASE_NAME: "development_security_test_runtime",
      DS_MIGRATOR_PASSWORD: "development-security-migrator-test-only",
      DS_API_PASSWORD: "desarrollo-seguro-api-test-only",
      DS_WORKER_PASSWORD: "desarrollo-seguro-worker-test-only",
      DS_TEST_POSTGRES_ISOLATED: process.env.DS_TEST_POSTGRES_ISOLATED,
    },
  },
  {
    name: "provider catalog PostgreSQL integration",
    args: vitest(
      persistenceFilter,
      "vitest.postgres.config.ts",
      "src/provider-catalog-store.postgres.spec.ts",
    ),
  },
  {
    name: "scan store PostgreSQL integration",
    args: vitest(
      persistenceFilter,
      "vitest.postgres.config.ts",
      "src/scan-store.postgres.spec.ts",
    ),
  },
  {
    name: "public audit V2 worker persistence",
    args: vitest(
      persistenceFilter,
      "vitest.postgres.config.ts",
      "src/public-audit-v2-worker-store.postgres.spec.ts",
    ),
  },
  {
    name: "public audit evidence retention PostgreSQL",
    args: vitest(
      persistenceFilter,
      "vitest.postgres.config.ts",
      "src/public-audit-evidence-retention-store.postgres.spec.ts",
    ),
  },
  {
    name: "public audit V2 failure category retention PostgreSQL",
    args: vitest(
      persistenceFilter,
      "vitest.postgres.config.ts",
      "src/public-audit-failure-category-retention.postgres.spec.ts",
    ),
  },
  {
    name: "public audit report retention with linked jobs PostgreSQL",
    args: vitest(
      persistenceFilter,
      "vitest.postgres.config.ts",
      "src/public-audit-report-retention.postgres.spec.ts",
    ),
  },
  {
    name: "public audit V2 queue lease PostgreSQL",
    args: vitest(
      persistenceFilter,
      "vitest.postgres.config.ts",
      "src/public-audit-v2-queue-lease.postgres.spec.ts",
    ),
  },
  {
    name: "worker PostgreSQL integration",
    args: vitest(
      "@desarrolloseguro/worker",
      "vitest.postgres.config.ts",
      "src/transport-v1-postgres.integration.postgres.spec.ts",
      "src/internal-audit-postgres.integration.postgres.spec.ts",
      "src/scan-job-processor.postgres.spec.ts",
      "src/scan-classic-evidence.postgres.spec.ts",
    ),
  },
  {
    name: "public audit V2 admission PostgreSQL integration",
    args: vitest(
      "@desarrolloseguro/api",
      "vitest.postgres.config.ts",
      "src/public-audit-admission-v2/public-audit-v2-admission.postgres.spec.ts",
    ),
  },
  {
    name: "public audit report link retention journey PostgreSQL",
    args: vitest(
      "@desarrolloseguro/api",
      "vitest.postgres.config.ts",
      "src/public-audit-read-v2/public-audit-v2-retention-journey.postgres.spec.ts",
    ),
  },
  {
    name: "public audit V2 queue consumer PostgreSQL integration",
    args: vitest(
      "@desarrolloseguro/worker",
      "vitest.postgres.config.ts",
      "src/public-audit-v2-queue-consumer.postgres.spec.ts",
    ),
  },
  {
    name: "scan admission hostname canonicality PostgreSQL",
    args: vitest(
      persistenceFilter,
      "vitest.postgres.config.ts",
      "src/scan-admission-hostname.postgres.spec.ts",
    ),
  },
  {
    name: "public audit V2 recent report gate PostgreSQL (migración 101)",
    args: vitest(
      persistenceFilter,
      "vitest.postgres.config.ts",
      "src/public-audit-recent-report.postgres.spec.ts",
    ),
  },
  {
    name: "public audit V2 queue ahead PostgreSQL (migración 102)",
    args: vitest(
      persistenceFilter,
      "vitest.postgres.config.ts",
      "src/public-audit-queue-ahead.postgres.spec.ts",
    ),
  },
  {
    name: "public audit admission hardening PostgreSQL (migración 103)",
    args: vitest(
      persistenceFilter,
      "vitest.postgres.config.ts",
      "src/public-audit-admission-hardening.postgres.spec.ts",
    ),
  },
  {
    name: "public audit stale domain purge PostgreSQL (migración 104)",
    args: vitest(
      persistenceFilter,
      "vitest.postgres.config.ts",
      "src/public-audit-stale-domain-purge.postgres.spec.ts",
    ),
  },
  {
    name: "public audit visual evidence PostgreSQL (migración 105)",
    args: vitest(
      "@desarrolloseguro/worker",
      "vitest.postgres.config.ts",
      "src/public-audit-visual-evidence.postgres.spec.ts",
    ),
  },
  {
    name: "public audit V2 failure stage PostgreSQL (migración 108)",
    args: vitest(
      persistenceFilter,
      "vitest.postgres.config.ts",
      "src/public-audit-failure-stage.postgres.spec.ts",
    ),
  },
  {
    name: "public audit report rectification PostgreSQL",
    args: vitest(
      persistenceFilter,
      "vitest.postgres.config.ts",
      "src/public-audit-report-rectification.postgres.spec.ts",
    ),
  },
  {
    name: "suppressions reapplied after restore PostgreSQL",
    args: vitest(
      persistenceFilter,
      "vitest.postgres.config.ts",
      "src/suppression-restore.postgres.spec.ts",
    ),
  },
];

export function runPostgresIntegration(
  steps = POSTGRES_INTEGRATION_STEPS,
  environment = process.env,
) {
  validatePostgresTestEnvironment(environment);
  for (const step of steps) {
    process.stdout.write(`\n[postgres] ${step.name}\n`);
    const result = spawnSync("pnpm", step.args, {
      cwd: root,
      env: { ...environment, ...step.env },
      stdio: "inherit",
    });
    if (result.error) throw result.error;
    if (result.status !== 0) {
      process.exitCode = result.status ?? 1;
      return;
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    runPostgresIntegration();
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
