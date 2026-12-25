import {
  PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1,
  PUBLIC_AUDIT_ACCESSIBILITY_MEASUREMENT_VERSION_V1,
  PUBLIC_AUDIT_ACCESSIBILITY_REFERENCE_VERSION_V1,
  parsePublicAuditAccessibilityMeasurementV1,
  type PublicAuditAccessibilityCheckCodeV1,
  type PublicAuditAccessibilityCheckResultV1,
  type PublicAuditAccessibilityLoadResultV1,
  type PublicAuditAccessibilityMeasurementStatusV1,
} from "@desarrolloseguro/core";
import {
  type AccessibilityIssueLoadV1,
} from "./public-audit-v2-accessibility-confirmation-counts.js";
import {
  AccessibilityConfirmationInputError,
} from "./public-audit-v2-accessibility-confirmation-error.js";
import {
  type AccessibilityLoadIndexV1,
  indexAccessibilityLoadV1,
  resultOfAccessibilityCheckV1,
} from "./public-audit-v2-accessibility-confirmation-loads.js";
import {
  notEvaluatedAccessibilityCheckResultV1,
  publishedAccessibilityCheckResultV1,
} from "./public-audit-v2-accessibility-confirmation-check-result.js";
import { confirmAccessibilityCheckV1 } from "./public-audit-v2-accessibility-confirmation-check.js";
import { planAccessibilityThirdLoadChecksV1 } from "./public-audit-v2-accessibility-confirmation-third-load.js";
import type {
  AccessibilityCheckConfirmationV1,
  AccessibilityConfirmationLoadNumberV1,
  AccessibilityProfileConfirmationInputV1,
  AccessibilityProfileConfirmationV1,
} from "./public-audit-v2-accessibility-confirmation-types.js";

/**
 * Combina por perfil las cargas de confirmación (dos independientes y, si hace falta, la tercera) en la fila publicable
 * de accesibilidad. Pura: no ejecuta cargas. La tercera carga debe ser exactamente la que `planAccessibilityThirdLoadChecksV1`
 * pide para el perfil. Un `error` en cualquier carga deja la medición en `not_measured_failed`.
 */
export function combineAccessibilityProfileConfirmationV1(
  input: AccessibilityProfileConfirmationInputV1,
): AccessibilityProfileConfirmationV1 {
  const { profile, observedAt, loads } = input;
  const codes = PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1;
  const first = indexAccessibilityLoadV1(profile, 1, loads.first, codes);
  const second = indexAccessibilityLoadV1(profile, 2, loads.second, codes);
  const thirdChecks = planAccessibilityThirdLoadChecksV1(first, second);
  const third = indexThirdLoad(profile, loads.third, thirdChecks);
  const indexes: Readonly<Record<AccessibilityConfirmationLoadNumberV1, AccessibilityLoadIndexV1 | null>> = {
    1: first,
    2: second,
    3: third,
  };

  const checks: AccessibilityCheckConfirmationV1[] = codes.map((code) =>
    confirmAccessibilityCheckV1(code, {
      1: resultOfAccessibilityCheckV1(first, code).state,
      2: resultOfAccessibilityCheckV1(second, code).state,
      3: third === null || !third.has(code) ? null : resultOfAccessibilityCheckV1(third, code).state,
    }),
  );

  const measurementFailed = checks.some((check) => Object.values(check.loadStates).includes("error"));
  const status: PublicAuditAccessibilityMeasurementStatusV1 = measurementFailed ? "not_measured_failed" : "measured";
  const noIssuesPublished = !measurementFailed && checks.every((check) => check.confirmation === "no_issue");

  const publishedChecks: PublicAuditAccessibilityCheckResultV1[] = checks.map((check) =>
    measurementFailed
      ? notEvaluatedAccessibilityCheckResultV1(check.code)
      : publishedAccessibilityCheckResultV1(
        check.code,
        check.confirmation,
        issueLoadsOf(check, indexes),
        [first, second, third].some((index) => index !== null && index.has(check.code) &&
          resultOfAccessibilityCheckV1(index, check.code).reasonCode === "notice_covering_page"),
      ),
  );

  const row = parsePublicAuditAccessibilityMeasurementV1({
    measurementVersion: PUBLIC_AUDIT_ACCESSIBILITY_MEASUREMENT_VERSION_V1,
    referenceVersion: PUBLIC_AUDIT_ACCESSIBILITY_REFERENCE_VERSION_V1,
    profile,
    status,
    observedAt,
    noIssuesPublished,
    checks: publishedChecks,
  });
  return { row, checks };
}

/** La tercera carga existe solo si el plan la pide; pedida y ausente, o no pedida y presente, es un error de entrada. */
function indexThirdLoad(
  profile: AccessibilityProfileConfirmationInputV1["profile"],
  results: readonly PublicAuditAccessibilityLoadResultV1[] | null,
  thirdChecks: readonly PublicAuditAccessibilityCheckCodeV1[],
): AccessibilityLoadIndexV1 | null {
  if (thirdChecks.length === 0) {
    if (results !== null) throw new AccessibilityConfirmationInputError("unexpected_third_load");
    return null;
  }
  if (results === null) throw new AccessibilityConfirmationInputError("missing_third_load");
  return indexAccessibilityLoadV1(profile, 3, results, thirdChecks);
}

/** Cargas que detectan la incidencia de una comprobación, con sus candidatos, para recuento y variante. */
function issueLoadsOf(
  check: AccessibilityCheckConfirmationV1,
  indexes: Readonly<Record<AccessibilityConfirmationLoadNumberV1, AccessibilityLoadIndexV1 | null>>,
): AccessibilityIssueLoadV1[] {
  return check.issueLoadNumbers.map((loadNumber) => {
    const index = indexes[loadNumber];
    if (index === null) throw new AccessibilityConfirmationInputError("missing_third_load");
    return { loadNumber, candidates: resultOfAccessibilityCheckV1(index, check.code).evidence.candidates };
  });
}
