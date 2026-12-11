import { normalizeHostname } from "@desarrolloseguro/core";
import {
  PUBLIC_AUDIT_CAPTURE_EXPECTED_CHECKPOINTS_V1,
  PUBLIC_AUDIT_CAPTURE_PHASES_V1,
  type PublicAuditCaptureBranchV1,
  type PublicAuditCaptureCaptureCauseV1,
  type PublicAuditCaptureCheckpointV1,
  type PublicAuditCaptureDeterministicFactsV1,
  type PublicAuditCaptureNetworkFactV1,
  type PublicAuditCapturePhaseV1,
  type PublicAuditCaptureSourceCauseV1,
} from "./public-audit-capture-deterministic-observations-contract-v1.js";
import type { PublicAuditCaptureSessionSnapshotV1 } from "./public-audit-capture-session-protocol-v1.js";
import { validatePublicAuditCaptureDeterministicFactsV1 } from "./public-audit-capture-deterministic-facts-validator-v1.js";
import {
  parsePublicAuditCaptureProxyDnsControlResponseLineV1,
  type PublicAuditCaptureProxyDnsFactsResponseV1,
  type PublicAuditCaptureProxyDnsReadFactsRequestV1,
  type PublicAuditCaptureProxyDnsControlStateV1,
} from "./public-audit-capture-proxy-dns-control-protocol-v1.js";

export type PublicAuditCaptureSessionFactsIdentityV1 = {
  analysisId: string;
  runId: string;
  requestId: string;
  hostname: string;
};

export type PublicAuditCaptureSessionResultV1 = {
  contractVersion: 1;
  analysisId: string;
  runId: string;
  requestId: string;
  requestedHostname: string;
  deterministicFacts: PublicAuditCaptureDeterministicFactsV1;
  captureComplete: boolean;
  captureCauseCode: PublicAuditCaptureCaptureCauseV1 | null;
};

export type PublicAuditCaptureSessionBranchFactsV1 = PublicAuditCaptureDeterministicFactsV1 & {
  branch: PublicAuditCaptureBranchV1;
};

export type PublicAuditCaptureObservedSnapshotV1 = {
  snapshot: PublicAuditCaptureSessionSnapshotV1;
  observedAt: string;
};

export type PublicAuditCaptureSessionBranchResultV1 = {
  contractVersion: 1;
  analysisId: string;
  runId: string;
  requestId: string;
  requestedHostname: string;
  branch: PublicAuditCaptureBranchV1;
  dnsAttemptsConsumed: number;
  deterministicFacts: PublicAuditCaptureSessionBranchFactsV1;
};

type SnapshotAtCheckpoint = {
  snapshot: PublicAuditCaptureSessionSnapshotV1;
  checkpoint: PublicAuditCaptureCheckpointV1;
  observedAt: string;
};

const CAPTURE_CAUSES = new Set<PublicAuditCaptureCaptureCauseV1>([
  "capture_observation_incomplete", "capture_timeout", "capture_protocol_failed", "capture_budget_exceeded",
]);
const BRANCHES: readonly PublicAuditCaptureBranchV1[] = ["reject", "accept_withdraw"];

