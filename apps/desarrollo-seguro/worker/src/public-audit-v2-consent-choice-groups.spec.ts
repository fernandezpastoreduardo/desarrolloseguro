import { publicAuditSingleScoreFirstLayerVerdictV1 as verdict } from "@desarrolloseguro/core/public-audit-published-single-score-v1";
import { describe, expect, it } from "vitest";
import { equivalentOptionKindOf, ONLY_NECESSARY_CONTRADICTION_PATTERN } from "./public-audit-v2-consent-equivalent-option.js";
import { locatePublicAuditV2RejectControls } from "./public-audit-v2-consent-reject-locator.js";
import { noticeFirstLayerOf } from "./public-audit-v2-notice-probe-options.js";

const layer = (names: string[], extra: { onlyNecessaryContradicted?: boolean } = {}) =>
  noticeFirstLayerOf(["Aceptar todas", ...names], { readComplete: true, rejectDomId: false, ...extra });
const l4 = (firstLayer: ReturnType<typeof layer>) => verdict({
  consentNotice: { visible: "yes", loadsAgree: true, options: ["accept"], firstLayer } as never,
  consentStageStatus: "applicable", concordantRejections: 0, substituteLoads: ["not_exercised", "not_exercised"],
  substituteCountedInL2: false, rejectBehindConfigure: false, substituteExclusionExplained: false,
  substituteExclusionScope: "unknown", l2Failed: false,
});

describe("grupos de botones (central, lote 12)", () => {
  it.each([
    "Solo necesarias", "Únicamente las cookies esenciales", "Solo cookies imprescindibles", "Només necessàries",
    "Beharrezkoak soilik",
  ])("A: «%s» es rechazo válido y cumple L4", (name) => {
    expect(layer([name]).rejection).toBe("clear");
    expect(l4(layer([name]))).toMatchObject({ status: "passed", deduction: 0 });
  });

  it("A contradicha por el aviso: no concluyente", () => {
    expect(l4(layer(["Solo necesarias"], { onlyNecessaryContradicted: true })))
      .toEqual({ status: "not_evaluated", deduction: 0, observation: "only_necessary_contradicted" });
    const pattern = new RegExp(ONLY_NECESSARY_CONTRADICTION_PATTERN, "u");
    expect(pattern.test("las cookies necesarias incluyen las de analitica")).toBe(true);
    expect(pattern.test("las cookies necesarias no incluyen publicidad")).toBe(false);
    expect(pattern.test("usamos cookies necesarias y, si acepta, de analitica")).toBe(false);
  });

  it.each([
    ["Aceptar solo necesarias", "necessary_only"], ["Aceptar necesarias", "necessary_only"],
    ["Permitir esenciales", "necessary_only"], ["Funcionales", "functional_only"], ["Necesarias", "necessary_only"],
    ["Técnicas", "technical_only"], ["Esenciales", "necessary_only"], ["Solo cookies técnicas", "technical_only"],
  ])("B y C: «%s» ni aprueba ni resta sin constancia y sin dos cargas", (name, rejection) => {
    expect(layer([name]).rejection).toBe(rejection);
    expect(l4(layer([name]))).toMatchObject({ status: "not_evaluated", deduction: 0 });
  });

  it.each(["Necesarias", "Técnicas", "Esenciales", "Funcionales"])("el nombre suelto «%s» no se pulsa", (text) => {
    expect(equivalentOptionKindOf({ role: "button", text } as never)).toBeNull();
  });
});

describe("el identificador del CMP encuentra el botón; manda el texto visible", () => {
  const located = (domId: string, text: string) =>
    locatePublicAuditV2RejectControls([{ role: "button", text, domId }]).status;

  it.each(["onetrust-reject-all-handler", "CybotCookiebotDialogBodyButtonDecline"])("%s renombrado", (id) => {
    for (const text of ["Solo cookies técnicas", "Aceptar necesarias", "Funcionales", "Aceptar todas", "Accept all", "Allow"]) {
      expect(located(id, text), text).toBe("not_found");
    }
    for (const text of ["", "Fuera lo opcional", "Solo necesarias", "Rechazar todo"]) {
      expect(located(id, text), text).toBe("found");
    }
  });
});
