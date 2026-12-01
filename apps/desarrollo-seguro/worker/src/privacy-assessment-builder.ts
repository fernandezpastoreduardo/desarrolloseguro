import {
  assessPrivacy,
  PRIVACY_EXCESS_THRESHOLDS,
  type PrivacyAssessment,
  type PrivacyCriterionId,
  type PrivacySeverity,
} from "@desarrolloseguro/core";
import {
  cookieCorroboratingHosts,
  isConfirmedMatch,
  isConsentMatch,
  matchCookie,
  matchRequestHost,
  thirdPartyHosts,
} from "./privacy-observation-matching.js";
import { projectCookieAuditEvidence, projectPublicPrivacyEvidence } from "./privacy-evidence-projection.js";
import type { PrivacyBrowserFlowObservation, PrivacyBrowserObservation } from "./privacy-browser-observer.js";

export { getObservedPublicServices } from "./privacy-observed-services.js";

type Finding = { id: string; severity: PrivacySeverity; confidence: "confirmed" | "unknown" };
type Criterion = { id: PrivacyCriterionId; status: "evaluated" | "unknown" | "not_applicable"; findings: Finding[] };

/** Converts bounded browser observations into the published v1 privacy score. */
export function assessPrivacyObservation(observation: PrivacyBrowserObservation): PrivacyAssessment {
  const initial = assessInitialActivity(observation);
  const excess = assessContextualExcess(observation);
  const parity = assessChoiceParity(observation.initial);
  const rejection = assessRejection(observation);
  const vendorControls = assessVendorControls(observation);
  const evidence = projectPublicPrivacyEvidence(observation);
  const cookieAudit = projectCookieAuditEvidence(observation);
  return assessPrivacy({ criteria: [initial, excess, parity, rejection, vendorControls], evidence: { ...evidence, cookieAudit } });
}

function assessInitialActivity(observation: PrivacyBrowserObservation): Criterion {
  const flow = observation.initial;
  if (flow.status !== "evaluated" || !flow.cookieReadComplete || !flow.storageReadComplete) {
    return criterion("preference-before-tracking", "unknown");
  }
  const thirdPartyAttempts = thirdPartyHosts(observation.hostname, flow.signalHostsAfterChoice);
  const completedHosts = thirdPartyHosts(observation.hostname, flow.completedHostsAfterChoice);
  const completedHostSet = new Set(completedHosts);
  const blockedHosts = new Set(flow.phaseEvidence.networkRequests
    .filter(({ blockedByAudit, phaseAtStart }) => blockedByAudit && phaseAtStart === "before_choice")
    .map(({ hostname }) => hostname));
  const findings: Finding[] = [];
  for (const [index, hostname] of thirdPartyAttempts.entries()) {
    const matches = matchRequestHost(hostname);
    if (matches.some(isConsentMatch)) continue;
    if (!completedHostSet.has(hostname) && blockedHosts.has(hostname) && matches.some(isConfirmedMatch)) {
      for (const match of matches.filter(isConfirmedMatch)) findings.push(finding(`initial-blocked-host-attempt:${match.ruleId}:${index}`, "medium"));
    } else if (!completedHostSet.has(hostname)) {
      findings.push(finding(`initial-request-unconfirmed:${index}`, "low", "unknown"));
    } else if (matches.some(isConfirmedMatch)) {
      for (const match of matches.filter(isConfirmedMatch)) findings.push(finding(`initial-host:${match.ruleId}`, "high"));
    } else {
      findings.push(finding(`initial-host-unclassified:${index}`, "low", "unknown"));
    }
  }

  const initialCookies = flow.phaseEvidence.beforeChoice?.cookieReadComplete
    ? flow.phaseEvidence.beforeChoice.cookies
    : flow.cookiesAfterChoice;
  for (const [index, cookie] of initialCookies.entries()) {
    const matches = matchCookie(cookie.name, cookie.domain, cookieCorroboratingHosts(flow));
    const confirmed = matches.filter(isConfirmedMatch);
    if (matches.some(isConsentMatch)) continue;
    if (confirmed.length > 0) {
      findings.push(...confirmed.map(({ ruleId }) => finding(`initial-cookie:${ruleId}:${index}`, "medium")));
    } else {
      findings.push(finding(`initial-cookie-unclassified:${index}`, "low", "unknown"));
    }
  }
  for (const [index] of flow.storageKeysAfterChoice.entries()) findings.push(finding(`initial-storage-unclassified:${index}`, "low", "unknown"));
  return { ...criterion("preference-before-tracking", "evaluated"), findings };
}