/** Projects the retained navigation snapshots to the strict value-free deterministic contract. */
export function createPublicAuditCaptureSessionBranchResultV1(
  identityInput: PublicAuditCaptureSessionFactsIdentityV1,
  branch: PublicAuditCaptureBranchV1,
  snapshots: readonly PublicAuditCaptureObservedSnapshotV1[],
  terminalCauseCodeOrDnsResponse?: PublicAuditCaptureCaptureCauseV1 | PublicAuditCaptureProxyDnsFactsResponseV1,
  dnsResponseInput?: PublicAuditCaptureProxyDnsFactsResponseV1,
): PublicAuditCaptureSessionBranchResultV1 {
  const identity = parseIdentity(identityInput);
  const terminalCauseCode = typeof terminalCauseCodeOrDnsResponse === "string" ? terminalCauseCodeOrDnsResponse : undefined;
  const inlineDnsResponse = typeof terminalCauseCodeOrDnsResponse === "object" ? terminalCauseCodeOrDnsResponse : undefined;
  if (inlineDnsResponse !== undefined && dnsResponseInput !== undefined) invalid();
  dnsResponseInput ??= inlineDnsResponse;
  if (!BRANCHES.includes(branch) || terminalCauseCode !== undefined && !CAPTURE_CAUSES.has(terminalCauseCode)) invalid();
  const dnsResponse = dnsResponseInput === undefined ? null : validateBranchDnsResponse(dnsResponseInput, identity, branch);
  const dnsAttemptsConsumed = dnsResponse?.attemptsConsumed ?? 0;
  const byCheckpoint = collectSnapshots(identity, snapshots);
  const allowedCheckpoints = new Set(PUBLIC_AUDIT_CAPTURE_PHASES_V1.flatMap((phase) =>
    expectedCheckpointsForBranch(phase, branch).map((checkpoint) => `${phase}:${checkpoint}`)));
  if ([...byCheckpoint.keys()].some((key) => !allowedCheckpoints.has(key))) invalid();
  let eventSequence = 0;
  let captureIncomplete = false;
  const phases = PUBLIC_AUDIT_CAPTURE_PHASES_V1.map((phase) => {
    const expected = expectedCheckpointsForBranch(phase, branch);
    const captures = expected.map((checkpoint) => byCheckpoint.get(`${phase}:${checkpoint}`));
    if (captures.some((capture) => capture === undefined)) captureIncomplete = true;

    const checkpointRows = expected.map((checkpoint, index) => {
      const capture = captures[index];
      const complete = capture !== undefined && capture.snapshot.navigation.status === "complete" &&
        capture.snapshot.navigation.timeline.complete;
      const causeCode = complete ? null : captureCause(capture?.snapshot.navigation.causeCode ?? terminalCauseCode);
      if (!complete) captureIncomplete = true;
      return {
        branch,
        checkpoint,
        status: complete ? "complete" as const : "incomplete" as const,
        observedAt: capture?.observedAt ?? null,
        causeCode,
      };
    });
    const phaseTerminalCause = checkpointRows
      .map(({ status, causeCode }) => status === "incomplete" && isCaptureTerminalCause(causeCode) ? causeCode : null)
      .find((causeCode): causeCode is PublicAuditCaptureCaptureCauseV1 => causeCode !== null) ?? null;

    let networkCause: PublicAuditCaptureSourceCauseV1 | null = null;
    let headersCause: PublicAuditCaptureSourceCauseV1 | null = null;
    const events: PublicAuditCaptureNetworkFactV1[] = [];
    const seen = new Set<string>();
    for (let checkpointIndex = 0; checkpointIndex < captures.length; checkpointIndex += 1) {
      const capture = captures[checkpointIndex];
      if (!capture) continue;
      const checkpoint = expected[checkpointIndex]!;
      const timeline = capture.snapshot.navigation.timeline;
      if (!timeline.complete) networkCause ??= timelineCause(timeline.causeCode);
      for (const [eventIndex, event] of timeline.events.entries()) {
        const eventPhase = outputPhase(event.phaseAtStart);
        if (eventPhase !== phase) continue;
        const signature = [event.phaseAtStart, eventIndex, event.startedAtMs, event.hostname, event.resourceType].join("|");
        if (seen.has(signature)) continue;
        seen.add(signature);
        if (!event.scheme) {
          networkCause ??= "http_metadata_unavailable";
          continue;
        }
        if (event.redirectToHostname && !event.redirectToScheme) networkCause ??= "redirect_metadata_inconsistent";
        const isMainDocument = event.resourceType === "document";
        const redirect = event.redirectToHostname && event.redirectToScheme && event.responseStatus !== null
          ? {
              toHostname: event.redirectToHostname,
              toScheme: event.redirectToScheme,
              followed: event.redirectFollowed,
            }
          : null;
        const securityHeaders = isMainDocument && event.scheme === "https" && event.responseStatus !== null
          ? event.securityHeaders ?? null
          : null;
        if (isMainDocument && event.scheme === "https" && event.responseStatus !== null && securityHeaders === null) {
          headersCause ??= "headers_metadata_unavailable";
        }
        eventSequence += 1;
        events.push({
          sequence: eventSequence,
          branch,
          documentSequence: isMainDocument ? eventSequence : null,
          connectionSequence: null,
          phaseAtStart: eventPhase,
          checkpoint,
          responsePhase: event.responsePhase ? outputPhase(event.responsePhase) : null,
          hostname: event.hostname,
          scheme: event.scheme,
          resourceType: event.resourceType as PublicAuditCaptureNetworkFactV1["resourceType"],
          isMainDocument,
          outcome: event.blockedByAudit ? "blocked" : event.failed ? "failed" : event.responseStatus === null ? "pending" : "completed",
          statusCode: event.responsePhase ? event.responseStatus : null,
          redirect: event.responsePhase ? redirect : null,
          securityHeaders: event.responsePhase ? securityHeaders : null,
        });
      }
    }

    const checkpointsComplete = checkpointRows.every(({ status }) => status === "complete");
    const networkComplete = checkpointsComplete && networkCause === null;
    const headersComplete = checkpointsComplete && headersCause === null;
    const dnsFacts = dnsResponse?.observations
      .filter((observation) => observation.phase === phase)
      .slice()
      .sort((left, right) => left.localSequence - right.localSequence)
      .map((observation) => ({
        branch,
        sequence: observation.localSequence,
        checkpoint: observation.checkpoint,
        hostname: observation.hostname,
        status: observation.status,
        aRecordCount: observation.aRecordCount,
        aaaaRecordCount: observation.aaaaRecordCount,
        addressClass: observation.addressClass,
        authorization: observation.authorization,
      })) ?? [];
    const dnsComplete = dnsResponse !== null && dnsResponse.status === "complete" && checkpointsComplete;
    const dnsCause = dnsComplete ? null : phaseTerminalCause ?? dnsResponse?.causeCode ?? "dns_metadata_unavailable";
    const causes: PublicAuditCaptureDeterministicFactsV1["phases"][number]["causes"] = {
      network: networkComplete ? null : phaseTerminalCause ?? networkCause ?? "http_metadata_unavailable",
      dns: dnsCause,
      tls: phaseTerminalCause ?? "tls_metadata_unavailable",
      headers: headersComplete ? null : phaseTerminalCause ?? headersCause ?? "headers_metadata_unavailable",
    };
    return {
      phase,
      checkpoints: checkpointRows,
      sources: {
        network: networkComplete ? "complete" as const : "incomplete" as const,
        dns: dnsComplete ? "complete" as const : "incomplete" as const,
        tls: "incomplete" as const,
        headers: headersComplete ? "complete" as const : "incomplete" as const,
      },
      causes,
      events,
      dnsResolutions: dnsFacts,
    };
  });

  const captureComplete = false;
  const captureCauseCode = terminalCauseCode ?? (captureIncomplete
    ? phases.flatMap((phase) => phase.checkpoints.map(({ causeCode }) => causeCode)).find((causeCode) => causeCode !== null) ??
      "capture_observation_incomplete"
    : "capture_observation_incomplete");
  const deterministicFacts: PublicAuditCaptureSessionBranchFactsV1 = {
    contractVersion: 1,
    branch,
    requestId: identity.requestId,
    requestedHostname: identity.hostname,
    captureComplete,
    captureCauseCode,
    phases,
    tlsConnections: [],
  };
  validateBranchFacts(deterministicFacts, branch);
  const result: PublicAuditCaptureSessionBranchResultV1 = {
    contractVersion: 1,
    analysisId: identity.analysisId,
    runId: identity.runId,
    requestId: identity.requestId,
    requestedHostname: identity.hostname,
    branch,
    dnsAttemptsConsumed,
    deterministicFacts,
  };
  validatePublicAuditCaptureSessionBranchResultV1(result, identity);
  return result;
}

