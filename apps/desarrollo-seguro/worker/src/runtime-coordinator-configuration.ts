import { isAbsolute, resolve } from "node:path";

const SOCKET_PATH = "DS_RUNTIME_COORDINATOR_SOCKET";
const SOCKET_UID = "DS_RUNTIME_COORDINATOR_UID";
const SOCKET_GID = "DS_RUNTIME_COORDINATOR_GID";
const EXECUTOR_IMAGE = "DS_RUNTIME_EXECUTOR_IMAGE";
const BROKER_IMAGE = "DS_RUNTIME_BROKER_IMAGE";
const PRIVACY_BROWSER_IMAGE = "DS_RUNTIME_PRIVACY_BROWSER_IMAGE";
const PRIVACY_EGRESS_IMAGE = "DS_RUNTIME_PRIVACY_EGRESS_IMAGE";
const DOCKER_BINARY = "DS_RUNTIME_DOCKER_BINARY";
const DOCKER_SOCKET = "DS_RUNTIME_DOCKER_SOCKET";
const EGRESS_NETWORK = "DS_RUNTIME_EGRESS_NETWORK";
const PUBLIC_AUDIT_CAPTURE_BRIDGE_SOCKET = "DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_SOCKET";
const PUBLIC_AUDIT_CAPTURE_BRIDGE_UID = "DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_UID";
const PUBLIC_AUDIT_CAPTURE_BRIDGE_GID = "DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_GID";
const PUBLIC_AUDIT_CAPTURE_ONLY_SOCKET = "DS_PUBLIC_AUDIT_CAPTURE_ONLY_SOCKET";
const PUBLIC_AUDIT_CAPTURE_ONLY_UID = "DS_PUBLIC_AUDIT_CAPTURE_ONLY_UID";
const PUBLIC_AUDIT_CAPTURE_ONLY_GID = "DS_PUBLIC_AUDIT_CAPTURE_ONLY_GID";
const DEFAULT_DOCKER_BINARY = "/usr/bin/docker";
const DEFAULT_DOCKER_SOCKET = "/var/run/docker.sock";
const DEFAULT_EGRESS_NETWORK = "none";
const IMAGE_REFERENCE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/u;
const NETWORK_REFERENCE = /^(?:none|[A-Za-z0-9][A-Za-z0-9_.-]{0,127})$/u;

export type RuntimeCoordinatorConfiguration = {
  socketPath: string;
  socketUid: number;
  socketGid: number;
  executorImage: string;
  brokerImage: string;
  privacyBrowserImage: string;
  privacyEgressImage: string;
  dockerBinary: string;
  dockerSocketPath: string;
  egressNetwork: string;
  publicAuditCaptureBridge: PublicAuditCaptureBridgeConfiguration;
  publicAuditCaptureOnly: PublicAuditCaptureOnlyConfiguration;
};

export type PublicAuditCaptureBridgeConfiguration =
  | { status: "disabled"; diagnosticCode: null }
  | { status: "invalid"; diagnosticCode: "public_audit_capture_bridge_configuration_invalid" }
  | {
    status: "configured";
    diagnosticCode: null;
    socketPath: string;
    socketUid: number;
    socketGid: number;
  };

export type PublicAuditCaptureOnlyConfiguration =
  | { status: "disabled"; diagnosticCode: null }
  | { status: "invalid"; diagnosticCode: "public_audit_capture_only_configuration_invalid" }
  | {
    status: "configured";
    diagnosticCode: null;
    socketPath: string;
    socketUid: number;
    socketGid: number;
  };

