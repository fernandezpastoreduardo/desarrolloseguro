import { describe, expect, it } from "vitest";
import { recognizeTrackerRequests, type TrackerRecognitionEvent } from "./privacy-tracker-request-recognition.js";

const adobe: TrackerRecognitionEvent = {
  phaseAtStart: "before_choice",
  url: "https://data.adobedc.net/b/ss/rsid/1/x",
  hostname: "data.adobedc.net",
  trackerQueryParams: ["mid"],
};

describe("recognizeTrackerRequests", () => {
  it("returns nothing while the capture flag is off, even with parameters present", () => {
    expect(recognizeTrackerRequests([adobe])).toEqual([]);
    expect(recognizeTrackerRequests([adobe], { enabled: false })).toEqual([]);
  });

  it("classifies Adobe Analytics with the approved rule when enabled", () => {
    const [recognition] = recognizeTrackerRequests([adobe], { enabled: true });
    expect(recognition).toMatchObject({
      phaseAtStart: "before_choice",
      hostname: "data.adobedc.net",
      microsoftAds: null,
      adobeAnalytics: {
        status: "confirmed",
        providerId: "adobe-analytics",
        identifierTypes: ["ecid"],
        consentExemption: "not_presumed",
      },
    });
    expect(JSON.stringify(recognition)).not.toContain("1/x");
  });

  it("classifies Microsoft Ads with high confidence only when Red3 is present", () => {
    const base = { phaseAtStart: "after_choice", url: "https://c.bing.com/c.gif", hostname: "c.bing.com" };
    const [high] = recognizeTrackerRequests([{ ...base, trackerQueryParams: ["vid", "Red3"] }], { enabled: true });
    const [candidate] = recognizeTrackerRequests([{ ...base, trackerQueryParams: ["vid"] }], { enabled: true });
    expect(high?.microsoftAds).toEqual({ providerId: "microsoft-ads", category: "advertising", confidence: "high" });
    expect(candidate?.microsoftAds).toEqual({ providerId: "microsoft-ads", category: "advertising", confidence: "candidate" });
  });

  it("does not recognize events without parameters, with non-allowlisted hosts or paths, or with invalid URLs", () => {
    const events: TrackerRecognitionEvent[] = [
      { ...adobe, trackerQueryParams: [] },
      { ...adobe, trackerQueryParams: null },
      { ...adobe, url: "https://example.com/collect", hostname: "example.com" },
      { ...adobe, url: "not a url" },
      { ...adobe, url: "javascript:void(0)" },
    ];
    expect(recognizeTrackerRequests(events, { enabled: true })).toEqual([]);
  });

  it("reports a domain-owned /b/ss/ path as technology not confirmed, never as confirmed", () => {
    const [recognition] = recognizeTrackerRequests([{
      phaseAtStart: "before_choice", url: "https://metrics.example.com/b/ss/rsid/1/x",
      hostname: "metrics.example.com", trackerQueryParams: ["aid"],
    }], { enabled: true });
    expect(recognition?.adobeAnalytics).toMatchObject({ status: "technology_not_confirmed" });
  });
});
