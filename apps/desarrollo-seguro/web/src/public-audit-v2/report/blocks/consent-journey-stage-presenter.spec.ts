import { PUBLISHED_CONSENT_STAGE_MOTIVES_V2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import { describe, expect, it } from "vitest";
import {
  CONSENT_STAGE_INDETERMINATE_COMMON,
  CONSENT_STAGE_MOTIVE_COPY,
  CONSENT_STAGE_STATUS_LABELS,
  unresponsiveThirdPartiesParagraph,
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
    expect(model?.label).toBe(CONSENT_STAGE_STATUS_LABELS[copy.status]);
    expect(model?.motive).toBe(motive);
    const expected = copy.status === "indeterminate" ? [CONSENT_STAGE_INDETERMINATE_COMMON, ...copy.paragraphs] : copy.paragraphs;
    expect(model?.paragraphs).toEqual(motive === "third_party_unresponsive"
      ? [CONSENT_STAGE_INDETERMINATE_COMMON, unresponsiveThirdPartiesParagraph(["cmp.consent-manager.example.net"]), ...copy.paragraphs]
      : expected);
  });

  it("mac/tercero: dice qué servicio no respondió, en singular y en plural, y que no es un hallazgo sobre el sitio", () => {
    const one = buildConsentStageModel(reportWithConsentStage("indeterminate", "third_party_unresponsive", "complete", ["ads.network.example.org"]));
    expect(one?.paragraphs.join(" ")).toContain("el servicio «ads.network.example.org» no respondió durante más de 10 segundos, ni al repetir la carga.");
    expect(one?.paragraphs.join(" ")).toContain("no un hallazgo sobre el sitio");
    const many = buildConsentStageModel(reportWithConsentStage("indeterminate", "third_party_unresponsive", "complete",
      ["ads.network.example.org", "cmp.consent-manager.example.net"]));
    expect(many?.paragraphs.join(" ")).toContain("los servicios «ads.network.example.org», «cmp.consent-manager.example.net» no respondieron");
  });

  it("una combinación estado-motivo que el worker no emite no genera texto", () => {
    expect(buildConsentStageModel(reportWithConsentStage("applicable", "loads_discordant"))).toBeNull();
  });
});