function assessContextualExcess(observation: PrivacyBrowserObservation): Criterion {
  if (observation.initial.consentPromptDetected === false) return criterion("contextual-excess", "not_applicable");
  const flow = observation.accept;
  if (flow.status !== "evaluated" || !flow.cookieReadComplete || !flow.storageReadComplete) {
    return criterion("contextual-excess", "unknown");
  }
  const confirmed = flow.cookiesAfterChoice.flatMap((cookie) =>
    matchCookie(cookie.name, cookie.domain, cookieCorroboratingHosts(flow))
      .filter((match) => isConfirmedMatch(match) && !isConsentMatch(match))
      .map((match) => ({ ...match, cookieName: cookie.name })),
  );
  const findings: Finding[] = [];
  for (const [index, cookie] of flow.cookiesAfterChoice.entries()) {
    const matches = matchCookie(cookie.name, cookie.domain, cookieCorroboratingHosts(flow));
    if (!matches.some(isConfirmedMatch) && !matches.some(isConsentMatch)) {
      findings.push(finding(`accepted-cookie-unclassified:${index}`, "low", "unknown"));
    }
  }
  for (const [index] of flow.storageKeysAfterChoice.entries()) findings.push(finding(`accepted-storage-unclassified:${index}`, "low", "unknown"));
  const perProviderPurpose = new Map<string, Set<string>>();
  const perPurpose = new Map<string, Set<string>>();
  for (const item of confirmed) {
    const group = `${item.provider}\0${item.purpose}`;
    const providerCookies = perProviderPurpose.get(group) ?? new Set<string>();
    providerCookies.add(item.cookieName);
    perProviderPurpose.set(group, providerCookies);
    const purposeCookies = perPurpose.get(item.purpose) ?? new Set<string>();
    purposeCookies.add(`${item.provider}\0${item.cookieName}`);
    perPurpose.set(item.purpose, purposeCookies);
  }
  for (const [group, cookies] of perProviderPurpose) {
    if (cookies.size > PRIVACY_EXCESS_THRESHOLDS.cookiesPerProviderAndPurpose) findings.push(finding(`excess-provider:${group}`, "high"));
  }
  for (const [purpose, cookies] of perPurpose) {
    if (cookies.size > PRIVACY_EXCESS_THRESHOLDS.cookiesPerPurpose) findings.push(finding(`excess-purpose:${purpose}`, "high"));
  }
  return { ...criterion("contextual-excess", "evaluated"), findings };
}

function assessChoiceParity(flow: PrivacyBrowserFlowObservation): Criterion {
  if (flow.consentPromptDetected === false) return criterion("choice-parity", "not_applicable");
  if (flow.consentPromptDetected !== true || !flow.pageLoaded ||
      flow.acceptVisibleAtFirstLayer === null || flow.rejectVisibleAtFirstLayer === null ||
      flow.actionsToAccept === null || flow.actionsToReject === null) {
    return criterion("choice-parity", "unknown");
  }
  const findings: Finding[] = [];
  if (flow.acceptVisibleAtFirstLayer !== flow.rejectVisibleAtFirstLayer) {
    findings.push(finding("choice-visibility-differs", "high"));
  }
  if (flow.actionsToAccept !== flow.actionsToReject) {
    findings.push(finding("choice-action-count-differs", "medium"));
  }
  return { ...criterion("choice-parity", "evaluated"), findings };
}

