import { afterEach, describe, expect, it, vi } from "vitest";
import { readCmpConsentScope } from "./public-audit-v2-consent-cmp-scope.js";
import { policyStatesButtonExcludesAll } from "./public-audit-v2-consent-equivalent-option.js";

afterEach(() => vi.unstubAllGlobals());

const oneTrust = (active: string) => {
  vi.stubGlobal("OnetrustActiveGroups", active);
  vi.stubGlobal("OneTrust", { GetDomainData: () => ({ Groups: [
    { OptanonGroupId: "C0001", Status: "always active" }, { OptanonGroupId: "C0002", Status: "inactive" },
  ] }) });
};

describe("lo que el CMP da por aceptado tras el clic (dictamen 48)", () => {
  it("Cookiebot y CookieYes: todo lo opcional denegado o algo aceptado", () => {
    vi.stubGlobal("Cookiebot", { consent: { necessary: true, preferences: false, statistics: false, marketing: false } });
    expect(readCmpConsentScope()).toBe("all_non_necessary");
    vi.stubGlobal("Cookiebot", { consent: { necessary: true, preferences: true, statistics: false, marketing: false } });
    expect(readCmpConsentScope()).toBe("includes_optional");
    vi.unstubAllGlobals();
    vi.stubGlobal("getCkyConsent", () => ({ categories: { necessary: true, functional: false, analytics: false } }));
    expect(readCmpConsentScope()).toBe("all_non_necessary");
  });

  it("OneTrust: solo los grupos «always active» son necesarios", () => {
    oneTrust(",C0001,");
    expect(readCmpConsentScope()).toBe("all_non_necessary");
    oneTrust(",C0001,C0002,");
    expect(readCmpConsentScope()).toBe("includes_optional");
  });

  it("sin CMP reconocido, o con una forma inesperada, no se sabe", () => {
    expect(readCmpConsentScope()).toBeNull();
    vi.stubGlobal("Cookiebot", { consent: { necessary: true } });
    expect(readCmpConsentScope()).toBeNull();
  });
});

describe("la política dice qué excluye el botón", () => {
  const policy = "Usamos cookies. Si pulsa «Aceptar funcionales», solo se instalarán las cookies estrictamente necesarias.";
  it("exige el rótulo y la exclusión en la misma frase", () => {
    expect(policyStatesButtonExcludesAll(policy, "Aceptar funcionales")).toBe(true);
    expect(policyStatesButtonExcludesAll(policy, "Aceptar necesarias")).toBe(false);
    expect(policyStatesButtonExcludesAll("Puede pulsar Solo técnicas. Solo se instalarán las cookies necesarias.",
      "Solo técnicas")).toBe(false);
  });
});
