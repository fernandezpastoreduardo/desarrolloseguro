import { pickPublicAuditHeaderPresenceV1, PUBLIC_AUDIT_HEADER_PRESENCE_KEYS_V1 } from "@desarrolloseguro/core";
import {
  buildUnrecognizedStorageKeyLabelsV1,
  parsePublicAuditPublishedEvidenceV1,
  publishedStorageKeyNameV1,
  type PublicAuditCaptureDeterministicFactsV2,
  type PublicAuditDeterministicEvidenceV1,
  type PublicAuditDeterministicMeasurementsV1,
  type PublicAuditPublishedEvidenceV1,
  type PublicAuditUnrecognizedStorageKeyLabelsV1,
} from "@desarrolloseguro/core";
import { createPublicAuditDeterministicEvidenceRefV2 } from "./public-audit-deterministic-measurements-projector-v2.js";
import { projectIdentifierTransmissionEvidenceV2 } from "./public-audit-identifier-transmission-evidence-projector-v2.js";

export type PublicAuditPublishedEvidenceProjectionV2 = {
  evidence: PublicAuditPublishedEvidenceV1[];
  dataFlows: [];
  recipientObservationStatus: "unknown";
};

/**
 * Projects only validated deterministic evidence; unobserved subsystems remain unknown. Unrecognized storage keys are
 * published as labels (see core `public-audit-unrecognized-storage-key-labels-v1`); the real name is used only to
 * correlate each row with its capture fact.
 */
export function projectPublicAuditPublishedEvidenceV2(
  facts: PublicAuditCaptureDeterministicFactsV2,
  measurements: PublicAuditDeterministicMeasurementsV1,
): PublicAuditPublishedEvidenceProjectionV2 {
  try {
    if (!isRecord(facts) || facts.contractVersion !== 2 || !isRecord(measurements) ||
        measurements.policyVersion !== "public-audit-deterministic-measurements-v1" ||
        facts.requestId !== measurements.requestId || !Array.isArray(facts.branches) ||
        !Array.isArray(measurements.evidence)) invalid();

    const captureRows = flattenFacts(facts);
    const storageLabels = buildUnrecognizedStorageKeyLabelsV1(
      measurements.evidence.flatMap((measurement) => measurement.kind === "web_storage" ? [measurement] : []),
    );
    const evidence = [
      ...measurements.evidence.map((measurement) => {
        if (measurement.kind === "transport_http_homepage") return projectTransportHttpHomepage(measurement);
        if (measurement.kind === "transport_hsts_policy") return projectTransportHstsPolicy(measurement);
        return projectEvidence(measurement, captureRows, storageLabels);
      }),
      ...projectIdentifierTransmissionEvidenceV2(facts),
    ];
    const parsed = parsePublicAuditPublishedEvidenceV1({
      evidence,
      dataFlows: [],
      recipientObservationStatus: "unknown",
      sourceRefs: [],
    });
    if (parsed.dataFlows.length !== 0 || parsed.recipientObservationStatus !== "unknown") invalid();
    return { evidence: parsed.evidence, dataFlows: [], recipientObservationStatus: "unknown" };
  } catch {
    throw new Error("public_audit_published_evidence_projector_v2_invalid");
  }
}

type CaptureRow = {
  branch: string;
  phase: string;
  checkpoint: string;
  kind: "http" | "headers" | "dns" | "tls" | BrowserRowKind;
  value: Record<string, unknown>;
  /** Identity of browser rows: their 1-based position in the phase list (not present in the DTO). */
  sequence?: number;
};

type BrowserRowKind = "cookie" | "web_storage" | "third_party_request";
type InternalRecognition = NonNullable<Extract<PublicAuditDeterministicEvidenceV1, { kind: "cookie" }>["recognition"]>;
type PublishedRecognition = Extract<PublicAuditPublishedEvidenceV1, { type: "cookie" }>["recognition"];

