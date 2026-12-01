import {
  PROFILE_VERSION_V2,
  PROFILE_VERSION_V3,
  PROFILE_VERSION_TRANSPORT_V1,
  PROFILE_VERSION_DOMAIN_V1,
  PROFILE_VERSION_DOMAIN_V2,
  PROFILE_VERSION_DOMAIN_V3,
  PROFILE_VERSION_DOMAIN_V4,
  PROFILE_VERSION_DOMAIN_V5,
  type ProfileVersion,
  type SafeEvidenceValue,
  type ScanCheckStatus,
} from "./scan-profile-contract-policy.js";
import {
  DOMAIN_V5_PERFORMANCE_REQUIRED_EVIDENCE,
  resolveDomainV5PerformanceStatus,
  type DomainV5PerformanceStatus,
} from "./domain-v5-performance-ingestion-policy.js";
import { getPerformanceDiagnosticSummaries } from "./scan-performance-diagnostics.js";
import { getTlsProbeErrorLabel } from "./scan-tls-diagnostic-copy.js";
export function getSafeCheckSummary(
  controlId: string,
  status: string,
  evidence: Record<string, SafeEvidenceValue>,
): string {
  if (status === "unknown" && typeof evidence.probeErrorCode === "string") {
    return `El lector no pudo completar esta comprobación: ${getTlsProbeErrorLabel(evidence.probeErrorCode)}.`;
  }
  if (controlId === "DS-TLS-02") {
    const tlsVersions = [
      "tls10Accepted",
      "tls11Accepted",
      "tls12Accepted",
      "tls13Accepted",
    ] as const;
    const diagnostics = [
      ["TLS 1.0", evidence.tls10ProbeError],
      ["TLS 1.1", evidence.tls11ProbeError],
      ["TLS 1.2", evidence.tls12ProbeError],
      ["TLS 1.3", evidence.tls13ProbeError],
    ].filter((entry): entry is [string, string] => typeof entry[1] === "string");
    if (diagnostics.length > 0) {
      return `No se pudieron completar todas las pruebas de TLS. ${diagnostics.map(([version, code]) => `${version}: ${getTlsProbeErrorLabel(code)}.`).join(" ")}`;
    }
    if (tlsVersions.every((key) => typeof evidence[key] === "boolean")) {
      return `Comprobación ${controlId}: ${status}.`;
    }
    return "No se pudieron determinar todas las versiones de TLS; faltan resultados de una o más pruebas.";
  }
  if (controlId === "DS-QUAL-02") {
    const diagnostics = getPerformanceDiagnosticSummaries(evidence);
    if (diagnostics.length > 0) {
      const diagnosticSummary = `Medición incompleta: ${diagnostics.join("; ")}.`;
      const httpSummary = status === "fail" && typeof evidence.responseTimeMs === "number"
        ? `Respuesta inicial: ${evidence.responseTimeMs} ms; supera el umbral de 2.500 ms.`
        : undefined;
      return httpSummary ? `${httpSummary} ${diagnosticSummary}` : diagnosticSummary;
    }
  }
  if (controlId !== "DS-PRIV-05") {
    if (controlId === "DS-PRIV-06" && evidence.browserObservationComplete === true) {
      const thirdPartyRequests = Number(evidence.browserThirdPartyRequestCount);
      const knownRequests = Number(evidence.browserKnownTrackingRequestCount);
      const blockedRequests = Number(evidence.browserBlockedTrackingRequestCount);
      const responses = Number(evidence.browserTrackingResponseCount);
      return `Antes de elegir, Chromium inició ${thirdPartyRequests} solicitud${thirdPartyRequests === 1 ? "" : "es"} a terceros, incluidas ${knownRequests} a rastreadores conocidos; se bloquearon ${blockedRequests} intento${blockedRequests === 1 ? "" : "s"} y ${responses} solicitud${responses === 1 ? "" : "es"} recibieron respuesta.`;
    }
    return `Comprobación ${controlId}: ${status}.`;
  }
  if (evidence.browserObservationComplete === true) {
    const cookies = Number(evidence.browserCookieCount);
    const matches = Number(evidence.browserCatalogMatchCount);
    const insecure = Number(evidence.browserInsecureCookieCount);
    return `Antes de elegir, Chromium observó ${cookies} cookie${cookies === 1 ? "" : "s"}; ${matches} coincidía${matches === 1 ? "" : "n"} con cookies conocidas del catálogo y ${insecure} carecían del atributo Secure.`;
  }
  if (
    evidence.inspected !== true ||
    typeof evidence.cookieCount !== "number" ||
    typeof evidence.insecureCookieCount !== "number" ||
    typeof evidence.catalogMatchCount !== "number" ||
    typeof evidence.consentPromptDetected !== "boolean"
  ) {
    return "No se pudo inspeccionar la respuesta inicial para detectar cookies conocidas; criterio no evaluado.";
  }
  return `Cookies en respuesta inicial: ${evidence.cookieCount}; coincidencias con la tabla local Analytics/Marketing: ${evidence.catalogMatchCount}; sin atributo Secure: ${evidence.insecureCookieCount}. No se interactuó con el banner de consentimiento.`;
}

