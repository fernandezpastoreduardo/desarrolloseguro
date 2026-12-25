import { describe, expect, it, vi } from "vitest";
import { answerPublicAuditV2BrowserRequest } from "./runtime-coordinator-public-audit-v2-browser.js";
import {
  parsePublicAuditV2AccessibilityRunOutputText,
  serializePublicAuditV2BrowserRunInput,
} from "./public-audit-v2-browser-run-contract.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import { ACCESSIBILITY_STAGE_BUDGET } from "./public-audit-v2-accessibility-budget.js";
import { runPublicAuditV2AccessibilityStage } from "./public-audit-v2-accessibility-stage.js";
import { loadResultFixture } from "./public-audit-v2-accessibility-confirmation-fixtures.js";

/* Respuesta del coordinador a una entrada de accesibilidad: una línea con las filas validadas o un fallo cerrado. */

const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174050";
const OBSERVED_AT = "2026-12-24T10:00:00.000Z";
const requestText = serializePublicAuditV2BrowserRunInput({
  protocolVersion: 1, requestId: REQUEST_ID, targetUrl: "https://example.org/", budget: ACCESSIBILITY_STAGE_BUDGET, accessibility: true,
});

async function rowsFixture() {
  const result = await runPublicAuditV2AccessibilityStage({
    targetUrl: "https://example.org/",
    observedAt: () => OBSERVED_AT,
    runLoad: async (profile, loadNumber, codes) => codes.map((code) => loadResultFixture(profile, loadNumber, code, "evaluated_pass")),
  });
  return [...result.accessibilityMeasurements];
}

describe("answerPublicAuditV2BrowserRequest con entrada de accesibilidad", () => {
  it("responde una línea con las filas de accesibilidad validadas frente a su requestId", async () => {
    const rows = await rowsFixture();
    const observe = vi.fn(async () => rows);

    const line = await answerPublicAuditV2BrowserRequest(requestText, observe, new AbortController().signal);

    expect(observe).toHaveBeenCalledTimes(1);
    expect(parsePublicAuditV2AccessibilityRunOutputText(line, { requestId: REQUEST_ID }).accessibilityMeasurements).toHaveLength(2);
  });

  it("si el ejecutor devuelve una observación en lugar de filas, responde output_shape_invalid", async () => {
    const observe = vi.fn(async () => ({ status: "observed" }) as unknown as PublicAuditV2BrowserObservation);

    const line = await answerPublicAuditV2BrowserRequest(requestText, observe, new AbortController().signal);

    expect(JSON.parse(line)).toEqual({ protocolVersion: 1, failure: { codes: ["output_shape_invalid"] } });
  });
});
