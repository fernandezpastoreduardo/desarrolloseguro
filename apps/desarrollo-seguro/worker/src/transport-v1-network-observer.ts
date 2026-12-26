import type { LookupFunction } from "node:net";
import {
  createEgressAuthorizedLookup,
  createEgressDestinationAuthorizer,
} from "./egress-destination-policy.js";
import {
  observePublicDns,
  type PublicDnsResolver,
} from "./pinned-dns-lookup.js";
import {
  requestPinnedHttpUpgrade,
  type HttpRequestFactory,
} from "./pinned-http-upgrade.js";
import {
  requestPinnedHttps,
  type HttpsRequestFactory,
  type PinnedHttpsResult,
} from "./pinned-https-transport.js";
import {
  PinnedTransportError,
  safeTransportErrorCode,
} from "./pinned-transport-error.js";
import type {
  TransportV1Evidence,
  TransportV1ObservationSource,
  TransportV1ProbeResult,
} from "./transport-v1-executor.js";
import {
  collectPublicPolicyEvidence,
  PUBLIC_POLICY_CRAWL_LIMITS,
  type PublicPolicyFetchDocument,
} from "./public-policy-crawler.js";
import { createPublicPolicyHttpsFetcher } from "./public-policy-https-fetcher.js";
import { classifyPublicPolicyHtml } from "./public-policy-classifier.js";
import { captureInternalException } from "./internal-exception-diagnostic.js";
import { HEADERS_RESPONSE_HOSTNAME_KEY, HEADERS_RESPONSE_STATUS_KEY, headersPresenceEvidence } from "./transport-v1-headers-response-origin.js";
import { classifyCertificateFailureReason, type CertificateFailureReason } from "./transport-v1-certificate-failure-reason.js";

export type NetworkProbeDiagnosticWriter = (line: string) => void;

const TLS_VERSION_PROBES = [
  { tlsVersion: "TLSv1", evidenceKey: "tls10Accepted", errorKey: "tls10ProbeError" },
  { tlsVersion: "TLSv1.1", evidenceKey: "tls11Accepted", errorKey: "tls11ProbeError" },
  { tlsVersion: "TLSv1.2", evidenceKey: "tls12Accepted", errorKey: "tls12ProbeError" },
  { tlsVersion: "TLSv1.3", evidenceKey: "tls13Accepted", errorKey: "tls13ProbeError" },
] as const;

export type TransportV1NetworkObserverDependencies = {
  dnsResolver?: PublicDnsResolver;
  lookupFactory?: (hostname: string, port: number) => LookupFunction;
  httpRequestFactory?: HttpRequestFactory;
  httpsRequestFactory?: HttpsRequestFactory;
  httpsCa?: string;
  inspectPage?: boolean;
  inspectPublicPolicies?: boolean;
  probeTlsVersions?: boolean;
  /** Adds one tolerant handshake that reads why strict certificate verification failed. */
  diagnoseCertificateFailure?: boolean;
  /** Solo auditoría V2: anota en `DS-TLS-01` que la primera respuesta redirige a la variante con o sin `www`. */
  reportWwwAliasRedirect?: boolean;
  allowCustomTargetPath?: boolean;
  publicPolicyFetchDocument?: PublicPolicyFetchDocument;
  diagnosticWriter?: NetworkProbeDiagnosticWriter;
};

/**
 * Collects reduced-profile evidence using bounded transports. The broker
 * entrypoint supplies this observer; outbound connections still require host
 * firewall policy and adversarial runtime verification before scans are enabled.
 */
