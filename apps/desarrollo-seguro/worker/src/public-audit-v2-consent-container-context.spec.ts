import { describe, expect, it } from "vitest";
import { CONSENT_CONTEXT_TEXT_CHARS, hasConsentContainerContext, listConsentContainerDomIds, type ConsentAncestorDescriptor } from "./public-audit-v2-consent-container-context.js";

const NO_CONTAINERS: ReadonlySet<string> = new Set();

function ancestor(overrides: Partial<ConsentAncestorDescriptor>): ConsentAncestorDescriptor {
  return { tag: "div", id: "", role: null, classes: "", text: "", ...overrides };
}

describe("consent container context (Q13), pure predicate", () => {
  it("accepts a catalog container by DOM id, whatever its text, without case sensitivity", () => {
    const containers = listConsentContainerDomIds();
    expect(containers.has("onetrust-banner-sdk")).toBe(true);
    expect(hasConsentContainerContext([ancestor({ id: "OneTrust-Banner-SDK", text: "Rechazar todo" })], containers)).toBe(true);
  });

  it("accepts a dialog whose text contains the cookie vocabulary", () => {
    expect(hasConsentContainerContext([ancestor({ tag: "div", role: "dialog", text: "Usamos cookies propias." })], NO_CONTAINERS)).toBe(true);
    expect(hasConsentContainerContext([ancestor({ role: "alertdialog", text: "Cookie settings" })], NO_CONTAINERS)).toBe(true);
  });

  it("accepts a generic container with a consent attribute in its id or classes and cookie text", () => {
    expect(hasConsentContainerContext([ancestor({ tag: "section", classes: "cookie-notice", text: "Cookies" })], NO_CONTAINERS)).toBe(true);
    expect(hasConsentContainerContext([ancestor({ tag: "div", id: "gdpr-box", text: "Cookies" })], NO_CONTAINERS)).toBe(true);
  });

  it("rejects a dialog without the cookie vocabulary, and a generic container without a consent attribute", () => {
    expect(hasConsentContainerContext([ancestor({ role: "dialog", text: "Suscríbete al boletín" })], NO_CONTAINERS)).toBe(false);
    expect(hasConsentContainerContext([ancestor({ tag: "div", classes: "promo", text: "Cookies" })], NO_CONTAINERS)).toBe(false);
  });

  it("does not count the cookie word beyond the first 64 characters of the text", () => {
    const late = `${"x".repeat(CONSENT_CONTEXT_TEXT_CHARS)} cookies`;
    expect(hasConsentContainerContext([ancestor({ role: "dialog", text: late.slice(0, CONSENT_CONTEXT_TEXT_CHARS) })], NO_CONTAINERS)).toBe(false);
  });

  it("does not treat region or other roles as a cookie dialog (only dialog and alertdialog are listed)", () => {
    expect(hasConsentContainerContext([ancestor({ role: "region", text: "Cookies" })], NO_CONTAINERS)).toBe(false);
  });

  it("returns false for no ancestors", () => {
    expect(hasConsentContainerContext([], listConsentContainerDomIds())).toBe(false);
  });
});
