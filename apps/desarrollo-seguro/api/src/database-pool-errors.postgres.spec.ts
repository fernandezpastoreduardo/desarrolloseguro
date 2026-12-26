import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { isSafePostgresTestTarget, POSTGRES_TEST_OPT_IN } from "@desarrolloseguro/persistence/postgres-test-safety";
import { DevelopmentSecurityDatabase } from "./development-security-api.module.js";

const TEST_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;

const describePostgres = isSafePostgresTestTarget(TEST_DATABASE_URL, process.env[POSTGRES_TEST_OPT_IN])
  ? describe
  : describe.skip;

describePostgres("base de datos de la API cuando PostgreSQL termina la conexión", () => {
  let admin: Pool;

  beforeAll(() => {
    admin = new Pool({ connectionString: TEST_DATABASE_URL, max: 1 });
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    await admin.end();
  });

  it("sigue viva, registra el corte y vuelve a conectar", async () => {
    vi.stubEnv("DS_DATABASE_URL", TEST_DATABASE_URL);
    const stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    const database = new DevelopmentSecurityDatabase();
    const backend = () => database.pool.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
    const first = (await backend()).rows[0]!.pid;

    await admin.query("SELECT pg_terminate_backend($1)", [first]);

    await vi.waitFor(() => expect(stderr.mock.calls.join("")).toContain("ds_database_pool_error"), { timeout: 10_000 });
    expect((await backend()).rows[0]!.pid).not.toBe(first);
    await database.onApplicationShutdown();
  });
});
