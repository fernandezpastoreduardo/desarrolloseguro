/**
 * Recorrido integrado del adaptador de la etapa (T2a): observación → adaptador → detector de controles → `decideConsentStage`.
 * Cada prueba fija la evidencia de cada etapa intermedia y el resultado final, y comprueba que la decisión no contiene
 * nombres de cookies ni textos de control.
 */
import { describe, expect, it } from "vitest";
import { analyzePublicAuditV2ConsentControls } from "./public-audit-v2-consent-control-detector.js";
import { decideConsentStage } from "./public-audit-v2-consent-stage.js";
import { adaptConsentStageObservation } from "./public-audit-v2-consent-stage-input-adapter.js";
import type { ConsentStageCookiePolicyObservation, ConsentStageObservation } from "./public-audit-v2-consent-stage-observation-types.js";
import {
  cleanObservedLoad,
  completeSnapshot,
  contextlessControl,
  contextualControl,
  cookie,
  failedBrowser,
  observationWith,
  observedBrowser,
} from "./public-audit-v2-consent-stage-observation-fixtures.js";
import { INTEGRATED_TRACKER_COOKIE_RECOGNIZER } from "./privacy-tracker-catalog.js";

const adaptObservation = (observation: Parameters<typeof adaptConsentStageObservation>[0]) =>
  adaptConsentStageObservation(observation, INTEGRATED_TRACKER_COOKIE_RECOGNIZER);

/** Nombre de cookie sintético que nunca debe aparecer en la decisión. */
const PROBE_COOKIE = "zz_probe_cookie_nombre";
/** Texto de control que nunca debe aparecer en la decisión. */
const PROBE_CONTROL_TEXT = "Aceptar todo";

const NOT_READ: ConsentStageCookiePolicyObservation = { state: "not_located" };

/** Ejecuta el recorrido completo y devuelve la evidencia de cada etapa. */
function run(observation: ConsentStageObservation) {
  const stageInput = adaptObservation(observation);
  const decision = decideConsentStage(stageInput);
  return { stageInput, decision };
}

