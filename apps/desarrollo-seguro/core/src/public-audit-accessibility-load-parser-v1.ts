import {
  PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1,
  PUBLIC_AUDIT_ACCESSIBILITY_ENGINE_VERSION_V1,
  PUBLIC_AUDIT_ACCESSIBILITY_LOAD_STATES_V1,
  PUBLIC_AUDIT_ACCESSIBILITY_PROFILES_V1,
} from "./public-audit-accessibility-measurement-v1.js";
import {
  PUBLIC_AUDIT_ACCESSIBILITY_LOAD_NUMBERS_V1,
  PUBLIC_AUDIT_ACCESSIBILITY_REASON_CODES_V1,
  PUBLIC_AUDIT_ACCESSIBILITY_REASON_STATES_V1,
  PUBLIC_AUDIT_ACCESSIBILITY_SCREENSHOT_RETENTION_DAYS_V1,
  type PublicAuditAccessibilityReasonCodeV1,
} from "./public-audit-accessibility-limits-v1.js";
import type {
  PublicAuditAccessibilityCandidateV1,
  PublicAuditAccessibilityEvidenceV1,
  PublicAuditAccessibilityLoadResultV1,
} from "./public-audit-accessibility-load-v1.js";
import {
  isAccessibilityAttributeName,
  isAccessibilityBoundedText,
  isAccessibilityHttpUrl,
  isAccessibilityInteger,
  isAccessibilityOneOf,
  isAccessibilityTagName,
  isAccessibilityTechnicalCode,
} from "./public-audit-accessibility-primitives-v1.js";
import {
  hasPerformanceExactKeys,
  isPerformanceCanonicalUtc,
  isPerformancePlainRecord,
} from "./public-audit-performance-measurement-primitives-v1.js";

const RESULT_KEYS = ["state", "reasonCode", "evidence"] as const;
const EVIDENCE_KEYS = [
  "ruleCode",
  "engineVersion",
  "requestedUrl",
  "finalUrl",
  "measuredAt",
  "browser",
  "profile",
  "viewport",
  "loadNumber",
  "consentState",
  "candidates",
  "screenshot",
] as const;
const BROWSER_KEYS = ["name", "version"] as const;
const VIEWPORT_KEYS = ["width", "height"] as const;
const CANDIDATE_KEYS = ["element", "fragment"] as const;
const ELEMENT_KEYS = ["tag", "position", "attributeNames"] as const;
const SCREENSHOT_KEYS = ["ref", "retainUntil"] as const;

/** Cotas de validación del contrato interno; no son umbrales de producto. */
const MAX_BROWSER_TEXT = 100;
const MAX_FRAGMENT_TEXT = 1000;
const MAX_CANDIDATES = 500;
const MAX_ATTRIBUTE_NAMES = 30;
const MAX_POSITION = 100_000;
const MAX_VIEWPORT = 10_000;
const MAX_SCREENSHOT_REF = 200;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Valida el resultado de una carga. El estado debe ser coherente con la causa, y `evaluated_issue` exige al menos un
 * candidato; los demás estados no llevan candidatos.
 */
export function parsePublicAuditAccessibilityLoadResultV1(input: unknown): PublicAuditAccessibilityLoadResultV1 {
  if (!isPerformancePlainRecord(input) || !hasPerformanceExactKeys(input, RESULT_KEYS)) invalid();
  const { state, reasonCode, evidence } = input;
  if (!isAccessibilityOneOf(state, PUBLIC_AUDIT_ACCESSIBILITY_LOAD_STATES_V1)) invalid();
  const parsedEvidence = parsePublicAuditAccessibilityEvidenceV1(evidence);

  if (state === "evaluated_pass" || state === "evaluated_issue") {
    if (reasonCode !== null) invalid();
  } else {
    if (!isAccessibilityOneOf(reasonCode, PUBLIC_AUDIT_ACCESSIBILITY_REASON_CODES_V1)) invalid();
    if (PUBLIC_AUDIT_ACCESSIBILITY_REASON_STATES_V1[reasonCode] !== state) invalid();
  }

  const hasCandidates = parsedEvidence.candidates.length > 0;
  if (state === "evaluated_issue" && !hasCandidates) invalid();
  if (state !== "evaluated_issue" && hasCandidates) invalid();

  return {
    state,
    reasonCode: reasonCode as PublicAuditAccessibilityReasonCodeV1 | null,
    evidence: parsedEvidence,
  };
}

