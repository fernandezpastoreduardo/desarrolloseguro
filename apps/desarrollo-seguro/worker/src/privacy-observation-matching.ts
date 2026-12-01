import { isThirdPartyPrivacyHost } from "@desarrolloseguro/core";
import { PRIVACY_KNOWLEDGE_RULES } from "./privacy-knowledge-catalog.js";
import { matchPrivacySignal, type PrivacyKnowledgeMatch } from "./privacy-knowledge-base.js";
import type { PrivacyBrowserFlowObservation } from "./privacy-browser-observer.js";

export function matchCookie(name: string, domain: string, corroboratingHostnames: readonly string[]): PrivacyKnowledgeMatch[] {
  return matchPrivacySignal({
    signalType: "cookie_name",
    value: name,
    observedHostname: domain,
    corroboratingHostnames,
  }, PRIVACY_KNOWLEDGE_RULES);
}

export function matchRequestHost(hostname: string): PrivacyKnowledgeMatch[] {
  return matchPrivacySignal({ signalType: "request_host", value: hostname, observedHostname: hostname }, PRIVACY_KNOWLEDGE_RULES);
}

export function cookieCorroboratingHosts(flow: PrivacyBrowserFlowObservation): string[] {
  return [...new Set([
    ...flow.completedHostsAfterChoice,
    ...flow.phaseEvidence.networkRequests
      .filter(({ blockedByAudit, phaseAtStart }) => blockedByAudit && phaseAtStart !== "after_policy_link")
      .map(({ hostname }) => hostname),
  ])];
}

export function thirdPartyHosts(requestedHostname: string, hostnames: readonly string[]): string[] {
  return [...new Set(hostnames.filter((hostname) => isThirdPartyPrivacyHost(requestedHostname, hostname)))];
}

export function isConfirmedMatch(match: PrivacyKnowledgeMatch): boolean {
  return match.classification === "confirmed" && match.confidence === "high";
}

export function isConsentMatch(match: PrivacyKnowledgeMatch): boolean {
  return match.classification === "confirmed" && match.category === "consent";
}

export function isSafeHostname(value: string): boolean {
  let normalized = value;
  while (normalized.startsWith(".")) normalized = normalized.slice(1);
  while (normalized.endsWith(".")) normalized = normalized.slice(0, -1);
  return normalized.length <= 253 && /^[a-z0-9.-]+$/iu.test(normalized);
}

export function normalizeHostname(value: string): string {
  let normalized = value.toLowerCase();
  while (normalized.startsWith(".")) normalized = normalized.slice(1);
  while (normalized.endsWith(".")) normalized = normalized.slice(0, -1);
  return normalized;
}

export function isCleanText(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 31 || code === 127) return false;
  }
  return true;
}
