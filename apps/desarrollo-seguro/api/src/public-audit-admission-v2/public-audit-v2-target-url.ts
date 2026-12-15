import { BadRequestException } from "@nestjs/common";
import { parseScanTargetUrl } from "@desarrolloseguro/core";

/** V2 admission analyses a domain, so only the root URL of the route hostname is accepted. */
export function validatePublicAuditV2TargetUrl(input: unknown, hostname: string): string {
  let target: ReturnType<typeof parseScanTargetUrl>;
  try {
    target = parseScanTargetUrl(input);
  } catch {
    throw new BadRequestException("invalid_public_audit_v2_request");
  }
  if (target.hostname !== hostname) {
    throw new BadRequestException("public_audit_v2_target_hostname_mismatch");
  }
  if (typeof input !== "string" || input.includes("?") || input.includes("#") || target.targetPath !== "/") {
    throw new BadRequestException("invalid_public_audit_v2_request");
  }
  return target.targetUrl;
}
