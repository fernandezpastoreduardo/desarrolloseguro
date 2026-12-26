import assert from "node:assert/strict";
import { issueReportBadge } from "./issue-report-badge.mjs";
import { revokeDomainReportBadges } from "./revoke-domain-report-badges.mjs";

const reportId = "8d140e17-68d6-489a-b451-7e87408187ae";
const issuerToken = "private-issuer-token-that-is-at-least-32-characters";
const publicToken = "A".repeat(43);
let observedRequest;

const result = await issueReportBadge(reportId, issuerToken, async (url, options) => {
  observedRequest = { url, options };
  return {
    ok: true,
    json: async () => ({
      hostname: "grumphya.com",
      canonicalHostname: "grumphya.com",
      reportId,
      token: publicToken,
      verifyUrl: `https://desarrolloseguro.org/desarrollo-seguro/verificar.html#token=${publicToken}&hostname=grumphya.com&reportId=${reportId}`,
    }),
  };
});

assert.equal(result.token, publicToken);
assert.equal(observedRequest.url, "https://desarrolloseguro.org/api/desarrollo-seguro/v1/badges");
assert.equal(observedRequest.options.cache, "no-store");
assert.equal(observedRequest.options.credentials, "omit");
assert.equal(observedRequest.options.headers.Authorization, `Bearer ${issuerToken}`);
assert.equal(observedRequest.options.body, JSON.stringify({ hostname: "grumphya.com", reportId }));
assert.doesNotMatch(observedRequest.url, /private-issuer-token/u);

const dsBadge = await issueReportBadge(reportId, issuerToken, async (_url, options) => {
  assert.equal(options.body, JSON.stringify({ hostname: "desarrolloseguro.org", reportId }));
  return {
    ok: true,
    json: async () => ({
      hostname: "desarrolloseguro.org",
      canonicalHostname: "desarrolloseguro.org",
      reportId,
      token: publicToken,
      verifyUrl: `https://desarrolloseguro.org/desarrollo-seguro/verificar.html#token=${publicToken}&hostname=desarrolloseguro.org&reportId=${reportId}`,
    }),
  };
}, "desarrolloseguro.org");
assert.equal(dsBadge.hostname, "desarrolloseguro.org");

await assert.rejects(
  issueReportBadge("not-a-report-id", issuerToken, async () => { throw new Error("fetch_must_not_run"); }),
  { message: "invalid_report_badge_issue_input" },
);
await assert.rejects(
  issueReportBadge(reportId, "too-short", async () => { throw new Error("fetch_must_not_run"); }),
  { message: "invalid_report_badge_issue_input" },
);

await assert.rejects(
  issueReportBadge(reportId, issuerToken, async () => { throw new Error("fetch_must_not_run"); }, "attacker.example"),
  { message: "invalid_report_badge_issue_input" },
);

await assert.rejects(
  issueReportBadge(reportId, issuerToken, async () => ({
    ok: true,
    json: async () => ({ ...result, hostname: "attacker.example" }),
  })),
  { message: "invalid_report_badge_issue_response" },
);

let revocationRequest;
assert.deepEqual(await revokeDomainReportBadges("grumphya.com", issuerToken, async (url, options) => {
  revocationRequest = { url, options };
  return { ok: true, json: async () => ({ revoked: 2 }) };
}), { revoked: 2 });
assert.equal(revocationRequest.url, "https://desarrolloseguro.org/api/desarrollo-seguro/v1/badges/domain-revocation");
assert.equal(revocationRequest.options.headers.Authorization, `Bearer ${issuerToken}`);
assert.equal(revocationRequest.options.body, JSON.stringify({ hostname: "grumphya.com" }));
await assert.rejects(
  revokeDomainReportBadges("attacker.example", issuerToken, async () => { throw new Error("fetch_must_not_run"); }),
  { message: "invalid_report_badge_revocation_input" },
);
await assert.rejects(
  revokeDomainReportBadges("grumphya.com", issuerToken, async () => ({ ok: false, status: 429 })),
  { message: "report_badge_revocation_failed_429" },
);

process.stdout.write("Report badge issuer policy passed.\n");
