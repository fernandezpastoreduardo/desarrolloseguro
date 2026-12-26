import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1, type PublicAuditTransparencySignalV1 } from "@desarrolloseguro/core";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import { observationIssues } from "./public-audit-v2-browser-observation-validator.js";
import { withUnverifiedEgress } from "./public-audit-v2-unverified-egress.js";

const cookieless = {
  status: "measured" as const, completedProofs: ["stored" as const, "repeated" as const],
  providers: [{ providerId: "synthetic-analytics", proof: "stored" as const }],
};

const observation: PublicAuditV2BrowserObservation = {
  status: "observed", failureCode: null, requestedHostname: "example.org", observedAt: "2026-12-16T10:00:00.000Z",
  pageLoad: "complete", pendingRequestCount: 0, cookies: [], webStorage: [], thirdPartyRequests: [], discardedEntries: 0,
  cookielessIdentifier: cookieless,
  afterReject: {
    status: "applied", observedAt: "2026-12-16T10:00:05.000Z", pageLoad: "complete", pendingRequestCount: 0,
    cookies: [], webStorage: [], thirdPartyRequests: [], cookielessIdentifier: cookieless,
  },
};

describe("withUnverifiedEgress", () => {
  // El contrato del coordinador valida la observación ya marcada: una medición incoherente la tiraba entera.
  const valid = (result: PublicAuditV2BrowserObservation) =>
    observationIssues(result, { afterRejectRequested: true, cookielessRequested: true });
  const withCookieless = (measurement: typeof cookieless): PublicAuditV2BrowserObservation => ({
    ...observation,
    cookielessIdentifier: measurement,
    afterReject: { ...observation.afterReject!, status: "applied", cookielessIdentifier: {
      ...measurement, completedProofs: ["stored"],
    } } as PublicAuditV2BrowserObservation["afterReject"],
  });

  it("does not accept a cookieless measurement that saw nothing, before or after rejecting", () => {
    const result = withUnverifiedEgress(withCookieless({ ...cookieless, providers: [] }));

    const expected = { status: "not_measured_failed", completedProofs: [], providers: [] };
    expect(result.cookielessIdentifier).toEqual(expected);
    expect(result.afterReject).toMatchObject({ status: "applied", pageLoad: "incomplete", cookielessIdentifier: expected });
    expect(valid(result)).toEqual([]);
  });

  it("keeps the providers a cookieless measurement saw, with their proofs", () => {
    const result = withUnverifiedEgress(withCookieless(cookieless));

    expect(result.cookielessIdentifier).toEqual(cookieless);
    expect(valid(result)).toEqual([]);
  });

  it("leaves a failed observation untouched", () => {
    const failed: PublicAuditV2BrowserObservation = {
      ...observation, status: "failed", failureCode: "navigation_timeout", pageLoad: null, pendingRequestCount: null,
    };

    expect(withUnverifiedEgress(failed)).toBe(failed);
  });
});

describe("Transparencia sin la salida verificada: nada por ausencia, lo visto se mantiene", () => {
  const of = (signals: PublicAuditTransparencySignalV1[]): PublicAuditV2BrowserObservation => ({
    ...observation,
    transparency: {
      measurementVersion: "public-audit-transparency-v1", observedAt: "2026-12-16T10:00:00.000Z", declaration: null,
      signals: PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1.map((code) =>
        signals.find((signal) => signal.code === code) ?? { code, state: "not_measured" }),
    },
    transparencyUnmeasured: PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1
      .filter((code) => !signals.some((signal) => signal.code === code))
      .map((code) => `${code}:not_observed_by_version` as const),
  });
  const after = (signals: PublicAuditTransparencySignalV1[]) => {
    const plain = of(signals);
    delete plain.cookielessIdentifier;
    delete plain.afterReject;
    const result = withUnverifiedEgress(plain);
    expect(observationIssues(result, {
      afterRejectRequested: false, cookielessRequested: false, transparencyRequested: true,
    })).toEqual([]);
    return result;
  };

  it.each<[string, PublicAuditTransparencySignalV1[]]>([
    ["A: falta el enlace o la respuesta", [
      { code: "TR-A1", state: "detected", legalTextsRead: true }, { code: "TR-A2", state: "detected" },
    ]],
    ["A1 ausente y A2 que no aplica", [{ code: "TR-A1", state: "detected" }, { code: "TR-A2", state: "not_applicable" }]],
    ["B3 medida o no", [{ code: "TR-B3", state: "detected" }]],
    ["B3 «no detectada»", [{ code: "TR-B3", state: "not_detected" }]],
    ["B: falta el rechazo", [
      { code: "TR-B1", state: "detected", clicks: { accept: 1, reject: null, rejectOnFirstLayer: false } },
      { code: "TR-B3", state: "not_applicable" }, { code: "TR-B4", state: "detected" }, { code: "TR-B5", state: "not_applicable" },
    ]],
    ["«no detectada» que exige la página entera", [
      { code: "TR-B2", state: "not_detected" }, { code: "TR-C1", state: "not_detected" }, { code: "TR-C2", state: "not_detected" },
    ]],
    ["«no aplica» por falta de TCF o de socios", [
      { code: "TR-C1", state: "not_applicable" }, { code: "TR-C2", state: "not_applicable" },
    ]],
  ])("%s: sin medir con causa", (_group, signals) => {
    const result = after(signals);

    for (const { code } of signals) {
      expect(result.transparency!.signals.find((signal) => signal.code === code)).toEqual({ code, state: "not_measured" });
      expect(result.transparencyUnmeasured).toContain(`${code}:egress_unverified`);
    }
  });

  it("lo visto se mantiene", () => {
    const seen: PublicAuditTransparencySignalV1[] = [
      { code: "TR-A1", state: "not_detected" }, { code: "TR-A2", state: "not_detected" }, { code: "TR-A3", state: "not_detected" },
      { code: "TR-A4", state: "not_detected" }, { code: "TR-B1", state: "not_detected" }, { code: "TR-B2", state: "detected", count: 2 },
      { code: "TR-B4", state: "not_detected" }, { code: "TR-B5", state: "not_detected" },
      { code: "TR-B6", state: "not_applicable" }, { code: "TR-C1", state: "detected", count: 900 },
      { code: "TR-C2", state: "detected", count: 3 },
    ];
    const result = after(seen);

    expect(result.transparency!.signals.filter(({ code }) => seen.some((signal) => signal.code === code))).toEqual(seen);
    expect(result.transparencyUnmeasured).toEqual([
      "TR-B3:not_observed_by_version", "TR-D1:not_observed_by_version", "TR-D2:not_observed_by_version",
    ]);
  });
});
