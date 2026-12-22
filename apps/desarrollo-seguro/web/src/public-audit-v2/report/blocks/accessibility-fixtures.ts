import type {
  PublicAuditAccessibilityCheckResultV1,
  PublicAuditAccessibilityMeasurementV1,
  PublicAuditAccessibilityProfileV1,
} from "@desarrolloseguro/core/public-audit-accessibility-measurement-v1";
import { PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1 } from "@desarrolloseguro/core/public-audit-accessibility-measurement-v1";

export const ACCESSIBILITY_OBSERVED_AT = { mobile: "2026-12-22T10:44:12.000Z", desktop: "2026-12-22T10:44:31.000Z" } as const;

type CheckState = PublicAuditAccessibilityCheckResultV1["state"];
type Override = Partial<Record<PublicAuditAccessibilityCheckResultV1["code"], PublicAuditAccessibilityCheckResultV1>>;

export function check(
  code: PublicAuditAccessibilityCheckResultV1["code"],
  state: CheckState,
  counts: Record<string, number> | null = null,
  variant: PublicAuditAccessibilityCheckResultV1["variant"] = null,
): PublicAuditAccessibilityCheckResultV1 {
  const imageVariant = code === "image_text_alternative_missing" ? (variant ?? "text_alternative") : null;
  return { code, state, variant: imageVariant, counts };
}

function checks(defaultState: CheckState, override: Override = {}): PublicAuditAccessibilityCheckResultV1[] {
  return PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1.map((code) => override[code] ?? check(code, defaultState));
}

function row(
  profile: PublicAuditAccessibilityProfileV1,
  status: PublicAuditAccessibilityMeasurementV1["status"],
  noIssuesPublished: boolean,
  list: PublicAuditAccessibilityCheckResultV1[],
): PublicAuditAccessibilityMeasurementV1 {
  return {
    measurementVersion: "public-audit-accessibility-measurement-v1",
    referenceVersion: "wcag-2.2-a-aa",
    profile, status, observedAt: ACCESSIBILITY_OBSERVED_AT[profile], noIssuesPublished, checks: list,
  };
}

export const cleanRow = (profile: PublicAuditAccessibilityProfileV1) => row(profile, "measured", true, checks("no_issue_published"));
export const failedRow = (profile: PublicAuditAccessibilityProfileV1) => row(profile, "not_measured_failed", false, checks("not_evaluated"));
export const allNotEvaluatedRow = (profile: PublicAuditAccessibilityProfileV1) => row(profile, "measured", false, checks("not_evaluated"));
export const issuesRow = (profile: PublicAuditAccessibilityProfileV1, override: Override) => row(profile, "measured", false, checks("no_issue_published", override));
/** Perfil medido sin hechos publicables y sin el texto global: el contrato no distingue por qué (candidato no confirmado). */
export const unconfirmedRow = (profile: PublicAuditAccessibilityProfileV1) => row(profile, "measured", false, checks("no_issue_published"));

const mobileIssues: Override = {
  image_text_alternative_missing: check("image_text_alternative_missing", "confirmed_issue", { images: 7 }),
  form_field_name_missing: check("form_field_name_missing", "confirmed_issue", { fields: 2 }),
  link_or_button_name_missing: check("link_or_button_name_missing", "confirmed_issue", { links: 3, buttons: 1 }),
  viewport_zoom_restricted: check("viewport_zoom_restricted", "confirmed_issue"),
};
const desktopIssues: Override = {
  image_text_alternative_missing: check("image_text_alternative_missing", "confirmed_issue", { images: 5 }),
  form_field_name_missing: check("form_field_name_missing", "confirmed_issue", { fields: 1 }),
  link_or_button_name_missing: check("link_or_button_name_missing", "confirmed_issue", { links: 3, buttons: 0 }),
};

/** Casos del bloque (datos con la forma exacta del contrato). `absent` y `empty` no tienen filas. */
export const ACCESSIBILITY_CASES = {
  issues: () => [issuesRow("mobile", mobileIssues), issuesRow("desktop", desktopIssues)],
  clean: () => [cleanRow("mobile"), cleanRow("desktop")],
  noeval: () => [
    issuesRow("mobile", {
      form_field_name_missing: check("form_field_name_missing", "not_evaluated"),
      link_or_button_name_missing: check("link_or_button_name_missing", "confirmed_issue", { links: 0, buttons: 2 }),
    }),
    cleanRow("desktop"),
  ],
  unconfirmed: () => [unconfirmedRow("mobile"), cleanRow("desktop")],
  single: () => [failedRow("mobile"), issuesRow("desktop", {
    language_not_declared: check("language_not_declared", "confirmed_issue"),
    page_title_missing: check("page_title_missing", "confirmed_issue"),
  })],
  none: () => [failedRow("mobile"), failedRow("desktop")],
  altonly: () => [
    issuesRow("mobile", { image_text_alternative_missing: check("image_text_alternative_missing", "confirmed_issue", { images: 12 }, "alt_attribute_only") }),
    issuesRow("desktop", { image_text_alternative_missing: check("image_text_alternative_missing", "confirmed_issue", { images: 1 }, "alt_attribute_only") }),
  ],
  singular: () => [
    issuesRow("mobile", {
      image_text_alternative_missing: check("image_text_alternative_missing", "confirmed_issue", { images: 1 }),
      form_field_name_missing: check("form_field_name_missing", "confirmed_issue", { fields: 1 }),
      link_or_button_name_missing: check("link_or_button_name_missing", "confirmed_issue", { links: 1, buttons: 1 }),
    }),
    cleanRow("desktop"),
  ],
  /** Un perfil medido con las seis comprobaciones «No evaluada»: ninguna evaluada, luego sin A4. */
  allnoeval: () => [allNotEvaluatedRow("mobile"), cleanRow("desktop")],
  /** Concordancia del verbo con el total de enlaces y botones (A7). */
  oneLink: () => [
    issuesRow("mobile", { link_or_button_name_missing: check("link_or_button_name_missing", "confirmed_issue", { links: 1, buttons: 0 }) }),
    issuesRow("desktop", { link_or_button_name_missing: check("link_or_button_name_missing", "confirmed_issue", { links: 0, buttons: 1 }) }),
  ],
  empty: () => [] as PublicAuditAccessibilityMeasurementV1[],
} as const;

export type AccessibilityCaseId = keyof typeof ACCESSIBILITY_CASES;
