import { isThirdPartyPrivacyHost, type PrivacyAssessment } from "@desarrolloseguro/core";
import { PRIVACY_KNOWLEDGE_RULES } from "./privacy-knowledge-catalog.js";
import { cookieCorroboratingHosts, matchCookie, isCleanText, isSafeHostname, matchRequestHost, normalizeObservationHostname } from "./privacy-observation-matching.js";
import type { PrivacyBrowserFlowObservation, PrivacyBrowserObservation } from "./privacy-browser-observer.js";

export function projectPublicPrivacyEvidence(
  observation: PrivacyBrowserObservation,
): Pick<PrivacyAssessment["evidence"], "cookieNames" | "providers" | "domains"> {
  const flows = [observation.initial, observation.accept, observation.reject,
    ...(observation.informationNoticeAcknowledgement ? [observation.informationNoticeAcknowledgement] : [])];
  const cookieNames = new Set<string>();
  const providers = new Set<string>();
  const domains = new Set<string>();
  for (const flow of flows) {
    for (const name of flow.cookiesAfterChoice.map(({ name }) => name)) {
      if (name.length > 0 && name.length <= 128 && isCleanText(name)) cookieNames.add(name);
    }
    for (const hostname of [...flow.signalHostsAfterChoice, ...flow.completedHostsAfterChoice]) {
      if (isThirdPartyPrivacyHost(observation.hostname, hostname) && isSafeHostname(hostname)) domains.add(normalizeObservationHostname(hostname));
    }
    for (const cookie of flow.cookiesAfterChoice) {
      if (isThirdPartyPrivacyHost(observation.hostname, cookie.domain) && isSafeHostname(cookie.domain)) domains.add(normalizeObservationHostname(cookie.domain));
      for (const match of matchCookie(cookie.name, cookie.domain, cookieCorroboratingHosts(flow))) providers.add(match.provider);
    }
    for (const hostname of flow.completedHostsAfterChoice) {
      if (!isThirdPartyPrivacyHost(observation.hostname, hostname)) continue;
      for (const match of matchRequestHost(hostname)) providers.add(match.provider);
    }
  }
  for (const check of observation.vendorControls) {
    if (isCleanText(check.provider) && check.provider.length > 0 && check.provider.length <= 100) providers.add(check.provider);
    for (const hostname of [...check.signalHostsAfterDisable, ...check.completedHostsAfterDisable]) {
      if (isThirdPartyPrivacyHost(observation.hostname, hostname) && isSafeHostname(hostname)) domains.add(normalizeObservationHostname(hostname));
    }
    for (const cookie of check.cookiesAfterDisable) {
      if (cookie.name.length > 0 && cookie.name.length <= 128 && isCleanText(cookie.name)) cookieNames.add(cookie.name);
      if (isThirdPartyPrivacyHost(observation.hostname, cookie.domain) && isSafeHostname(cookie.domain)) domains.add(normalizeObservationHostname(cookie.domain));
    }
  }
  return {
    cookieNames: [...cookieNames].sort((left, right) => left.localeCompare(right, "en-US")).slice(0, 15),
    providers: [...providers].sort((left, right) => left.localeCompare(right, "en-US")).slice(0, 15),
    domains: [...domains].sort((left, right) => left.localeCompare(right, "en-US")).slice(0, 15),
  };
}

export function projectCookieAuditEvidence(observation: PrivacyBrowserObservation): NonNullable<PrivacyAssessment["evidence"]["cookieAudit"]> {
  const catalog = new Map<string, NonNullable<PrivacyAssessment["evidence"]["cookieAudit"]>["catalog"][number]>();
  const initial = summarizeCookieSnapshot(observation.initial, "beforeChoice", catalog);
  const accept = summarizeCookieFlow(observation.accept, catalog);
  const reject = summarizeCookieFlow(observation.reject, catalog);
  const informationNoticeAcknowledgement = observation.informationNoticeAcknowledgement
    ? summarizeCookieFlow(observation.informationNoticeAcknowledgement, catalog, true, 5)
    : undefined;
  return {
    catalog: [...catalog.values()].slice(0, 20),
    initial,
    accept,
    reject,
    ...(informationNoticeAcknowledgement ? { informationNoticeAcknowledgement } : {}),
  };
}

function summarizeCookieFlow(
  flow: PrivacyBrowserFlowObservation,
  catalog: Map<string, NonNullable<PrivacyAssessment["evidence"]["cookieAudit"]>["catalog"][number]>,
  informationNoticeAcknowledgement = false,
  sampleLimit = 15,
): NonNullable<PrivacyAssessment["evidence"]["cookieAudit"]>["accept"] {
  const notApplicable = flow.consentPromptDetected === false && !informationNoticeAcknowledgement;
  return {
    status: notApplicable ? "not_applicable" : flow.phaseEvidence.afterChoice ? "evaluated" : "unknown",
    beforeChoice: summarizeCookieSnapshot(flow, "beforeChoice", catalog, sampleLimit),
    afterChoice: summarizeCookieSnapshot(flow, "afterChoice", catalog, sampleLimit),
    afterReload: summarizeCookieSnapshot(flow, "afterReload", catalog, sampleLimit),
  };
}

function summarizeCookieSnapshot(
  flow: PrivacyBrowserFlowObservation,
  phase: "beforeChoice" | "afterChoice" | "afterReload",
  catalog: Map<string, NonNullable<PrivacyAssessment["evidence"]["cookieAudit"]>["catalog"][number]>,
  sampleLimit = 15,
): NonNullable<PrivacyAssessment["evidence"]["cookieAudit"]>["initial"] {
  const snapshot = flow.phaseEvidence[phase];
  if (!snapshot) return null;
  const complete = snapshot.cookieReadComplete;
  const phaseByName = { beforeChoice: "before_choice", afterChoice: "after_choice", afterReload: "after_reload" } as const;
  const corroboratingHosts = [...new Set(flow.phaseEvidence.networkRequests
    .filter(({ phaseAtStart }) => phaseAtStart === phaseByName[phase])
    .map(({ hostname }) => hostname))];
  const cookieEvidence = snapshot.cookies.map((cookie) => {
    const matches = matchCookie(cookie.name, cookie.domain, corroboratingHosts);
    const ruleIds = matches.map((match) => match.ruleId).slice(0, 3);
    for (const match of matches) {
      if (!catalog.has(match.ruleId) && catalog.size < 20) {
        catalog.set(match.ruleId, {
          ruleId: match.ruleId,
          datasetVersion: PRIVACY_KNOWLEDGE_RULES.find(({ ruleId }) => ruleId === match.ruleId)?.datasetVersion ?? "unknown",
          category: match.category,
          provider: match.provider,
          purpose: match.purpose,
          confidence: match.confidence,
          classification: match.classification,
          sourceUrl: match.source.url,
          reviewedAt: match.source.reviewedAt,
        });
      }
    }
    return { name: cookie.name, domain: cookie.domain, secure: cookie.secure, httpOnly: cookie.httpOnly, ruleIds };
  });
  return {
    capturedAtMs: snapshot.capturedAtMs,
    complete,
    cookieCount: complete ? snapshot.cookies.length : null,
    matchedCookieCount: cookieEvidence.filter(({ ruleIds }) => ruleIds.length > 0).length,
    cookies: cookieEvidence.slice(0, sampleLimit),
  };
}
