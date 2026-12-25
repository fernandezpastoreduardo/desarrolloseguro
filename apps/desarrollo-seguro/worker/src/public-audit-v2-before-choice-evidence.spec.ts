import { describe, expect, it } from "vitest";
import { createClarityEvidenceSealer, openClarityEvidence } from "./public-audit-clarity-evidence-seal.js";
import { recordBeforeChoiceEvidence } from "./public-audit-v2-before-choice-evidence.js";

const key = Buffer.alloc(32, 7);
const connections = { version: 1 as const, loads: [0, 1].map(() => ({
  rows: [{
    hostname: "www.google-analytics.com", party: "third" as const, method: "POST", resourceType: "ping",
    outcome: "blocked" as const, identifiers: ["user" as const], data: [], contentStatus: "decoded" as const, requests: 1,
    providerId: "google-analytics", provider: "Google Analytics", purpose: "analytics" as const,
  }],
  stored: [],
})) };
const input = { connections, clarity: undefined, clarityItems: [], observedAt: "2026-12-25T10:00:00.000Z" };

describe("sin evidencia guardada no se resta", () => {
  it("con clave marca lo publicado como guardado y deja un registro cifrado por carga", () => {
    const seal = createClarityEvidenceSealer(key);
    const result = recordBeforeChoiceEvidence({ ...input, seal });
    expect(result.beforeChoiceConnections?.evidence).toBe("stored");
    const rows = seal({ runId: "11111111-1111-4111-8111-111111111111", result: "failed" }, result.evidenceItems);
    expect(rows.map(({ control, load }) => [control, load])).toEqual([["P6", 1], ["P6", 2]]);
    expect(openClarityEvidence(key, "11111111-1111-4111-8111-111111111111", rows[0]!))
      .toMatchObject({ rows: [{ hostname: "www.google-analytics.com" }] });
  });

  it.each([
    ["sin clave", undefined],
    ["con fallo al cifrar", () => { throw new Error("x"); }],
  ] as const)("%s no lo marca y no deja registro", (_case, seal) => {
    const result = recordBeforeChoiceEvidence({ ...input, seal });
    expect(result.beforeChoiceConnections).toEqual(connections);
    expect(result.evidenceItems).toEqual([]);
  });
});
