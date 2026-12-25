import { describe, expect, it } from "vitest";
import { parseOptionalPublishedConsentNoticeV2 } from "./public-audit-published-consent-notice-v2.js";

const yes = {
  version: 1, visible: "yes", appearedAfterMs: 1200, observedMs: 6000, visibleWithoutScrolling: true,
  options: ["accept", "reject", "configure"], trackingOrder: "tracking_after_notice", loadsAgree: true,
};
const no = {
  version: 1, visible: "no", appearedAfterMs: null, observedMs: 6000, visibleWithoutScrolling: null,
  options: [], trackingOrder: "tracking_without_notice", loadsAgree: true,
};

describe("published consent notice V2 field", () => {
  it("returns no key when absent (reports without the measurement stay identical)", () => {
    expect(parseOptionalPublishedConsentNoticeV2({})).toEqual({});
  });

  it("accepts a visible notice, an absent notice and an undetermined one", () => {
    expect(parseOptionalPublishedConsentNoticeV2({ consentNotice: yes }).consentNotice).toEqual(yes);
    expect(parseOptionalPublishedConsentNoticeV2({ consentNotice: no }).consentNotice).toEqual(no);
    const undetermined = { ...no, visible: "undetermined", trackingOrder: "undetermined", loadsAgree: false };
    expect(parseOptionalPublishedConsentNoticeV2({ consentNotice: undetermined }).consentNotice).toEqual(undetermined);
  });

  it.each([
    ["extra key", { ...yes, text: "Aceptar" }],
    ["missing key", Object.fromEntries(Object.entries(yes).filter(([key]) => key !== "loadsAgree"))],
    ["unknown version", { ...yes, version: 2 }],
    ["unknown option", { ...yes, options: ["accept", "buy"] }],
    ["unordered options", { ...yes, options: ["reject", "accept"] }],
    ["duplicate options", { ...yes, options: ["accept", "accept"] }],
    ["negative ms", { ...yes, appearedAfterMs: -1 }],
    ["fractional ms", { ...yes, appearedAfterMs: 1.5 }],
    ["huge ms", { ...yes, observedMs: 10_000_000 }],
    ["yes without instant", { ...yes, appearedAfterMs: null }],
    ["no with instant", { ...no, appearedAfterMs: 10 }],
    ["no with options", { ...no, options: ["accept"] }],
    ["no with disagreeing loads", { ...no, loadsAgree: false }],
    ["free-text order", { ...yes, trackingOrder: "tracking at 3s" }],
    ["array", []],
    ["null", null],
  ])("rejects %s", (_name, consentNotice) => {
    expect(() => parseOptionalPublishedConsentNoticeV2({ consentNotice })).toThrow("invalid_public_audit_published_consent_notice_v2");
  });
});