export function getSafeCheckLimitation(
  controlId: string,
  profileVersion: ProfileVersion,
  evidence: Record<string, SafeEvidenceValue>,
): string {
  const profileLimit = `Resultado limitado a las rutas públicas declaradas del perfil ${profileVersion}.`;
  if (profileVersion !== PROFILE_VERSION_DOMAIN_V4 || evidence.browserObservationComplete !== true) return profileLimit;
  if (controlId === "DS-PRIV-06") {
    return "Una solicitud iniciada demuestra un intento; las bloqueadas por el auditor no demuestran transmisión de datos. El conteo de respuestas indica solicitudes que sí recibieron respuesta.";
  }
  if (controlId === "DS-PRIV-05") {
    return "Cookies observadas por Chromium antes de elegir. La atribución a un servicio requiere coincidencia con el catálogo local y una solicitud del mismo flujo.";
  }
  return profileLimit;
}

export function deriveSafeStatus(
  profileVersion: ProfileVersion,
  controlId: string,
  method: string,
  submittedStatus: string,
  evidence: Record<string, SafeEvidenceValue>,
): ScanCheckStatus {
  if (profileVersion === PROFILE_VERSION_DOMAIN_V5 && controlId === "DS-QUAL-02") {
    return resolveDomainV5PerformanceStatus(
      submittedStatus as DomainV5PerformanceStatus,
      evidence,
    );
  }
  if (
    (profileVersion === PROFILE_VERSION_V2 ||
      profileVersion === PROFILE_VERSION_V3 ||
      profileVersion === PROFILE_VERSION_TRANSPORT_V1 ||
      profileVersion === PROFILE_VERSION_DOMAIN_V1 ||
      profileVersion === PROFILE_VERSION_DOMAIN_V2 ||
      profileVersion === PROFILE_VERSION_DOMAIN_V3 ||
      profileVersion === PROFILE_VERSION_DOMAIN_V4 ||
      profileVersion === PROFILE_VERSION_DOMAIN_V5) &&
    controlId === "DS-HTTP-01" &&
    method === "HEAD" &&
    [405, 501].includes(Number(evidence.statusCode)) &&
    evidence.redirectedToHttps === true &&
    evidence.finalScheme === "https"
  ) {
    return "unknown";
  }
  if (
    (profileVersion === PROFILE_VERSION_V3 ||
      profileVersion === PROFILE_VERSION_TRANSPORT_V1 ||
      profileVersion === PROFILE_VERSION_DOMAIN_V1 ||
      profileVersion === PROFILE_VERSION_DOMAIN_V2 ||
      profileVersion === PROFILE_VERSION_DOMAIN_V3 ||
      profileVersion === PROFILE_VERSION_DOMAIN_V4 ||
      profileVersion === PROFILE_VERSION_DOMAIN_V5) &&
    controlId === "DS-HDR-01" &&
    evidence.finalScheme !== "https"
  ) {
    return "unknown";
  }
  if (submittedStatus === "not_applicable") return "unknown";
  if (submittedStatus !== "pass") {
    return submittedStatus as ScanCheckStatus;
  }

  if (profileVersion === PROFILE_VERSION_DOMAIN_V5 && controlId === "DS-QUAL-02") {
    return "pass";
  }

  if (
    profileVersion === PROFILE_VERSION_DOMAIN_V4 &&
    controlId === "DS-PRIV-05" &&
    (Number(evidence.catalogMatchCount) > 0 || Number(evidence.browserCatalogMatchCount) > 0)
  ) return "fail";
  if (
    profileVersion === PROFILE_VERSION_DOMAIN_V4 &&
    controlId === "DS-PRIV-06" &&
    (Number(evidence.knownTrackingResourceReferences) > 0 || Number(evidence.browserKnownTrackingRequestCount) > 0)
  ) return "fail";

  const requiredEvidence = getRequiredEvidence(profileVersion, controlId);
  if (!requiredEvidence || !requiredEvidence.every((key) => key in evidence)) {
    return "unknown";
  }

  const failed = CONTROL_FAILURES[controlId]?.(evidence) ?? false;
  if (failed) return "fail";

  if (profileVersion === PROFILE_VERSION_DOMAIN_V4 && controlId === "DS-PRIV-05") {
    return evidence.inspected === true && evidence.browserObservationComplete === true &&
      Number(evidence.catalogMatchCount) === 0 && Number(evidence.browserCatalogMatchCount) === 0
      ? "pass"
      : "unknown";
  }
  if (profileVersion === PROFILE_VERSION_DOMAIN_V4 && controlId === "DS-PRIV-06") {
    return evidence.inspected === true && evidence.browserObservationComplete === true &&
      Number(evidence.knownTrackingResourceReferences) === 0 && Number(evidence.browserKnownTrackingRequestCount) === 0
      ? "pass"
      : "unknown";
  }

  return CONTROL_PASSES[controlId]?.(evidence) ? "pass" : "unknown";
}