function assessRejection(observation: PrivacyBrowserObservation): Criterion {
  if (observation.initial.consentPromptDetected === false) return criterion("rejection-persistence", "not_applicable");
  const flow = observation.reject;
  if (flow.status !== "evaluated" || flow.rejectionPersistedAfterReload === null ||
      !flow.cookieReadComplete || !flow.storageReadComplete) {
    return criterion("rejection-persistence", "unknown");
  }
  const confirmedHosts = thirdPartyHosts(observation.hostname, flow.completedHostsAfterChoice)
    .flatMap((hostname) => matchRequestHost(hostname))
    .filter((match) => isConfirmedMatch(match) && !isConsentMatch(match));
  const confirmedCookies = flow.cookiesAfterChoice.flatMap((cookie) =>
    matchCookie(cookie.name, cookie.domain, cookieCorroboratingHosts(flow))
      .filter((match) => isConfirmedMatch(match) && !isConsentMatch(match)),
  );
  const findings: Finding[] = [];
  if (!flow.rejectionPersistedAfterReload) findings.push(finding("rejection-not-persisted", "high"));
  for (const match of [...confirmedHosts, ...confirmedCookies]) {
    findings.push(finding(`rejected-provider-active:${match.ruleId}`, "high"));
  }
  for (const [index, cookie] of flow.cookiesAfterChoice.entries()) {
    const matches = matchCookie(cookie.name, cookie.domain, cookieCorroboratingHosts(flow));
    if (!matches.some(isConfirmedMatch) && !matches.some(isConsentMatch)) {
      findings.push(finding(`rejected-cookie-unclassified:${index}`, "low", "unknown"));
    }
  }
  for (const [index] of flow.storageKeysAfterChoice.entries()) findings.push(finding(`rejected-storage-unclassified:${index}`, "low", "unknown"));
  return { ...criterion("rejection-persistence", "evaluated"), findings };
}

function assessVendorControls(observation: PrivacyBrowserObservation): Criterion {
  if (observation.initial.consentPromptDetected === false) return criterion("vendor-controls", "not_applicable");
  if (observation.initial.consentPromptDetected !== true) return criterion("vendor-controls", "unknown");
  if (observation.vendorControlCoverage !== "complete" || observation.vendorControls.length === 0 ||
      observation.vendorControls.some(({ status, disabled, persistedDisabled }) =>
        status !== "evaluated" || disabled !== true || persistedDisabled !== true)) {
    return {
      ...criterion("vendor-controls", "unknown"),
      findings: [finding("vendor-control-coverage-incomplete", "low", "unknown")],
    };
  }
  const findings: Finding[] = [];
  for (const [index, check] of observation.vendorControls.entries()) {
    const baselineActive = hasConfirmedProviderActivity(check.provider, observation.accept.cookiesAfterChoice, observation.accept.completedHostsAfterChoice);
    const activityAfterDisable = hasConfirmedProviderActivity(check.provider, check.cookiesAfterDisable, check.completedHostsAfterDisable);
    if (!baselineActive && !activityAfterDisable) {
      return {
        ...criterion("vendor-controls", "unknown"),
        findings: [finding(`provider-baseline-unobserved:${index}`, "low", "unknown")],
      };
    }
    for (const [step] of Array.from({ length: check.actionsToDisable ?? 0 }).entries()) {
      findings.push(finding(`provider-toggle-action:${index}:${step}`, "low"));
    }
    if (activityAfterDisable) findings.push(finding(`provider-active-after-disable:${index}`, "high"));
  }
  return { ...criterion("vendor-controls", "evaluated"), findings };
}

function hasConfirmedProviderActivity(
  provider: string,
  cookies: readonly { name: string; domain: string }[],
  completedHostnames: readonly string[],
): boolean {
  const hostMatches = completedHostnames.flatMap(matchRequestHost)
    .some((match) => match.provider === provider && isConfirmedMatch(match));
  if (hostMatches) return true;
  return cookies.some((cookie) => matchCookie(cookie.name, cookie.domain, completedHostnames)
    .some((match) => match.provider === provider && isConfirmedMatch(match)));
}

function criterion(id: PrivacyCriterionId, status: Criterion["status"]): Criterion {
  return { id, status, findings: [] };
}

function finding(id: string, severity: PrivacySeverity, confidence: Finding["confidence"] = "confirmed"): Finding {
  return { id, severity, confidence };
}