/** Combines exactly one ordered result from each Chromium branch into processor facts. */
export function aggregatePublicAuditCaptureSessionBranchResultsV1(
  input: readonly unknown[],
): PublicAuditCaptureSessionResultV1 {
  if (!Array.isArray(input) || input.length !== BRANCHES.length) invalid();
  const reject = input[0];
  const acceptWithdraw = input[1];
  validatePublicAuditCaptureSessionBranchResultV1(reject);
  validatePublicAuditCaptureSessionBranchResultV1(acceptWithdraw);
  if (reject.branch !== "reject" || acceptWithdraw.branch !== "accept_withdraw" ||
      reject.analysisId !== acceptWithdraw.analysisId || reject.runId !== acceptWithdraw.runId ||
      reject.requestId !== acceptWithdraw.requestId || reject.requestedHostname !== acceptWithdraw.requestedHostname) invalid();
  if (reject.dnsAttemptsConsumed + acceptWithdraw.dnsAttemptsConsumed > 400) invalid();

  const ordered = [reject, acceptWithdraw] as const;
  let eventSequence = 0;
  let documentSequence = 0;
  let dnsSequence = 0;
  let connectionSequence = 0;
  const connectionSequences = new Map<string, number>();
  const sourceNames = ["network", "dns", "tls", "headers"] as const;
  const phases = PUBLIC_AUDIT_CAPTURE_PHASES_V1.map((phase) => {
    const branchPhases = branchesForPhase(phase).map((branch) => {
      const result = ordered.find((item) => item.branch === branch)!;
      return result.deterministicFacts.phases.find((row) => row.phase === phase)!;
    });
    const expected = expectedBranchesForPhase(phase);
    const checkpoints = expected.map(({ branch, checkpoint }) => {
      const row = branchPhases[expected.findIndex((entry) => entry.branch === branch)]!
        .checkpoints.find((candidate) => candidate.branch === branch && candidate.checkpoint === checkpoint);
      if (!row) invalid();
      return { ...row };
    });
    const sources = Object.fromEntries(sourceNames.map((source) => {
      const complete = branchPhases.every((row) => row.sources[source] === "complete");
      return [source, complete ? "complete" : "incomplete"];
    })) as Record<(typeof sourceNames)[number], "complete" | "incomplete">;
    const causes = Object.fromEntries(sourceNames.map((source) => {
      if (sources[source] === "complete") return [source, null];
      const phaseCauses = branchPhases.map((row) => row.causes[source]);
      const cause = phaseCauses.find((value) => value?.startsWith("capture_")) ??
        phaseCauses.find((value) => value !== null) ??
        "capture_observation_incomplete";
      return [source, cause];
    })) as Record<(typeof sourceNames)[number], PublicAuditCaptureSourceCauseV1 | null>;

    const branchEvents = branchPhases.flatMap((row) => row.events.map((event) => ({ branch: event.branch, event })))
      .sort((left, right) => BRANCHES.indexOf(left.branch) - BRANCHES.indexOf(right.branch) || left.event.sequence - right.event.sequence);
    const documentSequences = new Map<string, number>();
    const events = branchEvents.map(({ branch, event }) => {
      eventSequence += 1;
      let nextDocumentSequence: number | null = null;
      if (event.documentSequence !== null) {
        const key = `${branch}:${event.documentSequence}`;
        nextDocumentSequence = documentSequences.get(key) ?? ++documentSequence;
        documentSequences.set(key, nextDocumentSequence);
      }
      const nextConnectionSequence = event.connectionSequence === null
        ? null
        : getConnectionSequence(connectionSequences, branch, event.connectionSequence, () => ++connectionSequence);
      return { ...event, sequence: eventSequence, documentSequence: nextDocumentSequence, connectionSequence: nextConnectionSequence };
    });

    const dnsResolutions = branchPhases.flatMap((row) => row.dnsResolutions)
      .sort((left, right) => BRANCHES.indexOf(left.branch) - BRANCHES.indexOf(right.branch) || left.sequence - right.sequence)
      .map((dns) => ({ ...dns, sequence: ++dnsSequence }));
    return { phase, checkpoints, sources, causes, events, dnsResolutions };
  });

  const tlsConnections = ordered.flatMap((result) => result.deterministicFacts.tlsConnections)
    .sort((left, right) => BRANCHES.indexOf(left.branch) - BRANCHES.indexOf(right.branch) ||
      left.connectionSequence - right.connectionSequence || compareOrdinal(left.hostname, right.hostname))
    .map((connection) => ({
      ...connection,
      connectionSequence: getConnectionSequence(connectionSequences, connection.branch, connection.connectionSequence, () => ++connectionSequence),
    }));
  const captureComplete = ordered.every(({ deterministicFacts }) => deterministicFacts.captureComplete) &&
    phases.every((phase) => Object.values(phase.sources).every((status) => status === "complete") &&
      phase.checkpoints.every(({ status }) => status === "complete"));
  const branchCaptureCauses = ordered.map(({ deterministicFacts }) => deterministicFacts.captureCauseCode);
  const captureCauseCode = captureComplete ? null : branchCaptureCauses.find((cause) => cause === "capture_budget_exceeded") ??
    branchCaptureCauses.find((cause): cause is PublicAuditCaptureCaptureCauseV1 => cause !== null) ?? "capture_observation_incomplete";
  const deterministicFacts: PublicAuditCaptureDeterministicFactsV1 = {
    contractVersion: 1,
    requestId: reject.requestId,
    requestedHostname: reject.requestedHostname,
    captureComplete,
    captureCauseCode,
    phases,
    tlsConnections,
  };
  const result: PublicAuditCaptureSessionResultV1 = {
    contractVersion: 1,
    analysisId: reject.analysisId,
    runId: reject.runId,
    requestId: reject.requestId,
    requestedHostname: reject.requestedHostname,
    deterministicFacts,
    captureComplete,
    captureCauseCode,
  };
  validatePublicAuditCaptureSessionResultV1(result);
  return result;
}