function flattenFacts(facts: PublicAuditCaptureDeterministicFactsV2): CaptureRow[] {
  const rows: CaptureRow[] = [];
  for (const branch of facts.branches) {
    if (!isRecord(branch) || !Array.isArray(branch.phases)) invalid();
    for (const phase of branch.phases) {
      if (!isRecord(phase) || typeof phase.phase !== "string") invalid();
      for (const [kind, field] of [["dns", "dnsResolutions"], ["tls", "tlsConnections"]] as const) {
        const values = phase[field];
        if (!Array.isArray(values)) invalid();
        for (const value of values) {
          if (!isRecord(value) || value.branch !== branch.branch) invalid();
          rows.push({ branch: branch.branch, phase: publicPhase(phase.phase), checkpoint: String(value.checkpoint), kind, value });
        }
      }
      rows.push(...browserRows(branch.branch, phase));
      if (!Array.isArray(phase.events)) invalid();
      for (const value of phase.events) {
        if (!isRecord(value) || value.branch !== branch.branch) invalid();
        const attribution = { branch: branch.branch, phase: publicPhase(phase.phase),
          checkpoint: String(value.checkpoint), value };
        rows.push({ ...attribution, kind: "http" });
        if (value.securityHeaders !== null) rows.push({ ...attribution, kind: "headers" });
      }
    }
  }
  return rows;
}

/**
 * Browser lists exist only in the phases that admit browser facts, each at its own checkpoint (`before_consent`/`initial`
 * and `rejected`/`after_action`). Each fact row is exposed with `hostname` (the cookie domain) so it correlates with its
 * measurement; the list position is the identity.
 */
function browserRows(branch: string, phase: CapturePhaseLike): CaptureRow[] {
  if (typeof phase.phase !== "string") invalid();
  const checkpoint = BROWSER_FACT_CHECKPOINT_BY_PHASE[phase.phase];
  const measuredPhase = publicPhase(phase.phase);
  const lists: Array<[BrowserRowKind, unknown]> = [
    ["cookie", phase.cookies], ["web_storage", phase.webStorage], ["third_party_request", phase.thirdPartyRequests],
  ];
  const rows: CaptureRow[] = [];
  for (const [kind, list] of lists) {
    if (!Array.isArray(list)) invalid();
    if (list.length > 0 && checkpoint === undefined) invalid();
    if (checkpoint === undefined) continue;
    list.forEach((value, index) => {
      if (!isRecord(value)) invalid();
      const hostname = kind === "cookie" ? value.domain : value.hostname;
      rows.push({
        branch, phase: measuredPhase, checkpoint, kind,
        value: { ...value, hostname }, sequence: index + 1,
      });
    });
  }
  return rows;
}

/** Checkpoint where each browser-fact phase is measured. Other phases carry no browser rows. */
const BROWSER_FACT_CHECKPOINT_BY_PHASE: Partial<Record<string, "initial" | "after_action">> = {
  before_consent: "initial",
  rejected: "after_action",
};

type CapturePhaseLike = {
  phase: unknown;
  cookies: unknown;
  webStorage: unknown;
  thirdPartyRequests: unknown;
};

/**
 * El hecho de transporte es autocontenido: no se correlaciona con una fila de captura (la captura no lo contiene), así
 * que su fila publicada sale directamente de la medición ya validada por su parser.
 */
function projectTransportHttpHomepage(
  measurement: Extract<PublicAuditDeterministicEvidenceV1, { kind: "transport_http_homepage" }>,
): PublicAuditPublishedEvidenceV1 {
  return {
    evidenceRef: measurement.evidenceRef,
    phase: measurement.phase,
    observedAt: measurement.observedAt,
    type: "transport_http_homepage",
    hostname: measurement.hostname,
    scheme: measurement.scheme,
    statusCode: measurement.statusCode,
    ...(measurement.redirectsToHttps === true ? { redirectsToHttps: true as const } : {}),
  };
}

/** Política HSTS (HSTS-2): autocontenida como el hecho de transporte; la fila sale directamente de la medición validada. */
function projectTransportHstsPolicy(
  measurement: Extract<PublicAuditDeterministicEvidenceV1, { kind: "transport_hsts_policy" }>,
): PublicAuditPublishedEvidenceV1 {
  return {
    evidenceRef: measurement.evidenceRef,
    phase: measurement.phase,
    observedAt: measurement.observedAt,
    type: "transport_hsts_policy",
    hostname: measurement.hostname,
    state: measurement.state,
    maxAgeSeconds: measurement.maxAgeSeconds,
    includeSubDomains: measurement.includeSubDomains,
  };
}

