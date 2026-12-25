import { describe, expect, it } from "vitest";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { measurementConditions } from "./measurement-conditions.js";

type Report = ReturnType<typeof publicAuditReportV2Fixture>;
const finding = { phase: "before_consent" } as Report["findings"][number];
const report = (consentNotice?: object) => ({ ...publicAuditReportV2Fixture("complete"), ...(consentNotice ? { consentNotice } : {}) }) as unknown as Report;

describe("measurementConditions antes de elegir", () => {
  it("solo dice que no se interactuó con el aviso si el aviso se vio", () => {
    expect(measurementConditions(report({ visible: "yes", options: [] }), finding)).toMatch(/No se interactuó con el aviso/u);
    for (const notice of [{ visible: "no", observedMs: 1 }, undefined]) {
      const text = measurementConditions(report(notice), finding);
      expect(text).toMatch(/^Observación pasiva en un navegador de perfil limpio/u);
      expect(text).not.toMatch(/aviso/u);
    }
  });
});
