import { describe, expect, it } from "vitest";
import { PRIVACY_BROWSER_BUDGET } from "@desarrolloseguro/core";
import {
  PublicAuditV2BrowserContractError,
  parsePublicAuditV2AccessibilityRunOutputText,
  parsePublicAuditV2BrowserRunInput,
  serializePublicAuditV2AccessibilityRunOutput,
} from "./public-audit-v2-browser-run-contract.js";
import { runPublicAuditV2AccessibilityStage } from "./public-audit-v2-accessibility-stage.js";
import { loadResultFixture } from "./public-audit-v2-accessibility-confirmation-fixtures.js";
import type { AccessibilityLoadRunnerV1 } from "./public-audit-v2-accessibility-profile-measurement.js";

const REQUEST_ID = "11111111-2222-4333-8444-555555555555";
const TARGET = "https://example.com/";
const OBSERVED_AT = "2026-12-24T10:00:00.000Z";
const BUDGET = {
  timeoutMs: PRIVACY_BROWSER_BUDGET.durationMs,
  maxRequests: PRIVACY_BROWSER_BUDGET.requests,
  maxReceivedBytes: PRIVACY_BROWSER_BUDGET.receivedBytes,
};

const cleanRunner: AccessibilityLoadRunnerV1 = async (profile, loadNumber, codes) =>
  codes.map((code) => loadResultFixture(profile, loadNumber, code, "evaluated_pass"));

function inputWith(extra: Record<string, unknown>): unknown {
  return { protocolVersion: 1, requestId: REQUEST_ID, targetUrl: TARGET, budget: BUDGET, ...extra };
}

function issuesOf(action: () => unknown): string[] {
  try {
    action();
  } catch (error) {
    if (error instanceof PublicAuditV2BrowserContractError) return [...error.issues];
    throw error;
  }
  return [];
}

describe("contrato V2: ejecución de accesibilidad", () => {
  it("acepta la entrada accessibility y la conserva en su forma canónica", () => {
    const input = parsePublicAuditV2BrowserRunInput(inputWith({ accessibility: true }));
    expect(input.accessibility).toBe(true);
  });

  it("sin la clave accessibility la entrada no cambia (ausente equivale a false)", () => {
    const input = parsePublicAuditV2BrowserRunInput(inputWith({}));
    expect(input).not.toHaveProperty("accessibility");
  });

  it("rechaza accessibility no booleano con su código cerrado", () => {
    expect(issuesOf(() => parsePublicAuditV2BrowserRunInput(inputWith({ accessibility: "yes" })))).toContain("input_accessibility_invalid");
  });

  it("rechaza accessibility combinada con cualquier otra petición", () => {
    for (const extra of [{ performance: true }, { afterReject: true }, { cookieless: true }, { consentStage: true }, { legitimateInterestOptions: true }]) {
      expect(issuesOf(() => parsePublicAuditV2BrowserRunInput(inputWith({ accessibility: true, ...extra })))).toContain("input_accessibility_invalid");
    }
  });

  it("serializa y valida la salida de accesibilidad frente a su requestId", async () => {
    const rows = await runPublicAuditV2AccessibilityStage({ targetUrl: TARGET, observedAt: () => OBSERVED_AT, runLoad: cleanRunner });
    const line = serializePublicAuditV2AccessibilityRunOutput(
      { protocolVersion: 1, requestId: REQUEST_ID, accessibilityMeasurements: [...rows.accessibilityMeasurements] },
      { requestId: REQUEST_ID },
    );
    const parsed = parsePublicAuditV2AccessibilityRunOutputText(line, { requestId: REQUEST_ID });
    expect(parsed.accessibilityMeasurements.map((row) => row.profile)).toEqual(["mobile", "desktop"]);
  });

  it("rechaza una salida de accesibilidad con otro requestId", async () => {
    const rows = await runPublicAuditV2AccessibilityStage({ targetUrl: TARGET, observedAt: () => OBSERVED_AT, runLoad: cleanRunner });
    const line = serializePublicAuditV2AccessibilityRunOutput(
      { protocolVersion: 1, requestId: REQUEST_ID, accessibilityMeasurements: [...rows.accessibilityMeasurements] },
      { requestId: REQUEST_ID },
    );
    expect(issuesOf(() => parsePublicAuditV2AccessibilityRunOutputText(line, { requestId: "99999999-2222-4333-8444-555555555555" })))
      .toContain("output_request_id_mismatch");
  });

  it("rechaza una salida de accesibilidad con una observación (forma distinta)", () => {
    const text = JSON.stringify({ protocolVersion: 1, requestId: REQUEST_ID, observation: { status: "observed" } });
    expect(issuesOf(() => parsePublicAuditV2AccessibilityRunOutputText(text, { requestId: REQUEST_ID }))).toContain("output_shape_invalid");
  });
});
