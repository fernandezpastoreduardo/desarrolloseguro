/**
 * Recorrido de los contadores de control (spec public-audit-v2-observation-counters, criterio 6): la salida del ejecutor
 * se serializa, el coordinador la valida con el contrato y la evaluación de privacidad y los hallazgos la reciben. Los
 * contadores llegan íntegros y no alteran la evaluación.
 */
import { describe, expect, it } from "vitest";
import { parsePrivacyBrowserObservation } from "./privacy-browser-contract.js";
import { assessPrivacyObservation } from "./privacy-assessment-builder.js";
import { buildLegalCookieFindings } from "./privacy-legal-cookie-findings.js";
import { projectionObservation } from "./privacy-browser-projection-fixtures.js";

const EXPECTED = { requestId: "947dd0c9-564c-4a30-8ce3-efb4ecae9136", hostname: "talentoypersonas.com" };

describe("contadores de control: observación → coordinador → evaluación → hallazgos", () => {
  it("el coordinador recibe los contadores íntegros y la evaluación coincide con la salida del ejecutor", () => {
    const observation = projectionObservation();
    const executorOutput = JSON.stringify(observation);

    const parsed = parsePrivacyBrowserObservation(JSON.parse(executorOutput.trim()) as unknown, EXPECTED);

    expect(parsed.bannerDetected).toBe(true);
    expect(parsed.candidatesEvaluated).toBe(1);
    expect(parsed.initial.rejectCandidatesEvaluated).toBe(1);
    expect(assessPrivacyObservation(parsed)).toEqual(assessPrivacyObservation(observation));
    expect(buildLegalCookieFindings(parsed)).toEqual(buildLegalCookieFindings(observation));
  });

  it("los contadores de nivel superior no alteran la evaluación de privacidad", () => {
    const observation = projectionObservation();
    const alteredTopLevel = { ...observation, bannerDetected: false, candidatesEvaluated: 0 };

    expect(assessPrivacyObservation(alteredTopLevel)).toEqual(assessPrivacyObservation(observation));
    expect(buildLegalCookieFindings(alteredTopLevel)).toEqual(buildLegalCookieFindings(observation));
  });

  it("el recuento por flujo no altera la evaluación de privacidad", () => {
    const observation = projectionObservation();
    const alteredFlow = { ...observation, initial: { ...observation.initial, rejectCandidatesEvaluated: 0 } };

    expect(assessPrivacyObservation(alteredFlow)).toEqual(assessPrivacyObservation(observation));
  });

  it("el coordinador rechaza la salida del ejecutor si los contadores se contradicen", () => {
    const contradictory = { ...projectionObservation(), candidatesEvaluated: 3 };

    expect(() => parsePrivacyBrowserObservation(JSON.parse(JSON.stringify(contradictory)) as unknown, EXPECTED))
      .toThrow("executor_response_invalid");
  });
});
