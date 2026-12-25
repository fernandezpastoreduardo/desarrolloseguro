/**
 * Lo observado antes de elegir en las dos cargas limpias de la etapa de consentimiento (controles P6 y P7): atribuye a
 * cada conexión el proveedor y la finalidad del catálogo. Solo categorías y nombres de proveedor, nunca valores.
 */
import type { PublicAuditConnectionPurposeV1 } from "@desarrolloseguro/core/public-audit-before-choice-connections-v1";
import type {
  PublicAuditPublishedBeforeChoiceRowV1,
  PublicAuditPublishedBeforeChoiceV1,
} from "@desarrolloseguro/core/public-audit-before-choice-published-v1";
import { PRIVACY_TRACKER_CURATED_V1 } from "./privacy-tracker-catalog.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import type { PublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";

/**
 * Dominios de un proveedor que además sirven contenido, reproductor o funciones generales: la finalidad del proveedor
 * no se hereda salvo que lo enviado lleve identificador de seguimiento (decisión de la central, 2026-12-25).
 */
const GENERAL_DOMAINS = [
  ["jwpsrv.com", "analytics"], ["jwpcdn.com", "analytics"], ["jwplayer.com", "analytics"], ["jwplatform.com", "analytics"],
  ["google.com", "advertising"], ["googletagmanager.com", "analytics"],
] as const;
const TRACKING_IDENTIFIERS: ReadonlySet<string> = new Set(["user", "device", "click"]);

type ConnectionRow = NonNullable<PublicAuditV2BrowserObservation["beforeChoiceConnections"]>["rows"][number];

export function beforeChoiceOfLoads(
  loads: readonly PublicAuditV2BrowserObservation[],
  classifier: PublicAuditTrackerCatalogV2["classifier"],
): PublicAuditPublishedBeforeChoiceV1 | undefined {
  const read = loads.filter(({ status, beforeChoiceConnections }) =>
    status === "observed" && beforeChoiceConnections !== undefined);
  const hostsOf = read.map(({ beforeChoiceConnections }) =>
    new Set(beforeChoiceConnections!.rows.map(({ hostname }) => hostname)));
  // Un identificador en el nombre del host solo lo es si ese host no se repite en la otra carga.
  const repeated = (hostname: string): boolean => hostsOf.length === 2 && hostsOf.every((hosts) => hosts.has(hostname));
  const published = read.map(({ beforeChoiceConnections, beforeChoiceStored }) => ({
    rows: beforeChoiceConnections!.rows.map((row) => publishedRow(repeated(row.hostname)
      ? { ...row, identifiers: row.identifiers.filter((kind) => kind !== "hostname") } : row, classifier)),
    ...(beforeChoiceConnections!.truncated === true ? { truncated: true as const } : {}),
    stored: beforeChoiceStored?.stored ?? [],
    ...(beforeChoiceStored?.recaptcha === undefined ? {} : { recaptcha: beforeChoiceStored.recaptcha }),
  }));
  const something = published.some((load) => load.rows.length > 0 || load.stored.length > 0 || load.recaptcha !== undefined);
  return something ? { version: 1, loads: published } : undefined;
}

function publishedRow(
  row: ConnectionRow,
  classifier: PublicAuditTrackerCatalogV2["classifier"],
): PublicAuditPublishedBeforeChoiceRowV1 {
  const found = row.party === "third" ? classifier.classifyTrackerHost(row.hostname) : null;
  const providerId = found?.recognized === true && found.origin === "curated" ? found.providerId : null;
  const provider = providerId === null ? null
    : PRIVACY_TRACKER_CURATED_V1.find((entry) => entry.providerId === providerId)?.provider ?? null;
  const general = GENERAL_DOMAINS.find(([domain]) => row.hostname === domain || row.hostname.endsWith(`.${domain}`));
  let purpose: PublicAuditConnectionPurposeV1 | null = null;
  if (row.party === "third" && general !== undefined) {
    if (row.identifiers.some((kind) => TRACKING_IDENTIFIERS.has(kind))) purpose = general[1];
  } else if (found?.recognized === true && found.origin === "curated") {
    purpose = found.category === "analytics" || found.category === "advertising" ? found.category
      : found.category === "heatmap" ? "tracking" : null;
  }
  return { ...row, providerId, provider, purpose };
}
