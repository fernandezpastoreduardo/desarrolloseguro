import { describe, expect, it } from "vitest";
import { observationIssues } from "./public-audit-v2-browser-observation-validator.js";
import {
  PublicAuditV2BrowserContractError,
  parsePublicAuditV2BrowserRunInput,
  parsePublicAuditV2BrowserRunOutput,
} from "./public-audit-v2-browser-run-contract.js";
import type { PublicAuditV2LiPanelReading } from "./public-audit-v2-li-options-types.js";

const REQUEST_ID = "3f2c1a8e-9b7d-4c6e-8a1f-2d5b7e9c0a13";
const READING: PublicAuditV2LiPanelReading = { status: "measured", options: [{ semantics: "direct", state: "active" }] };

function observed(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    status: "observed",
    failureCode: null,
    requestedHostname: "example.org",
    observedAt: "2026-12-19T10:00:00.000Z",
    pageLoad: "complete",
    pendingRequestCount: 0,
    cookies: [],
    webStorage: [],
    thirdPartyRequests: [],
    discardedEntries: 0, unreadEntries: 0,
    ...extra,
  };
}

function applied(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    status: "applied",
    observedAt: "2026-12-19T10:00:05.000Z",
    cookies: [],
    webStorage: [],
    thirdPartyRequests: [],
    pageLoad: "complete",
    pendingRequestCount: 0,
    ...extra,
  };
}

describe("contrato de opciones LI: entrada", () => {
  const base = { protocolVersion: 1, requestId: REQUEST_ID, targetUrl: "https://example.org/", budget: { timeoutMs: 120000, maxRequests: 1000, maxReceivedBytes: 50000000 } };

  it("la bandera pedida se conserva en la forma canónica; ausente no aparece", () => {
    expect(parsePublicAuditV2BrowserRunInput({ ...base, legitimateInterestOptions: true }).legitimateInterestOptions).toBe(true);
    expect(Object.hasOwn(parsePublicAuditV2BrowserRunInput(base), "legitimateInterestOptions")).toBe(false);
  });

  it("rechaza un valor no booleano con su código cerrado", () => {
    expect(() => parsePublicAuditV2BrowserRunInput({ ...base, legitimateInterestOptions: "yes" })).toThrow(PublicAuditV2BrowserContractError);
    try {
      parsePublicAuditV2BrowserRunInput({ ...base, legitimateInterestOptions: "yes" });
    } catch (error) {
      expect((error as PublicAuditV2BrowserContractError).issues).toEqual(["input_legitimate_interest_invalid"]);
    }
  });
});

describe("contrato de opciones LI: observación", () => {
  it("sin pedirla, la observación observada no trae lectura y es válida", () => {
    expect(observationIssues(observed())).toEqual([]);
  });

  it("pedida y observada, la lectura F0 es obligatoria", () => {
    expect(observationIssues(observed(), { afterRejectRequested: false, legitimateInterestRequested: true })).toEqual(["observation_li_options_missing"]);
  });

  it("pedida y observada, una lectura F0 válida pasa sin incumplimientos", () => {
    expect(observationIssues(observed({ legitimateInterestOptions: READING }), { afterRejectRequested: false, legitimateInterestRequested: true })).toEqual([]);
  });

  it("una lectura F0 sin pedir es un incumplimiento", () => {
    expect(observationIssues(observed({ legitimateInterestOptions: READING }), { afterRejectRequested: false })).toEqual(["observation_li_options_unexpected"]);
  });

  it("las lecturas no evaluables necesitan un motivo cerrado", () => {
    const ok = { status: "not_evaluable", reason: "panel_read_failed" };
    const options = { afterRejectRequested: false, legitimateInterestRequested: true };
    expect(observationIssues(observed({ legitimateInterestOptions: ok }), options)).toEqual([]);
    expect(observationIssues(observed({ legitimateInterestOptions: { status: "not_evaluable", reason: "inventado" } }), options)).toEqual(["li_options_invalid"]);
  });

  it("una opción con semántica o estado fuera del catálogo es inválida", () => {
    const bad = { status: "measured", options: [{ semantics: "direct", state: "unknown" }] };
    expect(observationIssues(observed({ legitimateInterestOptions: bad }), { afterRejectRequested: false, legitimateInterestRequested: true })).toEqual(["li_options_invalid"]);
  });

  it("una lectura medida sin opciones es inválida (una lectura sin opciones es no evaluable)", () => {
    const empty = { status: "measured", options: [] };
    expect(observationIssues(observed({ legitimateInterestOptions: empty }), { afterRejectRequested: false, legitimateInterestRequested: true })).toEqual(["li_options_invalid"]);
  });

  it("con el paso posterior pedido, la lectura F1 solo es válida dentro de una lectura applied", () => {
    const options = { afterRejectRequested: true, legitimateInterestRequested: true };
    const f0 = { legitimateInterestOptions: READING };
    expect(observationIssues(observed({ ...f0, afterReject: applied({ legitimateInterestOptions: READING }) }), options)).toEqual([]);
    expect(observationIssues(observed({ ...f0, afterReject: applied() }), options)).toEqual(["after_reject_shape_invalid"]);
    expect(observationIssues(observed({ ...f0, afterReject: applied({ legitimateInterestOptions: { status: "measured", options: [] } }) }), options))
      .toEqual(["li_options_invalid"]);
  });

  it("la lectura F1 no puede aparecer sin pedir la opción LI", () => {
    expect(observationIssues(observed({ afterReject: applied({ legitimateInterestOptions: READING }) }), { afterRejectRequested: true }))
      .toEqual(["after_reject_shape_invalid"]);
  });
});

describe("contrato de opciones LI: salida", () => {
  it("valida la salida frente a la entrada pedida con la lectura F0", () => {
    const output = { protocolVersion: 1, requestId: REQUEST_ID, observation: observed({ legitimateInterestOptions: READING }) };
    expect(parsePublicAuditV2BrowserRunOutput(output, { requestId: REQUEST_ID, targetUrl: "https://example.org/", legitimateInterestOptions: true }).observation)
      .toMatchObject({ legitimateInterestOptions: READING });
  });

  it("una salida sin la lectura pedida se rechaza", () => {
    const output = { protocolVersion: 1, requestId: REQUEST_ID, observation: observed() };
    expect(() => parsePublicAuditV2BrowserRunOutput(output, { requestId: REQUEST_ID, targetUrl: "https://example.org/", legitimateInterestOptions: true }))
      .toThrow(PublicAuditV2BrowserContractError);
  });

  it("una salida anterior, sin el campo y sin pedirlo, sigue siendo válida", () => {
    const output = { protocolVersion: 1, requestId: REQUEST_ID, observation: observed() };
    expect(parsePublicAuditV2BrowserRunOutput(output, { requestId: REQUEST_ID, targetUrl: "https://example.org/" }).observation)
      .not.toHaveProperty("legitimateInterestOptions");
  });
});
