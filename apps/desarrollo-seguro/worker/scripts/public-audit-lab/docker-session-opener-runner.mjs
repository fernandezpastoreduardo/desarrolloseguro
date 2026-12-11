/* global AbortController */
import { randomUUID } from "node:crypto";
import { appendFileSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import process from "node:process";
import { pathToFileURL } from "node:url";
import {
  createLabCaptureFailureDiagnostic,
  parseLabCaptureDiagnostics,
} from "./lab-capture-diagnostics.mjs";

const WORKER_ROOT = "/workspace/apps/desarrollo-seguro/worker";
const { openDockerPublicAuditCaptureSessionDriverV1 } = await import(
  pathToFileURL(`${WORKER_ROOT}/dist/docker-public-audit-capture-session-driver-opener-v1.js`).href
);
const { runPublicAuditCaptureSessionProtocolV1 } = await import(
  pathToFileURL(`${WORKER_ROOT}/dist/public-audit-capture-session-runner-v1.js`).href
);
const { createPublicAuditCaptureBridgeByteBudgetV1 } = await import(
  pathToFileURL(`${WORKER_ROOT}/dist/public-audit-capture-bridge-frame-v1.js`).href
);
const { runDockerProcess } = await import(pathToFileURL(`${WORKER_ROOT}/dist/docker-process-adapter.js`).href);
const { classifyDockerCommandFailure } = await import(
  pathToFileURL(`${WORKER_ROOT}/dist/runtime-docker-diagnostics.js`).href
);

const RUN_ID = process.env.DS_LAB_SESSION_RUN_ID;
const HOSTNAME = `scan-${RUN_ID}.example.net`;
const TARGET_URL = `https://${HOSTNAME}/capture`;
const FIXTURE_ADDRESS = process.env.DS_LAB_FIXTURE_ADDRESS;
const EGRESS_NETWORK = process.env.DS_RUNTIME_EGRESS_NETWORK;
const DOCKER_BINARY = process.env.DS_RUNTIME_DOCKER_BINARY;
const DOCKER_SOCKET = process.env.DS_RUNTIME_DOCKER_SOCKET;
const CAPTURE_IMAGE = process.env.DS_RUNTIME_PRIVACY_BROWSER_IMAGE;
const PROXY_IMAGE = process.env.DS_RUNTIME_PRIVACY_EGRESS_IMAGE;
const CAPTURE_DIAGNOSTICS_FILE = `/tmp/development-security-lab-capture-${RUN_ID}.jsonl`;
const SIGNAL = new AbortController().signal;
const ANALYSIS_ID = randomUUID();
const BYTE_BUDGET = createPublicAuditCaptureBridgeByteBudgetV1();
const proxyCaps = [];
const proxyStats = [];
const SYNTHETIC_CONSENT_LABEL_CLASSES = new Map([
  ["Preferencias de cookies", "consent_heading"],
  ["Aceptar todas", "accept_button"],
  ["Rechazar no esenciales", "reject_button"],
  ["Retirar consentimiento", "withdraw_button"],
  ["Consentimiento aceptado", "accepted_heading"],
  ["Consentimiento rechazado", "rejected_heading"],
  ["Consentimiento retirado", "withdrawn_heading"],
]);

validateConfiguration();
await writeFile(CAPTURE_DIAGNOSTICS_FILE, "", { mode: 0o600 });

const runDocker = async (
  dockerBinary,
  args,
  input,
  signal,
  maxOutputBytes,
  allowNonZeroExit,
  timeoutMs,
  dockerSocketPath,
  acceptNonZeroStderr,
) => {
  const proxyLimit = args.find((argument) => argument.startsWith("DS_PRIVACY_MAX_RECEIVED_BYTES="));
  if (args[0] === "run" && proxyLimit) proxyCaps.push(Number(proxyLimit.split("=", 2)[1]));
  const output = await runDockerProcess({
    dockerBinary,
    dockerSocketPath,
    args,
    input,
    signal,
    maxOutputBytes,
    allowNonZeroExit,
    timeoutMs: timeoutMs ?? 30_000,
    acceptNonZeroStderr,
    classifyFailure: classifyDockerCommandFailure,
    onCommandFailure: (command, stderr) => {
      const event = {
        event: "lab_capture_docker_command_failure",
        command: safeDockerCommand(command),
        errorCode: classifyDockerCommandFailure(stderr),
      };
      appendFileSync(CAPTURE_DIAGNOSTICS_FILE, `${JSON.stringify(event)}\n`, { mode: 0o600 });
    },
  });
  if (args[0] === "logs") {
    for (const line of output.split("\n")) {
      try {
        const event = JSON.parse(line);
        if (event.event === "privacy_proxy_stats") proxyStats.push(event);
      } catch {
        // Readiness and container log text are not evidence used by this runner.
      }
    }
  }
  return output;
};

function safeDockerCommand(command) {
  return ["network", "run", "exec", "logs", "inspect", "rm", "stop"].includes(command)
    ? command
    : "other";
}

const rejection = await runSession("reject");
assertSession(rejection, "rejected", ["before_consent", "rejected"]);
assertNoTrackingCookies(rejection.snapshots, "rejected");

const acceptanceWithdrawal = await runSession("accept_withdraw");
assertSession(acceptanceWithdrawal, "withdrawal_reloaded", [
  "before_consent", "accepted", "accepted", "after_withdrawal", "after_withdrawal_reload",
]);
assertNoTrackingCookies(acceptanceWithdrawal.snapshots, "before_consent");
assertAcceptedCookieObserved(acceptanceWithdrawal.snapshots);
assertWithdrawalCookieAbsent(acceptanceWithdrawal.snapshots);
assertWithdrawalUiObserved(acceptanceWithdrawal.snapshots);

if (BYTE_BUDGET.remainingBytes <= 0 || BYTE_BUDGET.bytesUsed > 16 * 1024 * 1024 ||
    proxyCaps.length !== 2 || proxyCaps.some((limit) => !Number.isSafeInteger(limit) || limit < 1 || limit > 8 * 1024 * 1024) ||
    proxyStats.length !== 2 || proxyStats.some((stats, index) => stats.budgetExceeded !== false ||
      !Number.isSafeInteger(stats.receivedBytes) || stats.receivedBytes > proxyCaps[index])) {
  throw new Error("lab_capture_budget_assertion_failed");
}

process.stdout.write(`${JSON.stringify({
  event: "lab_docker_session_opener_passed",
  hostMatched: HOSTNAME,
  sessions: [summarize(rejection), summarize(acceptanceWithdrawal)],
  proxyReceivedCaps: proxyCaps,
  proxyReceivedStats: proxyStats.map(({ receivedBytes, budgetExceeded }) => ({ receivedBytes, budgetExceeded })),
  bridgeBytesUsed: BYTE_BUDGET.bytesUsed,
  bridgeBytesRemaining: BYTE_BUDGET.remainingBytes,
  egressPolicy: "fixture_host_only",
  cleanup: "opener_completed",
})}\n`);

async function runSession(strategy) {
  const runId = randomUUID();
  const requestId = randomUUID();
  const expectedProxyCap = Math.floor(BYTE_BUDGET.remainingBytes / 2);
  const output = [];
  let latestSnapshot;
  let commandTurn = 0;
  let driver;

  try {
    driver = await openDockerPublicAuditCaptureSessionDriverV1({
      configuration: {
        dockerBinary: DOCKER_BINARY,
        dockerSocketPath: DOCKER_SOCKET,
        egressNetwork: EGRESS_NETWORK,
        captureImage: CAPTURE_IMAGE,
        proxyImage: PROXY_IMAGE,
      },
      runDocker,
      analysisId: ANALYSIS_ID,
      runId,
      requestId,
      branch: strategy === "reject" ? "reject" : "accept_withdraw",
      maxAttempts: 300,
      hostname: HOSTNAME,
      targetUrl: TARGET_URL,
      deadlineAt: Date.now() + 120_000,
      signal: SIGNAL,
      captureBudget: BYTE_BUDGET,
    });
    await assertBlockedDestinations(driver, runId);
    const result = await runPublicAuditCaptureSessionProtocolV1({
      startLine: JSON.stringify({
        protocolVersion: 1,
        kind: "start",
        request: { protocolVersion: 1, requestId, hostname: HOSTNAME, targetUrl: TARGET_URL },
      }),
      receiveLine: async () => {
        if (!latestSnapshot) throw new Error("lab_capture_snapshot_missing");
        if (commandTurn === 0) {
          commandTurn += 1;
          return JSON.stringify(makeConsentCommand(latestSnapshot, strategy === "reject" ? "reject" : "accept"));
        }
        if (strategy === "reject") throw new Error("lab_reject_protocol_unexpected_turn");
        if (commandTurn === 1) {
          commandTurn += 1;
          return JSON.stringify({
            protocolVersion: 1,
            kind: "reload_after_accept",
            requestId,
            turnId: latestSnapshot.turnId,
            snapshotId: latestSnapshot.snapshotId,
            phase: "accepted",
          });
        }
        if (commandTurn === 2) {
          commandTurn += 1;
          return JSON.stringify(makeConsentCommand(latestSnapshot, "withdraw"));
        }
        if (commandTurn === 3) {
          commandTurn += 1;
          return JSON.stringify({
            protocolVersion: 1,
            kind: "reload_after_withdrawal",
            requestId,
            turnId: latestSnapshot.turnId,
            snapshotId: latestSnapshot.snapshotId,
            phase: "after_withdrawal",
          });
        }
        return JSON.stringify({ protocolVersion: 1, kind: "close", requestId, turnId: 6 });
      },
      sendLine: async (line) => {
        const message = JSON.parse(line);
        output.push(message);
        if (message.kind === "snapshot") latestSnapshot = message;
        else if (message.snapshot) latestSnapshot = message.snapshot;
      },
      openDriver: async () => driver,
      signal: SIGNAL,
    });
    const snapshots = output.flatMap((message) => {
      if (message.kind === "snapshot") return [message];
      return message.snapshot?.kind === "snapshot" ? [message.snapshot] : [];
    });
    if (proxyCaps.at(-1) !== expectedProxyCap) throw new Error("lab_capture_proxy_quota_mismatch");
    await assertOpenerResourcesRemoved(runId);
    return { result, snapshots, byteUseAfterSession: BYTE_BUDGET.bytesUsed };
  } catch (error) {
    await emitCaptureFailureDiagnostics(error);
    if (driver) await driver.close().catch(() => undefined);
    throw error;
  }
}

async function emitCaptureFailureDiagnostics(error) {
  let contents;
  try {
    contents = await readFile(CAPTURE_DIAGNOSTICS_FILE, "utf8");
  } catch {
    contents = "";
  }
  const event = createLabCaptureFailureDiagnostic(error, parseLabCaptureDiagnostics(contents));
  process.stderr.write(`LAB-04_CAPTURE_FAILURE ${JSON.stringify(event)}\n`);
}

async function assertOpenerResourcesRemoved(runId) {
  const containerNames = [
    `development-security-public-proxy-${runId}`,
    `development-security-public-capture-${runId}`,
    `development-security-public-probe-${runId}`,
  ];
  const networkName = `development-security-public-${runId}`;
  for (const name of containerNames) {
    const remaining = await runDocker(DOCKER_BINARY,
      ["container", "ls", "--all", "--quiet", "--filter", `name=^/${name}$`],
      undefined, SIGNAL, 4_096, false, 10_000, DOCKER_SOCKET);
    if (remaining.trim() !== "") throw new Error("lab_capture_container_teardown_failed");
  }
  const remainingNetwork = await runDocker(DOCKER_BINARY,
    ["network", "ls", "--quiet", "--filter", `name=^${networkName}$`],
    undefined, SIGNAL, 4_096, false, 10_000, DOCKER_SOCKET);
  if (remainingNetwork.trim() !== "") throw new Error("lab_capture_network_teardown_failed");
}

function makeConsentCommand(snapshot, action) {
  if (snapshot.navigation.status !== "complete" || snapshot.consentUi.status !== "complete") {
    throw new Error(`lab_capture_snapshot_unavailable:${JSON.stringify(safeSnapshotDiagnostic(snapshot))}`);
  }
  if (action === "reload_after_accept" || action === "reload_after_withdrawal") {
    return {
      protocolVersion: 1,
      kind: action,
      requestId: snapshot.requestId,
      turnId: snapshot.turnId,
      snapshotId: snapshot.snapshotId,
      phase: action === "reload_after_accept" ? "accepted" : "after_withdrawal",
    };
  }
  const expected = action === "reject" ? /Rechazar/u : action === "accept" ? /Aceptar/u : /Retirar consentimiento/u;
  const nodeIndex = snapshot.consentUi.nodes.findIndex((node) => node.role === "button" && expected.test(node.text));
  if (nodeIndex < 0) {
    throw new Error(`lab_expected_consent_control_missing:${JSON.stringify(safeSnapshotDiagnostic(snapshot))}`);
  }
  const label = snapshot.consentUi.nodes[nodeIndex].text;
  const kind = action === "reject" ? "reject" : action === "accept" ? "accept" : "withdraw";
  const intent = action === "reject" ? "reject_all" : action === "accept" ? "accept_all" : "withdraw";
  return {
    protocolVersion: 1,
    kind,
    requestId: snapshot.requestId,
    turnId: snapshot.turnId,
    snapshotId: snapshot.snapshotId,
    phase: kind === "withdraw" ? "accepted" : "before_consent",
    selection: { intent, role: "button", label, nodeIndex },
  };
}

function safeSnapshotDiagnostic(snapshot) {
  return {
    phase: snapshot.phase,
    navigationStatus: snapshot.navigation.status,
    navigationCause: snapshot.navigation.causeCode,
    consentUiStatus: snapshot.consentUi.status,
    consentUiCause: snapshot.consentUi.causeCode,
    targetHostMatched: snapshot.navigation.hostname === HOSTNAME && snapshot.navigation.finalHostname === HOSTNAME,
    timelineComplete: snapshot.navigation.timeline.complete,
    accessibleSyntheticNodeKinds: snapshot.consentUi.nodes
      .flatMap(({ role, text }) => {
        const kind = SYNTHETIC_CONSENT_LABEL_CLASSES.get(text);
        return kind ? [{ role, kind }] : [];
      }),
  };
}

async function assertBlockedDestinations(driver, runId) {
  const probeName = `development-security-public-probe-${runId}`;
  const script = `import http from "node:http";import net from "node:net";const connect=(path)=>new Promise((resolve)=>{const req=http.request({host:"public-capture-proxy",port:3128,method:"CONNECT",path},(res)=>{res.resume();resolve(res.statusCode)});req.once("connect",(res,socket)=>{socket.destroy();resolve(res.statusCode)});req.once("error",()=>resolve(0));req.setTimeout(3000,()=>{req.destroy();resolve(0)});req.end()});const direct=(host,port)=>new Promise((resolve)=>{const s=net.connect({host,port});const t=setTimeout(()=>{s.destroy();resolve(true)},1000);s.once("connect",()=>{clearTimeout(t);s.destroy();resolve(false)});s.once("error",()=>{clearTimeout(t);resolve(true)})});const result={foreignProxy:await connect("other.example.net:443"),loopbackProxy:await connect("127.0.0.1:443"),privateProxy:await connect("192.168.0.1:443"),directPublicBlocked:await direct("93.184.216.34",443),directFixtureBlocked:await direct(${JSON.stringify(FIXTURE_ADDRESS)},8443)};if(result.foreignProxy!==502||result.loopbackProxy!==502||result.privateProxy!==502||!result.directPublicBlocked||!result.directFixtureBlocked)throw new Error("lab_capture_egress_assertion_failed");process.stdout.write(JSON.stringify({event:"lab_capture_egress_probe_passed",...result})+"\\n")`;
  const configuration = {
    dockerBinary: DOCKER_BINARY,
    dockerSocketPath: DOCKER_SOCKET,
    egressNetwork: EGRESS_NETWORK,
    captureImage: CAPTURE_IMAGE,
    proxyImage: PROXY_IMAGE,
  };
  const probe = [
    "run", "--rm", "--name", probeName,
    "--network", `development-security-public-${runId}`,
    "--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
    "--pids-limit", "32", "--memory", "128m", "--memory-swap", "128m", "--cpus", "0.25",
    "--tmpfs", "/tmp:rw,noexec,nosuid,size=8m,uid=1001,gid=1001",
    "--entrypoint", "node", CAPTURE_IMAGE, "--input-type=module", "-e", script,
  ];
  await runDocker(configuration.dockerBinary, probe, undefined, SIGNAL, 4_096, false, 15_000,
    configuration.dockerSocketPath);
}

function assertSession(session, expectedResult, expectedPhases) {
  if (session.result.status !== expectedResult || session.snapshots.map(({ phase }) => phase).join(",") !== expectedPhases.join(",")) {
    throw new Error("lab_capture_session_state_assertion_failed");
  }
  for (const snapshot of session.snapshots) {
    if (snapshot.navigation.status !== "complete" || snapshot.navigation.causeCode !== null ||
        snapshot.consentUi.status !== "complete" ||
        snapshot.navigation.timeline.complete !== true || snapshot.consentUi.screenshotBase64 === null) {
      throw new Error("lab_capture_session_coverage_incomplete");
    }
  }
}

function assertNoTrackingCookies(snapshots, phase) {
  const snapshot = snapshots.find((item) => item.phase === phase);
  const rootRequest = snapshot?.navigation.timeline.events.find((event) =>
    event.resourceType === "document" && event.hostname === HOSTNAME,
  );
  if (!snapshot || !rootRequest || rootRequest.requestCookieNames.includes("_ga") ||
      rootRequest.responseCookieNames.includes("_ga")) throw new Error("lab_capture_cookie_state_invalid");
}

function assertAcceptedCookieObserved(snapshots) {
  const acceptedReload = snapshots.find((item) => item.phase === "accepted" && item.turnId === 3);
  const acceptedRequest = acceptedReload?.navigation.timeline.events.find((event) =>
    event.phaseAtStart === "accepted" && event.resourceType === "document" && event.hostname === HOSTNAME,
  );
  if (!acceptedRequest?.requestCookieNames.includes("_ga")) throw new Error("lab_capture_accept_cookie_missing");
}

function assertWithdrawalCookieAbsent(snapshots) {
  const withdrawnReload = snapshots.find((item) => item.phase === "after_withdrawal_reload");
  const withdrawnRequest = withdrawnReload?.navigation.timeline.events.find((event) =>
    event.phaseAtStart === "withdrawn" && event.resourceType === "document" && event.hostname === HOSTNAME,
  );
  if (!withdrawnRequest || withdrawnRequest.requestCookieNames.includes("_ga")) {
    throw new Error("lab_capture_withdraw_cookie_persisted");
  }
}

function assertWithdrawalUiObserved(snapshots) {
  const withdrawn = snapshots.find((item) => item.phase === "after_withdrawal");
  const reloaded = snapshots.find((item) => item.phase === "after_withdrawal_reload");
  if (!withdrawn?.consentUi.nodes.some((node) => node.text === "Consentimiento retirado") ||
      !reloaded?.consentUi.nodes.some((node) => node.text === "Consentimiento retirado")) {
    throw new Error("lab_capture_withdrawal_ui_state_invalid");
  }
}

function summarize(session) {
  return {
    status: session.result.status,
    phases: session.snapshots.map(({ phase }) => phase),
    completeSnapshots: session.snapshots.filter((snapshot) => snapshot.navigation.status === "complete" &&
      snapshot.consentUi.status === "complete").length,
  };
}

function validateConfiguration() {
  const validRunId = typeof RUN_ID === "string" && /^[a-f0-9]{32}$/u.test(RUN_ID);
  if (!validRunId || HOSTNAME !== `scan-${RUN_ID}.example.net` || !FIXTURE_ADDRESS ||
      !EGRESS_NETWORK || !EGRESS_NETWORK.endsWith(`-${RUN_ID}-egress`) || !DOCKER_BINARY?.startsWith("/") ||
      !DOCKER_SOCKET?.startsWith("/") || !CAPTURE_IMAGE || !PROXY_IMAGE) {
    throw new Error("lab_capture_session_configuration_invalid");
  }
}
