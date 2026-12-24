import { describe, expect, it } from "vitest";
import type { PublicAuditDeterministicBaselineV1 } from "./public-audit-deterministic-baseline-v1.js";
import { evaluatePublicAuditHttpsMissingFindingV2 } from "@desarrolloseguro/core";
import { buildTransportHttpHomepageFactV2 } from "./public-audit-transport-http-homepage-fact-v2.js";

const T = "2026-12-23T10:00:00.000Z";

type Row = { controlId: string; status: "observed" | "unknown" | "failed"; evidence?: Record<string, unknown> };

/** Baseline determinista con las filas indicadas (orden de la sonda: la primera DS-HTTP-01 es la GET de la portada). */
function baseline(rows: Row[], hostname = "example.org"): PublicAuditDeterministicBaselineV1 {
  return {
    hostname,
    observations: rows.map((row) => ({
      controlId: row.controlId, status: row.status, evidence: row.evidence ?? {}, causeCode: null, missingFields: [],
    })),
  } as unknown as PublicAuditDeterministicBaselineV1;
}

const http = (status: "observed" | "unknown" | "failed", evidence: Record<string, unknown> = {}): Row =>
  ({ controlId: "DS-HTTP-01", status, evidence });

const build = (b: PublicAuditDeterministicBaselineV1) =>
  buildTransportHttpHomepageFactV2({ baseline: b, evidenceRef: "ref", observedAt: T });

describe("buildTransportHttpHomepageFactV2 (dictamen 33: qué hechos son exposición)", () => {
  it("builds a fact when the homepage is served over http with a 2xx and no redirect", () => {
    const facts = build(baseline([http("observed", { statusCode: 200, redirectedToHttps: false, finalScheme: "http" })]));
    expect(facts).toEqual([expect.objectContaining({ kind: "transport_http_homepage", scheme: "http", statusCode: 200 })]);
  });

  it("builds no fact for a correct redirect HTTP→HTTPS (the final navigation is https)", () => {
    expect(build(baseline([http("observed", { statusCode: 200, redirectedToHttps: true, finalScheme: "https" })]))).toEqual([]);
  });

  it("builds no fact for a redirect HTTP→HTTPS to another domain, since the final scheme is https", () => {
    expect(build(baseline([http("observed", {
      statusCode: 200, redirectedToHttps: true, finalScheme: "https", finalHostname: "www.example.net",
    })]))).toEqual([]);
  });

  it("carries an unfollowed 3xx answer over http as a fact, but the finding rule credits nothing from it", () => {
    const facts = build(baseline([http("observed", { statusCode: 301, redirectedToHttps: false, finalScheme: "http" })]));
    expect(facts).toEqual([expect.objectContaining({ scheme: "http", statusCode: 301 })]);
    expect(evaluatePublicAuditHttpsMissingFindingV2(facts, "finding-id")).toBeNull();
  });

  it.each([
    ["an inconclusive observation", http("unknown", { statusCode: 200, finalScheme: "http" })],
    ["a failed observation", http("failed")],
    ["an observation without status code", http("observed", { finalScheme: "http" })],
    ["an observation without final scheme", http("observed", { statusCode: 200 })],
  ])("builds no fact for %s (dictamen C.bis: error auxiliar no reproducible)", (_name, row) => {
    expect(build(baseline([row]))).toEqual([]);
  });

  it("builds no fact when the baseline has no DS-HTTP-01 row", () => {
    expect(build(baseline([]))).toEqual([]);
  });

  it("ignores a failing TLS row on the same host: the TLS problem is a different cap, not this fact", () => {
    const facts = build(baseline([
      { controlId: "DS-TLS-01", status: "unknown", evidence: { certificateValid: false } },
      http("observed", { statusCode: 200, redirectedToHttps: true, finalScheme: "https" }),
    ]));
    expect(facts).toEqual([]);
  });

  it("reads only the homepage row: a non-observed GET does not borrow a 2xx from another DS-HTTP-01 row", () => {
    const facts = build(baseline([
      http("unknown", { statusCode: 200, finalScheme: "http" }),
      http("observed", { statusCode: 200, redirectedToHttps: false, finalScheme: "http" }),
    ]));
    expect(facts).toEqual([]);
  });
});
