import { describe, expect, it } from "vitest";
import {
  isScanProfileVersion,
  SUPPORTED_SCAN_PROFILE_VERSIONS,
} from "./scan-profile-contract.js";

describe("scan profile contract", () => {
  it("admits every profile version used by existing executor and IPC payloads", () => {
    expect(SUPPORTED_SCAN_PROFILE_VERSIONS).toEqual([
      "transport-v1",
      "domain-v1",
      "domain-v2",
      "domain-v3",
      "domain-v4",
      "domain-v5",
    ]);
    for (const version of SUPPORTED_SCAN_PROFILE_VERSIONS) {
      expect(isScanProfileVersion(version)).toBe(true);
    }
  });

  it.each([undefined, null, 1, {}, "domain-v6", "DOMAIN-V5"]) (
    "rejects unsupported profile value %j",
    (value) => {
      expect(isScanProfileVersion(value)).toBe(false);
    },
  );
});
