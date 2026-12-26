import { describe, expect, it } from "vitest";
import type { PrivacyBrowserFlowObservation, PrivacyBrowserObservation } from "./privacy-browser-observer.js";
import {
  classifyBrokerStartupStderr,
  classifyDockerCommandFailure,
  createLabDockerFailureDiagnostic,
  createLabPrivacyObservationDiagnostic,
} from "./runtime-docker-diagnostics.js";

describe("classifyBrokerStartupStderr", () => {
  it.each([
    ["network ds-test not found", "runtime_broker_network_missing"],
    ["container name already in use", "runtime_broker_name_conflict"],
    ["pull access denied for broker", "runtime_broker_image_unavailable"],
    ["repository does not exist", "runtime_broker_image_unavailable"],
    ["invalid mount config", "runtime_broker_mount_invalid"],
    ["@desarrolloseguro/core missing", "runtime_broker_core_package_missing"],
    ["@desarrolloseguro/persistence missing", "runtime_broker_persistence_package_missing"],
    ["Cannot find package parse5", "runtime_broker_html_parser_missing"],
    ["transport-v1-egress-broker-child missing", "runtime_broker_entrypoint_module_missing"],
    ["Cannot find module /secret/path", "runtime_broker_module_load_failed"],
    ["permission denied", "runtime_broker_permission_denied"],
    ["no such file or directory", "runtime_broker_file_missing"],
    ["failed to create task", "runtime_broker_container_runtime_failed"],
  ])("maps known startup output to %s", (output, code) => {
    expect(classifyBrokerStartupStderr(output)).toBe(code);
  });

  it("preserves classification priority and returns undefined for unknown output", () => {
    expect(classifyBrokerStartupStderr("network not found; no such image")).toBe("runtime_broker_network_missing");
    expect(classifyBrokerStartupStderr("unclassified private token value")).toBeUndefined();
  });
});

describe("classifyDockerCommandFailure", () => {
  it.each([
    ["permission denied; cannot connect to the docker daemon", "docker_permission_denied"],
    ["cannot connect to the docker daemon", "docker_daemon_unavailable"],
    ["removal is already in progress", "docker_removal_in_progress"],
    // Texto real del daemon (Docker 29, medido en laboratorio): el nombre del contenedor va en medio.
    ["Error response from daemon: removal of container development-security-executor-1 is already in progress", "docker_removal_in_progress"],
    ["volume is in use", "docker_resource_in_use"],
    ["unclassified failure", "docker_runtime_command_failed"],
  ])("maps Docker output to %s", (output, code) => {
    expect(classifyDockerCommandFailure(output)).toBe(code);
  });
});

describe("createLabDockerFailureDiagnostic", () => {
  it("allowlists command names, redacts URLs, normalizes whitespace and bounds output", () => {
    expect(createLabDockerFailureDiagnostic(
      "run",
      "failed for https://fixture.example/path?token=secret\nnetwork unavailable",
    )).toEqual({
      type: "lab_docker_command_failure",
      command: "run",
      detail: "failed for [url] network unavailable",
    });
    expect(createLabDockerFailureDiagnostic("private-command", "x".repeat(600))).toEqual({
      type: "lab_docker_command_failure",
      command: "other",
      detail: "x".repeat(500),
    });
    expect(createLabDockerFailureDiagnostic(undefined, "https://example.test/a").detail).toBe("[url]");
  });
});