describe("recorrido adaptador → detector → decisión de la etapa de consentimiento (T2a)", () => {
  it("solo cookies exentas, sin controles, cargas concordantes: no aplica, con evidencia por etapa", () => {
    const observation = observationWith({ state: "read", declarationOf: () => "undeclared" });
    const { stageInput, decision } = run(observation);

    expect(stageInput.captureLocation).toBe("EU");
    expect(stageInput.loads.map((load) => load.consentControls)).toEqual([[], []]);
    expect(stageInput.loads.map((load) => load.nonExempt.total)).toEqual([0, 0]);
    expect(decision).toEqual({ status: "not_applicable", motive: "no_unexempt_cookies_two_loads", detail: null });
  });

  it("un control de aceptar con contexto en la primera carga da flujo normal y no expone su texto", () => {
    const control = contextualControl(PROBE_CONTROL_TEXT);
    const observation = observationWith({ state: "read", declarationOf: () => "undeclared" }, [
      cleanObservedLoad({ controlNodes: [control] }),
      cleanObservedLoad(),
    ]);
    const { stageInput, decision } = run(observation);

    expect(analyzePublicAuditV2ConsentControls([control]).classes).toEqual(["accept"]);
    expect(stageInput.loads[0].consentControls).toEqual(["accept"]);
    expect(decision).toEqual({ status: "applicable", motive: "consent_control_located", detail: null });
    expect(JSON.stringify(decision)).not.toContain(PROBE_CONTROL_TEXT);
  });

  it("solo un control sin contexto: no concluyente, no cuenta como control", () => {
    const observation = observationWith(NOT_READ, [
      cleanObservedLoad({ controlNodes: [contextlessControl("Rechazar")] }),
      cleanObservedLoad({ controlNodes: [contextlessControl("Rechazar")] }),
    ]);
    const { stageInput, decision } = run(observation);

    expect(stageInput.loads.map((load) => load.contextlessConsentControls)).toEqual([1, 1]);
    expect(decision).toEqual({ status: "indeterminate", motive: "consent_control_without_context", detail: null });
  });

  it("un control ambiguo sin corroboración es el único candidato: indeterminado", () => {
    const observation = observationWith(NOT_READ, [
      cleanObservedLoad({ controlNodes: [contextualControl("OK")] }),
      cleanObservedLoad({ controlNodes: [contextualControl("OK")] }),
    ]);
    expect(run(observation).decision).toEqual({ status: "indeterminate", motive: "ambiguous_consent_control", detail: null });
  });

  it("una cookie no exenta antes de elegir en ambas cargas da flujo normal (no «indeterminado»: ver informe)", () => {
    const observation = observationWith(NOT_READ, [
      cleanObservedLoad({ browser: observedBrowser({ cookies: [cookie("_ga")] }) }),
      cleanObservedLoad({ browser: observedBrowser({ cookies: [cookie("_ga")] }) }),
    ]);
    const { stageInput, decision } = run(observation);

    expect(stageInput.loads.map((load) => load.nonExempt.total)).toEqual([1, 1]);
    expect(decision).toEqual({ status: "applicable", motive: "cookie_policy_not_located", detail: null });
  });

  it("la misma cookie no exenta con la política localizada y leída da el flujo normal de cookies", () => {
    const observation = observationWith({ state: "read", declarationOf: () => "undeclared" }, [
      cleanObservedLoad({ browser: observedBrowser({ cookies: [cookie("_ga")] }) }),
      cleanObservedLoad({ browser: observedBrowser({ cookies: [cookie("_ga")] }) }),
    ]);
    expect(run(observation).decision).toEqual({
      status: "applicable",
      motive: "unexempt_cookies_normal_flow",
      detail: null,
    });
  });

  it("cargas discordantes en cookies no exentas: incompleta", () => {
    const observation = observationWith(NOT_READ, [
      cleanObservedLoad({ browser: observedBrowser({ cookies: [cookie("_ga")] }) }),
      cleanObservedLoad(),
    ]);
    expect(run(observation).decision).toEqual({ status: "indeterminate", motive: "loads_discordant", detail: null });
  });

  it("una segunda carga truncada en tree da incompleta y registra el límite que truncó", () => {
    const observation = observationWith(NOT_READ, [cleanObservedLoad(), cleanObservedLoad({ snapshot: completeSnapshot("tree") })]);
    const { stageInput, decision } = run(observation);

    expect(stageInput.loads[1].truncation).toBe("tree");
    expect(decision).toEqual({ status: "indeterminate", motive: "observation_truncated", detail: "tree" });
  });

  it("un fallo de navegación en la primera carga da incompleta con el código de fallo", () => {
    const observation = observationWith(NOT_READ, [
      cleanObservedLoad({ browser: failedBrowser("navigation_timeout"), snapshot: undefined }),
      cleanObservedLoad(),
    ]);
    const { stageInput, decision } = run(observation);

    expect(stageInput.loads[0].observationFailure).toBe("navigation_timeout");
    expect(decision).toEqual({ status: "indeterminate", motive: "observation_failed", detail: "navigation_timeout" });
  });

  it("sin marca de completitud de almacenamiento no hay «no aplica»", () => {
    const observation = observationWith(NOT_READ, [
      cleanObservedLoad({ storageReadComplete: undefined }),
      cleanObservedLoad(),
    ]);
    expect(run(observation).decision).toEqual({ status: "indeterminate", motive: "storage_read_incomplete", detail: null });
  });

  it("una cookie no reconocida con política deshabilitada da indeterminado y no expone su nombre", () => {
    const observation = observationWith({ state: "disabled" }, [
      cleanObservedLoad({ browser: observedBrowser({ cookies: [cookie(PROBE_COOKIE)] }) }),
      cleanObservedLoad({ browser: observedBrowser({ cookies: [cookie(PROBE_COOKIE)] }) }),
    ]);
    const { stageInput, decision } = run(observation);

    expect(stageInput.loads[0].unrecognizedKeys).toEqual([{ declaration: "undeclared" }]);
    expect(decision).toEqual({ status: "indeterminate", motive: "unrecognized_undeclared", detail: null });
    expect(JSON.stringify(decision)).not.toContain(PROBE_COOKIE);
  });

  it("una cookie no reconocida declarada de seguimiento en la política da indeterminado por seguimiento declarado", () => {
    const observation = observationWith({ state: "read", declarationOf: () => "declared_tracking" }, [
      cleanObservedLoad({ browser: observedBrowser({ cookies: [cookie(PROBE_COOKIE)] }) }),
      cleanObservedLoad({ browser: observedBrowser({ cookies: [cookie(PROBE_COOKIE)] }) }),
    ]);
    expect(run(observation).decision).toEqual({
      status: "indeterminate",
      motive: "unrecognized_declared_tracking",
      detail: null,
    });
  });

  it("una cookie no reconocida declarada técnica en la política da indeterminado sin eximir", () => {
    const observation = observationWith({ state: "read", declarationOf: () => "declared_technical" }, [
      cleanObservedLoad({ browser: observedBrowser({ cookies: [cookie(PROBE_COOKIE)] }) }),
      cleanObservedLoad({ browser: observedBrowser({ cookies: [cookie(PROBE_COOKIE)] }) }),
    ]);
    expect(run(observation).decision).toEqual({
      status: "indeterminate",
      motive: "unrecognized_declared_technical",
      detail: null,
    });
  });

  it("política localizada pero no leída, sin cookies: caso J, indeterminado", () => {
    const observation = observationWith({ state: "located_unread" });
    expect(run(observation).decision).toEqual({
      status: "indeterminate",
      motive: "cookie_policy_located_unread",
      detail: null,
    });
  });

  it("con política deshabilitada y solo cookies exentas, el «no aplica» no cambia", () => {
    const observation = observationWith({ state: "disabled" });
    expect(run(observation).decision).toEqual({ status: "not_applicable", motive: "no_unexempt_cookies_two_loads", detail: null });
  });
});
