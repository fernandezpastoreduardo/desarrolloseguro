import type { PrivacyBrowserObservation, PrivacyBrowserFlowObservation } from "./privacy-browser-observer.js";
import { recognizeTrackerRequests, type TrackerRecognition } from "./privacy-tracker-request-recognition.js";

/**
 * Aplica el reconocimiento de rastreadores (T4) a los eventos de todos los flujos de una observación ya validada por
 * `parsePrivacyBrowserObservation`. Especificación: agentic-guidelines/desarrollo-seguro/public-audit-v2-tracker-capture-wiring.md
 *
 * Solo lee `url` saneado, `hostname`, `phaseAtStart` y los nombres `trackerQueryParams`. Con la bandera apagada devuelve [].
 */
export function recognizeObservationTrackerRequests(
  observation: PrivacyBrowserObservation,
  options: { enabled: boolean },
): TrackerRecognition[] {
  if (!options.enabled) return [];
  return recognizeTrackerRequests(flowsOf(observation).flatMap((flow) => flow.phaseEvidence.networkRequests), { enabled: true });
}

function flowsOf(observation: PrivacyBrowserObservation): PrivacyBrowserFlowObservation[] {
  return [observation.initial, observation.accept, observation.reject, observation.informationNoticeAcknowledgement]
    .filter((flow): flow is PrivacyBrowserFlowObservation => flow !== undefined);
}
