import {
  PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1,
  type PublicAuditAccessibilityCandidateV1,
  type PublicAuditAccessibilityCheckCodeV1,
  type PublicAuditAccessibilityLoadResultV1,
  type PublicAuditAccessibilityLoadStateV1,
  type PublicAuditAccessibilityProfileV1,
} from "@desarrolloseguro/core";
import type {
  AccessibilityConfirmationLoadNumberV1,
  AccessibilityProfileConfirmationInputV1,
} from "./public-audit-v2-accessibility-confirmation-types.js";

/** Datos sintéticos para las pruebas de confirmación. No representan páginas reales. */
export const CONFIRMATION_OBSERVED_AT = "2026-12-21T10:00:00.000Z";

/** Resultado de una comprobación en una carga: un estado, o incidencia con candidatos explícitos. */
export type ConfirmationFixtureOutcome =
  | PublicAuditAccessibilityLoadStateV1
  | { issue: readonly PublicAuditAccessibilityCandidateV1[] };

export type ConfirmationFixtureOverrides = Partial<
  Record<PublicAuditAccessibilityCheckCodeV1, ConfirmationFixtureOutcome>
>;

export function candidate(tag: string, attributeNames: readonly string[] = []): PublicAuditAccessibilityCandidateV1 {
  return { element: { tag, position: 0, attributeNames: [...attributeNames] }, fragment: `<${tag}>` };
}

/** Candidatos por defecto de cada comprobación, uno por incidencia. */
const DEFAULT_CANDIDATES: Record<PublicAuditAccessibilityCheckCodeV1, readonly PublicAuditAccessibilityCandidateV1[]> = {
  language_not_declared: [candidate("html")],
  page_title_missing: [candidate("head")],
  image_text_alternative_missing: [candidate("img", ["src"])],
  form_field_name_missing: [candidate("input", ["type", "name"])],
  link_or_button_name_missing: [candidate("a", ["href"])],
  viewport_zoom_restricted: [candidate("meta", ["name", "content"])],
};

export function loadResultFixture(
  profile: PublicAuditAccessibilityProfileV1,
  loadNumber: AccessibilityConfirmationLoadNumberV1,
  code: PublicAuditAccessibilityCheckCodeV1,
  outcome: ConfirmationFixtureOutcome,
): PublicAuditAccessibilityLoadResultV1 {
  const state: PublicAuditAccessibilityLoadStateV1 = typeof outcome === "string" ? outcome : "evaluated_issue";
  const candidates = typeof outcome === "string"
    ? []
    : outcome.issue.map((item) => ({ ...item, element: { ...item.element, attributeNames: [...item.element.attributeNames] } }));
  const reasonCode = state === "not_evaluable" ? "access_wall" : state === "error" ? "internal_error" : null;
  return {
    state,
    reasonCode,
    evidence: {
      ruleCode: code,
      engineVersion: "accessibility-checks-v1",
      requestedUrl: "https://example.test/",
      finalUrl: "https://example.test/",
      measuredAt: CONFIRMATION_OBSERVED_AT,
      browser: { name: "Chromium", version: "1" },
      profile,
      viewport: { width: 390, height: 844 },
      loadNumber,
      consentState: "initial_state",
      candidates: state === "evaluated_issue"
        ? (candidates.length > 0 ? candidates : [...DEFAULT_CANDIDATES[code]])
        : [],
      screenshot: null,
    },
  };
}

/** Una carga completa de las seis comprobaciones; por defecto, todas sin incidencia. */
export function fullLoadFixture(
  profile: PublicAuditAccessibilityProfileV1,
  loadNumber: AccessibilityConfirmationLoadNumberV1,
  overrides: ConfirmationFixtureOverrides = {},
): PublicAuditAccessibilityLoadResultV1[] {
  return PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1.map((code) =>
    loadResultFixture(profile, loadNumber, code, overrides[code] ?? "evaluated_pass"),
  );
}

/** Carga parcial: solo las comprobaciones indicadas (la tercera carga cubre solo las que la requieren). */
export function partialLoadFixture(
  profile: PublicAuditAccessibilityProfileV1,
  loadNumber: AccessibilityConfirmationLoadNumberV1,
  overrides: ConfirmationFixtureOverrides,
): PublicAuditAccessibilityLoadResultV1[] {
  return (Object.keys(overrides) as PublicAuditAccessibilityCheckCodeV1[]).map((code) =>
    loadResultFixture(profile, loadNumber, code, overrides[code] ?? "evaluated_pass"),
  );
}

/** Entrada de un perfil con una sola comprobación alterada en cada carga, el resto sin incidencia. */
export function singleCheckInputFixture(
  profile: PublicAuditAccessibilityProfileV1,
  code: PublicAuditAccessibilityCheckCodeV1,
  first: ConfirmationFixtureOutcome,
  second: ConfirmationFixtureOutcome,
  third?: ConfirmationFixtureOutcome,
): AccessibilityProfileConfirmationInputV1 {
  return {
    profile,
    observedAt: CONFIRMATION_OBSERVED_AT,
    loads: {
      first: fullLoadFixture(profile, 1, { [code]: first }),
      second: fullLoadFixture(profile, 2, { [code]: second }),
      third: third === undefined ? null : partialLoadFixture(profile, 3, { [code]: third }),
    },
  };
}