describe("createLabPrivacyObservationDiagnostic", () => {
  it("keeps only aggregate phase and proxy fields", () => {
    const diagnostic = createLabPrivacyObservationDiagnostic(makePrivacyObservation(), {
      openedConnections: 4,
      receivedBytes: 321,
      budgetExceeded: false,
      rejectedConnections: 0,
    });

    expect(diagnostic).toEqual({
      type: "lab_privacy_observation_diagnostic",
      status: "complete",
      flows: {
        informationNoticeAcknowledgement: null,
        initial: { status: "evaluated", pageLoaded: true, beforeChoiceSnapshotPresent: true, beforeChoiceCookiesComplete: true, requestCount: 2 },
        accept: { status: "evaluated", pageLoaded: true, beforeChoiceSnapshotPresent: false, beforeChoiceCookiesComplete: null, requestCount: 0 },
        reject: { status: "evaluated", pageLoaded: true, beforeChoiceSnapshotPresent: false, beforeChoiceCookiesComplete: null, requestCount: 0 },
      },
      proxy: { openedConnections: 4, receivedBytes: 321, budgetExceeded: false, rejectedConnections: 0 },
    });
    expect(JSON.stringify(diagnostic)).not.toMatch(/https?:|cookieValue|sessionToken|example\.test/iu);
    expect(createLabPrivacyObservationDiagnostic(makePrivacyObservation(), null).proxy).toBeNull();
  });
});

function makePrivacyObservation(): PrivacyBrowserObservation {
  const flow = (withEvidence: boolean): PrivacyBrowserFlowObservation => ({
    status: "evaluated",
    pageLoaded: true,
    consentPromptDetected: false,
    rejectCandidatesEvaluated: 0,
    acceptVisibleAtFirstLayer: false,
    rejectVisibleAtFirstLayer: false,
    actionsToAccept: 0,
    actionsToReject: 0,
    preferenceWriteAllowed: false,
    rejectionPersistedAfterReload: null,
    signalHostsAfterChoice: ["tracker.example.test"],
    completedHostsAfterChoice: [],
    cookiesAfterChoice: [{ name: "sessionToken", domain: "example.test", secure: true, httpOnly: true }],
    storageKeysAfterChoice: [],
    cookieReadComplete: true,
    storageReadComplete: true,
    firstEntryPolicyLinks: {
      status: "unknown",
      consentComponentDetected: null,
      consentComponentLink: null,
      consentComponentDocumentAccess: "unknown",
      footerLink: null,
      footerLinkDocumentAccess: "unknown",
    },
    phaseEvidence: {
      beforeChoice: withEvidence ? {
        capturedAtMs: 1,
        cookies: [],
        storageKeys: [],
        cookieReadComplete: true,
        storageReadComplete: true,
      } : null,
      choiceActionAtMs: null,
      afterChoice: null,
      reloadStartedAtMs: null,
      afterReload: null,
      rejectionChoiceStateAfterReload: "unknown",
      rejectionChoiceEvidence: null,
      networkRequests: withEvidence ? [makeRequestEvidence(1), makeRequestEvidence(2)] : [],
      networkRequestsComplete: true,
    },
  });

  return {
    protocolVersion: 1,
    requestId: "request-id",
    hostname: "example.test",
    status: "complete",
    context: { browser: "Chromium", locale: "es-ES", timezone: "Europe/Madrid", viewport: "desktop-1365x768" },
    initial: flow(true),
    policyLinkVisit: {
      status: "not_applicable",
      link: null,
      documentAccess: "not_checked",
      navigationStartedAtMs: null,
      beforeNavigation: null,
      afterNavigation: null,
    },
    accept: flow(false),
    reject: flow(false),
    requestCount: 2,
    blockedRequestCount: 0,
    vendorControlCoverage: "not_applicable",
    vendorControlCount: 0,
    vendorControls: [],
    requestBudgetExceeded: false,
    thirdPartyRequestHosts: [],
    receivedBytes: null,
    bannerDetected: false,
    candidatesEvaluated: 0,
  };
}

function makeRequestEvidence(startedAtMs: number): PrivacyBrowserFlowObservation["phaseEvidence"]["networkRequests"][number] {
  return {
    phaseAtStart: "before_choice",
    responsePhase: null,
    responseAtMs: null,
    phaseAtCompletion: null,
    startedAtMs,
    completedAtMs: null,
    url: "https://tracker.example.test/pixel?sessionToken=private",
    hostname: "tracker.example.test",
    method: "GET",
    resourceType: "image",
    responseStatus: null,
    blockedByAudit: false,
    failed: false,
    sentCookieNames: ["sessionToken"],
    receivedCookieNames: [],
  };
}
