import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { browserProviderName } from "./browser-state-provider-names.js";
import { measurementObservedAt } from "../public-audit-report-measurement-date.js";

/**
 * Modelo de presentación de la sección «Cookies, almacenamiento y terceros antes de elegir».
 * Función pura: solo transforma evidencia publicada de navegador en filas y totales. Nunca recibe ni muestra valores.
 */

type PublishedEvidence = PublicAuditPublishedReportV2["evidence"][number];
export type BrowserStateEvidence = Extract<PublishedEvidence, { type: "cookie" | "web_storage" | "third_party_request" }>;
type CookieEvidence = Extract<BrowserStateEvidence, { type: "cookie" }>;
type WebStorageEvidence = Extract<BrowserStateEvidence, { type: "web_storage" }>;
type ThirdPartyEvidence = Extract<BrowserStateEvidence, { type: "third_party_request" }>;
export type BrowserStateRecognition = NonNullable<BrowserStateEvidence["recognition"]>;
export type BrowserStateCategory = BrowserStateRecognition["category"];

export const BROWSER_STATE_CATEGORY_LABELS: Readonly<Record<BrowserStateCategory, string>> = {
  analytics: "Analítica",
  advertising: "Publicidad",
  heatmap: "Mapa de calor",
  social: "Red social",
  unclassified_tracker: "Sin clasificar",
};

const STORAGE_KIND_LABELS: Readonly<Record<WebStorageEvidence["storageKind"], string>> = {
  local_storage: "Almacenamiento local",
  session_storage: "Almacenamiento de sesión",
  indexed_db: "IndexedDB",
};

const RESOURCE_TYPE_LABELS: Readonly<Record<ThirdPartyEvidence["resourceType"], string>> = {
  document: "documento",
  stylesheet: "hoja de estilos",
  image: "imagen",
  media: "audio o vídeo",
  font: "tipografía",
  script: "script",
  texttrack: "pista de texto",
  xhr: "XHR",
  fetch: "fetch",
  eventsource: "EventSource",
  websocket: "WebSocket",
  manifest: "manifiesto",
  other: "otro recurso",
};

const OUTCOME_LABELS: Readonly<Record<ThirdPartyEvidence["outcome"], string>> = {
  completed: "completada",
  failed: "fallida",
  blocked: "bloqueada",
  pending: "pendiente",
};

export type BrowserStateRow = {
  evidenceRef: string;
  typeLabel: string;
  name: string;
  hostname: string;
  attributes: string;
  identifierInUrl: string;
  recognitionLabel: string;
  recognized: boolean;
};

export type BrowserStateProviderSummary = {
  providerId: string;
  name: string;
  category: BrowserStateCategory;
  categoryLabel: string;
  cookieCount: number;
  storageCount: number;
  requestCount: number;
};

export type BrowserStateCounts = { cookies: number; storageKeys: number; requests: number };

export type BrowserStateModel = {
  /** Fecha de observación de las filas mostradas (la más temprana); null si ninguna fila la trae. */
  observedAt: string | null;
  counts: BrowserStateCounts;
  providers: BrowserStateProviderSummary[];
  unrecognized: BrowserStateCounts;
  rows: BrowserStateRow[];
};

export function isBrowserStateEvidence(evidence: PublishedEvidence): evidence is BrowserStateEvidence {
  return evidence.type === "cookie" || evidence.type === "web_storage" || evidence.type === "third_party_request";
}

/**
 * Dictamen 49: texto de reserva. Basta una comunicación completada con Microsoft Clarity antes de cualquier elección,
 * con o sin cookies. Una petición fallida o bloqueada no es una comunicación efectuada.
 */
export function observedClarityCommunicationBeforeChoice(evidence: readonly PublishedEvidence[]): boolean {
  return evidence.some((row) => row.type === "third_party_request" && row.phase === "before_consent" &&
    row.outcome === "completed" && curatedProviderId(row.recognition) === "microsoft-clarity");
}

/** Phases that carry browser evidence: before any choice, and after rejecting the consent. */
export type BrowserStatePhase = "before_consent" | "rejected";

/**
 * Returns null when the report carries no browser evidence of that phase, so the section is not rendered at all.
 * Rows of the other phase are never mixed into this model.
 */
