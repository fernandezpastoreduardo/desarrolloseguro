import type { CertificateFailureReason } from "./transport-v1-certificate-failure-reason.js";
import {
  isPublicAuditHeaderPresenceV1, PUBLIC_AUDIT_HEADERS_LEGACY_CAUSE_V2,
  type PublicAuditCaptureSourceCauseV2, type PublicAuditHeaderPresenceV1,
} from "@desarrolloseguro/core";
import { headersProbeCauseOf } from "./public-audit-headers-observation-cause-v2.js";
import { isSameRegistrableSite } from "./registrable-site.js";
import type {
  PublicAuditDeterministicBaselineV1,
  PublicAuditDeterministicControlObservationV1,
} from "./public-audit-deterministic-baseline-v1.js";
import type {
  PublicAuditBaselineCaptureInputV2,
  PublicAuditBaselineSourceV2,
} from "./public-audit-baseline-capture-bundle-v2.js";

type TlsEvidence = Extract<PublicAuditBaselineCaptureInputV2["tls"], { state: "observed" }>["evidence"];
type Control = PublicAuditDeterministicControlObservationV1["controlId"];
type Identity = Pick<PublicAuditBaselineCaptureInputV2, "analysisId" | "runId" | "requestId">;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/**
 * Projects the existing transport baseline into the V2 capture input. It only maps and classifies: it
 * observes nothing and never turns an unavailable source into evidence. Redirects are recorded, not followed.
 */
export function adaptPublicAuditBaselineToCaptureInputV2(
  baseline: PublicAuditDeterministicBaselineV1,
  identity: Identity,
  observedAt: string,
  certificateFailureReason?: CertificateFailureReason,
  headStatusCode?: number,
): PublicAuditBaselineCaptureInputV2 {
  const find = (controlId: Control) => baseline.observations.find((row) => row.controlId === controlId);
  const http = requireServerErrorConfirmation(adaptHttp(find("DS-HTTP-01")), headStatusCode);
  const redirect = http.state === "observed" ? http.evidence.redirect : null;
  return {
    ...identity,
    requestedHostname: baseline.hostname,
    observedAt,
    dns: adaptDns(find("DS-DNS-01")),
    tls: certificateFailureReason === undefined
      ? adaptTls(find("DS-TLS-01"))
      : adaptCertificateFailure(certificateFailureReason, find("DS-TLS-01")),
    http,
    headers: adaptHeaders(find("DS-HDR-01"), redirect, baseline.hostname),
  };
}

/**
 * A 5xx answer is only published as a measured fact when the independent HEAD request to the same document also
 * answered 5xx. An unconfirmed 5xx becomes an explicit gap, never a finding.
 */
function requireServerErrorConfirmation(
  http: PublicAuditBaselineCaptureInputV2["http"],
  headStatusCode: number | undefined,
): PublicAuditBaselineCaptureInputV2["http"] {
  if (http.state !== "observed" || http.evidence.redirect !== null || http.evidence.statusCode < 500) return http;
  return headStatusCode !== undefined && headStatusCode >= 500
    ? http
    : { state: "unavailable", cause: "http_metadata_unavailable" };
}

function adaptDns(row: PublicAuditDeterministicControlObservationV1 | undefined): PublicAuditBaselineCaptureInputV2["dns"] {
  const e = row?.evidence;
  if (row?.status !== "observed") return unavailable("dns", row);
  if (e?.addressClass !== "public" && e?.addressClass !== "reserved") return { state: "unavailable", cause: "dns_resolution_blocked" };
  if (typeof e.aRecordCount !== "number" || typeof e.aaaaRecordCount !== "number" ||
      e.aRecordCount + e.aaaaRecordCount < 1) return { state: "unavailable", cause: "dns_metadata_unavailable" };
  return {
    state: "observed",
    evidence: {
      aRecordCount: e.aRecordCount, aaaaRecordCount: e.aaaaRecordCount,
      addressClass: e.addressClass === "public" ? "all_public" : "contains_non_public",
    },
  };
}