const REQUIRED_EVIDENCE: Readonly<Record<string, readonly string[]>> = {
  "DS-DNS-01": ["addressClass", "aRecordCount", "aaaaRecordCount"],
  "DS-TLS-01": ["protocol", "certificateValid", "hostnameMatches"],
  "DS-TLS-02": [
    "tls10Accepted",
    "tls11Accepted",
    "tls12Accepted",
    "tls13Accepted",
  ],
  "DS-HTTP-01": ["statusCode", "redirectedToHttps", "finalScheme"],
  "DS-HDR-01": ["hsts", "nosniff", "frameProtection", "referrerPolicy", "csp"],
  "DS-PRIV-01": ["thirdPartyAttempts", "blockedRequests"],
  "DS-PRIV-02": [
    "cookieCount",
    "insecureCookieCount",
    "thirdPartyCookieCount",
    "inspected",
  ],
  "DS-PRIV-05": [
    "inspected",
    "cookieCount",
    "insecureCookieCount",
    "catalogMatchCount",
    "consentPromptDetected",
  ],
  "DS-PRIV-06": ["inspected", "thirdPartyResourceReferences", "knownTrackingResourceReferences"],
  "DS-QUAL-02": ["inspected", "responseTimeMs", "responseBytes"],
  "DS-PRIV-03": ["mixedContentCount", "insecureNavigationCount"],
  "DS-PRIV-04": [
    "inspected", "privacyPolicyLinksFound", "policyLinksFound", "sitePrivacyPolicyFetched",
    "policyPagesFetched", "policyPagesMissing", "policyPagesDenied",
    "policyRecipientsMentioned", "policyPurposesMentioned", "policyTextBlocked", "policyProbeFailed",
    "policyLanguageCatalogVersion",
  ],
  "DS-QUAL-01": ["documentStatusCode", "failedEssentialResourceCount"],
};

export function getRequiredEvidence(
  profileVersion: ProfileVersion,
  controlId: string,
): readonly string[] | undefined {
  if (profileVersion === PROFILE_VERSION_DOMAIN_V5 && controlId === "DS-QUAL-02") {
    return DOMAIN_V5_PERFORMANCE_REQUIRED_EVIDENCE;
  }
  const controlEvidence = REQUIRED_EVIDENCE[controlId];
  if (
    (profileVersion === PROFILE_VERSION_V3 ||
      profileVersion === PROFILE_VERSION_TRANSPORT_V1 ||
      profileVersion === PROFILE_VERSION_DOMAIN_V1 ||
      profileVersion === PROFILE_VERSION_DOMAIN_V2 ||
      profileVersion === PROFILE_VERSION_DOMAIN_V4 ||
      profileVersion === PROFILE_VERSION_DOMAIN_V5) &&
    controlId === "DS-HDR-01"
  ) {
    return [...(controlEvidence ?? []), "finalScheme"];
  }
  if (profileVersion === PROFILE_VERSION_DOMAIN_V4 && controlId === "DS-PRIV-05") {
    return [...(controlEvidence ?? []), "browserObservationComplete", "browserCookieCount",
      "browserInsecureCookieCount", "browserCatalogMatchCount"];
  }
  if (profileVersion === PROFILE_VERSION_DOMAIN_V4 && controlId === "DS-PRIV-06") {
    return [...(controlEvidence ?? []), "browserObservationComplete", "browserThirdPartyRequestCount",
      "browserKnownTrackingRequestCount", "browserBlockedTrackingRequestCount", "browserTrackingResponseCount"];
  }
  return controlEvidence;
}

type EvidencePredicate = (
  evidence: Record<string, SafeEvidenceValue>,
) => boolean;