function projectEvidence(
  measurement: Exclude<PublicAuditDeterministicEvidenceV1, { kind: "transport_http_homepage" | "transport_hsts_policy" }>,
  captureRows: readonly CaptureRow[],
  storageLabels: PublicAuditUnrecognizedStorageKeyLabelsV1,
): PublicAuditPublishedEvidenceV1 {
  const matches = captureRows.filter((row) => correlates(measurement, row));
  if (matches.length !== 1) invalid();
  const capture = matches[0]!.value;
  const base = { evidenceRef: measurement.evidenceRef, phase: measurement.phase, observedAt: measurement.observedAt };
  switch (measurement.kind) {
    case "cookie":
      return {
        ...base, type: "cookie", hostname: measurement.hostname, name: measurement.name, secure: measurement.secure,
        httpOnly: measurement.httpOnly, sameSite: measurement.sameSite, session: measurement.session,
        setBy: measurement.setBy, firstParty: measurement.firstParty, recognition: publishedRecognition(measurement.recognition),
      };
    case "web_storage":
      return {
        ...base, type: "web_storage", hostname: measurement.hostname, storageKind: measurement.storageKind,
        keyName: publishedStorageKeyNameV1(measurement, storageLabels), recognition: publishedRecognition(measurement.recognition),
      };
    case "third_party_request":
      return {
        ...base, type: "third_party_request", hostname: measurement.hostname, resourceType: measurement.resourceType,
        statusCode: measurement.statusCode, outcome: measurement.outcome, hasIdentifierParam: measurement.hasIdentifierParam,
        recognition: publishedRecognition(measurement.recognition),
        ...(measurement.documentedEndpoint !== undefined ? { documentedEndpoint: measurement.documentedEndpoint } : {}),
        ...(measurement.attemptedCategories !== undefined ? { attemptedCategories: measurement.attemptedCategories } : {}),
      };
    case "http":
      if (!isOneOf(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "OTHER"] as const, capture.method)) invalid();
      return {
        ...base, type: "network", hostname: measurement.hostname, resourceType: measurement.resourceType,
        scheme: measurement.scheme, method: capture.method, outcome: measurement.responseOutcome,
        statusCode: measurement.statusCode, dataCategory: "network_metadata",
      };
    case "dns":
      return {
        ...base, type: "dns", hostname: measurement.hostname, status: measurement.status,
        aRecordCount: measurement.aRecordCount, aaaaRecordCount: measurement.aaaaRecordCount,
        addressClass: measurement.addressClass, authorization: measurement.authorization,
      };
    case "tls":
      return {
        ...base, type: "tls", hostname: measurement.hostname, protocol: measurement.protocol,
        certificate: measurement.certificate, hostnameMatch: measurement.hostnameMatch,
        ...(measurement.tls10Accepted !== undefined ? { tls10Accepted: measurement.tls10Accepted } : {}),
        ...(measurement.tls11Accepted !== undefined ? { tls11Accepted: measurement.tls11Accepted } : {}),
      };
    case "headers":
      return {
        ...base, type: "headers", hostname: measurement.hostname, statusCode: measurement.statusCode,
        hsts: measurement.hsts, nosniff: measurement.nosniff, frameProtection: measurement.frameProtection,
        referrerPolicy: measurement.referrerPolicy, csp: measurement.csp,
        ...pickPublicAuditHeaderPresenceV1(measurement as unknown as Record<string, unknown>),
      };
  }
}

