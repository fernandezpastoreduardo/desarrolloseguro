import {
  parseScanTargetUrl,
} from "@desarrolloseguro/core";
import type { PublicDomainSnapshot, PublicScanReport } from "./scan-store.js";

export type ReadPublicScanDomainSnapshot = (
  hostname: string,
  targetPath: string | null,
  normalizedTargetUrl: string | null,
) => Promise<PublicDomainSnapshot | null>;

export class PublicScanDomainResolver {
  constructor(private readonly readDomain: ReadPublicScanDomainSnapshot) {}

  async read(
    hostname: string,
    targetUrl?: string,
    resolveAlias = true,
  ): Promise<PublicDomainSnapshot | null> {
    const parsedTarget = targetUrl === undefined ? null : parseScanTargetUrl(targetUrl);
    if (parsedTarget && parsedTarget.hostname !== hostname) throw new Error("invalid_scan_target_url");
    const normalizedTargetUrl = parsedTarget?.targetUrl ?? null;
    const targetPath = parsedTarget?.targetPath ?? null;
    const snapshot = await this.readDomain(hostname, targetPath, normalizedTargetUrl);
    if (!snapshot) return null;
    const report = snapshot.lastReport;
    if (!resolveAlias || targetUrl !== undefined || !report) return snapshot;
    const redirect = readVerifiedCanonicalRedirect(report, hostname);
    if (!redirect) return snapshot;
    const canonicalSnapshot = await this.read(redirect.canonicalHostname);
    if (canonicalSnapshot) {
      return {
        ...canonicalSnapshot,
        hostname,
        hostnameResolution: redirect,
      };
    }
    return {
      ...snapshot,
      lastReport: null,
      hostnameResolution: redirect,
    };
  }
}

function readVerifiedCanonicalRedirect(
  report: PublicScanReport,
  requestedHostname: string,
): NonNullable<PublicDomainSnapshot["hostnameResolution"]> | null {
  if (report.expiresAt.getTime() <= Date.now()) return null;
  const check = report.checks.find((item) =>
    item.controlId === "DS-HTTP-01" && item.method === "GET",
  );
  const evidence = check?.evidence;
  if (
    !evidence ||
    evidence.requestedHostname !== requestedHostname ||
    evidence.canonicalHostname !== evidence.finalHostname ||
    evidence.redirectFromHostname !== requestedHostname ||
    evidence.redirectToHostname !== evidence.canonicalHostname ||
    (evidence.redirectStatusCode !== 301 && evidence.redirectStatusCode !== 308) ||
    typeof evidence.finalHostname !== "string" ||
    typeof evidence.redirectFromHostname !== "string" ||
    typeof evidence.redirectToHostname !== "string" ||
    typeof evidence.canonicalHostname !== "string" ||
    typeof evidence.statusCode !== "number" ||
    evidence.statusCode < 100 || evidence.statusCode > 599 ||
    evidence.finalHostname === requestedHostname
  ) return null;
  return {
    observedReportId: report.id,
    requestedHostname,
    canonicalHostname: evidence.canonicalHostname,
    statusCode: evidence.redirectStatusCode,
    responseStatusCode: evidence.statusCode as number,
    fromHostname: evidence.redirectFromHostname,
    toHostname: evidence.redirectToHostname,
  };
}