function adaptTls(row: PublicAuditDeterministicControlObservationV1 | undefined): PublicAuditBaselineCaptureInputV2["tls"] {
  const e = row?.evidence;
  if (row?.status !== "observed") return unavailable("tls", row);
  if (typeof e?.certificateValid !== "boolean" || typeof e.hostnameMatches !== "boolean" ||
      (e.protocol !== "TLSv1.2" && e.protocol !== "TLSv1.3")) return { state: "unavailable", cause: "tls_metadata_unavailable" };
  return {
    state: "observed",
    evidence: {
      protocol: e.protocol,
      certificate: e.certificateValid ? "valid" : "invalid",
      hostnameMatch: e.hostnameMatches ? "match" : "mismatch",
      ...obsoleteProtocolFieldsOf(row),
    },
  };
}

/**
 * Versiones obsoletas medidas por la sonda de versiones. Solo se copian los booleanos presentes: una versión no medida
 * no aparece en la evidencia, y el hallazgo no la cuenta.
 */
function obsoleteProtocolFieldsOf(
  row: PublicAuditDeterministicControlObservationV1 | undefined,
): { tls10Accepted?: boolean; tls11Accepted?: boolean } {
  const e = row?.evidence;
  return {
    ...(typeof e?.tls10Accepted === "boolean" ? { tls10Accepted: e.tls10Accepted } : {}),
    ...(typeof e?.tls11Accepted === "boolean" ? { tls11Accepted: e.tls11Accepted } : {}),
  };
}

/**
 * A failed strict verification with a diagnosed cause is a measured fact, not a missing one. A name mismatch is only
 * reported by Node after the chain verified, so the certificate itself is "valid" in that case.
 */
function adaptCertificateFailure(
  reason: CertificateFailureReason,
  row: PublicAuditDeterministicControlObservationV1 | undefined,
): PublicAuditBaselineCaptureInputV2["tls"] {
  const table: Record<CertificateFailureReason, readonly [TlsEvidence["certificate"], TlsEvidence["hostnameMatch"]]> = {
    expired: ["expired", "unknown"],
    self_signed: ["self_signed", "unknown"],
    hostname_mismatch: ["valid", "mismatch"],
    not_verifiable: ["invalid", "unknown"],
  };
  const [certificate, hostnameMatch] = table[reason];
  return { state: "observed", evidence: { protocol: null, certificate, hostnameMatch, ...obsoleteProtocolFieldsOf(row) } };
}

function adaptHttp(row: PublicAuditDeterministicControlObservationV1 | undefined): PublicAuditBaselineCaptureInputV2["http"] {
  const e = row?.evidence;
  if (row?.status !== "observed") return unavailable("network", row);
  if (e?.finalScheme !== "https" || typeof e.statusCode !== "number") {
    return { state: "unavailable", cause: "http_metadata_unavailable" };
  }
  const redirect = e.redirect;
  if (redirect === undefined || redirect.toHostname === null) {
    return { state: "observed", evidence: { statusCode: e.statusCode, redirect: null } };
  }
  if (redirect.statusCode === null || !REDIRECT_STATUSES.has(redirect.statusCode)) {
    return { state: "unavailable", cause: "redirect_metadata_inconsistent" };
  }
  return {
    state: "observed",
    evidence: {
      statusCode: redirect.statusCode,
      redirect: { toHostname: redirect.toHostname, toScheme: e.finalScheme },
      // La respuesta final de la sonda solo es el destino del salto si terminó en el host al que apunta.
      ...(redirect.finalHostname === redirect.toHostname ? { destinationStatusCode: e.statusCode } : {}),
    },
  };
}

type HttpRedirect = Extract<PublicAuditBaselineCaptureInputV2["http"], { state: "observed" }>["evidence"]["redirect"];