export function createTransportV1NetworkObserver(
  dependencies: TransportV1NetworkObserverDependencies = {},
): TransportV1ObservationSource {
  const lookupFactory =
    dependencies.lookupFactory ??
    ((hostname: string, port: number) =>
      createEgressAuthorizedLookup(
        hostname,
        port,
        createEgressDestinationAuthorizer(hostname, dependencies.dnsResolver),
      ));
  const policyFetcher = dependencies.publicPolicyFetchDocument ?? createPublicPolicyHttpsFetcher({
    dnsResolver: dependencies.dnsResolver,
    requestFactory: dependencies.httpsRequestFactory,
  });
  const diagnosticWriter = dependencies.diagnosticWriter ?? ((line: string) => process.stderr.write(`${line}\n`));
  return {
    sourceKind: "network",
    async observeDns(hostname, signal) {
      return collectProbe(
        async () => {
          assertNotAborted(signal);
          return observePublicDns(hostname, dependencies.dnsResolver);
        },
        (evidence) => ({
          evidence,
          requestsCount: 0,
          bytesCount: 0,
        }),
        hostname,
        "dns",
        diagnosticWriter,
      );
    },
    async observeTls(hostname, signal, targetPath = "/") {
      const diagnoseCertificateFailure = async (strict: TransportV1ProbeResult): Promise<TransportV1ProbeResult> => {
        if (dependencies.diagnoseCertificateFailure !== true || strict.errorCode !== "tls_certificate_invalid" || signal.aborted) {
          return strict;
        }
        let reason: CertificateFailureReason | undefined;
        let requestsCount = 0;
        let bytesCount = 0;
        try {
          const result = await requestPinnedHttps(
            {
              hostname,
              path: targetPath,
              method: "HEAD",
              followRedirects: false,
              allowedPaths: [targetPath],
              allowCustomPaths: dependencies.allowCustomTargetPath,
              signal,
              allowUntrustedCertificate: true,
              timeoutMs: 2_000,
            },
            { lookupFactory, requestFactory: dependencies.httpsRequestFactory },
          );
          requestsCount = result.requestsCount;
          bytesCount = result.bytesCount;
          reason = classifyCertificateFailureReason(result.tlsAuthorizationError);
        } catch (error) {
          if (error instanceof PinnedTransportError) {
            requestsCount = error.requestsCount;
            bytesCount = error.bytesCount;
          }
        }
        return {
          ...strict,
          evidence: reason === undefined ? strict.evidence : { ...strict.evidence, certificateFailureReason: reason },
          requestsCount: strict.requestsCount + requestsCount,
          bytesCount: strict.bytesCount + bytesCount,
        };
      };
      const negotiated = await collectProbe(
        () =>
          requestPinnedHttps(
            {
              hostname,
              path: targetPath,
              method: "HEAD",
              followRedirects: false,
              allowedPaths: [targetPath],
              allowCustomPaths: dependencies.allowCustomTargetPath,
              signal,
            },
            {
              ca: dependencies.httpsCa,
              lookupFactory,
              requestFactory: dependencies.httpsRequestFactory,
            },
          ),
        (result) => ({
          evidence: {
            ...getTlsEvidence(result.tlsAuthorized, result.tlsProtocol),
            ...(dependencies.reportWwwAliasRedirect === true && result.tlsAuthorized && result.redirectsToWwwAlias === true
              ? { redirectsToWwwAlias: true }
              : {}),
          },
          requestsCount: result.requestsCount,
          bytesCount: result.bytesCount,
        }),
        hostname,
        "tls",
        diagnosticWriter,
      );
      const diagnosed = await diagnoseCertificateFailure(negotiated);
      if (!dependencies.probeTlsVersions || signal.aborted) return diagnosed;

      const versionResults: TransportV1ProbeResult[] = [];
      for (const probe of TLS_VERSION_PROBES) {
        if (signal.aborted) break;
        versionResults.push(await collectProbe(
          () => requestPinnedHttps(
            {
              hostname,
              path: targetPath,
              method: "HEAD",
              followRedirects: false,
              allowedPaths: [targetPath],
              allowCustomPaths: dependencies.allowCustomTargetPath,
              signal,
              tlsVersion: probe.tlsVersion,
              allowUntrustedCertificate: true,
              timeoutMs: 2_000,
            },
            {
              lookupFactory,
              requestFactory: dependencies.httpsRequestFactory,
            },
          ),
          (result) => ({
            evidence: result.tlsProtocol === probe.tlsVersion
              ? { [probe.evidenceKey]: true }
              : {},
            requestsCount: result.requestsCount,
            bytesCount: result.bytesCount,
          }),
          hostname,
          `tls-${probe.tlsVersion}`,
          diagnosticWriter,
        ));
      }
      const versionEvidence: TransportV1Evidence = {};
      // `diagnosed` conserva el motivo del certificado y el coste de su sonda.
      let requestsCount = diagnosed.requestsCount;
      let bytesCount = diagnosed.bytesCount;
      for (const [index, result] of versionResults.entries()) {
        requestsCount += result.requestsCount;
        bytesCount += result.bytesCount;
        const evidenceKey = TLS_VERSION_PROBES[index].evidenceKey;
        if (typeof result.evidence[evidenceKey] === "boolean") {
          versionEvidence[evidenceKey] = result.evidence[evidenceKey];
        } else if (result.errorCode === "tls_handshake_failed") {
          versionEvidence[evidenceKey] = false;
        } else if (result.errorCode && Object.keys(negotiated.evidence).length > 0) {
          // Si la conexión principal no observó nada (host no alcanzable), sus fallos de versión solo repiten esa
          // causa: ya queda en `errorCode` y no se guardan como evidencia, para que una observación vacía siga vacía.
          versionEvidence[TLS_VERSION_PROBES[index].errorKey] = result.errorCode;
        }
      }
      return {
        evidence: { ...diagnosed.evidence, ...versionEvidence },
        requestsCount,
        bytesCount,
        ...(negotiated.errorCode ? { errorCode: negotiated.errorCode } : {}),
      };

    },
    async observeHttp(hostname, method, signal, targetPath = "/") {
      return collectProbe(
        () =>
          requestPinnedHttpUpgrade(
            {
              hostname,
              path: targetPath,
              method,
              allowedPaths: [targetPath],
              allowCustomPaths: dependencies.allowCustomTargetPath,
              signal,
            },
            {
              httpsCa: dependencies.httpsCa,
              lookupFactory,
              requestFactory: dependencies.httpRequestFactory,
              httpsRequestFactory: dependencies.httpsRequestFactory,
            },
          ),
        (result) => ({
          evidence: {
            statusCode: result.statusCode,
            redirectedToHttps: result.redirectedToHttps,
            finalScheme: result.finalScheme,
            ...(result.upgradeStatusCode === undefined ? {} : { upgradeStatusCode: result.upgradeStatusCode }),
            ...(result.hostnameRedirectEvidence ? {
              requestedHostname: result.hostnameRedirectEvidence.requestedHostname,
              finalHostname: result.hostnameRedirectEvidence.finalHostname,
              ...(result.hostnameRedirectEvidence.redirectStatusCode !== null
                ? { redirectStatusCode: result.hostnameRedirectEvidence.redirectStatusCode }
                : {}),
              ...(result.hostnameRedirectEvidence.redirectFromHostname
                ? { redirectFromHostname: result.hostnameRedirectEvidence.redirectFromHostname }
                : {}),
              ...(result.hostnameRedirectEvidence.redirectToHostname
                ? { redirectToHostname: result.hostnameRedirectEvidence.redirectToHostname }
                : {}),
              ...(result.hostnameRedirectEvidence.canonicalHostname
                ? { canonicalHostname: result.hostnameRedirectEvidence.canonicalHostname }
                : {}),
            } : {}),
          },
          requestsCount: result.requestsCount,
          bytesCount: result.bytesCount,
        }),
        hostname,
        method === "HEAD" ? "http-head" : "http-get",
        diagnosticWriter,
      );
    },
    async observeHeaders(hostname, signal, targetPath = "/") {
      return collectProbe(
        async () => {
          const observationStartedAt = Date.now();
          const page = await requestPinnedHttps(
            {
              hostname,
              allowCanonicalWwwRedirects: true,
              allowSameSiteRedirects: true,
              path: targetPath,
              method: "GET",
              allowedPaths: [targetPath],
              allowCustomPaths: dependencies.allowCustomTargetPath,
              signal,
              inspectPage: dependencies.inspectPage === true,
              capturePublicPolicyLinks: dependencies.inspectPublicPolicies === true,
            },
            {
              ca: dependencies.httpsCa,
              lookupFactory,
              requestFactory: dependencies.httpsRequestFactory,
            },
          );
          if (!dependencies.inspectPublicPolicies) return { page };
          writeProbeTiming(diagnosticWriter, hostname, "headers-page", observationStartedAt, "ok");
          const policy = await collectPublicPolicyEvidence({
            hostname,
            links: page.publicPolicyLinks ?? [],
            initialStatusCode: page.tlsAuthorized ? page.statusCode : 200,
            initialPageInspectable: page.tlsAuthorized && page.publicPolicyPageInspectable === true,
            signal,
            fetchDocument: policyFetcher,
            classifyHtml: classifyPublicPolicyHtml,
            budget: {
              durationMs: Math.max(0, PUBLIC_POLICY_CRAWL_LIMITS.durationMs - (Date.now() - observationStartedAt)),
              requests: Math.max(0, PUBLIC_POLICY_CRAWL_LIMITS.requests - page.requestsCount),
              bytes: Math.max(0, PUBLIC_POLICY_CRAWL_LIMITS.bytes - page.bytesCount),
            },
          });
          return { page, policy };
        },
        ({ page, policy }) => ({
          evidence: {
            finalScheme: "https",
            ...(page.tlsAuthorized ? (page.securityHeaders ?? {}) : {}),
            // Respuesta de la que salen las cabeceras (tras seguir redirecciones del mismo sitio). Solo la consume la
            // auditoría V2; el ejecutor V1 las retira antes de sanear (`withoutHeadersResponseOrigin`).
            ...(page.tlsAuthorized && page.securityHeaders
              ? {
                [HEADERS_RESPONSE_HOSTNAME_KEY]: page.finalHostname, [HEADERS_RESPONSE_STATUS_KEY]: page.statusCode,
                ...headersPresenceEvidence(page.headerPresence),
              }
              : {}),
            ...(page.tlsAuthorized && page.passivePageSignals
              ? toPassivePageEvidence(page.passivePageSignals)
              : {}),
            ...(policy ? toPublicPolicyTransportEvidence(policy) : {}),
          } satisfies TransportV1Evidence,
          requestsCount: page.requestsCount + (policy?.requestsCount ?? 0),
          bytesCount: page.bytesCount + (policy?.bytesCount ?? 0),
          // Canal aparte de la evidencia: solo con TLS autorizado, la política de la misma respuesta HTTPS final.
          ...(page.tlsAuthorized ? { hstsPolicy: page.hstsPolicy } : {}),
        }),
        hostname,
        "headers",
        diagnosticWriter,
      );
    },
  };
}

