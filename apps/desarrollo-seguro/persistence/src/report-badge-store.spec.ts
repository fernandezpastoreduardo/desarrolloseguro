import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { PostgresReportBadgeStore } from "./report-badge-store.js";

function makeStore(responses: Array<{ rows?: Record<string, unknown>[]; rowCount?: number | null }> = []) {
  const query = vi.fn();
  for (const response of responses) query.mockResolvedValueOnce(response);
  return { store: new PostgresReportBadgeStore({ query } as unknown as Pool), query };
}

const now = new Date("2026-11-30T12:00:00.000Z");
const future = new Date("2026-12-01T12:00:00.000Z");
const currentBadge = {
  badge_hostname: "grumphya.com",
  revoked_at: null,
  current_report_id: "report-1",
  current_report_expires_at: future,
  certification_state: "active",
  certified_report_id: "report-1",
};

describe("PostgresReportBadgeStore", () => {
  it("issues only for the currently certified, unexpired domain report", async () => {
    const { store, query } = makeStore([{ rows: [{}], rowCount: 1 }]);
    const record = { hostname: "grumphya.com", reportId: "report-1", tokenHash: "hash" };

    await expect(store.issueReportBadge(record)).resolves.toBe(true);
    const [sql, parameters] = query.mock.calls[0] as [string, unknown[]];
    expect(parameters).toEqual(["hash", "report-1", "grumphya.com"]);
    expect(sql).toContain("certification.state = 'active'");
    expect(sql).toContain("certification.certified_report_id = reports.id");
    expect(sql).toContain("reports.expires_at > now()");
    expect(sql).toContain("reports.profile_version IN ('domain-v1', 'domain-v2', 'domain-v3', 'domain-v4')");
  });

  it("reports that issuance was rejected when no eligible row was inserted", async () => {
    const { store } = makeStore([{ rows: [], rowCount: 0 }]);
    await expect(store.issueReportBadge({ hostname: "example.net", reportId: "report-1", tokenHash: "hash" }))
      .resolves.toBe(false);
  });

  it("resolves only the two configured Grumphya aliases from recent redirect evidence", async () => {
    const { store, query } = makeStore([{ rows: [{ canonical_hostname: "grumphya.com" }] }]);
    await expect(store.resolveCanonicalHostname("www.grumphya.com")).resolves.toBe("grumphya.com");
    const [sql, parameters] = query.mock.calls[0] as [string, unknown[]];
    expect(parameters).toEqual(["www.grumphya.com"]);
    expect(sql).toContain("reports.expires_at > now()");
    expect(sql).toContain("checks.evidence_json->>'redirectStatusCode' IN ('301', '308')");
    expect(sql).toContain("checks.evidence_json->>'finalHostname' = checks.evidence_json->>'canonicalHostname'");
  });

  it.each([null, "other.example"])("returns null for missing or unsupported canonical hostname %s", async (canonicalHostname) => {
    const rows = canonicalHostname === null ? [] : [{ canonical_hostname: canonicalHostname }];
    const { store } = makeStore([{ rows }]);
    await expect(store.resolveCanonicalHostname("alias.example")).resolves.toBeNull();
  });

  it("verifies a badge only when token, domain, certification and current report all match", async () => {
    const { store, query } = makeStore([{ rows: [currentBadge] }]);
    await expect(store.verifyReportBadge({ hostname: "grumphya.com", reportId: "report-1", tokenHash: "hash", at: now }))
      .resolves.toBe("verified");
    expect(query).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("WHERE badges.token_hash = $1 LIMIT 1"), ["hash"]);
  });

  it("preserves the unknown, revoked and non-current verification outcomes", async () => {
    const cases: Array<{ row: Record<string, unknown> | null; expected: string }> = [
      { row: null, expected: "badge_expired" },
      { row: { ...currentBadge, revoked_at: now }, expected: "badge_revoked" },
      { row: { ...currentBadge, current_report_id: "old-report" }, expected: "report_not_current" },
      { row: { ...currentBadge, certification_state: "suspended" }, expected: "report_not_current" },
      { row: { ...currentBadge, current_report_expires_at: now }, expected: "report_not_current" },
    ];
    for (const { row, expected } of cases) {
      const { store } = makeStore([{ rows: row ? [row] : [] }]);
      await expect(store.verifyReportBadge({ hostname: "grumphya.com", reportId: "report-1", tokenHash: "hash", at: now }))
        .resolves.toBe(expected);
    }
  });

  it("rejects an unverified alias and permits a redirect only when evidence resolves to the badge hostname", async () => {
    const input = { hostname: "grumphya.com", requestedHostname: "www.grumphya.com", reportId: "report-1", tokenHash: "hash", at: now };
    const invalid = makeStore([{ rows: [currentBadge] }, { rows: [] }]);
    await expect(invalid.store.verifyReportBadge(input)).resolves.toBe("redirect_not_valid");

    const validBadge = { ...currentBadge };
    const valid = makeStore([{ rows: [validBadge] }, { rows: [{ canonical_hostname: "grumphya.com" }] }]);
    await expect(valid.store.verifyReportBadge(input)).resolves.toBe("verified");
    expect(valid.query).toHaveBeenCalledTimes(2);
  });

  it("revokes every active badge of the given hostnames and returns how many", async () => {
    const { store, query } = makeStore([{ rows: [{}, {}], rowCount: 2 }]);
    const hostnames = ["grumphya.com", "www.grumphya.com"];

    await expect(store.revokeReportBadgesByHostnames({ hostnames, at: now })).resolves.toBe(2);
    const [sql, parameters] = query.mock.calls[0] as [string, unknown[]];
    expect(parameters).toEqual([hostnames, now]);
    expect(sql).toContain("revoked_at IS NULL");
  });

  it("revokes only a matching active badge and binds all update parameters", async () => {
    const { store, query } = makeStore([{ rows: [{}], rowCount: 1 }]);
    await expect(store.revokeReportBadge({ hostname: "grumphya.com", reportId: "report-1", tokenHash: "hash", at: now }))
      .resolves.toBe(true);
    const [sql, parameters] = query.mock.calls[0] as [string, unknown[]];
    expect(parameters).toEqual(["hash", "grumphya.com", "report-1", now]);
    expect(sql).toContain("revoked_at IS NULL");
  });
});
