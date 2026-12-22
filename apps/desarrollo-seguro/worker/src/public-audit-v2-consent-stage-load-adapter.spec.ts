import { describe, expect, it } from "vitest";
import { adaptConsentStageLoad } from "./public-audit-v2-consent-stage-load-adapter.js";
import type { ConsentStageCookiePolicyObservation } from "./public-audit-v2-consent-stage-observation-types.js";
import {
  cleanObservedLoad,
  completeSnapshot,
  contextlessControl,
  contextualControl,
  cookie,
  failedBrowser,
  observedBrowser,
  POLICY_READ_UNDECLARED_ONLY,
} from "./public-audit-v2-consent-stage-observation-fixtures.js";
import { INTEGRATED_TRACKER_COOKIE_RECOGNIZER } from "./privacy-tracker-catalog.js";

const adaptLoad = (load: Parameters<typeof adaptConsentStageLoad>[0], policy: Parameters<typeof adaptConsentStageLoad>[1]) =>
  adaptConsentStageLoad(load, policy, INTEGRATED_TRACKER_COOKIE_RECOGNIZER);

const NOT_READ: ConsentStageCookiePolicyObservation = { state: "not_located" };

describe("adaptador de carga de la etapa de consentimiento (T2a)", () => {
  it("una carga limpia, completa y sin cookies ni controles da una entrada sin hallazgos", () => {
    expect(adaptLoad(cleanObservedLoad(), NOT_READ)).toEqual({
      cleanProfile: true,
      passiveObservation: true,
      pageLoad: "complete",
      truncation: null,
      observationFailure: null,
      storageReadComplete: true,
      nonExempt: { total: 0, byCategory: { analytics: 0, advertising: 0, heatmap: 0, social: 0 } },
      unrecognizedKeys: [],
      consentControls: [],
      contextlessConsentControls: 0,
      ambiguousCorroborated: false,
    });
  });

  it("T2a-AC1: sin marca de completitud de almacenamiento, storageReadComplete es false y nunca true por defecto", () => {
    const load = cleanObservedLoad({ storageReadComplete: undefined });
    expect(adaptLoad(load, NOT_READ).storageReadComplete).toBe(false);
  });

  it("T2a-AC1: una marca explícita de false se traslada como false", () => {
    expect(adaptLoad(cleanObservedLoad({ storageReadComplete: false }), NOT_READ).storageReadComplete).toBe(false);
  });

  it("T2a-AC2: el truncado del snapshot se traslada tal cual", () => {
    const load = cleanObservedLoad({ snapshot: completeSnapshot("dom") });
    expect(adaptLoad(load, NOT_READ).truncation).toBe("dom");
  });

  it("T2a-AC2: un fallo de observación se traslada con su código y la carga queda incompleta", () => {
    const load = cleanObservedLoad({ browser: failedBrowser("navigation_timeout"), snapshot: undefined });
    const input = adaptLoad(load, NOT_READ);
    expect(input.observationFailure).toBe("navigation_timeout");
    expect(input.pageLoad).toBe("incomplete");
  });

  it("una observación observada sin snapshot del documento se traslada como fallo de lectura, no como carga válida", () => {
    const load = cleanObservedLoad({ snapshot: undefined });
    expect(adaptLoad(load, NOT_READ).observationFailure).toBe("observation_read_failed");
  });

  it("una observación fallida sin código es un error de contrato", () => {
    const browser = { ...failedBrowser("navigation_timeout"), failureCode: null };
    expect(() => adaptLoad(cleanObservedLoad({ browser }), NOT_READ)).toThrow("consent_stage_load_failed_without_failure_code");
  });

  it("una observación observada sin pageLoad es un error de contrato y nunca se asume completa", () => {
    const browser = observedBrowser({ pageLoad: null });
    expect(() => adaptLoad(cleanObservedLoad({ browser }), NOT_READ)).toThrow("consent_stage_load_observed_without_page_load");
  });

  it("una carga incompleta se traslada como incomplete", () => {
    const browser = observedBrowser({ pageLoad: "incomplete", pendingRequestCount: 2 });
    expect(adaptLoad(cleanObservedLoad({ browser }), NOT_READ).pageLoad).toBe("incomplete");
  });

  it("T2a-AC3: un control con contexto se traslada solo como su clase, sin texto ni nombre", () => {
    const load = cleanObservedLoad({ controlNodes: [contextualControl("Aceptar todo")] });
    const input = adaptLoad(load, NOT_READ);
    expect(input.consentControls).toEqual(["accept"]);
    expect(JSON.stringify(input)).not.toContain("Aceptar");
  });

  it("un control sin contexto no se clasifica y se recuenta", () => {
    const load = cleanObservedLoad({ controlNodes: [contextlessControl("Rechazar")] });
    const input = adaptLoad(load, NOT_READ);
    expect(input.consentControls).toEqual([]);
    expect(input.contextlessConsentControls).toBe(1);
  });

  it("un control ambiguo se traslada como ambiguous y conserva la corroboración del llamador", () => {
    const load = cleanObservedLoad({ controlNodes: [contextualControl("OK")], ambiguousCorroborated: false });
    const input = adaptLoad(load, NOT_READ);
    expect(input.consentControls).toEqual(["ambiguous"]);
    expect(input.ambiguousCorroborated).toBe(false);
  });

  it("las cookies no reconocidas con política no leída se declaran no declaradas", () => {
    const browser = observedBrowser({ cookies: [cookie("zz_propia_probe")] });
    const input = adaptLoad(cleanObservedLoad({ browser }), NOT_READ);
    expect(input.unrecognizedKeys).toEqual([{ declaration: "undeclared" }]);
  });

  it("con política disabled, las cookies no reconocidas se tratan como no declaradas aunque la política existiera", () => {
    const browser = observedBrowser({ cookies: [cookie("zz_propia_probe")] });
    const input = adaptLoad(cleanObservedLoad({ browser }), { state: "disabled" });
    expect(input.unrecognizedKeys).toEqual([{ declaration: "undeclared" }]);
  });

  it("con política leída, la declaración de cada cookie no reconocida la fija la lectura de la política", () => {
    const browser = observedBrowser({ cookies: [cookie("zz_propia_probe")] });
    const policy: ConsentStageCookiePolicyObservation = { state: "read", declarationOf: () => "declared_technical" };
    expect(adaptLoad(cleanObservedLoad({ browser }), policy).unrecognizedKeys).toEqual([
      { declaration: "declared_technical" },
    ]);
    expect(adaptLoad(cleanObservedLoad({ browser }), POLICY_READ_UNDECLARED_ONLY).unrecognizedKeys).toEqual([
      { declaration: "undeclared" },
    ]);
  });

  it("una cookie reconocida como no exenta cuenta en D5 y no aparece como no reconocida", () => {
    const browser = observedBrowser({ cookies: [cookie("_ga")] });
    const input = adaptLoad(cleanObservedLoad({ browser }), NOT_READ);
    expect(input.nonExempt.total).toBe(1);
    expect(input.unrecognizedKeys).toEqual([]);
  });
});
