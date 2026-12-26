/**
 * Lo observado antes de elegir en las dos cargas limpias de la etapa de consentimiento (controles P6 y P7): atribuye a
 * cada conexión el proveedor y la finalidad del catálogo. Solo categorías y nombres de proveedor, nunca valores.
 */
import type { PublicAuditConnectionPurposeV1 } from "@desarrolloseguro/core/public-audit-before-choice-connections-v1";
import type {
  PublicAuditBeforeChoiceLoadV1,
  PublicAuditBeforeChoiceRecaptchaV1,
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
/** Inicio de sesión y mapas: nunca heredan finalidad publicitaria. */
const FUNCTIONAL_HOSTS = /^(?:accounts|maps)\.google\.com$/u;
const TRACKING_IDENTIFIERS: ReadonlySet<string> = new Set(["user", "device", "click"]);

type ConnectionRow = NonNullable<PublicAuditV2BrowserObservation["beforeChoiceConnections"]>["rows"][number];

export function beforeChoiceOfLoads(
  loads: readonly PublicAuditV2BrowserObservation[],
  classifier: PublicAuditTrackerCatalogV2["classifier"],
): PublicAuditPublishedBeforeChoiceV1 | undefined {
  const read = listedLoads(loads);
  // Cada carga limpia estrena contexto: un valor que se repite en las dos no identifica al visitante.
  const valuesOf = read.map(({ beforeChoiceConnections }) =>
    new Set(beforeChoiceConnections?.rows.flatMap(({ trace }) => trace?.values.map(([, hash]) => hash) ?? []) ?? []));
  const hostsOf = read.map(({ beforeChoiceConnections }) =>
    new Set(beforeChoiceConnections?.rows.map(({ hostname }) => hostname) ?? []));
  // Un identificador en el nombre del host solo lo es si ese host no se repite en la otra carga.
  const repeated = (hostname: string): boolean => hostsOf.length === 2 && hostsOf.every((hosts) => hosts.has(hostname));
  const published = read.map(({ beforeChoiceConnections, beforeChoiceStored, egressUnverified }, index) =>
    beforeChoiceConnections === undefined ? unreadLoad() : ({
    rows: beforeChoiceConnections.rows.map(({ trace, ...row }) => {
      const other = valuesOf.length === 2 ? valuesOf[1 - index]! : new Set<string>();
      const identifiers = row.identifiers.filter((kind) => {
        if (kind === "hostname") return !repeated(row.hostname);
        const own = trace?.values.filter(([of]) => of === kind) ?? [];
        return own.length === 0 || own.some(([, hash]) => !other.has(hash));
      });
      // Si no varía ningún valor, se conservan marcados: ni hallazgo ni «no aplica».
      const unvarying = identifiers.length === 0 && row.identifiers.some((kind) => kind !== "hostname");
      const read = publishedRow(unvarying
        ? { ...row, identifiers: row.identifiers.filter((kind) => kind !== "hostname"), unvarying }
        : { ...row, identifiers }, classifier);
      return egressUnverified === true ? withoutAbsenceTraits(read) : read;
    }),
    ...(beforeChoiceConnections.truncated === true ? { truncated: true as const } : {}),
    stored: beforeChoiceStored?.stored ?? [],
    ...(beforeChoiceStored?.recaptcha === undefined ? {} : {
      recaptcha: egressUnverified === true ? withoutAbsentAction(beforeChoiceStored.recaptcha) : beforeChoiceStored.recaptcha,
    }),
    // Con la lista cortada tampoco consta lo que falta.
    ...(egressUnverified === true || beforeChoiceConnections.truncated === true ? { unverified: true as const } : {}),
  }));
  // Una carga sin comprobar se publica aunque no se viera nada: sin el campo, P5 a P7 dirían «no aplica».
  const something = published.some((load) =>
    load.rows.length > 0 || load.stored.length > 0 || load.recaptcha !== undefined || load.unverified === true);
  return something ? { version: 1, loads: published } : undefined;
}

/** «Sin cookies» y «no persistente» afirman que algo no estaba: con la carga sin comprobar no constan. */
function withoutAbsenceTraits(row: PublicAuditPublishedBeforeChoiceRowV1): PublicAuditPublishedBeforeChoiceRowV1 {
  const seen = { ...row };
  delete seen.cookieless;
  delete seen.notPersisted;
  return seen;
}

/** Sin la carga entera, no ver formularios ni campos no acredita que no haya nada que proteger. */
function withoutAbsentAction(recaptcha: PublicAuditBeforeChoiceRecaptchaV1): PublicAuditBeforeChoiceRecaptchaV1 {
  return recaptcha.protectedAction === "absent" ? { ...recaptcha, protectedAction: "unknown" } : recaptcha;
}

/** Las cargas con lectura y las fallidas, que se publican sin comprobar en su posición. */
function listedLoads(loads: readonly PublicAuditV2BrowserObservation[]): PublicAuditV2BrowserObservation[] {
  return loads.filter(({ status, beforeChoiceConnections }) => status !== "observed" || beforeChoiceConnections !== undefined);
}

function unreadLoad(): PublicAuditBeforeChoiceLoadV1 {
  return { rows: [], stored: [], unverified: true };
}

/** La etapa no devolvió las dos cargas: ninguna ausencia consta, así que P5 a P7 no pueden quedar «no aplica». */
export function unreadBeforeChoice(): PublicAuditPublishedBeforeChoiceV1 {
  return { version: 1, loads: [unreadLoad(), unreadLoad()] };
}

/** Lo que va solo al registro cifrado, en el mismo orden que las cargas y filas publicadas. */
export function beforeChoiceTracesOfLoads(loads: readonly PublicAuditV2BrowserObservation[]) {
  return listedLoads(loads).map(({ beforeChoiceConnections, beforeChoiceStored }) => ({
    rows: beforeChoiceConnections?.rows.map(({ trace }) => trace) ?? [],
    ...(beforeChoiceStored?.trace === undefined ? {} : { stored: beforeChoiceStored.trace }),
  }));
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
  if (FUNCTIONAL_HOSTS.test(row.hostname)) {
    purpose = null;
  } else if (row.party === "third" && general !== undefined) {
    if (row.identifiers.some((kind) => TRACKING_IDENTIFIERS.has(kind))) purpose = general[1];
  } else if (found?.recognized === true && found.origin === "curated") {
    purpose = found.category === "analytics" || found.category === "advertising" ? found.category
      : found.category === "heatmap" ? "tracking" : null;
  }
  return { ...row, providerId, provider, purpose };
}