/**
 * The header probe follows redirects to the same registrable site as the scanned hostname (transport
 * `allowSameSiteRedirects`), with the same pinning, HTTPS-only, port and hop-limit checks as every hop. Its headers come
 * from that final document, not from the redirect response, so a same-site hop the probe also followed is attributable.
 * Any other redirect (another registrable site) is not.
 */
function isFollowedSameSiteRedirect(requestedHostname: string, redirectToHostname: string): boolean {
  return isSameRegistrableSite(requestedHostname, redirectToHostname);
}

/**
 * Headers of a redirecting document cannot be attributed to the redirect response that is recorded, unless the redirect
 * stays on the same registrable site and the header probe followed it. A failed probe keeps its own cause: it is more
 * specific than the redirect and both are real.
 */
function adaptHeaders(
  row: PublicAuditDeterministicControlObservationV1 | undefined,
  redirect: HttpRedirect,
  requestedHostname: string,
): PublicAuditBaselineCaptureInputV2["headers"] {
  const e = row?.evidence;
  if (row?.status !== "observed") return unavailable("headers", row);
  const attributable = redirect === null || isFollowedSameSiteRedirect(requestedHostname, redirect.toHostname);
  if (!attributable) return { state: "unavailable", cause: "headers_redirect_response_not_attributable" };
  if (e?.finalScheme !== "https" || [e.hsts, e.nosniff, e.frameProtection, e.referrerPolicy, e.csp]
    .some((value) => typeof value !== "boolean")) return { state: "unavailable", cause: PUBLIC_AUDIT_HEADERS_LEGACY_CAUSE_V2 };
  return {
    state: "observed",
    evidence: {
      hsts: e.hsts!, nosniff: e.nosniff!, frameProtection: e.frameProtection!,
      referrerPolicy: e.referrerPolicy!, csp: e.csp!,
      ...(typeof e.headersResponseHostname === "string" && typeof e.headersResponseStatusCode === "number"
        ? { responseOrigin: { hostname: e.headersResponseHostname, statusCode: e.headersResponseStatusCode } }
        : {}),
      ...headerPresenceOf(e),
    },
  };
}

/** Los cuatro campos de presencia juntos y con tipo correcto, o ninguno (registros antiguos). */
function headerPresenceOf(e: NonNullable<PublicAuditDeterministicControlObservationV1["evidence"]>): { presence?: PublicAuditHeaderPresenceV1 } {
  const presence = {
    hstsPresent: e.headersHstsPresent, referrerPolicyPresent: e.headersReferrerPolicyPresent,
    cspPresent: e.headersCspPresent, cspDirectives: e.headersCspDirectives,
  };
  return isPublicAuditHeaderPresenceV1(presence) ? { presence: presence as PublicAuditHeaderPresenceV1 } : {};
}

type Unavailable = Extract<PublicAuditBaselineSourceV2<never>, { state: "unavailable" }>;

/** Own failures (timeouts, budget, aborts) never become a verdict against the domain. */
function unavailable(
  source: "dns" | "tls" | "network" | "headers",
  row: PublicAuditDeterministicControlObservationV1 | undefined,
): Unavailable {
  const code = row?.causeCode ?? null;
  let cause: PublicAuditCaptureSourceCauseV2;
  if (code === "analysis_budget_exceeded") cause = "capture_budget_exceeded";
  else if (code === "request_aborted" || code === "request_timeout") cause = "capture_timeout";
  else if (code === "tls_certificate_invalid" && source === "tls") cause = "tls_validation_failed";
  else if (code === "observer_result_invalid" || code === "transport_metrics_unavailable") cause = "capture_protocol_failed";
  else if (source === "headers" && headersProbeCauseOf(code) !== null) cause = headersProbeCauseOf(code)!;
  else cause = source === "network" ? "http_metadata_unavailable" : `${source}_metadata_unavailable` as PublicAuditCaptureSourceCauseV2;
  return { state: "unavailable", cause };
}