export function buildBrowserStateModel(
  evidence: readonly PublishedEvidence[],
  phase: BrowserStatePhase = "before_consent",
): BrowserStateModel | null {
  const rows = evidence.filter((row): row is BrowserStateEvidence => isBrowserStateEvidence(row) && row.phase === phase);
  if (rows.length === 0) return null;

  const providers = new Map<string, BrowserStateProviderSummary>();
  const unrecognized: BrowserStateCounts = { cookies: 0, storageKeys: 0, requests: 0 };
  const counts: BrowserStateCounts = { cookies: 0, storageKeys: 0, requests: 0 };

  for (const row of rows) {
    const bucket = bucketOf(row);
    counts[bucket] += 1;
    const recognition = row.recognition;
    const providerId = curatedProviderId(recognition);
    if (recognition && providerId !== null) {
      const provider = providers.get(providerId) ?? createProviderSummary(providerId, recognition.category);
      provider[PROVIDER_FIELD[bucket]] += 1;
      providers.set(providerId, provider);
    } else {
      unrecognized[bucket] += 1;
    }
  }

  return {
    observedAt: measurementObservedAt(rows, rows.map((row) => row.evidenceRef)),
    counts,
    providers: [...providers.values()].sort((left, right) => left.name.localeCompare(right.name, "es")),
    unrecognized,
    rows: orderNumberedKeys(rows.map(toRow)),
  };
}

const PROVIDER_FIELD = { cookies: "cookieCount", storageKeys: "storageCount", requests: "requestCount" } as const;

function bucketOf(row: BrowserStateEvidence): keyof BrowserStateCounts {
  if (row.type === "cookie") return "cookies";
  if (row.type === "web_storage") return "storageKeys";
  return "requests";
}

function curatedProviderId(recognition: BrowserStateRecognition | null): string | null {
  return recognition?.origin === "curated" ? recognition.providerId : null;
}

function createProviderSummary(providerId: string, category: BrowserStateCategory): BrowserStateProviderSummary {
  return {
    providerId,
    name: browserProviderName(providerId),
    category,
    categoryLabel: BROWSER_STATE_CATEGORY_LABELS[category],
    cookieCount: 0,
    storageCount: 0,
    requestCount: 0,
  };
}

function toRow(row: BrowserStateEvidence): BrowserStateRow {
  const providerId = curatedProviderId(row.recognition);
  return {
    evidenceRef: row.evidenceRef,
    typeLabel: typeLabelOf(row),
    name: nameOf(row),
    hostname: row.hostname,
    attributes: attributesOf(row),
    identifierInUrl: row.type === "third_party_request" ? (row.hasIdentifierParam ? "Sí" : "No") : "No aplica",
    recognitionLabel: providerId === null ? "No reconocido" : `Reconocido: ${browserProviderName(providerId)}`,
    recognized: providerId !== null,
  };
}

function typeLabelOf(row: BrowserStateEvidence): string {
  if (row.type === "cookie") return "Cookie";
  if (row.type === "web_storage") return STORAGE_KIND_LABELS[row.storageKind];
  return "Petición a un tercero";
}

/** Storage keys arrive already published: the real name when recognized, a numbered label when not (core rule). */
function nameOf(row: BrowserStateEvidence): string {
  if (row.type === "cookie") return row.name;
  if (row.type === "web_storage") return row.keyName;
  return `Petición de ${RESOURCE_TYPE_LABELS[row.resourceType]}`;
}

function attributesOf(row: BrowserStateEvidence): string {
  if (row.type === "cookie") return cookieAttributes(row);
  if (row.type === "web_storage") return "No aplica";
  const status = row.statusCode === null ? "sin respuesta" : `HTTP ${row.statusCode}`;
  return `${OUTCOME_LABELS[row.outcome]}, ${status}`;
}

function cookieAttributes(row: CookieEvidence): string {
  return `Secure: ${yesNo(row.secure)}, HttpOnly: ${yesNo(row.httpOnly)}`;
}

function yesNo(value: boolean): string {
  return value ? "sí" : "no";
}

const NUMBERED_KEY = /#(\d+)$/u;

/** Las «clave no reconocida #n» se muestran por número, ocupando los mismos huecos que traían. */
function orderNumberedKeys(rows: BrowserStateRow[]): BrowserStateRow[] {
  const slots = rows.flatMap((row, index) => (NUMBERED_KEY.test(row.name) ? [index] : []));
  const sorted = slots.map((index) => rows[index]!)
    .sort((left, right) => Number(NUMBERED_KEY.exec(left.name)![1]) - Number(NUMBERED_KEY.exec(right.name)![1]));
  const result = [...rows];
  slots.forEach((slot, position) => { result[slot] = sorted[position]!; });
  return result;
}
