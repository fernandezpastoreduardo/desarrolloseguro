/**
 * Fixtures sintéticas de observación para el adaptador de la etapa de consentimiento (T2a). Sin red ni navegador. Los
 * nombres de cookies y textos de control son ficticios; el sitio de referencia es un host de prueba.
 */
import type { PublicAuditV2BrowserCookie, PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import type { PublicAuditV2ConsentControlNode } from "./public-audit-v2-consent-control-candidates.js";
import type {
  ConsentStageCookiePolicyObservation,
  ConsentStageLoadObservation,
  ConsentStageObservation,
} from "./public-audit-v2-consent-stage-observation-types.js";
import type { PublicAuditV2NoticeSnapshot } from "./public-audit-v2-notice-snapshot.js";

export const FIXTURE_SITE = "www.ejemplo-consentimiento.test";

/** Observación observada, con carga completa, sin cookies ni claves y sin errores. */
export function observedBrowser(overrides: Partial<PublicAuditV2BrowserObservation> = {}): PublicAuditV2BrowserObservation {
  return {
    status: "observed",
    failureCode: null,
    requestedHostname: FIXTURE_SITE,
    observedAt: "2026-12-22T10:00:00.000Z",
    pageLoad: "complete",
    pendingRequestCount: 0,
    cookies: [],
    webStorage: [],
    thirdPartyRequests: [],
    discardedEntries: 0,
    unreadEntries: 0,
    ...overrides,
  };
}

/** Observación fallida: listas vacías y código de fallo, como produce el procesador. */
export function failedBrowser(failureCode: PublicAuditV2BrowserObservation["failureCode"]): PublicAuditV2BrowserObservation {
  return observedBrowser({ status: "failed", failureCode, pageLoad: null, pendingRequestCount: null });
}

export function cookie(name: string, domain: string = FIXTURE_SITE): PublicAuditV2BrowserCookie {
  return { name, domain, secure: true, httpOnly: false, sameSite: "lax", session: true, setBy: "unknown" };
}

/** Snapshot del documento sin truncado y con el `document` principal. */
export function completeSnapshot(truncation: PublicAuditV2NoticeSnapshot["truncation"] = null): PublicAuditV2NoticeSnapshot {
  return { truncation, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [] }] };
}

/** Control de consentimiento dentro de un gestor identificado (contexto del llamador). */
export function contextualControl(text: string, role = "button"): PublicAuditV2ConsentControlNode {
  return { role, text, consentContainer: true };
}

/** Control sin contexto: se localiza pero no se clasifica (dictamen #14, 14.1). */
export function contextlessControl(text: string, role = "button"): PublicAuditV2ConsentControlNode {
  return { role, text, consentContainer: false };
}

/** Carga previa a elegir limpia, pasiva, completa, con lectura de almacenamiento completa y sin controles. */
export function cleanObservedLoad(overrides: Partial<ConsentStageLoadObservation> = {}): ConsentStageLoadObservation {
  return {
    browser: observedBrowser(),
    snapshot: completeSnapshot(),
    cleanProfile: true,
    passiveObservation: true,
    storageReadComplete: true,
    controlNodes: [],
    viewport: null,
    ambiguousCorroborated: false,
    ...overrides,
  };
}

export const POLICY_READ_UNDECLARED_ONLY: ConsentStageCookiePolicyObservation = {
  state: "read",
  declarationOf: () => "undeclared",
};

/** Dos cargas limpias concordantes con la política indicada. */
export function observationWith(
  cookiePolicy: ConsentStageCookiePolicyObservation,
  loads: readonly [ConsentStageLoadObservation, ConsentStageLoadObservation] = [cleanObservedLoad(), cleanObservedLoad()],
): ConsentStageObservation {
  return { loads, cookiePolicy };
}
