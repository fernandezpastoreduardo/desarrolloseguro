import type { PublicAuditTransparencyMeasurementV1 } from "@desarrolloseguro/core";
import { PUBLIC_AUDIT_ACCEPT_WITHDRAW_NOT_EXECUTED_CAUSE_V2 } from "@desarrolloseguro/core";
import type { PublicAuditAccessibilityMeasurementV1, PublicAuditCaptureSourceCauseV2, PublicAuditHeaderPresenceV1, PublicAuditPerformanceMeasurementV1 } from "@desarrolloseguro/core";
import {
  createPublicAuditCaptureBundleV2,
  type PublicAuditCaptureBundleV2,
} from "./public-audit-capture-bundle-v2.js";
import { wwwAliasOf } from "./www-alias.js";
import type { PublicAuditBrowserAnnotatedFactsV2 } from "./public-audit-v2-tracker-recognition-annotator.js";
import type { PublicAuditV2LiPublishedInitialFact } from "./public-audit-v2-li-options-published-fact.js";

type Source = "dns" | "tls" | "network" | "headers";
type Branch = "reject" | "accept_withdraw";

export type PublicAuditBaselineSourceV2<Evidence> =
  | { state: "observed"; evidence: Evidence }
  | { state: "unavailable"; cause: PublicAuditCaptureSourceCauseV2 };

export type PublicAuditBaselineCaptureInputV2 = {
  analysisId: string;
  runId: string;
  requestId: string;
  requestedHostname: string;
  /** Canonical UTC instant (milliseconds) at which the single baseline request completed. */
  observedAt: string;
  dns: PublicAuditBaselineSourceV2<{ aRecordCount: number; aaaaRecordCount: number; addressClass: "all_public" | "contains_non_public" }>;
  tls: PublicAuditBaselineSourceV2<{
    protocol: "TLSv1" | "TLSv1.1" | "TLSv1.2" | "TLSv1.3" | "other" | null;
    certificate: "valid" | "invalid" | "expired" | "self_signed" | "unknown";
    hostnameMatch: "match" | "mismatch" | "unknown";
    /** Solo cuando la sonda de versiones TLS se ejecutó: true = el handshake con TLS 1.0 se completó. */
    tls10Accepted?: boolean;
    /** Solo cuando la sonda de versiones TLS se ejecutó: true = el handshake con TLS 1.1 se completó. */
    tls11Accepted?: boolean;
  }>;
  /** Main-document response of `https://hostname/`; a redirect is recorded but never followed here. */
  http: PublicAuditBaselineSourceV2<{
    statusCode: number;
    redirect: null | { toHostname: string; toScheme: "http" | "https" };
    /**
     * Solo con `redirect`: estado de la respuesta final del salto que la sonda HTTP siguió hasta `redirect.toHostname`.
     * Ausente si no se siguió hasta ese destino: entonces la redirección se registra sin seguir.
     */
    destinationStatusCode?: number;
  }>;
  headers: PublicAuditBaselineSourceV2<{
    hsts: boolean; nosniff: boolean; frameProtection: boolean; referrerPolicy: boolean; csp: boolean;
    /** Host y estado de la respuesta de la que salieron las cabeceras. Ausente en registros antiguos. */
    responseOrigin?: { hostname: string; statusCode: number };
    /** Presencia de HSTS, Referrer-Policy y CSP (y directivas CSP) de esa respuesta. Ausente en registros antiguos. */
    presence?: PublicAuditHeaderPresenceV1;
  }>;
  /**
   * DNS y certificado de la variante con o sin `www` a la que redirige el nombre pedido, medidos con las mismas
   * protecciones que él. No entra si es otro nombre o contradice el salto seguido. Sin medir, el control queda sin observar.
   */
  finalHost?: {
    hostname: string;
    dns: PublicAuditBaselineCaptureInputV2["dns"];
    tls: PublicAuditBaselineCaptureInputV2["tls"];
  };
  /**
   * Estado del navegador ya anotado (firstParty y recognition) en `before_consent`/`initial`. Sin él, las listas
   * quedan vacías: no observado. Se vuelca en ambas ramas con el `observedAt` del checkpoint inicial.
   */
  browser?: PublicAuditBrowserAnnotatedFactsV2;
  /**
   * Estado del navegador tras el clic de rechazo (fase `rejected`, checkpoint `after_action`), ya anotado. `observedAt`
   * es el fin de la lectura posterior al clic. Ausente: la fase `rejected` queda sin alcanzar.
   */
  browserAfterReject?: PublicAuditBrowserAnnotatedFactsV2 & { observedAt: string };
  /**
   * Hecho inicial de opciones de interés legítimo (F0, texto aprobado). Ausente si no se pidió, no se observó o no es
   * publicable. No forma parte del bundle de captura: viaja hasta el contrato del informe público.
   */
  legitimateInterestOptions?: PublicAuditV2LiPublishedInitialFact;
  /** Medición de Transparencia: viaja hasta el informe público, fuera del bundle de captura. */
  transparencyMeasurement?: PublicAuditTransparencyMeasurementV1;
  /**
   * Filas de la etapa de rendimiento (tarea 7b): exactamente dos, una por perfil. Ausente si la bandera está apagada.
   * Viajan hasta el contrato del informe público con su evidencia; no forman parte del bundle de captura.
   */
  performanceMeasurements?: PublicAuditPerformanceMeasurementV1[];
  /**
   * Filas de la medición de accesibilidad (ACC1): una por perfil. Ausentes si la bandera está apagada. Viajan hasta el
   * contrato del informe público; no forman parte del bundle de captura y no entran en la nota.
   */
  accessibilityMeasurements?: PublicAuditAccessibilityMeasurementV1[];
};

