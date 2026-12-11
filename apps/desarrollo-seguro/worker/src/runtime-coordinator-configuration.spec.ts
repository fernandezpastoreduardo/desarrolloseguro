import { describe, expect, it } from "vitest";
import { resolveRuntimeCoordinatorConfiguration } from "./runtime-coordinator-configuration.js";

const BASE_ENVIRONMENT: NodeJS.ProcessEnv = {
  DS_RUNTIME_COORDINATOR_SOCKET: "/run/desarrollo-seguro/coordinator.sock",
  DS_RUNTIME_COORDINATOR_UID: "1101",
  DS_RUNTIME_COORDINATOR_GID: "1101",
  DS_RUNTIME_EXECUTOR_IMAGE: "development-security-executor:local",
  DS_RUNTIME_BROKER_IMAGE: "development-security-egress-broker:local",
  DS_RUNTIME_PRIVACY_BROWSER_IMAGE: "development-security-privacy-browser:local",
  DS_RUNTIME_PRIVACY_EGRESS_IMAGE: "development-security-privacy-egress:local",
};

describe("resolveRuntimeCoordinatorConfiguration", () => {
  it("requires explicit socket identity and runtime images", () => {
    expect(resolveRuntimeCoordinatorConfiguration(BASE_ENVIRONMENT)).toEqual({
      socketPath: "/run/desarrollo-seguro/coordinator.sock",
      socketUid: 1101,
      socketGid: 1101,
      executorImage: "development-security-executor:local",
      brokerImage: "development-security-egress-broker:local",
      privacyBrowserImage: "development-security-privacy-browser:local",
      privacyEgressImage: "development-security-privacy-egress:local",
      dockerBinary: "/usr/bin/docker",
      dockerSocketPath: "/var/run/docker.sock",
      egressNetwork: "none",
      publicAuditCaptureBridge: { status: "disabled", diagnosticCode: null },
      publicAuditCaptureOnly: { status: "disabled", diagnosticCode: null },
    });
  });

  it("enables the bridge only when its path and socket identity are fully configured", () => {
    expect(resolveRuntimeCoordinatorConfiguration({
      ...BASE_ENVIRONMENT,
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_SOCKET: "/run/desarrollo-seguro/capture-bridge.sock",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_UID: "0",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_GID: "1000",
    }).publicAuditCaptureBridge).toEqual({
      status: "configured",
      diagnosticCode: null,
      socketPath: "/run/desarrollo-seguro/capture-bridge.sock",
      socketUid: 0,
      socketGid: 1000,
    });
  });

  it("enables capture-only when its socket and identity are fully configured", () => {
    expect(resolveRuntimeCoordinatorConfiguration({
      ...BASE_ENVIRONMENT,
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_SOCKET: "/run/desarrollo-seguro/capture-bridge.sock",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_UID: "0",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_GID: "1000",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_SOCKET: "/run/desarrollo-seguro/capture-only.sock",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_UID: "1000",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_GID: "1000",
    }).publicAuditCaptureOnly).toEqual({
      status: "configured",
      diagnosticCode: null,
      socketPath: "/run/desarrollo-seguro/capture-only.sock",
      socketUid: 1000,
      socketGid: 1000,
    });
  });

  it.each([
    ["partial path configuration", { DS_PUBLIC_AUDIT_CAPTURE_ONLY_SOCKET: "/run/capture-only.sock" }],
    ["relative path", {
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_SOCKET: "capture-only.sock",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_UID: "1000",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_GID: "1000",
    }],
    ["generic socket collision", {
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_SOCKET: "/run/desarrollo-seguro/coordinator.sock",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_UID: "1000",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_GID: "1000",
    }],
    ["normalized generic socket collision", {
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_SOCKET: "/run/desarrollo-seguro/../desarrollo-seguro/coordinator.sock",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_UID: "1000",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_GID: "1000",
    }],
    ["bridge socket collision", {
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_SOCKET: "/run/desarrollo-seguro/capture.sock",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_UID: "0",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_GID: "1000",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_SOCKET: "/run/desarrollo-seguro/capture.sock",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_UID: "1000",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_GID: "1000",
    }],
    ["negative UID", {
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_SOCKET: "/run/capture-only.sock",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_UID: "-1",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_GID: "1000",
    }],
    ["negative GID", {
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_SOCKET: "/run/capture-only.sock",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_UID: "1000",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_GID: "-1",
    }],
    ["unsafe UID", {
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_SOCKET: "/run/capture-only.sock",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_UID: "9007199254740992",
      DS_PUBLIC_AUDIT_CAPTURE_ONLY_GID: "1000",
    }],
  ])("rejects capture-only configuration with %s", (_label, overrides) => {
    expect(resolveRuntimeCoordinatorConfiguration({ ...BASE_ENVIRONMENT, ...overrides }).publicAuditCaptureOnly).toEqual({
      status: "invalid",
      diagnosticCode: "public_audit_capture_only_configuration_invalid",
    });
  });

  it.each([
    ["partial path configuration", { DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_SOCKET: "/run/capture.sock" }],
    ["relative path", {
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_SOCKET: "capture.sock",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_UID: "0",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_GID: "1000",
    }],
    ["same normalized path as the generic socket", {
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_SOCKET: "/run/desarrollo-seguro/../desarrollo-seguro/coordinator.sock",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_UID: "0",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_GID: "1000",
    }],
    ["negative UID", {
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_SOCKET: "/run/capture.sock",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_UID: "-1",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_GID: "1000",
    }],
    ["negative GID", {
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_SOCKET: "/run/capture.sock",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_UID: "0",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_GID: "-1",
    }],
    ["unsafe UID", {
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_SOCKET: "/run/capture.sock",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_UID: "9007199254740992",
      DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_GID: "1000",
    }],
  ])("disables only the bridge for %s while retaining valid generic configuration", (_label, overrides) => {
    const configuration = resolveRuntimeCoordinatorConfiguration({ ...BASE_ENVIRONMENT, ...overrides });

    expect(configuration.socketPath).toBe(BASE_ENVIRONMENT.DS_RUNTIME_COORDINATOR_SOCKET);
    expect(configuration.publicAuditCaptureBridge).toEqual({
      status: "invalid",
      diagnosticCode: "public_audit_capture_bridge_configuration_invalid",
    });
  });

  it.each([
    ["relative socket path", { DS_RUNTIME_COORDINATOR_SOCKET: "coordinator.sock" }],
    ["invalid socket owner", { DS_RUNTIME_COORDINATOR_UID: "11x" }],
    ["invalid socket group", { DS_RUNTIME_COORDINATOR_GID: "-1" }],
    ["missing executor image", { DS_RUNTIME_EXECUTOR_IMAGE: undefined }],
    ["unsafe executor image", { DS_RUNTIME_EXECUTOR_IMAGE: "--privileged" }],
    ["missing broker image", { DS_RUNTIME_BROKER_IMAGE: undefined }],
    ["missing privacy browser image", { DS_RUNTIME_PRIVACY_BROWSER_IMAGE: undefined }],
    ["missing privacy egress image", { DS_RUNTIME_PRIVACY_EGRESS_IMAGE: undefined }],
    ["relative Docker binary", { DS_RUNTIME_DOCKER_BINARY: "docker" }],
    ["relative Docker socket", { DS_RUNTIME_DOCKER_SOCKET: "docker.sock" }],
    ["unsafe egress network", { DS_RUNTIME_EGRESS_NETWORK: "none;unexpected" }],
  ])("rejects %s", (_label, overrides) => {
    expect(() =>
      resolveRuntimeCoordinatorConfiguration({ ...BASE_ENVIRONMENT, ...overrides }),
    ).toThrow("runtime_coordinator_configuration_invalid");
  });
});