export function resolveRuntimeCoordinatorConfiguration(
  environment: NodeJS.ProcessEnv,
): RuntimeCoordinatorConfiguration {
  const socketPath = environment[SOCKET_PATH];
  const socketUid = parseNonNegativeInteger(environment[SOCKET_UID]);
  const socketGid = parseNonNegativeInteger(environment[SOCKET_GID]);
  const executorImage = environment[EXECUTOR_IMAGE];
  const brokerImage = environment[BROKER_IMAGE];
  const privacyBrowserImage = environment[PRIVACY_BROWSER_IMAGE];
  const privacyEgressImage = environment[PRIVACY_EGRESS_IMAGE];
  const dockerBinary = environment[DOCKER_BINARY] ?? DEFAULT_DOCKER_BINARY;
  const dockerSocketPath = environment[DOCKER_SOCKET] ?? DEFAULT_DOCKER_SOCKET;
  const egressNetwork = environment[EGRESS_NETWORK] ?? DEFAULT_EGRESS_NETWORK;

  if (
    !socketPath ||
    !isAbsolute(socketPath) ||
    socketUid === null ||
    socketGid === null ||
    !executorImage ||
    !IMAGE_REFERENCE.test(executorImage) ||
    !brokerImage ||
    !IMAGE_REFERENCE.test(brokerImage) ||
    !privacyBrowserImage ||
    !IMAGE_REFERENCE.test(privacyBrowserImage) ||
    !privacyEgressImage ||
    !IMAGE_REFERENCE.test(privacyEgressImage) ||
    !isAbsolute(dockerBinary) ||
    !isAbsolute(dockerSocketPath) ||
    !NETWORK_REFERENCE.test(egressNetwork)
  ) {
    throw new Error("runtime_coordinator_configuration_invalid");
  }

  const publicAuditCaptureBridge = resolvePublicAuditCaptureBridgeConfiguration(environment, socketPath);
  const publicAuditCaptureOnly = resolvePublicAuditCaptureOnlyConfiguration(
    environment,
    socketPath,
    publicAuditCaptureBridge,
  );

  return {
    socketPath,
    socketUid,
    socketGid,
    executorImage,
    brokerImage,
    privacyBrowserImage,
    privacyEgressImage,
    dockerBinary,
    dockerSocketPath,
    egressNetwork,
    publicAuditCaptureBridge,
    publicAuditCaptureOnly,
  };
}

function resolvePublicAuditCaptureOnlyConfiguration(
  environment: NodeJS.ProcessEnv,
  genericSocketPath: string,
  bridgeConfiguration: PublicAuditCaptureBridgeConfiguration,
): PublicAuditCaptureOnlyConfiguration {
  const socketPath = environment[PUBLIC_AUDIT_CAPTURE_ONLY_SOCKET];
  const socketUidValue = environment[PUBLIC_AUDIT_CAPTURE_ONLY_UID];
  const socketGidValue = environment[PUBLIC_AUDIT_CAPTURE_ONLY_GID];
  const values = [socketPath, socketUidValue, socketGidValue];

  if (values.every((value) => value === undefined)) {
    return { status: "disabled", diagnosticCode: null };
  }

  const socketUid = parseNonNegativeInteger(socketUidValue);
  const socketGid = parseNonNegativeInteger(socketGidValue);
  const bridgeSocketPath = bridgeConfiguration.status === "configured"
    ? bridgeConfiguration.socketPath
    : environment[PUBLIC_AUDIT_CAPTURE_BRIDGE_SOCKET];
  if (
    !socketPath ||
    !isAbsolute(socketPath) ||
    resolve(socketPath) === resolve(genericSocketPath) ||
    (bridgeSocketPath !== undefined && isAbsolute(bridgeSocketPath) &&
      resolve(socketPath) === resolve(bridgeSocketPath)) ||
    socketUid === null ||
    socketGid === null
  ) {
    return {
      status: "invalid",
      diagnosticCode: "public_audit_capture_only_configuration_invalid",
    };
  }

  return {
    status: "configured",
    diagnosticCode: null,
    socketPath,
    socketUid,
    socketGid,
  };
}

function resolvePublicAuditCaptureBridgeConfiguration(
  environment: NodeJS.ProcessEnv,
  genericSocketPath: string,
): PublicAuditCaptureBridgeConfiguration {
  const socketPath = environment[PUBLIC_AUDIT_CAPTURE_BRIDGE_SOCKET];
  const socketUidValue = environment[PUBLIC_AUDIT_CAPTURE_BRIDGE_UID];
  const socketGidValue = environment[PUBLIC_AUDIT_CAPTURE_BRIDGE_GID];
  const values = [socketPath, socketUidValue, socketGidValue];

  if (values.every((value) => value === undefined)) {
    return { status: "disabled", diagnosticCode: null };
  }

  const socketUid = parseNonNegativeInteger(socketUidValue);
  const socketGid = parseNonNegativeInteger(socketGidValue);
  if (
    !socketPath ||
    !isAbsolute(socketPath) ||
    resolve(socketPath) === resolve(genericSocketPath) ||
    socketUid === null ||
    socketGid === null
  ) {
    return {
      status: "invalid",
      diagnosticCode: "public_audit_capture_bridge_configuration_invalid",
    };
  }

  return {
    status: "configured",
    diagnosticCode: null,
    socketPath,
    socketUid,
    socketGid,
  };
}

function parseNonNegativeInteger(value: string | undefined): number | null {
  if (!value || !/^(0|[1-9]\d*)$/u.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}