const UNREACHED = "capture_observation_incomplete" as const;
/** `accept_withdraw` no se ejecuta en esta versión (CUB2 A): sus fases accepted y after_withdrawal no son «sin observar». */
const NOT_EXECUTED = PUBLIC_AUDIT_ACCEPT_WITHDRAW_NOT_EXECUTED_CAUSE_V2;
function notExecutedPhaseOf(branch: Branch, phase: string): boolean {
  return branch === "accept_withdraw" && (phase === "accepted" || phase === "after_withdrawal");
}
const CAPTURE_ATTRIBUTIONS: ReadonlyArray<readonly [Branch, string, string]> = [
  ["reject", "before_consent", "initial"],
  ["reject", "rejected", "after_action"],
  ["accept_withdraw", "before_consent", "initial"],
  ["accept_withdraw", "accepted", "after_action"],
  ["accept_withdraw", "accepted", "after_reload"],
  ["accept_withdraw", "after_withdrawal", "after_action"],
  ["accept_withdraw", "after_withdrawal", "after_reload"],
];

/**
 * Turns the single unconsented baseline observation into a validated CaptureBundleV2. The same
 * observation is recorded for both consent branches; every later checkpoint is explicitly unreached.
 */
export function createPublicAuditBaselineCaptureBundleV2(input: PublicAuditBaselineCaptureInputV2): PublicAuditCaptureBundleV2 {
  const identity = {
    analysisId: input.analysisId, runId: input.runId, requestId: input.requestId,
    requestedHostname: input.requestedHostname,
  };
  return createPublicAuditCaptureBundleV2({
    contractVersion: 2,
    ...identity,
    deterministicFacts: {
      contractVersion: 2,
      ...identity,
      captureComplete: false,
      captureCauseCode: UNREACHED,
      branches: [
        { branch: "reject", phases: [baselinePhase("reject", input), rejectedPhase(input)] },
        {
          branch: "accept_withdraw",
          phases: [
            baselinePhase("accept_withdraw", input),
            unreachedPhase("accepted", ["after_action", "after_reload"], NOT_EXECUTED),
            unreachedPhase("after_withdrawal", ["after_action", "after_reload"], NOT_EXECUTED),
          ],
        },
      ],
    },
    navigationFacts: {
      contractVersion: 2,
      ...identity,
      coverage: CAPTURE_ATTRIBUTIONS.map(([branch, phase, checkpoint]) => {
        const baseline = phase === "before_consent";
        const complete = baseline && input.http.state === "observed";
        const cause = notExecutedPhaseOf(branch, phase) ? NOT_EXECUTED : UNREACHED;
        return {
          branch, phase, checkpoint, status: complete ? "complete" : "incomplete",
          causeCode: complete ? null : cause,
        };
      }),
      events: navigationEvents(input),
    },
  });
}

