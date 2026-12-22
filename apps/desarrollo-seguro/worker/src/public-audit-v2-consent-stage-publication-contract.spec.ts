/**
 * Contrato del glue de la etapa de consentimiento (T2b-4): cada resultado publicable cumple el parser del DTO
 * `PublicAuditPublishedReportV2` (T1, sección 6), también dentro del informe.
 */
import { describe, expect, it } from "vitest";
import { parseOptionalPublishedConsentStageV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import {
  cleanObservedLoad,
  completeSnapshot,
  failedBrowser,
  observedBrowser,
  observationWith,
  POLICY_READ_UNDECLARED_ONLY,
} from "./public-audit-v2-consent-stage-observation-fixtures.js";
import {
  ambiguousControl,
  publicationInputOf,
  rejectControlIn,
} from "./public-audit-v2-consent-stage-publication-fixtures.js";
import { publishConsentStage } from "./public-audit-v2-consent-stage-publication.js";
import type { ConsentStagePublicationInput } from "./public-audit-v2-consent-stage-publication-types.js";
import { INTEGRATED_TRACKER_COOKIE_RECOGNIZER } from "./privacy-tracker-catalog.js";

const publish = (input: Parameters<typeof publishConsentStage>[0]) =>
  publishConsentStage(input, INTEGRATED_TRACKER_COOKIE_RECOGNIZER);

const NOT_LOCATED = { state: "not_located" } as const;

const SCENARIOS: ReadonlyArray<[string, ConsentStagePublicationInput]> = [
  ["no aplica", publicationInputOf(observationWith(POLICY_READ_UNDECLARED_ONLY))],
  [
    "aplicable por control",
    publicationInputOf(observationWith(NOT_LOCATED, [cleanObservedLoad({ controlNodes: [rejectControlIn()] }), cleanObservedLoad()])),
  ],
  [
    "indeterminado por ambiguo",
    publicationInputOf(observationWith(NOT_LOCATED, [cleanObservedLoad({ controlNodes: [ambiguousControl()] }), cleanObservedLoad()])),
  ],
  ["observación fallida", publicationInputOf(observationWith(NOT_LOCATED, [cleanObservedLoad({ browser: failedBrowser("navigation_timeout") }), cleanObservedLoad()]))],
  ["truncado", publicationInputOf(observationWith(NOT_LOCATED, [cleanObservedLoad({ snapshot: completeSnapshot("time") }), cleanObservedLoad()]))],
  ["adaptador", publicationInputOf(observationWith(NOT_LOCATED, [cleanObservedLoad({ browser: observedBrowser({ pageLoad: null }) }), cleanObservedLoad()]))],
];

describe("contrato del glue de la etapa de consentimiento (T2b-4)", () => {
  it.each(SCENARIOS)("el resultado de «%s» cumple el parser del DTO", (_name, input) => {
    const { consentStage } = publish(input);
    expect(parseOptionalPublishedConsentStageV2({ consentStage })).toEqual({ consentStage });
  });

  it("el valor publicable tiene exactamente los campos status y motive", () => {
    const { consentStage } = publish(publicationInputOf(observationWith(POLICY_READ_UNDECLARED_ONLY)));
    expect(Object.keys(consentStage).sort()).toEqual(["motive", "status"]);
  });

  it("el motivo observation_read_failed no es publicable: se queda en el diagnóstico, no en el DTO", () => {
    const load = cleanObservedLoad({ snapshot: undefined });
    const result = publish(publicationInputOf(observationWith(NOT_LOCATED, [load, cleanObservedLoad()])));
    expect(result.consentStage.motive).toBe("observation_failed");
    expect(() => parseOptionalPublishedConsentStageV2({ consentStage: { status: "indeterminate", motive: "observation_read_failed" } }))
      .toThrow("invalid_public_audit_published_consent_stage_v2");
  });
});
