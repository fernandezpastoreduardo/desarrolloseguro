import { describe, expect, it } from "vitest";
import type { PrivacyBrowserObservation, PrivacyBrowserFlowObservation } from "./privacy-browser-observer.js";
import { recognizeObservationTrackerRequests } from "./privacy-tracker-observation-recognition.js";

describe("recognizeObservationTrackerRequests", () => {
  const event = {
    phaseAtStart: "before_choice",
    url: "https://c.bing.com/c.gif",
    hostname: "c.bing.com",
    trackerQueryParams: ["vid", "Red3"],
  };

  it("returns nothing while the flag is off, even with captured parameter names", () => {
    expect(recognizeObservationTrackerRequests(observationWith([event]), { enabled: false })).toEqual([]);
  });

  it("recognizes captured names in every flow when the flag is on", () => {
    const observation = observationWith([event], [{ ...event, phaseAtStart: "after_choice" }]);
    const recognitions = recognizeObservationTrackerRequests(observation, { enabled: true });
    expect(recognitions.map((item) => item.phaseAtStart)).toEqual(["before_choice", "after_choice"]);
    expect(recognitions[0]?.microsoftAds).toMatchObject({ confidence: "high" });
  });

  it("ignores events without captured names", () => {
    const plain = { ...event, trackerQueryParams: undefined };
    expect(recognizeObservationTrackerRequests(observationWith([plain]), { enabled: true })).toEqual([]);
  });
});

function observationWith(events: unknown[], rejectEvents: unknown[] = []): PrivacyBrowserObservation {
  const flow = (networkRequests: unknown[]): PrivacyBrowserFlowObservation => ({
    phaseEvidence: { networkRequests, networkRequestsComplete: true },
  }) as unknown as PrivacyBrowserFlowObservation;
  return {
    protocolVersion: 1,
    requestId: "123e4567-e89b-42d3-a456-426614174000",
    hostname: "talentoypersonas.com",
    status: "partial",
    initial: flow(events),
    accept: flow([]),
    reject: flow(rejectEvents),
  } as unknown as PrivacyBrowserObservation;
}
