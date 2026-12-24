import { PUBLISHED_CONSENT_STAGE_MOTIVES_V2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import { describe, expect, it } from "vitest";
import {
  CONSENT_STAGE_INDETERMINATE_COMMON,
  CONSENT_STAGE_MOTIVE_COPY,
  CONSENT_STAGE_STATUS_LABELS,
} from "../../copy/consent-stage-copy.js";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { reportForConsentMotive, reportWithConsentStage } from "./consent-journey-stage-fixtures.js";
import { buildConsentStageModel } from "./consent-journey-stage-presenter.js";

describe("buildConsentStageModel", () => {
  it("devuelve null en un informe sin consentStage (informes antiguos)", () => {
    expect(buildConsentStageModel(publicAuditReportV2Fixture())).toBeNull();
  });

  it.each(PUBLISHED_CONSENT_STAGE_MOTIVES_V2)("%s: etiqueta, párrafos literales y código técnico", (motive) => {
    const model = buildConsentStageModel(reportForConsentMotive(motive));
    const copy = CONSENT_STAGE_MOTIVE_COPY[motive];
    expect(model).not.toBeNull();
    expect(model?.status).toBe(copy.status);
    expect(model?.label).toBe(copy.label ?? CONSENT_STAGE_STATUS_LABELS[copy.status]);
    expect(model?.motive).toBe(motive);
    // «No evaluada» (CAP4) lleva solo su literal; «No concluyente» antepone el texto común (dictamen 37, punto 3).
    const expected = copy.label !== undefined ? copy.paragraphs : copy.status === "indeterminate"
      ? [CONSENT_STAGE_INDETERMINATE_COMMON, ...copy.paragraphs.filter((paragraph) => paragraph !== CONSENT_STAGE_INDETERMINATE_COMMON)]
      : copy.paragraphs;
    expect(model?.paragraphs).toEqual(expected);
  });

  it("una combinación estado-motivo que el worker no emite no genera texto", () => {
    expect(buildConsentStageModel(reportWithConsentStage("applicable", "loads_discordant"))).toBeNull();
  });
});
