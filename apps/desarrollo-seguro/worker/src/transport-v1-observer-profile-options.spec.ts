import { describe, expect, it } from "vitest";
import { getTransportV1ObserverProfileOptions } from "./transport-v1-observer-profile-options.js";

describe("transport observer profile options", () => {
  it("keeps the exact observer behavior of every domain profile (V1 and /app/)", () => {
    expect(getTransportV1ObserverProfileOptions("domain-v1")).toEqual({
      inspectPage: true, probeTlsVersions: false, inspectPublicPolicies: false,
      allowCustomTargetPath: false, diagnoseCertificateFailure: false, reportWwwAliasRedirect: false,
    });
    expect(getTransportV1ObserverProfileOptions("domain-v3")).toMatchObject({
      inspectPage: true, probeTlsVersions: true, inspectPublicPolicies: false, diagnoseCertificateFailure: false,
    });
    expect(getTransportV1ObserverProfileOptions("domain-v5")).toEqual({
      inspectPage: true, probeTlsVersions: true, inspectPublicPolicies: true,
      allowCustomTargetPath: true, diagnoseCertificateFailure: false, reportWwwAliasRedirect: false,
    });
  });

  it.each(["domain-v1", "domain-v2", "domain-v3", "domain-v4", "domain-v5"] as const)(
    "never diagnoses certificates for %s",
    (profile) => {
      expect(getTransportV1ObserverProfileOptions(profile).diagnoseCertificateFailure).toBe(false);
    },
  );

  it("diagnoses certificate failures and probes obsolete TLS versions only for the legacy profile that V2 consumes", () => {
    expect(getTransportV1ObserverProfileOptions("transport-v1")).toEqual({
      inspectPage: false, probeTlsVersions: true, inspectPublicPolicies: false,
      allowCustomTargetPath: false, diagnoseCertificateFailure: true, reportWwwAliasRedirect: true,
    });
  });
});
