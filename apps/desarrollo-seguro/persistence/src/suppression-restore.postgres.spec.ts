import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { Pool, type PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isSafePostgresTestTarget, POSTGRES_TEST_OPT_IN } from "./postgres-test-safety.js";

const ADMIN_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const describePostgres = isSafePostgresTestTarget(ADMIN_DATABASE_URL, process.env[POSTGRES_TEST_OPT_IN])
  ? describe
  : describe.skip;
const SUPPRESSIONS_LIB = fileURLToPath(new URL("../../../../scripts/ops/lib-suppressions.sh", import.meta.url));

function runtimeUrl(): string {
  if (!ADMIN_DATABASE_URL) throw new Error("DS_TEST_DATABASE_URL_required");
  const url = new URL(ADMIN_DATABASE_URL);
  url.pathname = "/development_security_test_runtime";
  return url.toString();
}

/** El SQL que db-backup-restore.sh reaplica por cada entrada del registro. */
function suppressionSql(type: string, id: string, at: string): string {
  return execFileSync("bash", ["-c", '. "$1"; ops_suppression_sql "$2" "$3" "$4"', "suppression", SUPPRESSIONS_LIB, type, id, at], {
    encoding: "utf8",
  });
}

// Spec: agentic-guidelines/desarrollo-seguro/ops-backup-cifrado.md (7, revocaciones de sellos tras restaurar).
// Como en producción: aplica un superusuario que no es el dueño de las tablas, en una sola transacción.
describePostgres.sequential("badge revocations reapplied after a restore PostgreSQL", () => {
  let admin: Pool;

  beforeAll(() => {
    admin = new Pool({ connectionString: runtimeUrl(), max: 1 });
  });

  afterAll(async () => {
    await admin.end();
  });

  /** Sello emitido hace `daysAgo` días, sin caducidad (migración 113). */
  async function seedBadge(client: PoolClient, tokenHash: string, hostname: string, daysAgo: number): Promise<void> {
    await client.query(
      `INSERT INTO public.ds_domains(hostname, enrollment, profile_version)
       VALUES ($1, 'on_demand', 'domain-v4') ON CONFLICT (hostname) DO NOTHING`,
      [hostname],
    );
    await client.query(
      `INSERT INTO public.ds_report_badges(token_hash, hostname, report_id, issued_at)
       VALUES ($1, $2, $3, now() - make_interval(days => $4))`,
      [tokenHash, hostname, randomUUID(), daysAgo],
    );
  }

  it("revokes again the seals revoked after the copy, by seal and by domain, and leaves later seals valid", async () => {
    const client = await admin.connect();
    try {
      // Todo ocurre en una transacción que se deshace.
      await client.query("BEGIN");
      const hostname = `suppression-seal-${randomUUID().replaceAll("-", "")}.example.org`;
      const hash = () => createHash("sha256").update(randomUUID()).digest("hex");
      const [single, before, after, other] = [hash(), hash(), hash(), hash()];
      await seedBadge(client, single, `other-${hostname}`, 5);
      await seedBadge(client, before, hostname, 10);
      await seedBadge(client, after, hostname, 1);
      await seedBadge(client, other, `other-${hostname}`, 5);
      const at = new Date(Date.now() - 3 * 86_400_000).toISOString().replace(/\.\d{3}Z$/u, "Z");
      const registry = suppressionSql("badge_revoked", single, at) + suppressionSql("domain_badges_revoked", hostname, at);

      await client.query(registry);
      await client.query(registry);

      const revoked = await client.query<{ token_hash: string }>(
        "SELECT token_hash FROM public.ds_report_badges WHERE token_hash = ANY($1) AND revoked_at IS NOT NULL",
        [[single, before, after, other]],
      );
      expect(revoked.rows.map((row) => row.token_hash).sort()).toEqual([single, before].sort());
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });
});
