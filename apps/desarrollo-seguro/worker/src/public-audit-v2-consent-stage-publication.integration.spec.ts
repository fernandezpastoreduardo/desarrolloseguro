/**
 * Recorrido integrado del glue de la etapa de consentimiento (T2b-4): corroboración → adaptador → detector → `decideConsentStage`
 * → valor publicable. Cada prueba registra la evidencia de cada etapa intermedia y comprueba que el glue publica el mismo
 * resultado que esas etapas ejecutadas por separado.
 */
import { describe, expect, it } from "vitest";
import { analyzePublicAuditV2ConsentControls } from "./public-audit-v2-consent-control-detector.js";
import { isAmbiguousCorroborated } from "./public-audit-v2-consent-stage-corroboration.js";
import { adaptConsentStageObservation } from "./public-audit-v2-consent-stage-input-adapter.js";
import type { ConsentStageObservation } from "./public-audit-v2-consent-stage-observation-types.js";
import {
  cleanObservedLoad,
  contextlessControl,
  failedBrowser,
  observationWith,
  observedBrowser,
  POLICY_READ_UNDECLARED_ONLY,
} from "./public-audit-v2-consent-stage-observation-fixtures.js";
import { ambiguousControl, configureControlIn, publicationInputOf } from "./public-audit-v2-consent-stage-publication-fixtures.js";
import { publishConsentStage } from "./public-audit-v2-consent-stage-publication.js";
import { decideConsentStage } from "./public-audit-v2-consent-stage.js";
import type { ConsentStageCookiePolicyObservation } from "./public-audit-v2-consent-stage-observation-types.js";
import type { ConsentStageDecision } from "./public-audit-v2-consent-stage-types.js";
import { INTEGRATED_TRACKER_COOKIE_RECOGNIZER } from "./privacy-tracker-catalog.js";

const publish = (input: Parameters<typeof publishConsentStage>[0]) =>
  publishConsentStage(input, INTEGRATED_TRACKER_COOKIE_RECOGNIZER);

/** Nombre de cookie sintético que nunca debe aparecer en el resultado publicado ni en el diagnóstico. */
const PROBE_COOKIE = "zz_probe_cookie_nombre";
/** Texto de control que nunca debe aparecer en el resultado publicado. */
const PROBE_CONTROL_TEXT = "Rechazar";

/** Evidencia de cada etapa, ejecutada por separado con la misma observación. */
function stageEvidence(observation: ConsentStageObservation) {
  const corroborated = observation.loads.map((load) => isAmbiguousCorroborated(load.controlNodes, load.viewport));
  const withCorroboration: ConsentStageObservation = {
    loads: [
      { ...observation.loads[0], ambiguousCorroborated: corroborated[0] },
      { ...observation.loads[1], ambiguousCorroborated: corroborated[1] },
    ],
    cookiePolicy: observation.cookiePolicy,
  };
  const stageInput = adaptConsentStageObservation(withCorroboration, INTEGRATED_TRACKER_COOKIE_RECOGNIZER);
  const detector = observation.loads.map((load) => analyzePublicAuditV2ConsentControls(load.controlNodes, load.viewport).classes);
  const decision: ConsentStageDecision = decideConsentStage(stageInput);
  return { corroborated, stageInput, detector, decision };
}