/** Valida la evidencia mínima de una carga: identificación técnica, sin valores de formulario ni texto del usuario. */
export function parsePublicAuditAccessibilityEvidenceV1(input: unknown): PublicAuditAccessibilityEvidenceV1 {
  if (!isPerformancePlainRecord(input) || !hasPerformanceExactKeys(input, EVIDENCE_KEYS)) invalid();
  const {
    ruleCode, engineVersion, requestedUrl, finalUrl, measuredAt, browser, profile, viewport, loadNumber,
    consentState, candidates, screenshot,
  } = input;
  if (!isAccessibilityOneOf(ruleCode, PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1)) invalid();
  if (engineVersion !== PUBLIC_AUDIT_ACCESSIBILITY_ENGINE_VERSION_V1) invalid();
  if (!isAccessibilityHttpUrl(requestedUrl) || !isAccessibilityHttpUrl(finalUrl)) invalid();
  if (!isPerformanceCanonicalUtc(measuredAt)) invalid();
  if (!isPerformancePlainRecord(browser) || !hasPerformanceExactKeys(browser, BROWSER_KEYS) ||
      !isAccessibilityBoundedText(browser.name, MAX_BROWSER_TEXT) ||
      !isAccessibilityBoundedText(browser.version, MAX_BROWSER_TEXT)) invalid();
  if (!isAccessibilityOneOf(profile, PUBLIC_AUDIT_ACCESSIBILITY_PROFILES_V1)) invalid();
  if (!isPerformancePlainRecord(viewport) || !hasPerformanceExactKeys(viewport, VIEWPORT_KEYS) ||
      !isAccessibilityInteger(viewport.width, 1, MAX_VIEWPORT) ||
      !isAccessibilityInteger(viewport.height, 1, MAX_VIEWPORT)) invalid();
  if (!PUBLIC_AUDIT_ACCESSIBILITY_LOAD_NUMBERS_V1.some((item) => item === loadNumber)) invalid();
  if (!isAccessibilityTechnicalCode(consentState)) invalid();
  if (!Array.isArray(candidates) || candidates.length > MAX_CANDIDATES) invalid();
  const parsedCandidates = candidates.map(parseCandidate);
  const parsedScreenshot = parseScreenshot(screenshot, measuredAt);

  return {
    ruleCode,
    engineVersion: PUBLIC_AUDIT_ACCESSIBILITY_ENGINE_VERSION_V1,
    requestedUrl: requestedUrl as string,
    finalUrl: finalUrl as string,
    measuredAt,
    browser: { name: browser.name as string, version: browser.version as string },
    profile,
    viewport: { width: viewport.width as number, height: viewport.height as number },
    loadNumber: loadNumber as 1 | 2 | 3,
    consentState,
    candidates: parsedCandidates,
    screenshot: parsedScreenshot,
  };
}

function parseCandidate(input: unknown): PublicAuditAccessibilityCandidateV1 {
  if (!isPerformancePlainRecord(input) || !hasPerformanceExactKeys(input, CANDIDATE_KEYS)) invalid();
  const { element, fragment } = input;
  if (!isPerformancePlainRecord(element) || !hasPerformanceExactKeys(element, ELEMENT_KEYS)) invalid();
  if (!isAccessibilityTagName(element.tag) || !isAccessibilityInteger(element.position, 0, MAX_POSITION)) invalid();
  const { attributeNames } = element;
  if (!Array.isArray(attributeNames) || attributeNames.length > MAX_ATTRIBUTE_NAMES ||
      !attributeNames.every(isAccessibilityAttributeName)) invalid();
  if (!isAccessibilityBoundedText(fragment, MAX_FRAGMENT_TEXT)) invalid();
  return {
    element: {
      tag: element.tag as string,
      position: element.position as number,
      attributeNames: [...attributeNames] as string[],
    },
    fragment,
  };
}

function parseScreenshot(input: unknown, measuredAt: string): PublicAuditAccessibilityEvidenceV1["screenshot"] {
  if (input === null) return null;
  if (!isPerformancePlainRecord(input) || !hasPerformanceExactKeys(input, SCREENSHOT_KEYS)) invalid();
  if (!isAccessibilityBoundedText(input.ref, MAX_SCREENSHOT_REF) || !isPerformanceCanonicalUtc(input.retainUntil)) invalid();
  // La retención es exacta: 30 días desde la medición, después la captura se elimina.
  const expected = Date.parse(measuredAt) + PUBLIC_AUDIT_ACCESSIBILITY_SCREENSHOT_RETENTION_DAYS_V1 * DAY_MS;
  if (Date.parse(input.retainUntil) !== expected) invalid();
  return { ref: input.ref as string, retainUntil: input.retainUntil };
}

function invalid(): never {
  throw new Error("invalid_public_audit_accessibility_load_v1");
}
