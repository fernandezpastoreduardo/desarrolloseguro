import type {
  PublicAuditCaptureBranchV2,
  PublicAuditCaptureDeterministicFactsV2,
} from "./public-audit-capture-deterministic-facts-v2.js";
import {
  PUBLIC_AUDIT_COOKIE_SAME_SITE_V2,
  PUBLIC_AUDIT_COOKIE_SET_BY_V2,
  PUBLIC_AUDIT_CAPTURE_RESOURCE_TYPES_V2,
  PUBLIC_AUDIT_THIRD_PARTY_OUTCOMES_V2,
  PUBLIC_AUDIT_WEB_STORAGE_KINDS_V2,
} from "./public-audit-browser-before-choice-facts-v2.js";
import {
  PUBLIC_AUDIT_TRACKER_RECOGNITION_KEYS_V2,
  type PublicAuditTrackerRecognitionV2,
} from "./public-audit-tracker-recognition-v2.js";
import { hasExactKeys, isOneOf } from "./public-audit-strict-guards-v2.js";

/**
 * Evidencia medida de navegador antes de cualquier elección (E4-1). Cada fila debe coincidir exactamente con un
 * hecho de su rama en `before_consent`/`initial`. No tiene control `DS-*` asociado: es evidencia sin observación.
 */

export const PUBLIC_AUDIT_BROWSER_BEFORE_CHOICE_EVIDENCE_KINDS_V1 = ["cookie", "web_storage", "third_party_request"] as const;

type EvidenceBaseV1 = {
  evidenceRef: string;
  phase: "before_consent";
  observedAt: string;
  branch: PublicAuditCaptureBranchV2;
  checkpoint: "initial";
  hostname: string;
};

export type PublicAuditCookieEvidenceV1 = EvidenceBaseV1 & {
  kind: "cookie";
  name: string;
  secure: boolean;
  httpOnly: boolean;
  sameSite: (typeof PUBLIC_AUDIT_COOKIE_SAME_SITE_V2)[number];
  session: boolean;
  setBy: (typeof PUBLIC_AUDIT_COOKIE_SET_BY_V2)[number];
  firstParty: boolean;
  recognition: PublicAuditTrackerRecognitionV2 | null;
};

export type PublicAuditWebStorageEvidenceV1 = EvidenceBaseV1 & {
  kind: "web_storage";
  storageKind: (typeof PUBLIC_AUDIT_WEB_STORAGE_KINDS_V2)[number];
  keyName: string;
  recognition: PublicAuditTrackerRecognitionV2 | null;
};

export type PublicAuditThirdPartyRequestEvidenceV1 = EvidenceBaseV1 & {
  kind: "third_party_request";
  resourceType: (typeof PUBLIC_AUDIT_CAPTURE_RESOURCE_TYPES_V2)[number];
  statusCode: number | null;
  outcome: (typeof PUBLIC_AUDIT_THIRD_PARTY_OUTCOMES_V2)[number];
  hasIdentifierParam: boolean;
  recognition: PublicAuditTrackerRecognitionV2 | null;
};

export type PublicAuditBrowserBeforeChoiceEvidenceV1 =
  | PublicAuditCookieEvidenceV1
  | PublicAuditWebStorageEvidenceV1
  | PublicAuditThirdPartyRequestEvidenceV1;

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
/** Fila de hecho sin referencia: lo que una evidencia debe reproducir exactamente. */
type FactRowV1 = DistributiveOmit<PublicAuditBrowserBeforeChoiceEvidenceV1, "evidenceRef">;

export type PublicAuditBrowserBeforeChoiceFactIndexV1 = {
  cookie: FactRowV1[];
  web_storage: FactRowV1[];
  third_party_request: FactRowV1[];
};

const BASE_KEYS = ["evidenceRef", "kind", "phase", "observedAt", "branch", "checkpoint", "hostname"] as const;
const FIELD_KEYS = {
  cookie: ["name", "secure", "httpOnly", "sameSite", "session", "setBy", "firstParty", "recognition"],
  web_storage: ["storageKind", "keyName", "recognition"],
  third_party_request: ["resourceType", "statusCode", "outcome", "hasIdentifierParam", "recognition"],
} as const satisfies Record<(typeof PUBLIC_AUDIT_BROWSER_BEFORE_CHOICE_EVIDENCE_KINDS_V1)[number], readonly string[]>;

