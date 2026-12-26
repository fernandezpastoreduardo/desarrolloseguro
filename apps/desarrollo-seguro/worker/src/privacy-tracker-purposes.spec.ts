import { describe, expect, it } from "vitest";
import { classifyTrackerHost, PRIVACY_TRACKER_CURATED_V1 } from "./privacy-tracker-catalog.js";

/** Spec del catálogo, sección 10: finalidad solo con fuente oficial atribuible al dominio. */
const PURPOSES = [
  ["securepubads.g.doubleclick.net", "google-ads", "advertising", "https://business.safety.google/adscookies/"],
  ["pagead2.googlesyndication.com", "google-ads", "advertising", "https://business.safety.google/adscookies/"],
  ["www.googleadservices.com", "google-ads", "advertising", "https://business.safety.google/adscookies/"],
  ["org.edge.permutive.app", "permutive", "advertising", "https://docs.permutive.com/sdks/web/javascript-sdk/overview.md"],
  ["sdk.mrf.io", "marfeel", "analytics", "https://www.marfeel.com/docs/analytics/sdk-integrations/cookies-used-by-marfeel"],
  ["events.newsroom.bi", "marfeel", "analytics", "https://www.marfeel.com/docs/analytics/sdk-integrations/cookies-used-by-marfeel"],
  ["sb.scorecardresearch.com", "comscore", "analytics", "https://www.scorecardresearch.com/Principle.aspx"],
  ["es-config.sensic.net", "sensic", "analytics", "https://sensic.net/privacypolicy_en.html"],
  ["tracker.metricool.com", "metricool", "analytics", "https://help.metricool.com/en/article/use-of-cookies-in-metricool-6tkmt1/"],
  ["c.amazon-adsystem.com", "amazon-ads", "advertising", "https://github.com/amzn/ads-pao-amznjs-gtm-template"],
  ["sb.scorecardresearch.net", "comscore", "analytics", "https://www.scorecardresearch.com/Principle.aspx"],
  ["experiences.newsroom.bi", "marfeel", "analytics", "https://www.marfeel.com/docs/analytics/sdk-integrations/cookies-used-by-marfeel"],
  ["experiences.mrf.io", "marfeel", "analytics", "https://www.marfeel.com/docs/analytics/sdk-integrations/cookies-used-by-marfeel"],
  ["marfeelexperiments1.mrf.io", "marfeel", "analytics", "https://www.marfeel.com/docs/analytics/sdk-integrations/cookies-used-by-marfeel"],
  ["prd.jwpltx.com", "jw-player", "analytics", "https://docs.jwplayer.com/platform/docs/analytics-reference"],
  [
    "static.cloudflareinsights.com",
    "cloudflare-web-analytics",
    "analytics",
    "https://developers.cloudflare.com/web-analytics/data-metrics/data-origin-and-collection/",
  ],
] as const;

describe("curated purposes with an official source attributable to the domain", () => {
  it.each(PURPOSES)("%s is %s with purpose %s", (host, providerId, purpose, sourceUrl) => {
    expect(classifyTrackerHost(host)).toMatchObject({ origin: "curated", providerId, category: purpose });
    const entry = PRIVACY_TRACKER_CURATED_V1.find((item) => item.providerId === providerId);
    expect(entry).toMatchObject({ referencePurpose: purpose, sourceUrl, sourceVerifiedAt: "2026-12-25" });
  });

  it.each([
    "www.google.com",
    "www.google.es",
  ])("%s has no attributable source and is not curated", (host) => {
    expect(classifyTrackerHost(host).origin).not.toBe("curated");
  });
});
