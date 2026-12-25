import { BadRequestException } from "@nestjs/common";
import { normalizeHostname, parseScanTargetUrl } from "@desarrolloseguro/core";
import { REPORT_ID_PATTERN } from "./public-scan.constants.js";

/**
 * Cuerpo de una solicitud de análisis: `targetUrl`. La confirmación `authorized: true` de clientes anteriores se
 * acepta y no se exige; cualquier otro valor o campo se rechaza.
 */
export function isAnalysisRequestBody(value: unknown): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    "targetUrl" in value &&
    Object.entries(value).every(([key, field]) => key === "targetUrl" || (key === "authorized" && field === true))
  );
}

export function normalizeTargetUrl(input: unknown, hostname: string): string {
  let target: ReturnType<typeof parseScanTargetUrl>;
  try {
    target = parseScanTargetUrl(input);
  } catch {
    throw new BadRequestException("invalid_scan_target_url");
  }
  if (target.hostname !== hostname) {
    throw new BadRequestException("scan_target_hostname_mismatch");
  }
  return target.targetUrl;
}

export function normalizeJobId(input: unknown): string {
  if (typeof input !== "string" || !REPORT_ID_PATTERN.test(input)) {
    throw new BadRequestException("invalid_scan_job_id");
  }
  return input;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function normalizeRequestHostname(input: unknown): string {
  try {
    return normalizeHostname(input);
  } catch {
    throw new BadRequestException("invalid_hostname");
  }
}