function baselinePhase(branch: Branch, input: PublicAuditBaselineCaptureInputV2) {
  const causes = sourceCauses(input);
  const attempted = [input.dns, input.tls, input.http, input.headers].some(({ state }) => state === "observed");
  const hostname = input.requestedHostname;
  const common = { branch, checkpoint: "initial" as const, hostname, observedAt: input.observedAt };
  const initialObservedAt = attempted ? input.observedAt : null;
  const browser = browserBeforeChoiceFacts(input.browser, initialObservedAt);
  return {
    phase: "before_consent" as const,
    // The attempt concluded as soon as any source answered; sources that did not answer carry their cause.
    checkpoints: [{
      checkpoint: "initial" as const,
      status: attempted ? "complete" as const : "incomplete" as const,
      observedAt: initialObservedAt,
      causeCode: attempted ? null : UNREACHED,
      sourceCauses: causes,
    }],
    ...browser,
    sources: Object.fromEntries((Object.keys(causes) as Source[]).map((source) =>
      [source, causes[source] === null ? "complete" : "incomplete"])),
    causes,
    events: input.http.state !== "observed" ? [] : networkEvents(input, common),
    dnsResolutions: connectionHosts(input).flatMap(({ host, dns }, index) => dns.state !== "observed" ? [] : [{
      ...common, hostname: host, sequence: index + 1, status: "resolved" as const,
      aRecordCount: dns.evidence.aRecordCount, aaaaRecordCount: dns.evidence.aaaaRecordCount,
      addressClass: dns.evidence.addressClass,
      authorization: dns.evidence.addressClass === "all_public" ? "authorized" as const : "blocked" as const,
    }]),
    tlsConnections: tlsHosts(input).flatMap(({ host, tls }, index) => tls === null ? [] : [{
      ...common, hostname: host, connectionSequence: index + 1, observedPhase: "before_consent" as const,
      protocol: tls.protocol, certificate: tls.certificate,
      hostnameMatch: tls.hostnameMatch,
      ...(tls.tls10Accepted !== undefined ? { tls10Accepted: tls.tls10Accepted } : {}),
      ...(tls.tls11Accepted !== undefined ? { tls11Accepted: tls.tls11Accepted } : {}),
    }]),
  };
}

/** El nombre pedido y, con un salto seguido hasta él, el host final medido. */
function connectionHosts(input: PublicAuditBaselineCaptureInputV2) {
  const requested = { host: input.requestedHostname, dns: input.dns, tls: input.tls };
  const destination = destinationOf(input);
  return destination === undefined
    ? [requested]
    : [requested, { host: destination.hostname, dns: destination.dns, tls: destination.tls }];
}

/**
 * TLS de cada nombre. Un destino examinado cuya conexión falla queda como fila sin resultado: el informe nombra la
 * dirección y el certificado del nombre pedido no puede pasar por el suyo (dictamen 26.5).
 */
function tlsHosts(input: PublicAuditBaselineCaptureInputV2) {
  const unexamined = { protocol: null, certificate: "unknown", hostnameMatch: "unknown",
    tls10Accepted: undefined, tls11Accepted: undefined } as const;
  return connectionHosts(input).map(({ host, tls }, index) => ({
    host, tls: tls.state === "observed" ? tls.evidence : index === 0 ? null : unexamined,
  }));
}

function destinationOf(input: PublicAuditBaselineCaptureInputV2): PublicAuditBaselineCaptureInputV2["finalHost"] {
  const destination = input.finalHost;
  const followed = followedRedirect(input)?.redirect.toHostname;
  if (destination === undefined || destination.hostname !== wwwAliasOf(input.requestedHostname) ||
      followed !== undefined && followed !== destination.hostname) return undefined;
  return destination;
}

/**
 * Fase `rejected`: sin lectura posterior al clic queda sin alcanzar. Con ella, el checkpoint `after_action` está completo
 * y solo aporta hechos de navegador; la red, DNS, TLS y cabeceras no se miden tras el rechazo, así que sus fuentes
 * quedan incompletas con la causa sin alcanzar (nunca se presentan como medidas).
 */
