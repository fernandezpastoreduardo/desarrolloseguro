import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1 } from "@desarrolloseguro/core";
import { observationIssues } from "./public-audit-v2-browser-observation-validator.js";
import { parsePublicAuditV2BrowserRunInput } from "./public-audit-v2-browser-run-contract.js";

const INPUT = {
  protocolVersion: 1, requestId: "123e4567-e89b-42d3-a456-426614174000", targetUrl: "https://example.org/",
  budget: { timeoutMs: 1_000, maxRequests: 10, maxReceivedBytes: 1_000 },
};

describe("bandera de Transparencia en la petición al ejecutor", () => {
  it("solo viaja si es true y no se mezcla con rendimiento", () => {
    expect(parsePublicAuditV2BrowserRunInput({ ...INPUT, transparency: true }).transparency).toBe(true);
    expect(parsePublicAuditV2BrowserRunInput({ ...INPUT, transparency: false })).not.toHaveProperty("transparency");
    expect(() => parsePublicAuditV2BrowserRunInput({ ...INPUT, transparency: true, performance: true })).toThrow();
  });
});

describe("frontera del ejecutor: de la copia de la lista no cruza ningún campo de más", () => {
  const measurement = {
    measurementVersion: "public-audit-transparency-v1",
    observedAt: "2026-12-25T10:00:00.000Z",
    signals: PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1.map((code) => ({ code, state: "not_measured" })),
    declaration: null,
  };
  const observation = (transparency: unknown) => ({
    status: "observed", failureCode: null, requestedHostname: "example.org", observedAt: "2026-12-25T10:00:00.000Z",
    pageLoad: "complete", pendingRequestCount: 0, cookies: [], webStorage: [], thirdPartyRequests: [],
    discardedEntries: 0, unreadEntries: 0, ...(transparency === undefined ? {} : { transparency }),
  });
  const rejected = (transparency: unknown, requested = true) =>
    observationIssues(observation(transparency), { afterRejectRequested: false, transparencyRequested: requested })
      .includes("observation_transparency_invalid");

  it("acepta solo el contrato cerrado y solo si se pidió", () => {
    expect(rejected(measurement)).toBe(false);
    expect(rejected({ ...measurement, vendors: {} })).toBe(true);
    expect(rejected(undefined)).toBe(true);
    expect(rejected(measurement, false)).toBe(true);
  });
});