/** Enforces the terminal-result shape and immutable request correlation at trust boundaries. */
export function validatePublicAuditCaptureSessionResultV1(
  input: unknown,
  expectedIdentityInput?: PublicAuditCaptureSessionFactsIdentityV1,
): asserts input is PublicAuditCaptureSessionResultV1 {
  if (!isRecord(input)) invalid();
  const expected = parseIdentity(expectedIdentityInput ?? {
    analysisId: input.analysisId,
    runId: input.runId,
    requestId: input.requestId,
    hostname: input.requestedHostname,
  });
  if (!hasExactKeys(input, [
    "contractVersion", "analysisId", "runId", "requestId", "requestedHostname",
    "deterministicFacts", "captureComplete", "captureCauseCode",
  ]) || input.contractVersion !== 1 || input.analysisId !== expected.analysisId ||
      input.runId !== expected.runId || input.requestId !== expected.requestId ||
      input.requestedHostname !== expected.hostname || typeof input.captureComplete !== "boolean" ||
      !CAPTURE_CAUSES.has(input.captureCauseCode as PublicAuditCaptureCaptureCauseV1) && input.captureCauseCode !== null) {
    invalid();
  }
  try { validatePublicAuditCaptureDeterministicFactsV1(input.deterministicFacts); } catch { invalid(); }
  if (input.deterministicFacts.requestId !== expected.requestId ||
      input.deterministicFacts.requestedHostname !== expected.hostname ||
      input.deterministicFacts.captureComplete !== input.captureComplete ||
      input.deterministicFacts.captureCauseCode !== input.captureCauseCode) invalid();
  for (const phase of input.deterministicFacts.phases) {
    const expectedRows = expectedBranchesForPhase(phase.phase);
    if (phase.checkpoints.length !== expectedRows.length || expectedRows.some((row, index) => {
      const actual = phase.checkpoints[index];
      return actual?.checkpoint !== row.checkpoint || actual.branch !== row.branch;
    })) invalid();
  }
}

