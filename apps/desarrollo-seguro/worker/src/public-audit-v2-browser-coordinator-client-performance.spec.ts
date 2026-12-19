import { describe, expect, it, vi } from "vitest";
import { notMeasuredPerformanceRows } from "./public-audit-v2-performance-run.js";
import { createPublicAuditV2BrowserCoordinatorClient } from "./public-audit-v2-browser-coordinator-client.js";
import type { PublicAuditV2BrowserCoordinatorExchange } from "./public-audit-v2-browser-coordinator-exchange.js";
import { PublicAuditV2BrowserRunFailedError } from "./public-audit-v2-browser-run-contract.js";
import { PERFORMANCE_BUDGET_DEFAULT_STAGE_MAX_RECEIVED_BYTES, PERFORMANCE_BUDGET_DEFAULT_STAGE_MAX_REQUESTS } from "./public-audit-v2-performance-budget-limits.js";

/* Cliente del coordinador para la etapa de rendimiento (tarea 7b): una ejecución aparte con entrada `performance`. */

const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174010";
const REFS = { mobile: "3f0c9a52-1d7e-4b8a-9c3e-2a6f5d4b1e10", desktop: "8d1e2f3a-4b5c-4d6e-8f70-123456789abc" };
const ROWS = notMeasuredPerformanceRows(REFS, "2026-12-19T10:00:00.000Z");

describe("createPublicAuditV2BrowserCoordinatorClient.measurePerformance", () => {
  it("envía una entrada de rendimiento con el presupuesto de la etapa y devuelve las dos filas validadas", async () => {
    const exchange = vi.fn<PublicAuditV2BrowserCoordinatorExchange>(async (line) => JSON.stringify({
      protocolVersion: 1, requestId: (JSON.parse(line) as { requestId: string }).requestId, performanceMeasurements: ROWS,
    }) + "\n");
    const client = createPublicAuditV2BrowserCoordinatorClient({ exchange, createRequestId: () => REQUEST_ID });

    const rows = await client.measurePerformance("https://EXAMPLE.org/ruta", new AbortController().signal);

    expect(rows).toEqual(ROWS);
    const sent = JSON.parse(exchange.mock.calls[0]![0]) as Record<string, unknown>;
    expect(sent).toMatchObject({
      performance: true,
      targetUrl: "https://example.org/ruta",
      budget: {
        maxRequests: PERFORMANCE_BUDGET_DEFAULT_STAGE_MAX_REQUESTS,
        maxReceivedBytes: PERFORMANCE_BUDGET_DEFAULT_STAGE_MAX_RECEIVED_BYTES,
      },
    });
    expect(sent).not.toHaveProperty("afterReject");
    expect(sent).not.toHaveProperty("cookieless");
    expect(sent).not.toHaveProperty("legitimateInterestOptions");
  });

  it("un fallo del coordinador lanza PublicAuditV2BrowserRunFailedError con sus códigos cerrados", async () => {
    const client = createPublicAuditV2BrowserCoordinatorClient({
      exchange: async () => JSON.stringify({ protocolVersion: 1, failure: { codes: ["proxy_budget_exceeded"] } }) + "\n",
      createRequestId: () => REQUEST_ID,
    });

    const error = await client.measurePerformance("https://example.org/", new AbortController().signal).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(PublicAuditV2BrowserRunFailedError);
    expect((error as PublicAuditV2BrowserRunFailedError).codes).toEqual(["proxy_budget_exceeded"]);
  });

  it("una salida con requestId distinto no se acepta como filas", async () => {
    const client = createPublicAuditV2BrowserCoordinatorClient({
      exchange: async () => JSON.stringify({ protocolVersion: 1, requestId: "123e4567-e89b-42d3-a456-426614174099", performanceMeasurements: ROWS }) + "\n",
      createRequestId: () => REQUEST_ID,
    });

    await expect(client.measurePerformance("https://example.org/", new AbortController().signal))
      .rejects.toMatchObject({ issues: ["output_request_id_mismatch"] });
  });
});
