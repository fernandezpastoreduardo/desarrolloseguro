import { describe, expect, it } from "vitest";
import { RUNTIME_DIAGNOSTIC_CODES } from "./runtime-diagnostics.js";
import {
  classifyPrivacyObservationFailure,
  isRequestAbortedError,
  type PrivacyObservationPhase,
} from "./privacy-observation-failure.js";

const PHASES: PrivacyObservationPhase[] = ["network_setup", "browser_run", "browser_output", "proxy_stats"];

describe("classifyPrivacyObservationFailure", () => {
  it.each(RUNTIME_DIAGNOSTIC_CODES)("keeps the catalogued code %s in every phase", (code) => {
    for (const phase of PHASES) {
      expect(classifyPrivacyObservationFailure(new Error(code), phase)).toBe(code);
    }
  });

  it("maps missing privacy images to a configuration code", () => {
    expect(classifyPrivacyObservationFailure(new Error("privacy_runtime_images_missing"), "network_setup"))
      .toBe("privacy_runtime_config_missing");
  });

  it("maps a proxy readiness timeout to the proxy code in any phase", () => {
    expect(classifyPrivacyObservationFailure(new Error("privacy_proxy_ready_timeout"), "network_setup"))
      .toBe("privacy_proxy_unavailable");
  });

  it.each([
    ["network_setup", "privacy_proxy_unavailable"],
    ["proxy_stats", "privacy_proxy_unavailable"],
    ["browser_run", "privacy_browser_run_failed"],
    ["browser_output", "executor_response_invalid"],
  ] as const)("classifies uncatalogued errors in phase %s as %s", (phase, code) => {
    expect(classifyPrivacyObservationFailure(new Error("private detail https://private.example/?token=x"), phase)).toBe(code);
  });

  it("classifies non-Error values by phase without reading their content", () => {
    expect(classifyPrivacyObservationFailure("executor_application_failed", "browser_run")).toBe("privacy_browser_run_failed");
    expect(classifyPrivacyObservationFailure(undefined, "browser_output")).toBe("executor_response_invalid");
  });

  it("does not accept near-miss names of catalogued codes", () => {
    expect(classifyPrivacyObservationFailure(new Error("docker_runtime_unavailable "), "browser_run"))
      .toBe("privacy_browser_run_failed");
    expect(classifyPrivacyObservationFailure(new Error("Docker_Runtime_Unavailable"), "network_setup"))
      .toBe("privacy_proxy_unavailable");
    expect(classifyPrivacyObservationFailure(new Error("privacy_proxy_ready_timeout_x"), "browser_run"))
      .toBe("privacy_browser_run_failed");
  });

  it("never returns the generic application code for a known phase", () => {
    for (const phase of PHASES) {
      expect(classifyPrivacyObservationFailure(new Error("unexpected"), phase)).not.toBe("executor_application_failed");
    }
  });
});

describe("isRequestAbortedError", () => {
  it("recognises only the cancellation message", () => {
    expect(isRequestAbortedError(new Error("request_aborted"))).toBe(true);
    expect(isRequestAbortedError(new Error("request_aborted_now"))).toBe(false);
    expect(isRequestAbortedError("request_aborted")).toBe(false);
  });
});