function toPassivePageEvidence(
  signals: NonNullable<PinnedHttpsResult["passivePageSignals"]>,
): TransportV1Evidence {
  return {
    inspected: signals.inspected,
    thirdPartyResourceReferences: signals.thirdPartyResourceReferences,
    knownTrackingResourceReferences: signals.knownTrackingResourceReferences,
    consentPromptDetected: signals.consentPromptDetected,
    cookieCount: signals.cookieCount,
    insecureCookieCount: signals.insecureCookieCount,
    catalogMatchCount: signals.catalogMatchCount,
    responseTimeMs: signals.responseTimeMs,
    responseBytes: signals.responseBytes,
  };
}

function toPublicPolicyTransportEvidence(
  evidence: import("./public-policy-crawler.js").PublicPolicyEvidence,
): TransportV1Evidence {
  return {
    inspected: evidence.reasonCode !== "auditor_error" && evidence.reasonCode !== "budget_exhausted",
    privacyPolicyLinksFound: evidence.linksFound,
    policyLinksFound: evidence.linksFound,
    sitePrivacyPolicyFetched: evidence.pagesInspected > 0,
    policyPagesFetched: evidence.pagesInspected,
    policyPagesMissing: evidence.unavailablePages,
    policyPagesDenied: evidence.accessDeniedPages,
    policyRecipientsMentioned: evidence.providers.length > 0,
    policyPurposesMentioned: evidence.providers.length > 0 && evidence.providers.length === evidence.providersWithPurpose.length,
    policyTextBlocked: evidence.reasonCode === "access_denied",
    policyProbeFailed: evidence.reasonCode === "auditor_error" || evidence.reasonCode === "budget_exhausted",
    publicPolicyLinksFound: evidence.linksFound,
    publicPolicyPagesInspected: evidence.pagesInspected,
    publicPolicyUnavailablePages: evidence.unavailablePages,
    publicPolicyAccessDeniedPages: evidence.accessDeniedPages,
    publicPolicyProviderMentions: evidence.providers.length,
    publicPolicyProvidersMissingPurpose: evidence.providers.length - evidence.providersWithPurpose.length,
    publicPolicyCategories: evidence.categories.join(","),
    publicPolicyDeclaredServices: JSON.stringify(evidence.declaredServices),
    publicPolicyDiscoveredDocuments: JSON.stringify(evidence.discoveredDocuments),
    publicPolicyAuditorError: evidence.reasonCode === "auditor_error",
    publicPolicyBudgetExhausted: evidence.reasonCode === "budget_exhausted",
  };
}

function assertNotAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new Error("request_aborted");
}

function getTlsEvidence(
  tlsAuthorized: boolean,
  tlsProtocol: "TLSv1" | "TLSv1.1" | "TLSv1.2" | "TLSv1.3" | undefined,
): TransportV1Evidence {
  if (!tlsAuthorized || !tlsProtocol) return {};
  return {
    ...(tlsProtocol === "TLSv1.2" || tlsProtocol === "TLSv1.3"
      ? { protocol: tlsProtocol }
      : {}),
    certificateValid: true,
    hostnameMatches: true,
  };
}

/** Tiempo de una sonda, solo números y nombre cerrado (diagnóstico de tiempos por etapa). Nunca altera el resultado. */
function writeProbeTiming(
  diagnosticWriter: NetworkProbeDiagnosticWriter,
  hostname: string,
  operation: string,
  startedAt: number,
  outcome: "ok" | "error",
): void {
  try {
    diagnosticWriter(JSON.stringify({ type: "network_probe_timing", hostname, operation, durationMs: Date.now() - startedAt, outcome }));
  } catch {
    // El diagnóstico no cambia el resultado de la sonda.
  }
}

async function collectProbe<T>(
  operation: () => Promise<T>,
  project: (result: T) => TransportV1ProbeResult,
  hostname: string,
  operationName: string,
  diagnosticWriter: NetworkProbeDiagnosticWriter,
): Promise<TransportV1ProbeResult> {
  const startedAt = Date.now();
  try {
    const projected = project(await operation());
    writeProbeTiming(diagnosticWriter, hostname, operationName, startedAt, "ok");
    return projected;
  } catch (error) {
    writeProbeTiming(diagnosticWriter, hostname, operationName, startedAt, "error");
    const errorCode = safeTransportErrorCode(error, "transport_failed");
    try {
      diagnosticWriter(JSON.stringify({
        type: "network_probe_exception",
        hostname,
        operation: operationName,
        errorCode,
        exception: captureInternalException(error),
      }));
    } catch {
      // Logging must not alter a scan result.
    }
    return {
      evidence: {},
      requestsCount: error instanceof PinnedTransportError ? error.requestsCount : 0,
      bytesCount: error instanceof PinnedTransportError ? error.bytesCount : 0,
      errorCode,
    };
  }
}