const CONTROL_FAILURES: Readonly<Record<string, EvidencePredicate>> = {
  "DS-TLS-01": (evidence) =>
    evidence.certificateValid === false || evidence.hostnameMatches === false,
  "DS-TLS-02": (evidence) =>
    evidence.tls10Accepted === true || evidence.tls11Accepted === true,
  "DS-HTTP-01": (evidence) =>
    Number(evidence.statusCode) >= 400 ||
    evidence.redirectedToHttps === false ||
    evidence.finalScheme === "http",
  "DS-HDR-01": (evidence) =>
    ["hsts", "nosniff", "frameProtection", "referrerPolicy", "csp"].some(
      (key) => evidence[key] === false,
    ),
  "DS-PRIV-01": (evidence) => Number(evidence.thirdPartyAttempts) > 0,
  "DS-PRIV-02": (evidence) =>
    Number(evidence.insecureCookieCount) > 0 ||
    Number(evidence.thirdPartyCookieCount) > 0,
  "DS-PRIV-04": (evidence) => evidence.inspected === true && (
    Number(evidence.privacyPolicyLinksFound) === 0 ||
    Number(evidence.policyPagesDenied) > 0 ||
    Number(evidence.policyPagesMissing) > 0 ||
    evidence.policyTextBlocked === true ||
    (evidence.sitePrivacyPolicyFetched === true && (
      evidence.policyRecipientsMentioned !== true || evidence.policyPurposesMentioned !== true
    )) ||
    (evidence.sitePrivacyPolicyFetched === false && evidence.policyProbeFailed !== true && Number(evidence.privacyPolicyLinksFound) > 0)
  ),
  "DS-PRIV-05": (evidence) =>
    Number(evidence.catalogMatchCount) > 0 || Number(evidence.browserCatalogMatchCount) > 0,
  "DS-PRIV-06": (evidence) =>
    Number(evidence.knownTrackingResourceReferences) > 0 || Number(evidence.browserKnownTrackingRequestCount) > 0,
  "DS-QUAL-02": (evidence) => Number(evidence.responseTimeMs) > 2_500,
  "DS-PRIV-03": (evidence) =>
    Number(evidence.mixedContentCount) > 0 ||
    Number(evidence.insecureNavigationCount) > 0,
  "DS-QUAL-01": (evidence) =>
    Number(evidence.documentStatusCode) >= 400 ||
    Number(evidence.failedEssentialResourceCount) > 0,
};

const CONTROL_PASSES: Readonly<Record<string, EvidencePredicate>> = {
  "DS-DNS-01": (evidence) =>
    evidence.addressClass === "public" &&
    Number(evidence.aRecordCount) + Number(evidence.aaaaRecordCount) > 0,
  "DS-TLS-01": (evidence) =>
    evidence.certificateValid === true && evidence.hostnameMatches === true,
  "DS-TLS-02": (evidence) =>
    evidence.tls10Accepted === false &&
    evidence.tls11Accepted === false &&
    (evidence.tls12Accepted === true || evidence.tls13Accepted === true),
  "DS-HTTP-01": (evidence) =>
    Number(evidence.statusCode) >= 200 &&
    Number(evidence.statusCode) < 400 &&
    evidence.redirectedToHttps === true &&
    evidence.finalScheme === "https",
  "DS-HDR-01": (evidence) =>
    ["hsts", "nosniff", "frameProtection", "referrerPolicy", "csp"].every(
      (key) => evidence[key] === true,
    ),
  "DS-PRIV-01": (evidence) =>
    evidence.thirdPartyAttempts === 0 && evidence.blockedRequests === 0,
  "DS-PRIV-02": (evidence) =>
    evidence.inspected === true &&
    evidence.insecureCookieCount === 0 &&
    evidence.thirdPartyCookieCount === 0,
  "DS-PRIV-04": (evidence) =>
    evidence.inspected === true &&
    Number(evidence.privacyPolicyLinksFound) > 0 &&
    evidence.sitePrivacyPolicyFetched === true &&
    Number(evidence.policyPagesDenied) === 0 &&
    Number(evidence.policyPagesMissing) === 0 &&
    evidence.policyRecipientsMentioned === true &&
    evidence.policyPurposesMentioned === true &&
    evidence.policyTextBlocked === false &&
    evidence.policyProbeFailed === false,
  "DS-PRIV-05": (evidence) =>
    evidence.inspected === true &&
    Number(evidence.catalogMatchCount) === 0,
  "DS-PRIV-06": (evidence) =>
    evidence.inspected === true &&
    Number(evidence.knownTrackingResourceReferences) === 0,
  "DS-QUAL-02": (evidence) =>
    evidence.inspected === true && Number(evidence.responseTimeMs) <= 2_500,
  "DS-PRIV-03": (evidence) =>
    evidence.mixedContentCount === 0 && evidence.insecureNavigationCount === 0,
  "DS-QUAL-01": (evidence) =>
    Number(evidence.documentStatusCode) >= 200 &&
    Number(evidence.documentStatusCode) < 400 &&
    evidence.failedEssentialResourceCount === 0,
};
