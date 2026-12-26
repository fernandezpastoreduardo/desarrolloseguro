import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { REPORT_ID_PATTERN } from "../public-scan/public-scan.constants.js";

const AUTHORIZED_HOSTNAMES = new Set(["grumphya.com", "www.grumphya.com", "desarrolloseguro.org"]);
const AUTHORIZED_ORIGINS = new Set([
  "https://grumphya.com",
  "https://desarrolloseguro.org",
]);
// Nombres que comparten identidad: revocar uno revoca todos.
const HOSTNAME_ALIASES = [["grumphya.com", "www.grumphya.com"]];
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/u;
const PUBLIC_API_ORIGIN = "https://desarrolloseguro.org";
const ISSUER_TOKEN_REQUIRED = "report_badge_issuer_token_required";
const REPORT_BADGE_NOT_FOUND = "report_badge_not_found";

export type BadgeRecord = {
  hostname: string;
  reportId: string;
  tokenHash: string;
};

export type ReportBadgeStore = {
  resolveCanonicalHostname(hostname: string): Promise<string | null>;
  issue(record: BadgeRecord): Promise<boolean>;
  verify(input: { hostname: string; requestedHostname: string; reportId: string; tokenHash: string; at: Date }): Promise<"verified" | "report_not_current" | "badge_expired" | "badge_revoked" | "redirect_not_valid">;
  revoke(input: { hostname: string; reportId: string; tokenHash: string; at: Date }): Promise<boolean>;
  revokeByHostnames(input: { hostnames: string[]; at: Date }): Promise<number>;
};

export type ReportBadgeConfig = { issuerToken: string | undefined };

@Injectable()
export class ReportBadgeService {
  constructor(
    private readonly store: ReportBadgeStore,
    private readonly config: ReportBadgeConfig = { issuerToken: process.env.DS_BADGE_ISSUER_TOKEN },
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async issue(credential: unknown, hostname: unknown, reportId: unknown): Promise<{ hostname: string; canonicalHostname: string; reportId: string; token: string; verifyUrl: string }> {
    this.authorizeIssuer(credential);
    const requested = validateIdentity(hostname, reportId);
    const identity = { ...requested, hostname: await this.resolveHostname(requested.hostname) };
    const token = randomBytes(32).toString("base64url");
    const created = await this.store.issue({ ...identity, tokenHash: hashToken(token) });
    if (!created) throw new NotFoundException(REPORT_BADGE_NOT_FOUND);
    return {
      ...identity,
      canonicalHostname: identity.hostname,
      token,
      verifyUrl: `${PUBLIC_API_ORIGIN}/desarrollo-seguro/verificar.html#${new URLSearchParams({ token, hostname: identity.hostname, reportId: identity.reportId }).toString()}`,
    };
  }

  async verify(token: unknown, hostname: unknown, reportId: unknown, origin: unknown, fetchSite: unknown): Promise<{ verified: true; hostname: string; canonicalHostname: string; reportId: string } | { verified: false; code: string }> {
    if (typeof token !== "string" || !TOKEN_PATTERN.test(token)) return { verified: false, code: "badge_expired" };
    const isAuthorizedOrigin = typeof origin === "string" && AUTHORIZED_ORIGINS.has(origin);
    const isDirectSameOriginPage = origin === undefined && fetchSite === "same-origin";
    if (!isAuthorizedOrigin && !isDirectSameOriginPage) return { verified: false, code: "hostname_not_authorized" };
    let identity: { hostname: string; reportId: string };
    try { identity = validateIdentity(hostname, reportId); } catch { return { verified: false, code: "hostname_not_authorized" }; }
    try {
      const canonicalHostname = await this.resolveHostname(identity.hostname);
      const result = await this.store.verify({ hostname: canonicalHostname, requestedHostname: identity.hostname, reportId: identity.reportId, tokenHash: hashToken(token), at: this.clock() });
      return result === "verified"
        ? { verified: true, hostname: canonicalHostname, canonicalHostname, reportId: identity.reportId }
        : { verified: false, code: result };
    } catch {
      return { verified: false, code: "network_failure" };
    }
  }

  async revoke(credential: unknown, token: unknown, hostname: unknown, reportId: unknown): Promise<{ revoked: boolean }> {
    this.authorizeIssuer(credential);
    if (typeof token !== "string" || !TOKEN_PATTERN.test(token)) throw new BadRequestException(REPORT_BADGE_NOT_FOUND);
    const requested = validateIdentity(hostname, reportId);
    const identity = { ...requested, hostname: await this.resolveHostname(requested.hostname) };
    const revoked = await this.store.revoke({ ...identity, tokenHash: hashToken(token), at: this.clock() });
    if (!revoked) throw new NotFoundException(REPORT_BADGE_NOT_FOUND);
    return { revoked: true };
  }

  async revokeByHostname(credential: unknown, hostname: unknown): Promise<{ revoked: number }> {
    this.authorizeIssuer(credential);
    if (typeof hostname !== "string" || !AUTHORIZED_HOSTNAMES.has(hostname)) {
      throw new BadRequestException(REPORT_BADGE_NOT_FOUND);
    }
    const hostnames = HOSTNAME_ALIASES.find((aliases) => aliases.includes(hostname)) ?? [hostname];
    return { revoked: await this.store.revokeByHostnames({ hostnames, at: this.clock() }) };
  }

  private authorizeIssuer(credential: unknown): void {
    const expected = this.config.issuerToken;
    if (typeof expected !== "string" || expected.length < 32 || typeof credential !== "string") {
      throw new UnauthorizedException(ISSUER_TOKEN_REQUIRED);
    }
    const expectedDigest = createHash("sha256").update(expected).digest();
    const providedDigest = createHash("sha256").update(credential).digest();
    if (!timingSafeEqual(expectedDigest, providedDigest)) throw new UnauthorizedException(ISSUER_TOKEN_REQUIRED);
  }

  private async resolveHostname(hostname: string): Promise<string> {
    const canonicalHostname = await this.store.resolveCanonicalHostname(hostname);
    return canonicalHostname ?? hostname;
  }
}

function validateIdentity(hostname: unknown, reportId: unknown): { hostname: string; reportId: string } {
  if (typeof hostname !== "string" || !AUTHORIZED_HOSTNAMES.has(hostname) || typeof reportId !== "string" || !REPORT_ID_PATTERN.test(reportId)) {
    throw new BadRequestException(REPORT_BADGE_NOT_FOUND);
  }
  return { hostname, reportId };
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