/** Indexes the before-choice rows of the capture facts. Only `before_consent`/`initial` rows can exist. */
export function indexPublicAuditBrowserBeforeChoiceFactsV1(
  facts: PublicAuditCaptureDeterministicFactsV2,
): PublicAuditBrowserBeforeChoiceFactIndexV1 {
  const index: PublicAuditBrowserBeforeChoiceFactIndexV1 = { cookie: [], web_storage: [], third_party_request: [] };
  for (const branch of facts.branches) {
    for (const phase of branch.phases) {
      for (const fact of phase.cookies) index.cookie.push({
        kind: "cookie", phase: "before_consent", observedAt: fact.observedAt, branch: branch.branch,
        checkpoint: "initial", hostname: fact.domain, name: fact.name, secure: fact.secure,
        httpOnly: fact.httpOnly, sameSite: fact.sameSite, session: fact.session, setBy: fact.setBy,
        firstParty: fact.firstParty, recognition: fact.recognition,
      });
      for (const fact of phase.webStorage) index.web_storage.push({
        kind: "web_storage", phase: "before_consent", observedAt: fact.observedAt, branch: branch.branch,
        checkpoint: "initial", hostname: fact.hostname, storageKind: fact.storageKind, keyName: fact.keyName,
        recognition: fact.recognition,
      });
      for (const fact of phase.thirdPartyRequests) index.third_party_request.push({
        kind: "third_party_request", phase: "before_consent", observedAt: fact.observedAt, branch: branch.branch,
        checkpoint: "initial", hostname: fact.hostname, resourceType: fact.resourceType,
        statusCode: fact.statusCode, outcome: fact.outcome, hasIdentifierParam: fact.hasIdentifierParam,
        recognition: fact.recognition,
      });
    }
  }
  return index;
}

/**
 * Accepts one browser evidence row only when its exact key set matches its kind and every field equals one measured
 * fact of the same kind. Any extra field (a value, a URL) or any unmatched row invalidates the whole measurement.
 */
export function parsePublicAuditBrowserBeforeChoiceEvidenceV1(
  input: Record<string, unknown>,
  index: PublicAuditBrowserBeforeChoiceFactIndexV1,
): PublicAuditBrowserBeforeChoiceEvidenceV1 {
  if (!isOneOf(PUBLIC_AUDIT_BROWSER_BEFORE_CHOICE_EVIDENCE_KINDS_V1, input.kind)) invalid();
  const kind = input.kind;
  const keys = [...BASE_KEYS, ...FIELD_KEYS[kind]];
  if (!hasExactKeys(input, keys) || typeof input.evidenceRef !== "string") invalid();
  // A recognition is an object: an exact key set is checked first, then compared field by field with the fact.
  if (input.recognition !== null && !hasExactKeys(input.recognition, PUBLIC_AUDIT_TRACKER_RECOGNITION_KEYS_V2)) invalid();
  const matched = index[kind].some((row) => {
    const rowRecord = row as unknown as Record<string, unknown>;
    return Object.keys(rowRecord).every((key) => key === "recognition"
      ? sameRecognition(rowRecord.recognition as PublicAuditTrackerRecognitionV2 | null, input.recognition)
      : rowRecord[key] === input[key]);
  });
  if (!matched) invalid();
  const copy: Record<string, unknown> = {};
  for (const key of keys) copy[key] = key === "recognition" ? sameRecognitionCopy(input.recognition) : input[key];
  return copy as unknown as PublicAuditBrowserBeforeChoiceEvidenceV1;
}

function sameRecognition(expected: PublicAuditTrackerRecognitionV2 | null, actual: unknown): boolean {
  if (expected === null || actual === null) return expected === actual;
  const candidate = actual as PublicAuditTrackerRecognitionV2;
  return expected.catalogVersion === candidate.catalogVersion && expected.origin === candidate.origin &&
    expected.providerId === candidate.providerId && expected.category === candidate.category;
}

function sameRecognitionCopy(input: unknown): PublicAuditTrackerRecognitionV2 | null {
  if (input === null) return null;
  const value = input as PublicAuditTrackerRecognitionV2;
  return { catalogVersion: value.catalogVersion, origin: value.origin, providerId: value.providerId, category: value.category };
}

function invalid(): never {
  throw new Error("invalid");
}
