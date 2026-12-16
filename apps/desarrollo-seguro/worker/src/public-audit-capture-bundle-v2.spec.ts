import { describe, expect, it } from "vitest";
import { createPublicAuditCaptureBundleV2 } from "./public-audit-capture-bundle-v2.js";

const identity = {
  analysisId: "123e4567-e89b-42d3-a456-426614174030",
  runId: "123e4567-e89b-42d3-a456-426614174031",
  requestId: "123e4567-e89b-42d3-a456-426614174032",
  requestedHostname: "example.org",
};

describe("public audit capture bundle v2", () => {
  it("validates and returns deterministic and navigation facts for the same seven capture attributions", () => {
    const bundle = createPublicAuditCaptureBundleV2(validBundle());

    expect(bundle).toMatchObject({ contractVersion: 2, ...identity });
    expect(bundle.deterministicFacts.branches.map(({ branch }) => branch)).toEqual(["reject", "accept_withdraw"]);
    expect(bundle.navigationFacts.coverage).toHaveLength(7);
    expect(bundle.navigationFacts.events).toEqual([]);
  });

  it("rejects facts whose execution identity differs from the bundle", () => {
    const input = validBundle();
    input.navigationFacts.runId = "123e4567-e89b-42d3-a456-426614174099";

    expect(() => createPublicAuditCaptureBundleV2(input)).toThrow("public_audit_capture_bundle_v2_invalid");
  });

  it("rejects deterministic and navigation coverage that do not describe the same seven checkpoints", () => {
    const input = validBundle();
    input.navigationFacts.coverage.pop();

    expect(() => createPublicAuditCaptureBundleV2(input)).toThrow("public_audit_capture_bundle_v2_invalid");
  });

  it("rejects V1 payloads, unexpected envelope fields, and a mismatched requested hostname", () => {
    const payload = validBundle();
    expect(() => createPublicAuditCaptureBundleV2({ ...payload, contractVersion: 1 }))
      .toThrow("public_audit_capture_bundle_v2_invalid");
    expect(() => createPublicAuditCaptureBundleV2({ ...payload, rawTraffic: "must not cross boundary" }))
      .toThrow("public_audit_capture_bundle_v2_invalid");
    expect(() => createPublicAuditCaptureBundleV2({ ...payload, requestedHostname: "other.example" }))
      .toThrow("public_audit_capture_bundle_v2_invalid");
  });
});

function validBundle() {
  const phases = (branch: "reject" | "accept_withdraw") => {
    const phaseDefinitions = branch === "reject"
      ? [["before_consent", ["initial"]], ["rejected", ["after_action"]]]
      : [["before_consent", ["initial"]], ["accepted", ["after_action", "after_reload"]],
        ["after_withdrawal", ["after_action", "after_reload"]]];
    return phaseDefinitions.map(([phase, checkpoints]) => ({
      phase,
      checkpoints: (checkpoints as string[]).map((checkpoint) => ({
        checkpoint,
        status: "incomplete",
        observedAt: null,
        causeCode: "capture_timeout",
        sourceCauses: {
          network: "capture_observation_incomplete",
          dns: "dns_metadata_unavailable",
          tls: "tls_metadata_unavailable",
          headers: "headers_metadata_unavailable",
        },
      })),
      sources: { network: "incomplete", dns: "incomplete", tls: "incomplete", headers: "incomplete" },
      causes: {
        network: "capture_observation_incomplete",
        dns: "dns_metadata_unavailable",
        tls: "tls_metadata_unavailable",
        headers: "headers_metadata_unavailable",
      },
      events: [],
      dnsResolutions: [],
      tlsConnections: [],
      cookies: [],
      webStorage: [],
      thirdPartyRequests: [],
    }));
  };
  const deterministicFacts = {
    contractVersion: 2,
    ...identity,
    captureComplete: false,
    captureCauseCode: "capture_timeout",
    branches: [
      { branch: "reject", phases: phases("reject") },
      { branch: "accept_withdraw", phases: phases("accept_withdraw") },
    ],
  };
  const navigationCoverage = [
    ["reject", "before_consent", "initial"],
    ["reject", "rejected", "after_action"],
    ["accept_withdraw", "before_consent", "initial"],
    ["accept_withdraw", "accepted", "after_action"],
    ["accept_withdraw", "accepted", "after_reload"],
    ["accept_withdraw", "after_withdrawal", "after_action"],
    ["accept_withdraw", "after_withdrawal", "after_reload"],
  ].map(([branch, phase, checkpoint]) => ({
    branch,
    phase,
    checkpoint,
    status: "incomplete",
    causeCode: "capture_observation_incomplete",
  }));
  const navigationFacts = {
    contractVersion: 2,
    ...identity,
    coverage: navigationCoverage,
    events: [],
  };
  return { contractVersion: 2, ...identity, deterministicFacts, navigationFacts };
}
