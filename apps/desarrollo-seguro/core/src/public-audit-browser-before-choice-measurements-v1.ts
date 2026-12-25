import type {
  PublicAuditCaptureBranchV2,
  PublicAuditCaptureDeterministicFactsV2,
} from "./public-audit-capture-deterministic-facts-v2.js";
import {
  PUBLIC_AUDIT_BROWSER_FACT_CHECKPOINT_BY_PHASE_V2,
  isPublicAuditBrowserFactPhaseV2,
  type PublicAuditBrowserFactPhaseV2,
  PUBLIC_AUDIT_COOKIE_SAME_SITE_V2,
  PUBLIC_AUDIT_COOKIE_SET_BY_V2,
  PUBLIC_AUDIT_CAPTURE_RESOURCE_TYPES_V2,
  PUBLIC_AUDIT_THIRD_PARTY_OUTCOMES_V2,
  PUBLIC_AUDIT_WEB_STORAGE_KINDS_V2,
  type PublicAuditDocumentedEndpointV1,
  type PublicAuditAttemptedCategoryV1,
} from "./public-audit-browser-before-choice-facts-v2.js";
import {
  PUBLIC_AUDIT_TRACKER_RECOGNITION_KEYS_V2,
  type PublicAuditTrackerRecognitionV2,
} from "./public-audit-tracker-recognition-v2.js";
import { hasExactKeys, isOneOf } from "./public-audit-strict-guards-v2.js";

/**
 * Evidencia medida de navegador antes de cualquier elección (E4-1) y tras rechazar (paso 2b-i). Cada fila debe
 * coincidir exactamente con un hecho de su rama en su fase y checkpoint: `before_consent`/`initial` o
 * `rejected`/`after_action`. No tiene control `DS-*` asociado: es evidencia sin observación.
 */

export const PUBLIC_AUDIT_BROWSER_BEFORE_CHOICE_EVIDENCE_KINDS_V1 = ["cookie", "web_storage", "third_party_request"] as const;

type EvidencePhaseCheckpointV1 =
  | { phase: "before_consent"; checkpoint: "initial" }
  | { phase: "rejected"; checkpoint: "after_action" };

type EvidenceBaseV1 = EvidencePhaseCheckpointV1 & {
  evidenceRef: string;
  observedAt: string;
  branch: PublicAuditCaptureBranchV2;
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
  documentedEndpoint?: PublicAuditDocumentedEndpointV1;
  attemptedCategories?: PublicAuditAttemptedCategoryV1[];
  recognition: PublicAuditTrackerRecognitionV2 | null;
};

export type PublicAuditBrowserBeforeChoiceEvidenceV1 =
  | PublicAuditCookieEvidenceV1
  | PublicAuditWebStorageEvidenceV1
  | PublicAuditThirdPartyRequestEvidenceV1;

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
/** Fila de hecho sin referencia: lo que una evidencia debe reproducir exactamente. */
type FactRowV1 = DistributiveOmit<PublicAuditBrowserBeforeChoiceEvidenceV1, "evidenceRef">;

function phaseCheckpointRowV1(phase: PublicAuditBrowserFactPhaseV2): EvidencePhaseCheckpointV1 {
  return phase === "before_consent" ? { phase, checkpoint: "initial" } : { phase, checkpoint: "after_action" };
}

/** True only for the phase/checkpoint pairs where browser facts are measured (see the rejected-phase spec). */
export function isPublicAuditBrowserEvidencePhaseCheckpointV1(phase: unknown, checkpoint: unknown): boolean {
  return isPublicAuditBrowserFactPhaseV2(phase) && PUBLIC_AUDIT_BROWSER_FACT_CHECKPOINT_BY_PHASE_V2[phase] === checkpoint;
}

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

/**
 * Indexes the browser rows of the capture facts. Only `before_consent`/`initial` and `rejected`/`after_action` rows
 * can exist; the other phases carry empty lists by contract, so they add no rows.
 */
export function indexPublicAuditBrowserBeforeChoiceFactsV1(
  facts: PublicAuditCaptureDeterministicFactsV2,
): PublicAuditBrowserBeforeChoiceFactIndexV1 {
  const index: PublicAuditBrowserBeforeChoiceFactIndexV1 = { cookie: [], web_storage: [], third_party_request: [] };
  for (const branch of facts.branches) {
    for (const phase of branch.phases) {
      if (!isPublicAuditBrowserFactPhaseV2(phase.phase)) continue;
      const where = phaseCheckpointRowV1(phase.phase);
      for (const fact of phase.cookies) index.cookie.push({
        kind: "cookie", ...where, observedAt: fact.observedAt, branch: branch.branch,
        hostname: fact.domain, name: fact.name, secure: fact.secure,
        httpOnly: fact.httpOnly, sameSite: fact.sameSite, session: fact.session, setBy: fact.setBy,
        firstParty: fact.firstParty, recognition: fact.recognition,
      });
      for (const fact of phase.webStorage) index.web_storage.push({
        kind: "web_storage", ...where, observedAt: fact.observedAt, branch: branch.branch,
        hostname: fact.hostname, storageKind: fact.storageKind, keyName: fact.keyName,
        recognition: fact.recognition,
      });
      for (const fact of phase.thirdPartyRequests) index.third_party_request.push({
        kind: "third_party_request", ...where, observedAt: fact.observedAt, branch: branch.branch,
        hostname: fact.hostname, resourceType: fact.resourceType,
        statusCode: fact.statusCode, outcome: fact.outcome, hasIdentifierParam: fact.hasIdentifierParam,
        ...(fact.documentedEndpoint !== undefined ? { documentedEndpoint: fact.documentedEndpoint } : {}),
        ...(fact.attemptedCategories !== undefined ? { attemptedCategories: fact.attemptedCategories } : {}),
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
  if (!isPublicAuditBrowserEvidencePhaseCheckpointV1(input.phase, input.checkpoint)) invalid();
  const optionalKeys = kind === "third_party_request"
    ? ["documentedEndpoint", "attemptedCategories"].filter((key) => Object.hasOwn(input, key)) : [];
  const keys = [...BASE_KEYS, ...FIELD_KEYS[kind], ...optionalKeys];
  if (!hasExactKeys(input, keys) || typeof input.evidenceRef !== "string") invalid();
  // A recognition is an object: an exact key set is checked first, then compared field by field with the fact.
  if (input.recognition !== null && !hasExactKeys(input.recognition, PUBLIC_AUDIT_TRACKER_RECOGNITION_KEYS_V2)) invalid();
  const matched = index[kind].some((row) => {
    const rowRecord = row as unknown as Record<string, unknown>;
    return Object.keys(rowRecord).every((key) => key === "recognition"
      ? sameRecognition(rowRecord.recognition as PublicAuditTrackerRecognitionV2 | null, input.recognition)
      : key === "attemptedCategories"
        ? JSON.stringify(rowRecord[key]) === JSON.stringify(input[key])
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