function rejectedPhase(input: PublicAuditBaselineCaptureInputV2) {
  const after = input.browserAfterReject;
  if (after === undefined) return unreachedPhase("rejected", ["after_action"]);
  if (input.browser === undefined || !attempted(input)) throw new Error("public_audit_baseline_browser_without_initial_checkpoint");
  const causes = { network: UNREACHED, dns: UNREACHED, tls: UNREACHED, headers: UNREACHED };
  const observedAt = after.observedAt;
  return {
    phase: "rejected" as const,
    checkpoints: [{
      checkpoint: "after_action" as const, status: "complete" as const, observedAt, causeCode: null, sourceCauses: causes,
    }],
    sources: { network: "incomplete", dns: "incomplete", tls: "incomplete", headers: "incomplete" },
    causes,
    browserLoadComplete: after.browserLoadComplete,
    events: [],
    dnsResolutions: [],
    tlsConnections: [],
    cookies: after.cookies.map((fact) => ({ ...fact, observedAt })),
    webStorage: after.webStorage.map((fact) => ({ ...fact, observedAt })),
    thirdPartyRequests: after.thirdPartyRequests.map((fact) => ({ ...fact, observedAt })),
    // La medición sin cookies tras rechazar se fecha en el checkpoint `after_action`, igual que sus hechos de navegador.
    ...(after.identifierTransmission === undefined ? {} : {
      identifierTransmission: { ...after.identifierTransmission, observedAt },
    }),
  };
}

function attempted(input: PublicAuditBaselineCaptureInputV2): boolean {
  return [input.dns, input.tls, input.http, input.headers].some(({ state }) => state === "observed");
}

function unreachedPhase(
  phase: "rejected" | "accepted" | "after_withdrawal",
  checkpoints: string[],
  cause: typeof UNREACHED | typeof NOT_EXECUTED = UNREACHED,
) {
  const causes = { network: cause, dns: cause, tls: cause, headers: cause };
  return {
    phase,
    checkpoints: checkpoints.map((checkpoint) => ({
      checkpoint, status: "incomplete" as const, observedAt: null, causeCode: cause, sourceCauses: causes,
    })),
    sources: { network: "incomplete", dns: "incomplete", tls: "incomplete", headers: "incomplete" },
    causes,
    browserLoadComplete: true,
    events: [],
    dnsResolutions: [],
    tlsConnections: [],
    cookies: [],
    webStorage: [],
    thirdPartyRequests: [],
  };
}

/**
 * Las listas de navegador solo pueden existir con un checkpoint inicial con hora. Sin esa hora no hay nada que
 * volcar: aportar listas en ese caso es un error del llamador, no un recorte silencioso.
 */
function browserBeforeChoiceFacts(
  browser: PublicAuditBrowserAnnotatedFactsV2 | undefined,
  initialObservedAt: string | null,
) {
  if (browser === undefined) return { cookies: [], webStorage: [], thirdPartyRequests: [], browserLoadComplete: true };
  if (initialObservedAt === null) throw new Error("public_audit_baseline_browser_without_initial_checkpoint");
  return {
    browserLoadComplete: browser.browserLoadComplete,
    cookies: browser.cookies.map((fact) => ({ ...fact, observedAt: initialObservedAt })),
    webStorage: browser.webStorage.map((fact) => ({ ...fact, observedAt: initialObservedAt })),
    thirdPartyRequests: browser.thirdPartyRequests.map((fact) => ({ ...fact, observedAt: initialObservedAt })),
    // La medición sin cookies (C3b-1) se fecha en el checkpoint inicial, igual que los hechos de navegador.
    ...(browser.identifierTransmission === undefined ? {} : {
      identifierTransmission: { ...browser.identifierTransmission, observedAt: initialObservedAt },
    }),
  };
}

type EventCommon = { branch: Branch; checkpoint: "initial"; hostname: string; observedAt: string };

/**
 * Un solo documento: la respuesta registrada. Con una redirección que la sonda HTTP y la de cabeceras siguieron hasta el
 * mismo destino, dos eventos del mismo documento: la redirección (sin cabeceras) y la respuesta final, que es la que
 * lleva las cabeceras con su propio host y estado.
 */