describe("recorrido glue → adaptador → detector → decisión (T2b-4)", () => {
  it("sin cookies no exentas ni controles: no aplica, con evidencia en cada etapa", () => {
    const observation = observationWith(POLICY_READ_UNDECLARED_ONLY);
    const evidence = stageEvidence(observation);
    const result = publish(publicationInputOf(observation));

    expect(evidence.corroborated).toEqual([true, true]);
    expect(evidence.stageInput.loads.map((load) => load.pageLoad)).toEqual(["complete", "complete"]);
    expect(evidence.detector).toEqual([[], []]);
    expect(evidence.decision).toEqual({ status: "not_applicable", motive: "no_unexempt_cookies_two_loads", detail: null });
    expect(result).toMatchObject({
      consentStage: { status: "not_applicable", motive: "no_unexempt_cookies_two_loads" },
      diagnostic: null,
    });
  });

  it("ambiguo corroborado por otro control del mismo mecanismo cuenta como control localizado", () => {
    const observation = observationWith(POLICY_READ_UNDECLARED_ONLY, [
      cleanObservedLoad({ controlNodes: [ambiguousControl("cmp-a"), configureControlIn("cmp-a")] }),
      cleanObservedLoad(),
    ]);
    const evidence = stageEvidence(observation);
    const result = publish(publicationInputOf(observation));

    expect(evidence.corroborated).toEqual([true, true]);
    expect(evidence.detector[0]).toEqual(["ambiguous", "configure"]);
    expect(evidence.stageInput.loads[0].consentControls).toEqual(["ambiguous", "configure"]);
    expect(evidence.decision.motive).toBe("consent_control_located");
    expect(result.consentStage).toEqual({ status: "applicable", motive: "consent_control_located" });
  });

  it("ambiguo sin otro control en su mecanismo no cuenta: indeterminado por ambiguo", () => {
    const observation = observationWith(POLICY_READ_UNDECLARED_ONLY, [cleanObservedLoad({ controlNodes: [ambiguousControl()] }), cleanObservedLoad()]);
    const evidence = stageEvidence(observation);
    const result = publish(publicationInputOf(observation));

    expect(evidence.corroborated).toEqual([false, true]);
    expect(evidence.decision.motive).toBe("ambiguous_consent_control");
    expect(result.consentStage).toEqual({ status: "indeterminate", motive: "ambiguous_consent_control" });
    expect(result.diagnostic).toBeNull();
  });

  it("un control sin contexto no corrobora el ambiguo: la etapa no concluye por ambiguo", () => {
    const observation = observationWith(POLICY_READ_UNDECLARED_ONLY, [
      cleanObservedLoad({ controlNodes: [ambiguousControl("cmp-a"), contextlessControl(PROBE_CONTROL_TEXT)] }),
      cleanObservedLoad(),
    ]);
    const evidence = stageEvidence(observation);
    const result = publish(publicationInputOf(observation));

    expect(evidence.corroborated).toEqual([false, true]);
    expect(evidence.detector[0]).toEqual(["ambiguous"]);
    expect(evidence.stageInput.loads[0].contextlessConsentControls).toBe(1);
    expect(result.consentStage).toEqual({ status: "indeterminate", motive: "ambiguous_consent_control" });
  });

  it("una observación fallida se publica con su código en el diagnóstico de la etapa", () => {
    const observation = observationWith(POLICY_READ_UNDECLARED_ONLY, [cleanObservedLoad({ browser: failedBrowser("navigation_timeout") }), cleanObservedLoad()]);
    const evidence = stageEvidence(observation);
    const result = publish(publicationInputOf(observation));

    expect(evidence.stageInput.loads[0].observationFailure).toBe("navigation_timeout");
    expect(evidence.decision).toEqual({ status: "indeterminate", motive: "observation_failed", detail: "navigation_timeout" });
    expect(result).toMatchObject({
      consentStage: { status: "indeterminate", motive: "observation_failed" },
      diagnostic: { stage: "stage", code: "navigation_timeout" },
    });
  });

  it("una cookie no reconocida declarada técnica no aparece en el resultado publicado ni en el diagnóstico", () => {
    const policy: ConsentStageCookiePolicyObservation = { state: "read", declarationOf: () => "declared_technical" };
    const observation = observationWith(policy, [
      cleanObservedLoad({
        browser: observedBrowser({
          cookies: [{ name: PROBE_COOKIE, domain: "www.ejemplo-consentimiento.test", secure: true, httpOnly: false, sameSite: "lax", session: true, setBy: "unknown" }],
        }),
      }),
      cleanObservedLoad({
        browser: observedBrowser({
          cookies: [{ name: PROBE_COOKIE, domain: "www.ejemplo-consentimiento.test", secure: true, httpOnly: false, sameSite: "lax", session: true, setBy: "unknown" }],
        }),
      }),
    ]);
    const evidence = stageEvidence(observation);
    const result = publish(publicationInputOf(observation));

    expect(evidence.decision.motive).toBe("unrecognized_declared_technical");
    expect(result.consentStage).toEqual({ status: "indeterminate", motive: "unrecognized_declared_technical" });
    expect(JSON.stringify(result)).not.toContain(PROBE_COOKIE);
    expect(JSON.stringify(result)).not.toContain(PROBE_CONTROL_TEXT);
  });

  it("la entrada mal formada se detiene en la etapa input y no llega al adaptador", () => {
    const observation = observationWith(POLICY_READ_UNDECLARED_ONLY);
    const input = { ...publicationInputOf(observation), cookiePolicy: { state: "desconocido" } };
    const result = publish(input as unknown as Parameters<typeof publishConsentStage>[0]);
    expect(result).toMatchObject({
      consentStage: { status: "indeterminate", motive: "observation_failed" },
      diagnostic: { stage: "input", code: "consent_stage_input_invalid" },
    });
  });
});
