import { describe, expect, it } from "vitest";
import {
  COOKIELESS_AUX_HARD_DEADLINE_MS,
  COOKIELESS_AUX_MAX_RECEIVED_BYTES,
  COOKIELESS_AUX_MAX_REQUESTS,
  COOKIELESS_AUX_TOTAL_MAX_RECEIVED_BYTES,
  COOKIELESS_AUX_TOTAL_MAX_REQUESTS,
  CookielessAuxBudget,
  CookielessAuxStages,
  auxProbeBudgetMs,
} from "./public-audit-v2-cookieless-aux-budget.js";
import { PrivacyBrowserRequestGate } from "./privacy-browser-request-gate.js";

/*
 * Cupo propio de las pruebas auxiliares sin cookies (spec: «Presupuesto de las pruebas auxiliares»). Sin navegador: el
 * gate se prueba con URLs públicas sintéticas.
 */

const isThirdParty = (requested: string, observed: string): boolean => requested !== observed;

describe("CookielessAuxBudget", () => {
  it("publishes the documented caps: 500 requests and 24 MiB per auxiliary stage", () => {
    expect(COOKIELESS_AUX_MAX_REQUESTS).toBe(500);
    expect(COOKIELESS_AUX_MAX_RECEIVED_BYTES).toBe(24 * 1024 * 1024);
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

describe("CookielessAuxStages (cupo propio por etapa)", () => {
  it("opens a fresh budget for each stage, so an exhausted stage does not consume the next one", () => {
    const stages = new CookielessAuxStages(2, 1_000);
    const reload = stages.openStage();
    reload.countRequest();
    reload.countRequest();
    expect(reload.countRequest()).toBe(false);
    expect(stages.exhausted).toBe(true);

    const clean = stages.openStage();
    expect(clean.exhausted).toBe(false);
    expect(clean.countRequest()).toBe(true);
    expect(clean.countRequest()).toBe(true);
    expect(clean.signal.aborted).toBe(false);
  });

  it("counts requests only in the active stage and blocks requests while no stage is open", () => {
    const stages = new CookielessAuxStages(5, 1_000);
    expect(stages.countRequest()).toBe(false);
    const reload = stages.openStage();
    expect(stages.countRequest()).toBe(true);
    expect(reload.requestCount).toBe(1);
  });

  it("uses the production caps when no limits are given", () => {
    const stages = new CookielessAuxStages();
    const stage = stages.openStage();
    for (let index = 0; index < COOKIELESS_AUX_MAX_REQUESTS; index += 1) expect(stage.countRequest()).toBe(true);
    expect(stage.countRequest()).toBe(false);
  });

  it("blocks the requests of a stage exhausted by bytes, and keeps the request count it had", () => {
    const stages = new CookielessAuxStages(10, 100);
    const reload = stages.openStage();
    reload.addReceivedBytes(101);

    expect(reload.exhausted).toBe(true);
    expect(reload.signal.aborted).toBe(true);
    expect(stages.countRequest()).toBe(false);
    expect(reload.requestCount).toBe(0);
    expect(stages.exhausted).toBe(true);
  });

  it("keeps a later stage open after an earlier one is exhausted by bytes", () => {
    const stages = new CookielessAuxStages(10, 100);
    stages.openStage().addReceivedBytes(101);
    const clean = stages.openStage();

    expect(stages.countRequest()).toBe(true);
    expect(clean.requestCount).toBe(1);
    expect(clean.exhausted).toBe(false);
  });
});

describe("CookielessAuxStages (tope agregado de la observación)", () => {
  it("publishes the aggregate caps: 1000 requests and 48 MiB for all auxiliary stages together", () => {
    expect(COOKIELESS_AUX_TOTAL_MAX_REQUESTS).toBe(1000);
    expect(COOKIELESS_AUX_TOTAL_MAX_RECEIVED_BYTES).toBe(48 * 1024 * 1024);
  });

  it("admits 1000 requests across three stages and exhausts the stage that crosses the aggregate cap", () => {
    const stages = new CookielessAuxStages(500, 1_000, 1000, 1_000_000);
    const first = stages.openStage();
    for (let index = 0; index < 500; index += 1) expect(stages.countRequest()).toBe(true);
    const second = stages.openStage();
    for (let index = 0; index < 500; index += 1) expect(stages.countRequest()).toBe(true);
    expect(first.exhausted).toBe(false);
    expect(second.exhausted).toBe(false);

    // 1000 peticiones son el tope exacto: la tercera etapa nace sin agotar, y su primera petición lo cruza.
    const third = stages.openStage();
    expect(third.exhausted).toBe(false);
    expect(stages.countRequest()).toBe(false);
    expect(third.exhausted).toBe(true);
    expect(stages.exhausted).toBe(true);
  });

  it("exhausts the stage in progress when the aggregate request cap is crossed, and aborts its signal", () => {
    const stages = new CookielessAuxStages(500, 1_000, 3, 1_000_000);
    const first = stages.openStage();
    expect(stages.countRequest()).toBe(true);
    const second = stages.openStage();
    expect(stages.countRequest()).toBe(true);
    expect(stages.countRequest()).toBe(true);

    expect(stages.countRequest()).toBe(false);
    expect(second.exhausted).toBe(true);
    expect(second.signal.aborted).toBe(true);
    expect(first.requestCount).toBe(1);
    expect(stages.exhausted).toBe(true);
  });

  it("does not run later stages once the aggregate request cap is reached", () => {
    const stages = new CookielessAuxStages(500, 1_000, 1, 1_000_000);
    stages.openStage();
    expect(stages.countRequest()).toBe(true);
    expect(stages.countRequest()).toBe(false);

    const later = stages.openStage();
    expect(later.exhausted).toBe(true);
    expect(later.signal.aborted).toBe(true);
    expect(stages.countRequest()).toBe(false);
  });

  it("exhausts the stage in progress when the aggregate byte cap is crossed by the sum of stages", () => {
    const stages = new CookielessAuxStages(10, 1_000, 10, 100);
    const first = stages.openStage();
    first.addReceivedBytes(60);
    expect(first.exhausted).toBe(false);

    const second = stages.openStage();
    second.addReceivedBytes(50);
    expect(second.exhausted).toBe(true);
    expect(second.signal.aborted).toBe(true);
    expect(first.exhausted).toBe(false);
    expect(stages.openStage().exhausted).toBe(true);
  });

  it("keeps the per-stage caps as they were while the aggregate cap is not reached", () => {
    const stages = new CookielessAuxStages(2, 1_000);
    const reload = stages.openStage();
    reload.countRequest();
    reload.countRequest();
    expect(reload.countRequest()).toBe(false);
    expect(stages.openStage().exhausted).toBe(false);
  });
});

describe("auxiliary budget edge cases", () => {
  it("never grants time to a probe whose own cap is zero or less", () => {
    expect(auxProbeBudgetMs(0, 0)).toBe(0);
    expect(auxProbeBudgetMs(-5_000, 0)).toBe(0);
  });
});