function correlates(measurement: PublicAuditDeterministicEvidenceV1, row: CaptureRow): boolean {
  if (measurement.kind !== row.kind || measurement.branch !== row.branch || measurement.phase !== row.phase ||
      measurement.checkpoint !== row.checkpoint || measurement.hostname !== row.value.hostname ||
      measurement.observedAt !== row.value.observedAt) return false;
  if (measurement.evidenceRef !== evidenceRef(row)) return false;
  switch (measurement.kind) {
    case "http":
      return row.value.sequence === measurement.requestSequence &&
        row.value.documentSequence === measurement.documentSequence &&
        row.value.scheme === measurement.scheme && row.value.resourceType === measurement.resourceType &&
        row.value.outcome === measurement.responseOutcome && row.value.statusCode === measurement.statusCode;
    case "dns":
      return row.value.status === measurement.status &&
        row.value.aRecordCount === measurement.aRecordCount && row.value.aaaaRecordCount === measurement.aaaaRecordCount &&
        row.value.addressClass === measurement.addressClass && row.value.authorization === measurement.authorization;
    case "tls":
      return row.value.protocol === measurement.protocol && row.value.certificate === measurement.certificate &&
        row.value.hostnameMatch === measurement.hostnameMatch &&
        row.value.tls10Accepted === measurement.tls10Accepted && row.value.tls11Accepted === measurement.tls11Accepted;
    case "headers":
      return row.value.sequence === measurement.requestSequence &&
        row.value.statusCode === measurement.statusCode &&
        row.value.securityHeaders !== null && isRecord(row.value.securityHeaders) &&
        row.value.securityHeaders.hsts === measurement.hsts && row.value.securityHeaders.nosniff === measurement.nosniff &&
        row.value.securityHeaders.frameProtection === measurement.frameProtection &&
        row.value.securityHeaders.referrerPolicy === measurement.referrerPolicy && row.value.securityHeaders.csp === measurement.csp &&
        PUBLIC_AUDIT_HEADER_PRESENCE_KEYS_V1.every((key) => row.value.securityHeaders !== null &&
          (row.value.securityHeaders as Record<string, unknown>)[key] === (measurement as Record<string, unknown>)[key]);
    case "cookie":
      return row.value.name === measurement.name && row.value.secure === measurement.secure &&
        row.value.httpOnly === measurement.httpOnly && row.value.sameSite === measurement.sameSite &&
        row.value.session === measurement.session && row.value.setBy === measurement.setBy &&
        row.value.firstParty === measurement.firstParty && sameInternalRecognition(measurement.recognition, row.value.recognition);
    case "web_storage":
      return row.value.storageKind === measurement.storageKind && row.value.keyName === measurement.keyName &&
        sameInternalRecognition(measurement.recognition, row.value.recognition);
    case "third_party_request":
      return row.value.resourceType === measurement.resourceType && row.value.statusCode === measurement.statusCode &&
        row.value.outcome === measurement.outcome && row.value.hasIdentifierParam === measurement.hasIdentifierParam &&
        row.value.documentedEndpoint === measurement.documentedEndpoint &&
        JSON.stringify(row.value.attemptedCategories) === JSON.stringify(measurement.attemptedCategories) &&
        sameInternalRecognition(measurement.recognition, row.value.recognition);
  }
}

/** Published recognition drops `catalogVersion`, which stays in the internal measurement only. */
function publishedRecognition(recognition: InternalRecognition | null): PublishedRecognition {
  if (recognition === null) return null;
  return { origin: recognition.origin, providerId: recognition.providerId, category: recognition.category };
}

function sameInternalRecognition(expected: InternalRecognition | null, actual: unknown): boolean {
  if (expected === null || actual === null) return expected === actual;
  if (!isRecord(actual)) return false;
  return expected.catalogVersion === actual.catalogVersion && expected.origin === actual.origin &&
    expected.providerId === actual.providerId && expected.category === actual.category;
}

function evidenceRef(row: CaptureRow): string {
  const sequence = row.sequence ?? (row.kind === "tls" ? row.value.connectionSequence : row.value.sequence);
  if (typeof sequence !== "number") invalid();
  return createPublicAuditDeterministicEvidenceRefV2({
    kind: row.kind,
    branch: row.branch as "reject" | "accept_withdraw",
    phase: row.phase as "before_consent" | "rejected" | "accepted" | "withdrawn",
    checkpoint: row.checkpoint as "initial" | "after_action" | "after_reload",
    sequence,
  });
}

function publicPhase(phase: string): string {
  return phase === "after_withdrawal" ? "withdrawn" : phase;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOneOf<const T extends readonly string[]>(values: T, value: unknown): value is T[number] {
  return typeof value === "string" && values.includes(value);
}

function invalid(): never {
  throw new Error("public_audit_published_evidence_projector_v2_invalid");
}
