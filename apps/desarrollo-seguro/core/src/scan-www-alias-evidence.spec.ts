import { describe, expect, it } from "vitest";
import { sanitizeScanEvidence } from "./scan-evidence-sanitizer.js";
import { getControlContract } from "./scan-profile-contract-policy.js";

describe("evidencia redirectsToWwwAlias", () => {
  const evidence = { protocol: "TLSv1.3", certificateValid: true, hostnameMatches: true, redirectsToWwwAlias: true };
  const sanitize = (profile: "transport-v1" | "domain-v5") =>
    sanitizeScanEvidence(getControlContract("DS-TLS-01")!, "DS-TLS-01", "example.org", profile, evidence);

  it("llega a la auditoría V2 por el perfil transport-v1 y no a los perfiles de dominio", () => {
    expect(sanitize("transport-v1")).toHaveProperty("redirectsToWwwAlias", true);
    expect(sanitize("domain-v5")).not.toHaveProperty("redirectsToWwwAlias");
  });
});
