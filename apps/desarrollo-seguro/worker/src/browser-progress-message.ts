import type { PublicAuditProgressEvent } from "@desarrolloseguro/core";

export function isBrowserProgressMessage(value: unknown): value is {
  progressEvent: PublicAuditProgressEvent;
} {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const message = value as Record<string, unknown>;
  if (message.protocolVersion !== 1 || typeof message.requestId !== "string") return false;
  const event = message.progressEvent;
  if (typeof event !== "object" || event === null || Array.isArray(event)) return false;
  const candidate = event as Record<string, unknown>;
  return ["ethics", "privacy", "security", "performance"].includes(String(candidate.aspect)) &&
    (candidate.state === "running" || candidate.state === "complete");
}
