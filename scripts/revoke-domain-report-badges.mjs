import { pathToFileURL } from "node:url";
import { readBadgeIssuerToken } from "./issue-report-badge.mjs";

const DOMAIN_REVOCATION_URL =
  "https://desarrolloseguro.org/api/desarrollo-seguro/v1/badges/domain-revocation";
const HOSTNAMES = ["grumphya.com", "www.grumphya.com", "desarrolloseguro.org"];

export async function revokeDomainReportBadges(hostname, issuerToken, fetchImpl = fetch) {
  if (!HOSTNAMES.includes(hostname) || typeof issuerToken !== "string" || issuerToken.length < 32) {
    throw new Error("invalid_report_badge_revocation_input");
  }
  const response = await fetchImpl(DOMAIN_REVOCATION_URL, {
    method: "POST",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${issuerToken}`,
      "Content-Type": "application/json",
    },
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
    body: JSON.stringify({ hostname }),
  });
  if (!response.ok) throw new Error(`report_badge_revocation_failed_${response.status}`);
  const payload = await response.json();
  if (!Number.isInteger(payload?.revoked)) throw new Error("invalid_report_badge_revocation_response");
  return payload;
}

async function main() {
  const hostname = process.argv[2];
  if (!HOSTNAMES.includes(hostname)) {
    throw new Error("usage: node scripts/revoke-domain-report-badges.mjs <hostname>");
  }
  const result = await revokeDomainReportBadges(hostname, await readBadgeIssuerToken());
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    const code = error instanceof Error && /^[a-z][a-z0-9_]*$/u.test(error.message)
      ? error.message
      : "report_badge_revocation_failed";
    process.stderr.write(`${code}\n`);
    process.exitCode = 1;
  });
}
