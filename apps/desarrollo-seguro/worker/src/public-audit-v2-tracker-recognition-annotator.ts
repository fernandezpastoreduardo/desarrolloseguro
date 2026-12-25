import { createHash } from "node:crypto";
import type { PublicAuditCaptureDeterministicFactsV2, PublicAuditIdentifierTransmissionV1 } from "@desarrolloseguro/core";
import { isThirdPartyPrivacyHost, parsePublicAuditIdentifierTransmissionV1 } from "@desarrolloseguro/core";
import {
  createPrivacyTrackerCatalog,
  PRIVACY_TRACKER_CURATED_V1,
  type PrivacyTrackerCatalog,
  type PrivacyTrackerCuratedEntry,
} from "./privacy-tracker-catalog.js";
import { createPrivacyTrackerSeedV1, type PrivacyTrackerSeed } from "./privacy-tracker-seed.js";
import { PRIVACY_TRACKER_SEED_V1_DOMAINS } from "./privacy-tracker-seed-v1-data.js";
import type { PublicAuditV2AfterReject, PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";

/**
 * Anota la observación pasiva de navegador con los hechos del contrato V2 (E4-1c):
 * `firstParty` (mismo sitio: criterio de `isThirdPartyPrivacyHost`) y `recognition` (catálogo de rastreadores).
 * Especificación: agentic-guidelines/desarrollo-seguro/public-audit-v2-browser-before-choice-facts.md
 *
 * No observa nada: solo clasifica lo ya observado. Los valores de cookies y almacenamiento nunca llegan aquí.
 */

type PhaseFacts = PublicAuditCaptureDeterministicFactsV2["branches"][number]["phases"][number];
export type PublicAuditBrowserCookieFactV2 = PhaseFacts["cookies"][number];
export type PublicAuditBrowserWebStorageFactV2 = PhaseFacts["webStorage"][number];
export type PublicAuditBrowserThirdPartyRequestFactV2 = PhaseFacts["thirdPartyRequests"][number];
export type PublicAuditBrowserRecognitionV2 = NonNullable<PublicAuditBrowserCookieFactV2["recognition"]>;

/** Las tres listas de una fase, con `observedAt` (checkpoint `initial`), y si la carga del navegador terminó. */
export type PublicAuditBrowserBeforeChoiceFactsV2 = {
  cookies: PublicAuditBrowserCookieFactV2[];
  webStorage: PublicAuditBrowserWebStorageFactV2[];
  thirdPartyRequests: PublicAuditBrowserThirdPartyRequestFactV2[];
  browserLoadComplete: boolean;
  /** Medición sin cookies (C3b-1), solo si la observación la trae. Categórica: estado y proveedores con prueba. */
  identifierTransmission?: PublicAuditIdentifierTransmissionV1;
};

/** Las mismas listas sin `observedAt`: el worker lo toma del checkpoint al volcarlas en la fase. */
export type PublicAuditBrowserAnnotatedFactsV2 = {
  cookies: Array<Omit<PublicAuditBrowserCookieFactV2, "observedAt">>;
  webStorage: Array<Omit<PublicAuditBrowserWebStorageFactV2, "observedAt">>;
  thirdPartyRequests: Array<Omit<PublicAuditBrowserThirdPartyRequestFactV2, "observedAt">>;
  /** `pageLoad === "complete"` de la observación: la carga del navegador terminó. Viaja en la fase del bundle. */
  browserLoadComplete: boolean;
  /** Medición sin cookies (C3b-1): sin fecha, el bundle la fecha en el checkpoint `initial`. Ausente sin medición. */
  identifierTransmission?: PublicAuditIdentifierTransmissionV1;
};

/**
 * Catálogo listo para anotar: el clasificador (que devuelve el `providerId` de cada host reconocido) y la versión
 * del catálogo para la medición interna.
 */
export type PublicAuditTrackerCatalogV2 = {
  readonly classifier: PrivacyTrackerCatalog;
  /** 1 a 64 caracteres `[a-z0-9.-]`; solo sale a la medición interna. */
  readonly catalogVersion: string;
};

export type PublicAuditBrowserAnnotationInputV2 = Pick<
  PublicAuditV2BrowserObservation,
  "observedAt" | "pageLoad" | "cookies" | "webStorage" | "thirdPartyRequests" | "cookielessIdentifier"
>;

export function createPublicAuditTrackerCatalogV2(input: {
  curated: readonly PrivacyTrackerCuratedEntry[];
  seed: PrivacyTrackerSeed;
  catalogVersion: string;
}): PublicAuditTrackerCatalogV2 {
  return {
    classifier: createPrivacyTrackerCatalog(input.curated, input.seed),
    catalogVersion: input.catalogVersion,
  };
}

/** Lectura posterior al rechazo cuando el clic se aplicó (`afterReject.status === "applied"`). */
export type PublicAuditAppliedAfterRejectV2 = Extract<PublicAuditV2AfterReject, { status: "applied" }>;

/**
 * Anota la lectura `applied` posterior al rechazo con la misma regla que la observación previa al consentimiento
 * (`firstParty` y `recognition`). Las listas son solo las peticiones de terceros posteriores al clic (delta).
 * El `observedAt` que devuelve el resultado es el de cada hecho; el checkpoint `after_action` lo aporta el bundle.
 */
export function annotateAfterRejectWithRecognition(
  afterReject: PublicAuditAppliedAfterRejectV2,
  siteHostname: string,
  catalog: PublicAuditTrackerCatalogV2,
): PublicAuditBrowserBeforeChoiceFactsV2 {
  return annotateBrowserObservationWithRecognition(afterReject, siteHostname, catalog);
}

/** Catálogo por defecto (curación v1 + semilla v1). La versión deriva del contenido, así que cambiar datos la cambia. */
export function createDefaultPublicAuditTrackerCatalogV2(): PublicAuditTrackerCatalogV2 {
  const digest = createHash("sha256")
    .update(JSON.stringify(PRIVACY_TRACKER_CURATED_V1))
    .update("\n")
    .update(PRIVACY_TRACKER_SEED_V1_DOMAINS)
    .digest("hex");
  return createPublicAuditTrackerCatalogV2({
    curated: PRIVACY_TRACKER_CURATED_V1,
    seed: createPrivacyTrackerSeedV1(),
    catalogVersion: `privacy-tracker-v1-${digest.slice(0, 16)}`,
  });
}

/**
 * Devuelve los hechos del contrato con `firstParty` y `recognition`. `null` significa no reconocido.
 * El `providerId` sale del propio clasificador (por host), nunca de una búsqueda por nombre visible.
 */
export function annotateBrowserObservationWithRecognition(
  observation: PublicAuditBrowserAnnotationInputV2,
  siteHostname: string,
  catalog: PublicAuditTrackerCatalogV2,
): PublicAuditBrowserBeforeChoiceFactsV2 {
  const observedAt = observation.observedAt;
  return {
    // `pageLoad` se decide al quedar la red en reposo y la lista de terceros se lee después (aviso, rechazo): una petición
    // posterior puede seguir sin respuesta. Con alguna en vuelo la carga leída no está completa (core solo admite
    // `pending` así); sin esto, el informe entero fallaba según el instante de la petición.
    browserLoadComplete: observation.pageLoad === "complete" &&
      observation.thirdPartyRequests.every(({ outcome }) => outcome !== "pending"),
    cookies: observation.cookies.map((cookie) => ({
      name: cookie.name,
      domain: cookie.domain,
      secure: cookie.secure,
      httpOnly: cookie.httpOnly,
      sameSite: cookie.sameSite,
      session: cookie.session,
      setBy: cookie.setBy,
      firstParty: !isThirdPartyPrivacyHost(siteHostname, cookie.domain),
      recognition: cookieRecognition(cookie, siteHostname, catalog),
      observedAt,
    })),
    webStorage: observation.webStorage.map((entry) => ({
      storageKind: entry.storageKind,
      keyName: entry.keyName,
      hostname: entry.hostname,
      recognition: storageRecognition(entry, siteHostname, catalog),
      observedAt,
    })),
    thirdPartyRequests: observation.thirdPartyRequests.map((request) => ({
      hostname: request.hostname,
      resourceType: resourceTypeOrThrow(request.resourceType),
      statusCode: request.statusCode,
      outcome: request.outcome,
      hasIdentifierParam: request.hasIdentifierParam,
      ...(request.documentedEndpoint !== undefined ? { documentedEndpoint: request.documentedEndpoint } : {}),
      ...(request.attemptedCategories !== undefined ? { attemptedCategories: request.attemptedCategories } : {}),
      recognition: hostRecognition(request.hostname, catalog),
      observedAt,
    })),
    ...identifierTransmissionOf(observation),
  };
}

/**
 * Pasa al informe solo la medición sin cookies que la observación trae (ausente si la bandera estuvo apagada). Se
 * valida con el contrato de core: el estado `not_measured_disabled` no se publica y falla aquí.
 */
function identifierTransmissionOf(
  observation: PublicAuditBrowserAnnotationInputV2,
): { identifierTransmission?: PublicAuditIdentifierTransmissionV1 } {
  if (observation.cookielessIdentifier === undefined) return {};
  return { identifierTransmission: parsePublicAuditIdentifierTransmissionV1(observation.cookielessIdentifier) };
}

/** Mismo conjunto cerrado que `PUBLIC_AUDIT_CAPTURE_RESOURCE_TYPES_V2` de core. Un valor ajeno falla, no se recorta. */
const RESOURCE_TYPES = [
  "document", "stylesheet", "image", "media", "font", "script", "texttrack", "xhr", "fetch",
  "eventsource", "websocket", "manifest", "other",
] as const;
type ResourceType = PublicAuditBrowserThirdPartyRequestFactV2["resourceType"];

function resourceTypeOrThrow(value: string): ResourceType {
  if (!(RESOURCE_TYPES as readonly string[]).includes(value)) throw new Error("public_audit_browser_resource_type_invalid");
  return value as ResourceType;
}

function cookieRecognition(
  cookie: { name: string; domain: string },
  siteHostname: string,
  catalog: PublicAuditTrackerCatalogV2,
): PublicAuditBrowserRecognitionV2 | null {
  const classification = catalog.classifier.classifyTrackerCookie(cookie.name, cookie.domain, siteHostname);
  if (!classification.recognized) return null;
  return {
    catalogVersion: catalog.catalogVersion,
    origin: "curated",
    providerId: classification.providerId,
    category: classification.category,
  };
}

/**
 * Una clave de almacenamiento web se reconoce por su host (como una petición) o, si el host no reconoce nada, por su
 * nombre con la misma regla que una cookie: el nombre declarado del proveedor en el dominio del proveedor o, en el
 * origen del sitio, un nombre de primera parte declarado (p. ej. `_hjSessionStorageTest`, comprobación de Hotjar
 * que el código de seguimiento escribe en `sessionStorage` del propio sitio). Se reutiliza `cookieRecognition` porque
 * el catálogo declara nombres de cookie, no de almacenamiento.
 */
function storageRecognition(
  entry: { keyName: string; hostname: string },
  siteHostname: string,
  catalog: PublicAuditTrackerCatalogV2,
): PublicAuditBrowserRecognitionV2 | null {
  return hostRecognition(entry.hostname, catalog)
    ?? cookieRecognition({ name: entry.keyName, domain: entry.hostname }, siteHostname, catalog);
}

/** Reconocimiento de un host del catálogo (curado o semilla); `null` si no se reconoce. Lo usa la medición sin cookies. */
export function hostRecognition(hostname: string, catalog: PublicAuditTrackerCatalogV2): PublicAuditBrowserRecognitionV2 | null {
  const classification = catalog.classifier.classifyTrackerHost(hostname);
  if (!classification.recognized) return null;
  if (classification.origin === "seed") {
    return { catalogVersion: catalog.catalogVersion, origin: "seed", providerId: null, category: "unclassified_tracker" };
  }
  return {
    catalogVersion: catalog.catalogVersion,
    origin: "curated",
    providerId: classification.providerId,
    category: classification.category,
  };
}
