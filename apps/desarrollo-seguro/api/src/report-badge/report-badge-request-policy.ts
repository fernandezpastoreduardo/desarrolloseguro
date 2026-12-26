import { BadRequestException } from "@nestjs/common";

export type ReportBadgeIssueBody = {
  hostname: string;
  reportId: string;
};

export type ReportBadgeTokenBody = {
  token: string;
  hostname: string;
  reportId: string;
};

export function readIssueBody(value: unknown): ReportBadgeIssueBody {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new BadRequestException("invalid_report_badge_request");
  }
  const body = value as Record<string, unknown>;
  if (typeof body.hostname !== "string" || typeof body.reportId !== "string") {
    throw new BadRequestException("invalid_report_badge_request");
  }
  return { hostname: body.hostname, reportId: body.reportId };
}

export function readVerifyBody(value: unknown): ReportBadgeTokenBody {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new BadRequestException("invalid_report_badge_verification");
  }
  const body = value as Record<string, unknown>;
  if (
    typeof body.token !== "string" ||
    typeof body.hostname !== "string" ||
    typeof body.reportId !== "string"
  ) {
    throw new BadRequestException("invalid_report_badge_verification");
  }
  return { token: body.token, hostname: body.hostname, reportId: body.reportId };
}

export function readRevokeBody(value: unknown): ReportBadgeTokenBody {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new BadRequestException("invalid_report_badge_revocation");
  }
  const body = value as Record<string, unknown>;
  if (
    typeof body.token !== "string" ||
    typeof body.hostname !== "string" ||
    typeof body.reportId !== "string"
  ) {
    throw new BadRequestException("invalid_report_badge_revocation");
  }
  return { token: body.token, hostname: body.hostname, reportId: body.reportId };
}

export function readDomainRevokeBody(value: unknown): { hostname: string } {
  const hostname = typeof value === "object" && value !== null
    ? (value as Record<string, unknown>).hostname
    : undefined;
  if (typeof hostname !== "string") {
    throw new BadRequestException("invalid_report_badge_revocation");
  }
  return { hostname };
}

export function readBearerToken(value: string | undefined): string | undefined {
  if (!value?.startsWith("Bearer ")) return undefined;
  return value.slice("Bearer ".length);
}