/** Validates one Chromium branch, including that its facts cannot claim the other branch. */
export function validatePublicAuditCaptureSessionBranchResultV1(
  input: unknown,
  expectedIdentityInput?: PublicAuditCaptureSessionFactsIdentityV1,
): asserts input is PublicAuditCaptureSessionBranchResultV1 {
  if (!isRecord(input)) invalid();
  const expected = parseIdentity(expectedIdentityInput ?? {
    analysisId: input.analysisId,
    runId: input.runId,
    requestId: input.requestId,
    hostname: input.requestedHostname,
  });
  if (!hasExactKeys(input, ["contractVersion", "analysisId", "runId", "requestId", "requestedHostname", "branch", "dnsAttemptsConsumed", "deterministicFacts"]) ||
      input.contractVersion !== 1 || input.analysisId !== expected.analysisId || input.runId !== expected.runId ||
      input.requestId !== expected.requestId || input.requestedHostname !== expected.hostname ||
      !BRANCHES.includes(input.branch as PublicAuditCaptureBranchV1) || !isRecord(input.deterministicFacts) ||
      !hasExactKeys(input.deterministicFacts, ["contractVersion", "requestId", "requestedHostname", "branch", "captureComplete", "captureCauseCode", "phases", "tlsConnections"]) ||
      input.deterministicFacts.branch !== input.branch || input.deterministicFacts.requestId !== expected.requestId ||
      input.deterministicFacts.requestedHostname !== expected.hostname) invalid();
  const dnsAttemptsConsumed = input.dnsAttemptsConsumed;
  if (!isIntegerInRange(dnsAttemptsConsumed, 0, 300)) invalid();
  const aggregateFactsShape = { ...input.deterministicFacts };
  delete aggregateFactsShape.branch;
  try { validatePublicAuditCaptureDeterministicFactsV1(aggregateFactsShape); } catch { invalid(); }
  const typedFacts = input.deterministicFacts as unknown as PublicAuditCaptureSessionBranchFactsV1;
  for (const phase of typedFacts.phases) {
    const expectedRows = expectedCheckpointsForBranch(phase.phase, typedFacts.branch);
    if (phase.checkpoints.length !== expectedRows.length || expectedRows.some((checkpoint, index) => {
      const actual = phase.checkpoints[index];
      return actual?.checkpoint !== checkpoint || actual.branch !== typedFacts.branch;
    }) || phase.events.some((event) => event.branch !== typedFacts.branch) ||
        phase.dnsResolutions.some((dns) => dns.branch !== typedFacts.branch || dns.sequence > dnsAttemptsConsumed)) invalid();
  }
  if (typedFacts.tlsConnections.some((connection) => connection.branch !== typedFacts.branch)) invalid();
}