function networkEvents(input: PublicAuditBaselineCaptureInputV2, common: EventCommon) {
  if (input.http.state !== "observed") return [];
  const http = input.http.evidence;
  const first = {
    ...common, sequence: 1, documentSequence: 1,
    connectionSequence: input.tls.state === "observed" ? 1 : null,
    phaseAtStart: "before_consent" as const, responsePhase: "before_consent" as const,
    scheme: "https" as const, method: "GET" as const, resourceType: "document" as const,
    isMainDocument: true, outcome: "completed" as const, statusCode: http.statusCode,
  };
  const followed = followedRedirect(input);
  if (followed === null) {
    return [{
      ...first,
      redirect: http.redirect === null ? null : { ...http.redirect, followed: false },
      securityHeaders: input.headers.state === "observed" ? headerFlags(input.headers.evidence) : null,
    }];
  }
  return [
    { ...first, redirect: { ...followed.redirect, followed: true }, securityHeaders: null },
    {
      ...first, hostname: followed.redirect.toHostname, sequence: 2, connectionSequence: null,
      statusCode: followed.statusCode, redirect: null, securityHeaders: followed.headers,
    },
  ];
}

function headerFlags(evidence: {
  hsts: boolean; nosniff: boolean; frameProtection: boolean; referrerPolicy: boolean; csp: boolean;
  presence?: PublicAuditHeaderPresenceV1;
}) {
  const { hsts, nosniff, frameProtection, referrerPolicy, csp, presence } = evidence;
  return { hsts, nosniff, frameProtection, referrerPolicy, csp, ...presence };
}

/** Redirección con destino medido por ambas sondas (mismo host de destino); `null` si no se puede afirmar el salto. */
export function followedRedirect(input: PublicAuditBaselineCaptureInputV2) {
  if (input.http.state !== "observed" || input.headers.state !== "observed") return null;
  const redirect = input.http.evidence.redirect;
  const origin = input.headers.evidence.responseOrigin;
  if (redirect === null || input.http.evidence.destinationStatusCode === undefined || origin === undefined ||
      origin.hostname !== redirect.toHostname) return null;
  return { redirect, statusCode: origin.statusCode, headers: headerFlags(input.headers.evidence) };
}

function sourceCauses(input: PublicAuditBaselineCaptureInputV2): Record<Source, PublicAuditCaptureSourceCauseV2 | null> {
  const cause = <E>(source: PublicAuditBaselineSourceV2<E>) => source.state === "observed" ? null : source.cause;
  // Con destino `www`/apex, DNS y certificado solo están completos si se midieron los dos nombres.
  const destination = destinationOf(input);
  return {
    network: cause(input.http),
    dns: cause(input.dns) ?? (destination === undefined ? null : cause(destination.dns)),
    tls: cause(input.tls) ?? (destination === undefined ? null : cause(destination.tls)),
    headers: cause(input.headers),
  };
}

function navigationEvents(input: PublicAuditBaselineCaptureInputV2) {
  if (input.http.state !== "observed") return [];
  const status = input.http.evidence.statusCode;
  const followed = followedRedirect(input);
  return (["reject", "accept_withdraw"] as const).flatMap((branch) => {
    const base = {
      branch, phase: "before_consent", checkpoint: "initial",
      observedAt: input.observedAt, responseObservedAt: input.observedAt,
      destinationStatusCode: null, destinationObservedAt: null,
      fromHostname: input.requestedHostname, fromScheme: "https", toHostname: null, toScheme: null,
      statusCode: status, initiatorType: null, sourceSequence: null, destinationSequence: null,
    };
    const requested = { ...base, sequence: 1, kind: "requested_document" };
    if (followed === null) return [requested];
    return [requested, {
      ...base, sequence: 2, kind: "http_redirect",
      toHostname: followed.redirect.toHostname, toScheme: followed.redirect.toScheme,
      destinationStatusCode: followed.statusCode, destinationObservedAt: input.observedAt,
      sourceSequence: 1, destinationSequence: 2,
    }];
  });
}
