import { isThirdPartyPrivacyHost } from "@desarrolloseguro/core";
import type { ScanCheck } from "@desarrolloseguro/persistence";
import { PRIVACY_KNOWLEDGE_RULES } from "./privacy-knowledge-catalog.js";
import { matchPrivacySignal } from "./privacy-knowledge-base.js";
import type { PrivacyBrowserObservation } from "./privacy-browser-observer.js";

const TRACKING_CATEGORIES = new Set(["analytics", "advertising", "social", "heatmap"]);

/** Projects the initial cookie and network snapshots into DS-PRIV-05/06. */
export function projectPrivacyBrowserCheck(
  check: ScanCheck,
  observation: PrivacyBrowserObservation,
): ScanCheck | null {
  if (check.controlId !== "DS-PRIV-05" && check.controlId !== "DS-PRIV-06") return null;

  const flow = observation.initial;
  const snapshot = flow.phaseEvidence.beforeChoice;
  const beforeChoiceRequests = flow.phaseEvidence.networkRequests.filter((request) =>
    request !== null && typeof request === "object" && request.phaseAtStart === "before_choice");
  const hosts = [...new Set(beforeChoiceRequests.map(({ hostname }) => hostname))];
  const thirdPartyRequests = beforeChoiceRequests.filter(({ hostname }) =>
    isThirdPartyPrivacyHost(observation.hostname, hostname));
  const trackingRequests = thirdPartyRequests.filter(({ hostname }) =>
    matchPrivacySignal({ signalType: "request_host", value: hostname, observedHostname: hostname }, PRIVACY_KNOWLEDGE_RULES)
      .some(({ classification, category }) => classification === "confirmed" && TRACKING_CATEGORIES.has(category)));
  // Cookie and network coverage are independent sources; preserve each result separately.
  const cookieReadComplete = flow.pageLoaded && snapshot?.cookieReadComplete === true;
  const networkReadComplete = flow.pageLoaded && snapshot !== null && flow.phaseEvidence.networkRequestsComplete;
  const cookies = cookieReadComplete ? snapshot.cookies : [];
  const catalogMatchCount = cookies.filter((cookie) =>
    matchPrivacySignal({
      signalType: "cookie_name",
      value: cookie.name,
      observedHostname: cookie.domain,
      corroboratingHostnames: hosts,
    }, PRIVACY_KNOWLEDGE_RULES).some(({ classification }) => classification === "confirmed")).length;
  const browserCookieEvidence: Record<string, boolean | number> = {
    browserObservationComplete: cookieReadComplete,
    browserCookieCount: cookies.length,
    browserInsecureCookieCount: cookies.filter(({ secure }) => !secure).length,
    browserCatalogMatchCount: catalogMatchCount,
  };
  const browserTrackingEvidence: Record<string, boolean | number> = {
    browserObservationComplete: networkReadComplete,
    browserThirdPartyRequestCount: thirdPartyRequests.length,
    browserKnownTrackingRequestCount: trackingRequests.length,
    browserBlockedTrackingRequestCount: trackingRequests.filter(({ blockedByAudit }) => blockedByAudit).length,
    browserTrackingResponseCount: trackingRequests.filter(({ responseStatus }) => responseStatus !== null).length,
  };

  if (check.controlId === "DS-PRIV-05") {
    const inspected = cookieReadComplete;
    const status = !inspected ? "unknown" : catalogMatchCount > 0 ? "fail" : "pass";
    return {
      ...check,
      status,
      summary: "",
      limitation: "Cookies observadas en Chromium antes de elegir; la relación con un servicio requiere coincidencia con el catálogo local y una solicitud del mismo flujo.",
      evidence: mergeBrowserEvidence(check, { ...browserCookieEvidence, inspected }, status),
    };
  }

  const inspected = networkReadComplete;
  const status = trackingRequests.length > 0 ? "fail" : !inspected ? "unknown" : "pass";
  return {
    ...check,
    status,
    summary: "",
    limitation: "Una solicitud iniciada demuestra un intento. Las bloqueadas por el auditor no prueban que se transmitieran datos; el detalle separa intentos bloqueados y respuestas recibidas.",
    evidence: mergeBrowserEvidence(check, { ...browserTrackingEvidence, inspected }, status),
  };
}

function mergeBrowserEvidence(
  check: ScanCheck,
  browserEvidence: Record<string, boolean | number>,
  status: ScanCheck["status"],
): ScanCheck["evidence"] {
  const evidence = { ...check.evidence, ...browserEvidence };
  if (status !== "unknown") delete evidence.probeErrorCode;
  return evidence;
}