function parseIdentity(input: unknown): PublicAuditCaptureSessionFactsIdentityV1 {
  if (!isRecord(input) || !hasExactKeys(input, ["analysisId", "runId", "requestId", "hostname"]) ||
      !isUuid(input.analysisId) || !isUuid(input.runId) || !isUuid(input.requestId) ||
      input.analysisId === input.runId || input.analysisId === input.requestId || input.runId === input.requestId ||
      typeof input.hostname !== "string") invalid();
  try {
    if (normalizeHostname(input.hostname) !== input.hostname) invalid();
  } catch {
    invalid();
  }
  return { analysisId: input.analysisId, runId: input.runId, requestId: input.requestId, hostname: input.hostname };
}

function validateBranchDnsResponse(
  response: PublicAuditCaptureProxyDnsFactsResponseV1,
  identity: PublicAuditCaptureSessionFactsIdentityV1,
  branch: PublicAuditCaptureBranchV1,
): PublicAuditCaptureProxyDnsFactsResponseV1 {
  const request: PublicAuditCaptureProxyDnsReadFactsRequestV1 = {
    protocolVersion: 1,
    kind: "read_dns_facts",
    analysisId: identity.analysisId,
    runId: identity.runId,
    requestId: identity.requestId,
  };
  const state: PublicAuditCaptureProxyDnsControlStateV1 = {
    analysisId: identity.analysisId,
    runId: identity.runId,
    requestId: identity.requestId,
    branch,
    phase: branch === "reject" ? "rejected" : "after_withdrawal",
    checkpoint: branch === "reject" ? "after_action" : "after_reload",
    contextSequence: branch === "reject" ? 2 : 5,
    factsRead: true,
  };
  try {
    return parsePublicAuditCaptureProxyDnsControlResponseLineV1(`${JSON.stringify(response)}\n`, request, state) as PublicAuditCaptureProxyDnsFactsResponseV1;
  } catch {
    invalid();
  }
}

function validateBranchFacts(
  input: PublicAuditCaptureSessionBranchFactsV1,
  branch: PublicAuditCaptureBranchV1,
): void {
  const aggregateFactsShape: Record<string, unknown> = { ...input };
  delete aggregateFactsShape.branch;
  try { validatePublicAuditCaptureDeterministicFactsV1(aggregateFactsShape); } catch { invalid(); }
  if (input.branch !== branch) invalid();
  for (const phase of input.phases) {
    const expected = expectedCheckpointsForBranch(phase.phase, branch);
    if (phase.checkpoints.length !== expected.length || expected.some((checkpoint, index) => {
      const actual = phase.checkpoints[index];
      return actual?.checkpoint !== checkpoint || actual.branch !== branch;
    }) || phase.events.some((event) => event.branch !== branch) ||
        phase.dnsResolutions.some((dns) => dns.branch !== branch)) invalid();
  }
  if (input.tlsConnections.some((connection) => connection.branch !== branch)) invalid();
}

