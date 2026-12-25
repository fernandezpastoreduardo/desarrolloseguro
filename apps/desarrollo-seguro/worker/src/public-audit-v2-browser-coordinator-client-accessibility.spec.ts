import { describe, expect, it, vi } from "vitest";
import { createPublicAuditV2BrowserCoordinatorClient } from "./public-audit-v2-browser-coordinator-client.js";
import type { PublicAuditV2BrowserCoordinatorExchange } from "./public-audit-v2-browser-coordinator-exchange.js";
import { PublicAuditV2BrowserRunFailedError } from "./public-audit-v2-browser-run-contract.js";
import { ACCESSIBILITY_STAGE_BUDGET } from "./public-audit-v2-accessibility-budget.js";
import { runPublicAuditV2AccessibilityStage } from "./public-audit-v2-accessibility-stage.js";
import { loadResultFixture } from "./public-audit-v2-accessibility-confirmation-fixtures.js";

/* Cliente del coordinador para la medición de accesibilidad (ACC1): una ejecución aparte con entrada `accessibility`. */

const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174040";
const OBSERVED_AT = "2026-12-24T10:00:00.000Z";

async function rowsFixture() {
  const result = await runPublicAuditV2AccessibilityStage({
    targetUrl: "https://example.org/",
    observedAt: () => OBSERVED_AT,
    runLoad: async (profile, loadNumber, codes) => codes.map((code) => loadResultFixture(profile, loadNumber, code, "evaluated_pass")),
  });
  return [...result.accessibilityMeasurements];
}

describe("createPublicAuditV2BrowserCoordinatorClient.measureAccessibility", () => {
  it("envía una entrada de accesibilidad con el presupuesto de la etapa y devuelve las dos filas validadas", async () => {
    const rows = await rowsFixture();
    const exchange = vi.fn<PublicAuditV2BrowserCoordinatorExchange>(async (line) => JSON.stringify({
      protocolVersion: 1, requestId: (JSON.parse(line) as { requestId: string }).requestId, accessibilityMeasurements: rows,
    }) + "\n");
    const client = createPublicAuditV2BrowserCoordinatorClient({ exchange, createRequestId: () => REQUEST_ID });

    const result = await client.measureAccessibility("https://EXAMPLE.org/ruta", new AbortController().signal);

    expect(result).toEqual(rows);
    const sent = JSON.parse(exchange.mock.calls[0]![0]) as Record<string, unknown>;
    expect(sent).toMatchObject({ accessibility: true, targetUrl: "https://example.org/ruta", budget: ACCESSIBILITY_STAGE_BUDGET });
    expect(sent).not.toHaveProperty("performance");
    expect(sent).not.toHaveProperty("afterReject");
    expect(sent).not.toHaveProperty("consentStage");
  });

  it("un fallo del coordinador lanza PublicAuditV2BrowserRunFailedError con sus códigos cerrados", async () => {
    const client = createPublicAuditV2BrowserCoordinatorClient({
      exchange: async () => JSON.stringify({ protocolVersion: 1, failure: { codes: ["proxy_budget_exceeded"] } }) + "\n",
      createRequestId: () => REQUEST_ID,
    });

    const error = await client.measureAccessibility("https://example.org/", new AbortController().signal).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(PublicAuditV2BrowserRunFailedError);
    expect((error as PublicAuditV2BrowserRunFailedError).codes).toEqual(["proxy_budget_exceeded"]);
  });
});
