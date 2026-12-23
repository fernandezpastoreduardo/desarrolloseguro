import { describe, expect, it, vi } from "vitest";
import { createPublicAuditV2BrowserCoordinatorClient } from "./public-audit-v2-browser-coordinator-client.js";
import type { PublicAuditV2BrowserCoordinatorExchange } from "./public-audit-v2-browser-coordinator-exchange.js";
import { PublicAuditV2BrowserContractError } from "./public-audit-v2-browser-run-contract.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import type { PublicAuditV2ConsentStageCapture } from "./public-audit-v2-consent-stage-transport.js";

const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174020";
const CAPTURE: PublicAuditV2ConsentStageCapture = {
  snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [] }] },
  controlNodes: [{ role: "button", text: "Aceptar", domId: null }],
};

const observation = (changes: Partial<PublicAuditV2BrowserObservation> = {}): PublicAuditV2BrowserObservation => ({
  status: "observed", failureCode: null, requestedHostname: "example.org", pageLoad: "complete", pendingRequestCount: 0,
  observedAt: "2026-12-16T10:00:04.000Z", cookies: [], webStorage: [], thirdPartyRequests: [], discardedEntries: 0, unreadEntries: 0, ...changes,
});

/** Transporte simulado que responde con la observación indicada y registra la línea enviada. */
function answering(body: PublicAuditV2BrowserObservation) {
  return vi.fn<PublicAuditV2BrowserCoordinatorExchange>(async (line) => JSON.stringify({
    protocolVersion: 1, requestId: (JSON.parse(line) as { requestId: string }).requestId, observation: body,
  }) + "\n");
}

describe("coordinator client consent stage request (T2b, tarea 2)", () => {
  it("with the request off, the input line has no consent field and the unchanged observation is returned", async () => {
    const exchange = answering(observation());
    const client = createPublicAuditV2BrowserCoordinatorClient({ exchange, createRequestId: () => REQUEST_ID });
    const result = await client.observe("https://example.org/", new AbortController().signal);
    expect(JSON.parse(exchange.mock.calls[0][0])).not.toHaveProperty("consentStage");
    expect(result).toEqual(observation());
  });

  it("with the request on, the input line carries consentStage true and the capture is returned", async () => {
    const exchange = answering(observation({ consentStageCapture: CAPTURE }));
    const client = createPublicAuditV2BrowserCoordinatorClient({ exchange, createRequestId: () => REQUEST_ID });
    const result = await client.observe("https://example.org/", new AbortController().signal, { consentStage: true });
    expect(JSON.parse(exchange.mock.calls[0][0]).consentStage).toBe(true);
    expect(result.consentStageCapture).toEqual(CAPTURE);
  });

  it("with the request on, an observed result without the capture is a contract failure, not a silent default", async () => {
    const client = createPublicAuditV2BrowserCoordinatorClient({
      exchange: answering(observation()), createRequestId: () => REQUEST_ID,
    });
    const error = await client.observe("https://example.org/", new AbortController().signal, { consentStage: true })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(PublicAuditV2BrowserContractError);
    expect((error as PublicAuditV2BrowserContractError).issues).toEqual(["observation_consent_stage_capture_missing"]);
  });

  it("with the request on, a closed read failure is returned as the stage's read failure, with the observation intact", async () => {
    const client = createPublicAuditV2BrowserCoordinatorClient({
      exchange: answering(observation({ consentStageCapture: { readFailure: "observation_read_failed" } })),
      createRequestId: () => REQUEST_ID,
    });
    const result = await client.observe("https://example.org/", new AbortController().signal, { consentStage: true });
    expect(result.status).toBe("observed");
    expect(result.consentStageCapture).toEqual({ readFailure: "observation_read_failed" });
  });
});