function collectSnapshots(
  identity: PublicAuditCaptureSessionFactsIdentityV1,
  snapshots: readonly PublicAuditCaptureObservedSnapshotV1[],
): Map<string, SnapshotAtCheckpoint> {
  const result = new Map<string, SnapshotAtCheckpoint>();
  if (!Array.isArray(snapshots)) invalid();
  for (const observed of snapshots) {
    if (!isRecord(observed) || !isRecord(observed.snapshot) || !isCanonicalUtc(observed.observedAt)) invalid();
    const snapshot = observed.snapshot as PublicAuditCaptureSessionSnapshotV1;
    if (snapshot.requestId !== identity.requestId || snapshot.navigation.hostname !== identity.hostname) invalid();
    const phase = outputPhase(snapshot.phase);
    const checkpoint = checkpointFor(snapshot.phase, snapshot.turnId);
    if (!checkpoint) continue;
    const key = `${phase}:${checkpoint}`;
    if (result.has(key)) invalid();
    result.set(key, { snapshot, checkpoint, observedAt: observed.observedAt as string });
  }
  return result;
}

function isCanonicalUtc(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(value)) return false;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString() === value;
}

function expectedCheckpointsForBranch(
  phase: PublicAuditCapturePhaseV1,
  branch: PublicAuditCaptureBranchV1,
): readonly PublicAuditCaptureCheckpointV1[] {
  if (phase === "before_consent") return ["initial"];
  if (branch === "reject") return phase === "rejected" ? ["after_action"] : [];
  if (phase === "rejected") return [];
  return PUBLIC_AUDIT_CAPTURE_EXPECTED_CHECKPOINTS_V1[phase];
}

function expectedBranchesForPhase(phase: PublicAuditCapturePhaseV1): Array<{
  branch: PublicAuditCaptureBranchV1;
  checkpoint: PublicAuditCaptureCheckpointV1;
}> {
  if (phase === "before_consent") return BRANCHES.map((branch) => ({ branch, checkpoint: "initial" }));
  const branch: PublicAuditCaptureBranchV1 = phase === "rejected" ? "reject" : "accept_withdraw";
  return PUBLIC_AUDIT_CAPTURE_EXPECTED_CHECKPOINTS_V1[phase].map((checkpoint) => ({ branch, checkpoint }));
}

function branchesForPhase(phase: PublicAuditCapturePhaseV1): PublicAuditCaptureBranchV1[] {
  return [...new Set(expectedBranchesForPhase(phase).map(({ branch }) => branch))];
}

function getConnectionSequence(
  sequences: Map<string, number>,
  branch: PublicAuditCaptureBranchV1,
  original: number,
  next: () => number,
): number {
  const key = `${branch}:${original}`;
  const sequence = sequences.get(key) ?? next();
  sequences.set(key, sequence);
  return sequence;
}

function compareOrdinal(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function checkpointFor(
  phase: PublicAuditCaptureSessionSnapshotV1["phase"],
  turnId: PublicAuditCaptureSessionSnapshotV1["turnId"],
): PublicAuditCaptureCheckpointV1 | null {
  if (phase === "before_consent" && turnId === 1) return "initial";
  if (phase === "rejected" && turnId === 2 || phase === "accepted" && turnId === 2 || phase === "after_withdrawal" && turnId === 4) return "after_action";
  if (phase === "accepted" && turnId === 3 || phase === "after_withdrawal_reload" && turnId === 5) return "after_reload";
  return null;
}

function outputPhase(phase: PublicAuditCaptureSessionSnapshotV1["phase"] | "withdrawn"): PublicAuditCapturePhaseV1 {
  if (phase === "before_consent") return "before_consent";
  if (phase === "rejected") return "rejected";
  if (phase === "accepted") return "accepted";
  return "after_withdrawal";
}

function captureCause(value: string | null | undefined): PublicAuditCaptureCaptureCauseV1 {
  return value && CAPTURE_CAUSES.has(value as PublicAuditCaptureCaptureCauseV1)
    ? value as PublicAuditCaptureCaptureCauseV1
    : "capture_observation_incomplete";
}

function isCaptureTerminalCause(value: string | null): value is PublicAuditCaptureCaptureCauseV1 {
  return value === "capture_observation_incomplete" || value === "capture_timeout" ||
    value === "capture_protocol_failed" || value === "capture_budget_exceeded";
}

function timelineCause(value: string | null): PublicAuditCaptureSourceCauseV1 {
  return value === "request_budget_exceeded" ? "capture_budget_exceeded" : "http_metadata_unavailable";
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isIntegerInRange(value: unknown, min: number, max: number): value is number {
  return Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max;
}

function hasExactKeys(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return isRecord(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function invalid(): never {
  throw new Error("public_audit_capture_session_facts_invalid");
}
