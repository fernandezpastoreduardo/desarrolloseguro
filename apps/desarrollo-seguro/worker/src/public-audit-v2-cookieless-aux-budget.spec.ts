import { describe, expect, it } from "vitest";
import {
  COOKIELESS_AUX_HARD_DEADLINE_MS,
  COOKIELESS_AUX_MAX_RECEIVED_BYTES,
  COOKIELESS_AUX_MAX_REQUESTS,
  CookielessAuxBudget,
  auxProbeBudgetMs,
} from "./public-audit-v2-cookieless-aux-budget.js";
import { PrivacyBrowserRequestGate } from "./privacy-browser-request-gate.js";

/*
 * Cupo propio de las pruebas auxiliares sin cookies (spec: «Presupuesto de las pruebas auxiliares»). Sin navegador: el
 * gate se prueba con URLs públicas sintéticas.
 */

const isThirdParty = (requested: string, observed: string): boolean => requested !== observed;

describe("CookielessAuxBudget", () => {
  it("publishes the documented caps: 300 requests and 16 MiB per auxiliary probe", () => {
    expect(COOKIELESS_AUX_MAX_REQUESTS).toBe(300);
    expect(COOKIELESS_AUX_MAX_RECEIVED_BYTES).toBe(16 * 1024 * 1024);
  });

  it("admits exactly its request cap and aborts its own signal on the next request", () => {
    const budget = new CookielessAuxBudget(2, 1_000);
    expect(budget.countRequest()).toBe(true);
    expect(budget.countRequest()).toBe(true);
    expect(budget.signal.aborted).toBe(false);

    expect(budget.countRequest()).toBe(false);
    expect(budget.exhausted).toBe(true);
    expect(budget.signal.aborted).toBe(true);
    expect(budget.requestCount).toBe(3);
  });

  it("refuses every request after exhaustion", () => {
    const budget = new CookielessAuxBudget(1, 1_000);
    budget.countRequest();
    budget.countRequest();
    expect(budget.countRequest()).toBe(false);
  });

  it("exhausts on received bytes only when the sum exceeds the cap", () => {
    const budget = new CookielessAuxBudget(10, 100);
    budget.addReceivedBytes(100);
    expect(budget.exhausted).toBe(false);
    expect(budget.receivedByteCount).toBe(100);

    budget.addReceivedBytes(1);
    expect(budget.exhausted).toBe(true);
    expect(budget.signal.aborted).toBe(true);
  });

  it("ignores bytes that arrive after exhaustion", () => {
    const budget = new CookielessAuxBudget(10, 10);
    budget.addReceivedBytes(11);
    budget.addReceivedBytes(5);
    expect(budget.receivedByteCount).toBe(11);
  });
});

describe("auxProbeBudgetMs (tope duro desde el inicio de la observación)", () => {
  it("keeps the probe's own cap while the hard deadline is far away", () => {
    expect(auxProbeBudgetMs(30_000, 0)).toBe(30_000);
    expect(auxProbeBudgetMs(15_000, 1_000)).toBe(15_000);
  });

  it("cuts the probe at the hard deadline measured from the start of the observation", () => {
    expect(auxProbeBudgetMs(30_000, COOKIELESS_AUX_HARD_DEADLINE_MS - 12_000)).toBe(12_000);
    expect(auxProbeBudgetMs(15_000, COOKIELESS_AUX_HARD_DEADLINE_MS - 12_000)).toBe(12_000);
  });

  it("returns zero, so the probe does not run, once the hard deadline has passed", () => {
    expect(auxProbeBudgetMs(30_000, COOKIELESS_AUX_HARD_DEADLINE_MS)).toBe(0);
    expect(auxProbeBudgetMs(30_000, COOKIELESS_AUX_HARD_DEADLINE_MS + 5_000)).toBe(0);
  });

  it("never returns a fraction of a millisecond", () => {
    expect(Number.isInteger(auxProbeBudgetMs(30_000, 70_000.4))).toBe(true);
  });
});

describe("PrivacyBrowserRequestGate con cupo auxiliar", () => {
  it("counts auxiliary requests only in the auxiliary budget and leaves the main counter as it was", () => {
    const gate = new PrivacyBrowserRequestGate({ requestedHostname: "example.es", isThirdPartyHost: isThirdParty, maxRequests: 2 });
    expect(gate.inspect("https://example.es/", "GET").allowed).toBe(true);
    expect(gate.getRequestCount()).toBe(1);

    const budget = new CookielessAuxBudget(5, 1_000);
    gate.enterAuxiliaryBudget(budget);
    for (let index = 0; index < 5; index += 1) {
      expect(gate.inspect(`https://example.es/aux-${index}.js`, "GET").allowed).toBe(true);
    }
    gate.exitAuxiliaryBudget();

    expect(budget.requestCount).toBe(5);
    expect(gate.getRequestCount()).toBe(1);
    expect(gate.hasExceededBudget()).toBe(false);
  });

  it("blocks an auxiliary request over its cap without marking the main budget as exceeded", () => {
    const gate = new PrivacyBrowserRequestGate({ requestedHostname: "example.es", isThirdPartyHost: isThirdParty, maxRequests: 2 });
    const budget = new CookielessAuxBudget(1, 1_000);
    gate.enterAuxiliaryBudget(budget);
    expect(gate.inspect("https://example.es/a.js", "GET").allowed).toBe(true);
    expect(gate.inspect("https://example.es/b.js", "GET")).toMatchObject({ allowed: false, reason: "request_budget_exceeded" });
    gate.exitAuxiliaryBudget();

    expect(budget.exhausted).toBe(true);
    expect(gate.hasExceededBudget()).toBe(false);
    expect(gate.getRequestCount()).toBe(0);
    // La observación principal sigue pudiendo hacer peticiones después de la prueba auxiliar.
    expect(gate.inspect("https://example.es/after.js", "GET")).toMatchObject({ allowed: true, reason: "allowed_read" });
    expect(gate.getRequestCount()).toBe(1);
  });

  it("still enforces the main budget for requests outside the auxiliary scope", () => {
    const gate = new PrivacyBrowserRequestGate({ requestedHostname: "example.es", isThirdPartyHost: isThirdParty, maxRequests: 1 });
    gate.enterAuxiliaryBudget(new CookielessAuxBudget(5, 1_000));
    gate.inspect("https://example.es/aux.js", "GET");
    gate.exitAuxiliaryBudget();

    expect(gate.inspect("https://example.es/main-1.js", "GET").allowed).toBe(true);
    expect(gate.inspect("https://example.es/main-2.js", "GET")).toMatchObject({ allowed: false, reason: "request_budget_exceeded" });
    expect(gate.hasExceededBudget()).toBe(true);
  });
});
