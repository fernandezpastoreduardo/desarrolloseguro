import {
  parsePublicAuditCaptureDeterministicFactsV2,
  type PublicAuditCaptureBranchFactsV2,
  type PublicAuditCaptureBranchV2,
  type PublicAuditCaptureCaptureCauseV2,
  type PublicAuditCaptureCheckpointFactV2,
  type PublicAuditCaptureCheckpointV2,
  type PublicAuditCaptureDeterministicFactsV2,
  type PublicAuditCaptureDnsFactV2,
  type PublicAuditCaptureNetworkFactV2,
  type PublicAuditCapturePhaseFactsV2,
  type PublicAuditCapturePhaseV2,
  type PublicAuditCaptureSourceCauseV2,
  type PublicAuditCaptureTlsFactV2,
} from "@desarrolloseguro/core";
import { normalizeHostname } from "@desarrolloseguro/core";
import {
  createPublicAuditCaptureBundleFromParsedFactsV2,
  type PublicAuditCaptureBundleV2,
} from "./public-audit-capture-bundle-v2.js";
import {
  parsePublicAuditNavigationFactsV2,
  type PublicAuditNavigationFactsV2,
} from "./public-audit-navigation-facts-capture-v2.js";
import { PUBLIC_AUDIT_CAPTURE_BUDGET_CHUNK_BYTES_V2 } from "./public-audit-capture-budget-arbiter-v2.js";

type Identity = Pick<PublicAuditCaptureBundleV2, "analysisId" | "runId" | "requestId" | "requestedHostname">;
type SourceName = "network" | "dns" | "tls" | "headers";
type SourceCoverage = Record<SourceName, "complete" | "incomplete">;
type NavigationCoverage = PublicAuditNavigationFactsV2["coverage"][number];
type NavigationEvent = PublicAuditNavigationFactsV2["events"][number];

export type PublicAuditCaptureCheckpointResultV2 = Identity & {
  contractVersion: 2;
  branch: PublicAuditCaptureBranchV2;
  phase: PublicAuditCapturePhaseV2;
  checkpoint: PublicAuditCaptureCheckpointV2;
  deterministic: {
    checkpoint: PublicAuditCaptureCheckpointFactV2;
    events: PublicAuditCaptureNetworkFactV2[];
    dnsResolutions: PublicAuditCaptureDnsFactV2[];
    tlsConnections: PublicAuditCaptureTlsFactV2[];
  };
  navigation: {
    coverage: NavigationCoverage;
    events: NavigationEvent[];
  };
};

export type PublicAuditCaptureCheckpointAggregationDependenciesV2 = {
  reserve(byteLength: number): void;
  allocate<T>(factory: () => T): T;
};

const ATTRIBUTIONS = [
  { branch: "reject", phase: "before_consent", checkpoint: "initial" },
  { branch: "reject", phase: "rejected", checkpoint: "after_action" },
  { branch: "accept_withdraw", phase: "before_consent", checkpoint: "initial" },
  { branch: "accept_withdraw", phase: "accepted", checkpoint: "after_action" },
  { branch: "accept_withdraw", phase: "accepted", checkpoint: "after_reload" },
  { branch: "accept_withdraw", phase: "after_withdrawal", checkpoint: "after_action" },
  { branch: "accept_withdraw", phase: "after_withdrawal", checkpoint: "after_reload" },
] as const;
const SOURCE_NAMES: readonly SourceName[] = ["network", "dns", "tls", "headers"];

/** Combines exactly the seven correlated checkpoint products into validated FactsV2 and NavigationFactsV2. */
export function aggregatePublicAuditCaptureCheckpointsV2(
  input: readonly unknown[],
  dependencies: PublicAuditCaptureCheckpointAggregationDependenciesV2,
): PublicAuditCaptureBundleV2 {
  try {
    if (!Array.isArray(input) || input.length !== ATTRIBUTIONS.length ||
        typeof dependencies?.allocate !== "function" || typeof dependencies?.reserve !== "function") invalid();
    for (let index = 0; index < ATTRIBUTIONS.length; index += 1) parseCheckpoint(input[index], ATTRIBUTIONS[index]!);
    const first = input[0];
    if (!isRecord(first)) invalid();
    const identity: Identity = {
      analysisId: first.analysisId as string,
      runId: first.runId as string,
      requestId: first.requestId as string,
      requestedHostname: first.requestedHostname as string,
    };
    for (let index = 0; index < ATTRIBUTIONS.length; index += 1) {
      const result = input[index];
      if (!isRecord(result)) invalid();
      if (result.analysisId !== identity.analysisId || result.runId !== identity.runId ||
          result.requestId !== identity.requestId || result.requestedHostname !== identity.requestedHostname) invalid();
    }

    const byteLength = measureAggregatedBundleBytes(input);
    for (let offset = 0; offset < byteLength; offset += PUBLIC_AUDIT_CAPTURE_BUDGET_CHUNK_BYTES_V2) {
      dependencies.reserve(Math.min(PUBLIC_AUDIT_CAPTURE_BUDGET_CHUNK_BYTES_V2, byteLength - offset));
    }

    return dependencies.allocate(() => {
      const results = input.map((item, index) => parseCheckpoint(item, ATTRIBUTIONS[index]!));
      const branches = [aggregateBranch("reject", results), aggregateBranch("accept_withdraw", results)] as const;
      const navigationFacts = parsePublicAuditNavigationFactsV2({
        contractVersion: 2,
        ...identity,
        coverage: results.map(({ navigation }) => navigation.coverage),
        events: results.flatMap(({ navigation }) => navigation.events),
      });
      const captureComplete = branches.every(({ phases }) => phases.every(({ checkpoints, sources }) =>
        checkpoints.every(({ status }) => status === "complete") && SOURCE_NAMES.every((source) => sources[source] === "complete"))) &&
        navigationFacts.coverage.every(({ status }) => status === "complete");
      const captureCauseCode = captureComplete ? null : firstCaptureCause(results) ?? "capture_observation_incomplete";
      const deterministicFacts: PublicAuditCaptureDeterministicFactsV2 = parsePublicAuditCaptureDeterministicFactsV2({
        contractVersion: 2,
        ...identity,
        captureComplete,
        captureCauseCode,
        branches,
      });
      return createPublicAuditCaptureBundleFromParsedFactsV2(identity, deterministicFacts, navigationFacts);
    });
  } catch (error) {
    if (error instanceof Error && error.message === "capture_budget_exceeded") throw error;
    throw new Error("public_audit_capture_checkpoints_v2_invalid", { cause: error });
  }
}

function aggregateBranch<B extends PublicAuditCaptureBranchV2>(
  branch: B,
  results: readonly PublicAuditCaptureCheckpointResultV2[],
): PublicAuditCaptureBranchFactsV2<B> {
  const selected = results.filter((result) => result.branch === branch);
  const phases = [...new Set(selected.map(({ phase }) => phase))];
  const sequenceOffsets = { network: 0, document: 0, dns: 0, connection: 0 };
  const output = phases.map((phase) => {
    const checkpoints = selected.filter((result) => result.phase === phase);
    const sources = {} as SourceCoverage;
    const causes = {} as Record<SourceName, PublicAuditCaptureSourceCauseV2 | null>;
    for (const source of SOURCE_NAMES) {
      const causesAtCheckpoints = checkpoints.map(({ deterministic }) => deterministic.checkpoint.sourceCauses[source]);
      sources[source] = causesAtCheckpoints.every((cause) => cause === null) ? "complete" : "incomplete";
      const distinctCauses = [...new Set(causesAtCheckpoints.filter((cause): cause is PublicAuditCaptureSourceCauseV2 =>
        cause !== null))];
      causes[source] = distinctCauses.length === 0 ? null : distinctCauses.length === 1
        ? distinctCauses[0]!
        : "capture_observation_incomplete";
    }

    const rebased = rebasePhase(checkpoints, sequenceOffsets);
    const phaseFacts: PublicAuditCapturePhaseFactsV2 = {
      phase,
      checkpoints: checkpoints.map(({ deterministic }) => deterministic.checkpoint),
      sources,
      causes,
      events: rebased.events,
      dnsResolutions: rebased.dnsResolutions,
      tlsConnections: rebased.tlsConnections,
    };
    return phaseFacts;
  });
  return { branch, phases: output } as PublicAuditCaptureBranchFactsV2<B>;
}

type SequenceOffsets = { network: number; document: number; dns: number; connection: number };

function measureAggregatedBundleBytes(input: readonly unknown[]): number {
  const first = requireRecord(input[0]);
  const identity = {
    analysisId: first.analysisId,
    runId: first.runId,
    requestId: first.requestId,
    requestedHostname: first.requestedHostname,
  };
  const navigationFacts = measureObject([
    ["contractVersion", measureNumber(2)],
    ["analysisId", measureJsonValue(identity.analysisId)],
    ["runId", measureJsonValue(identity.runId)],
    ["requestId", measureJsonValue(identity.requestId)],
    ["requestedHostname", measureJsonValue(identity.requestedHostname)],
    ["coverage", measureArray(input, (row) => {
      const navigation = requireRecord(requireRecord(row).navigation);
      return measureJsonValue(navigation.coverage);
    })],
    ["events", measureNavigationEvents(input)],
  ]);
  let allComplete = true;
  for (let index = 0; index < input.length; index += 1) {
    const result = requireRecord(input[index]);
    const deterministic = requireRecord(result.deterministic);
    const checkpoint = requireRecord(deterministic.checkpoint);
    const sourceCauses = requireRecord(checkpoint.sourceCauses);
    const navigation = requireRecord(result.navigation);
    const coverage = requireRecord(navigation.coverage);
    if (checkpoint.status !== "complete" || coverage.status !== "complete" ||
        SOURCE_NAMES.some((source) => sourceCauses[source] !== null)) allComplete = false;
  }
  const globalCause = allComplete ? null : measureCaptureCause(input);
  const branches = measureArray(ATTRIBUTIONS, (attribution, index) => {
    const candidate = attribution as (typeof ATTRIBUTIONS)[number];
    if (!isFirstBranchIndex(index)) return null;
    return measureBranch(input, candidate.branch);
  }, true);
  const deterministicFacts = measureObject([
    ["contractVersion", measureNumber(2)],
    ["analysisId", measureJsonValue(identity.analysisId)],
    ["runId", measureJsonValue(identity.runId)],
    ["requestId", measureJsonValue(identity.requestId)],
    ["requestedHostname", measureJsonValue(identity.requestedHostname)],
    ["captureComplete", measureBoolean(allComplete)],
    ["captureCauseCode", measureJsonValue(globalCause)],
    ["branches", branches],
  ]);
  const bundle = measureObject([
    ["contractVersion", measureNumber(2)],
    ["analysisId", measureJsonValue(identity.analysisId)],
    ["runId", measureJsonValue(identity.runId)],
    ["requestId", measureJsonValue(identity.requestId)],
    ["requestedHostname", measureJsonValue(identity.requestedHostname)],
    ["deterministicFacts", deterministicFacts],
    ["navigationFacts", navigationFacts],
  ]);
  // The parsed immutable DTOs are retained in the returned bundle while their
  // pre-parser aggregate DTOs are still live during strict validation.
  return bundle + deterministicFacts + navigationFacts;
}

function measureBranch(input: readonly unknown[], branch: PublicAuditCaptureBranchV2): number {
  const phases = measureArray(ATTRIBUTIONS, (attribution, index) => {
    const candidate = attribution as (typeof ATTRIBUTIONS)[number];
    if (candidate.branch !== branch || isRepeatedPhase(index, branch, candidate.phase)) return null;
    return measurePhase(input, branch, candidate.phase);
  }, true);
  return measureObject([["branch", measureJsonValue(branch)], ["phases", phases]]);
}

function measurePhase(
  input: readonly unknown[],
  branch: PublicAuditCaptureBranchV2,
  phase: PublicAuditCapturePhaseV2,
): number {
  const offsets: SequenceOffsets = phaseOffsetsBefore(input, branch, phase);
  const checkpoints = measureArray(ATTRIBUTIONS, (attribution, index) => {
    const candidate = attribution as (typeof ATTRIBUTIONS)[number];
    if (candidate.branch !== branch || candidate.phase !== phase) return null;
    return measureJsonValue(requireRecord(requireRecord(input[index]).deterministic).checkpoint);
  }, true);
  const sources = measureObject(SOURCE_NAMES.map((source) => [source, measureJsonValue(
    phaseCause(input, branch, phase, source) === null ? "complete" : "incomplete",
  )] as const));
  const causes = measureObject(SOURCE_NAMES.map((source) => [source,
    measureJsonValue(phaseCause(input, branch, phase, source))] as const));
  const { events, dns, tls } = measurePhaseRows(input, branch, phase, offsets);
  return measureObject([
    ["phase", measureJsonValue(phase)], ["checkpoints", checkpoints], ["sources", sources],
    ["causes", causes], ["events", events], ["dnsResolutions", dns], ["tlsConnections", tls],
  ]);
}

function measurePhaseRows(input: readonly unknown[], branch: PublicAuditCaptureBranchV2,
  phase: PublicAuditCapturePhaseV2, offsets: SequenceOffsets): { events: number; dns: number; tls: number } {
  const events = new JsonArraySizer();
  const dns = new JsonArraySizer();
  const tls = new JsonArraySizer();
  for (let index = 0; index < input.length; index += 1) {
    const attribution = ATTRIBUTIONS[index]!;
    if (attribution.branch !== branch || attribution.phase !== phase) continue;
    const deterministic = requireRecord(requireRecord(input[index]).deterministic);
    let localNetworkMaximum = 0;
    let localDocumentMaximum = 0;
    let localDnsMaximum = 0;
    let localConnectionMaximum = 0;
    for (const raw of deterministic.events as unknown[]) {
      const event = requireRecord(raw);
      const encoded = measureAdjustedNumber(measureJsonValue(event), event, "sequence",
        offsets.network + numberField(event, "sequence"));
      const withDocument = measureAdjustedNullableNumber(encoded, event, "documentSequence", offsets.document);
      events.add(measureAdjustedNullableNumber(withDocument, event, "connectionSequence", offsets.connection));
      localNetworkMaximum = Math.max(localNetworkMaximum, numberField(event, "sequence"));
      localDocumentMaximum = Math.max(localDocumentMaximum, nullableNumber(event, "documentSequence"));
      localConnectionMaximum = Math.max(localConnectionMaximum, nullableNumber(event, "connectionSequence"));
    }
    for (const raw of deterministic.dnsResolutions as unknown[]) {
      const fact = requireRecord(raw);
      dns.add(measureAdjustedNumber(measureJsonValue(fact), fact, "sequence",
        offsets.dns + numberField(fact, "sequence")));
      localDnsMaximum = Math.max(localDnsMaximum, numberField(fact, "sequence"));
    }
    for (const raw of deterministic.tlsConnections as unknown[]) {
      const fact = requireRecord(raw);
      tls.add(measureAdjustedNumber(measureJsonValue(fact), fact, "connectionSequence",
        offsets.connection + numberField(fact, "connectionSequence")));
      localConnectionMaximum = Math.max(localConnectionMaximum, numberField(fact, "connectionSequence"));
    }
    offsets.network += localNetworkMaximum;
    offsets.document += localDocumentMaximum;
    offsets.dns += localDnsMaximum;
    offsets.connection += localConnectionMaximum;
  }
  return { events: events.finish(), dns: dns.finish(), tls: tls.finish() };
}

function measureNavigationEvents(input: readonly unknown[]): number {
  const events = new JsonArraySizer();
  let count = 0;
  for (const rawResult of input) {
    const navigation = requireRecord(requireRecord(rawResult).navigation);
    if (!Array.isArray(navigation.events) || navigation.events.length > 400) invalid();
    for (const event of navigation.events) {
      count += 1;
      if (count > 400) invalid();
      events.add(measureJsonValue(event));
    }
  }
  return events.finish();
}

function phaseOffsetsBefore(input: readonly unknown[], branch: PublicAuditCaptureBranchV2,
  phase: PublicAuditCapturePhaseV2): SequenceOffsets {
  const offsets: SequenceOffsets = { network: 0, document: 0, dns: 0, connection: 0 };
  for (let index = 0; index < input.length; index += 1) {
    const attribution = ATTRIBUTIONS[index]!;
    if (attribution.branch !== branch || attributionIndex(branch, phase) <= index) continue;
    const deterministic = requireRecord(requireRecord(input[index]).deterministic);
    offsets.network += maxSequence(deterministic.events, "sequence");
    offsets.document += maxSequence(deterministic.events, "documentSequence");
    offsets.dns += maxSequence(deterministic.dnsResolutions, "sequence");
    offsets.connection += Math.max(maxSequence(deterministic.events, "connectionSequence"),
      maxSequence(deterministic.tlsConnections, "connectionSequence"));
  }
  return offsets;
}

function attributionIndex(branch: PublicAuditCaptureBranchV2, phase: PublicAuditCapturePhaseV2): number {
  return ATTRIBUTIONS.findIndex((row) => row.branch === branch && row.phase === phase);
}

function maxSequence(rows: unknown, key: string): number {
  if (!Array.isArray(rows)) invalid();
  let maximum = 0;
  for (const row of rows) {
    const record = requireRecord(row);
    if (typeof record[key] === "number") maximum = Math.max(maximum, record[key] as number);
  }
  return maximum;
}

function phaseCause(input: readonly unknown[], branch: PublicAuditCaptureBranchV2,
  phase: PublicAuditCapturePhaseV2, source: SourceName): string | null {
  let firstCause: string | null = null;
  let differentCauses = false;
  for (let index = 0; index < input.length; index += 1) {
    const attribution = ATTRIBUTIONS[index]!;
    if (attribution.branch !== branch || attribution.phase !== phase) continue;
    const result = requireRecord(input[index]);
    const deterministic = requireRecord(result.deterministic);
    const checkpoint = requireRecord(deterministic.checkpoint);
    const cause = requireRecord(checkpoint.sourceCauses)[source];
    if (cause === null) continue;
    if (typeof cause !== "string") invalid();
    if (firstCause === null) firstCause = cause;
    else if (firstCause !== cause) differentCauses = true;
  }
  return differentCauses ? "capture_observation_incomplete" : firstCause;
}

function measureCaptureCause(input: readonly unknown[]): string {
  for (let index = 0; index < input.length; index += 1) {
    const result = requireRecord(input[index]);
    const deterministic = requireRecord(result.deterministic);
    const checkpoint = requireRecord(deterministic.checkpoint);
    if (checkpoint.causeCode !== null) return checkpoint.causeCode as string;
    const navigation = requireRecord(result.navigation);
    const coverage = requireRecord(navigation.coverage);
    if (coverage.causeCode !== null) return coverage.causeCode as string;
    const sourceCauses = requireRecord(checkpoint.sourceCauses);
    for (const source of SOURCE_NAMES) {
      const cause = sourceCauses[source];
      if (typeof cause === "string" && cause.startsWith("capture_")) return cause;
    }
  }
  return "capture_observation_incomplete";
}

function isFirstBranchIndex(index: number): boolean {
  return index === 0 || ATTRIBUTIONS[index]!.branch !== ATTRIBUTIONS[index - 1]!.branch;
}

function isRepeatedPhase(index: number, branch: PublicAuditCaptureBranchV2, phase: PublicAuditCapturePhaseV2): boolean {
  return ATTRIBUTIONS.slice(0, index).some((row) => row.branch === branch && row.phase === phase);
}

function measureArray(values: readonly unknown[], measureItem: (value: unknown, index: number) => number | null,
  skipNull = false): number {
  const counter = new JsonArraySizer();
  for (let index = 0; index < values.length; index += 1) {
    const byteLength = measureItem(values[index], index);
    if (byteLength === null && skipNull) continue;
    if (byteLength === null) invalid();
    counter.add(byteLength);
  }
  return counter.finish();
}

function measureObject(fields: readonly (readonly [string, number])[]): number {
  const counter = new JsonObjectSizer();
  for (const [key, byteLength] of fields) counter.add(key, byteLength);
  return counter.finish();
}

function measureAdjustedNullableNumber(currentBytes: number, row: Record<string, unknown>, key: string, offset: number): number {
  const original = row[key];
  if (original === null) return currentBytes;
  if (typeof original !== "number") invalid();
  if (offset + original > 400) invalid();
  return currentBytes + measureNumber(offset + original) - measureNumber(original);
}

function numberField(row: Record<string, unknown>, key: string): number {
  if (typeof row[key] !== "number") invalid();
  return row[key] as number;
}

function nullableNumber(row: Record<string, unknown>, key: string): number {
  const value = row[key];
  if (value === null) return 0;
  if (typeof value !== "number") invalid();
  return value;
}

function measureJsonValue(value: unknown, depth = 0): number {
  if (depth > 16) invalid();
  if (value === null) return 4;
  if (value === true) return 4;
  if (value === false) return 5;
  if (typeof value === "string") {
    if (!/^[\x20-\x7e]*$/u.test(value) || value.includes("\\") || value.includes('"')) invalid();
    return value.length + 2;
  }
  if (typeof value === "number") return measureNumber(value);
  if (Array.isArray(value)) {
    if (value.length > 400 || Object.getPrototypeOf(value) !== Array.prototype) invalid();
    return measureArray(value, (item) => measureJsonValue(item, depth + 1));
  }
  const record = requireRecord(value);
  const counter = new JsonObjectSizer();
  for (const key in record) {
    if (!Object.hasOwn(record, key)) continue;
    const descriptor = Object.getOwnPropertyDescriptor(record, key);
    if (!descriptor || !Object.hasOwn(descriptor, "value") || !/^[\x20-\x7e]+$/u.test(key)) invalid();
    counter.add(key, measureJsonValue(descriptor.value, depth + 1));
  }
  return counter.finish();
}

function measureAdjustedNumber(currentBytes: number, row: Record<string, unknown>, key: string, value: number): number {
  const original = row[key];
  if (typeof original !== "number" || value > 400) invalid();
  return currentBytes + measureNumber(value) - measureNumber(original);
}

function measureNumber(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0) invalid();
  let remaining = value;
  let digits = 1;
  while (remaining >= 10) { remaining = Math.floor(remaining / 10); digits += 1; }
  return digits;
}

function measureBoolean(value: boolean): number { return value ? 4 : 5; }

class JsonObjectSizer {
  private byteLength = 2;
  private count = 0;
  add(key: string, valueBytes: number): void {
    if (this.count > 0) this.byteLength += 1;
    this.byteLength += key.length + 3 + valueBytes;
    this.count += 1;
  }
  finish(): number { return this.byteLength; }
}

class JsonArraySizer {
  private byteLength = 2;
  private count = 0;
  add(valueBytes: number): void {
    if (this.count > 0) this.byteLength += 1;
    this.byteLength += valueBytes;
    this.count += 1;
  }
  finish(): number { return this.byteLength; }
}

function requireRecord(value: unknown): Record<string, unknown> {
  if (!isRecord(value) || Object.getPrototypeOf(value) !== Object.prototype) invalid();
  return value;
}

type SequenceCounters = { network: number; document: number; dns: number; connection: number };

function rebasePhase(
  checkpoints: readonly PublicAuditCaptureCheckpointResultV2[],
  counters: SequenceCounters,
): Pick<PublicAuditCapturePhaseFactsV2, "events" | "dnsResolutions" | "tlsConnections"> {
  const events: PublicAuditCaptureNetworkFactV2[] = [];
  const dnsResolutions: PublicAuditCaptureDnsFactV2[] = [];
  const tlsConnections: PublicAuditCaptureTlsFactV2[] = [];
  for (const result of checkpoints) {
    let localNetworkMaximum = 0;
    let localDocumentMaximum = 0;
    let localConnectionMaximum = 0;
    let localDnsMaximum = 0;
    let previousNetwork = 0;
    let previousDns = 0;
    for (const event of result.deterministic.events) {
      if (event.sequence <= previousNetwork) invalid();
      previousNetwork = event.sequence;
      localNetworkMaximum = Math.max(localNetworkMaximum, event.sequence);
      localDocumentMaximum = Math.max(localDocumentMaximum, event.documentSequence ?? 0);
      localConnectionMaximum = Math.max(localConnectionMaximum, event.connectionSequence ?? 0);
      events.push({ ...event, sequence: counters.network + event.sequence,
        documentSequence: event.documentSequence === null ? null : counters.document + event.documentSequence,
        connectionSequence: event.connectionSequence === null ? null : counters.connection + event.connectionSequence });
    }
    for (const dns of result.deterministic.dnsResolutions) {
      if (dns.sequence <= previousDns) invalid();
      previousDns = dns.sequence;
      localDnsMaximum = Math.max(localDnsMaximum, dns.sequence);
      dnsResolutions.push({ ...dns, sequence: counters.dns + dns.sequence });
    }
    for (const tls of result.deterministic.tlsConnections) {
      localConnectionMaximum = Math.max(localConnectionMaximum, tls.connectionSequence);
      tlsConnections.push({ ...tls, connectionSequence: counters.connection + tls.connectionSequence });
    }
    counters.network += localNetworkMaximum;
    counters.document += localDocumentMaximum;
    counters.dns += localDnsMaximum;
    counters.connection += localConnectionMaximum;
  }
  return { events, dnsResolutions, tlsConnections };
}

function firstCaptureCause(results: readonly PublicAuditCaptureCheckpointResultV2[]): PublicAuditCaptureCaptureCauseV2 | null {
  for (const result of results) {
    if (result.deterministic.checkpoint.causeCode !== null) return result.deterministic.checkpoint.causeCode;
    if (result.navigation.coverage.causeCode !== null) return result.navigation.coverage.causeCode;
    for (const source of SOURCE_NAMES) {
      const cause = result.deterministic.checkpoint.sourceCauses[source];
      if (cause?.startsWith("capture_")) return cause as PublicAuditCaptureCaptureCauseV2;
    }
  }
  return null;
}

function parseCheckpoint(value: unknown, expected: (typeof ATTRIBUTIONS)[number]): PublicAuditCaptureCheckpointResultV2 {
  if (!isRecord(value) || !exactKeys(value, ["contractVersion", "analysisId", "runId", "requestId", "requestedHostname",
    "branch", "phase", "checkpoint", "deterministic", "navigation"]) || value.contractVersion !== 2 ||
      value.branch !== expected.branch || value.phase !== expected.phase || value.checkpoint !== expected.checkpoint ||
      !isRecord(value.deterministic) || !exactKeys(value.deterministic,
        ["checkpoint", "events", "dnsResolutions", "tlsConnections"]) ||
      !isRecord(value.navigation) || !exactKeys(value.navigation, ["coverage", "events"])) invalid();
  if (!validUuid(value.analysisId) || !validUuid(value.runId) || !validUuid(value.requestId) ||
      value.analysisId === value.runId || value.analysisId === value.requestId || value.runId === value.requestId ||
      !isCanonicalHostname(value.requestedHostname)) invalid();
  const deterministic = value.deterministic;
  if (!isRecord(deterministic.checkpoint) || deterministic.checkpoint.checkpoint !== expected.checkpoint ||
      !isRecord(deterministic.checkpoint.sourceCauses) || !exactKeys(deterministic.checkpoint.sourceCauses, SOURCE_NAMES) ||
      !Array.isArray(deterministic.events) || deterministic.events.length > 400 ||
      !Array.isArray(deterministic.dnsResolutions) || deterministic.dnsResolutions.length > 400 ||
      !Array.isArray(deterministic.tlsConnections) || deterministic.tlsConnections.length > 400) invalid();
  for (const row of deterministic.events as unknown[]) {
    if (!isRecord(row) || row.branch !== expected.branch || row.checkpoint !== expected.checkpoint ||
        row.phaseAtStart !== expected.phase || row.observedAt !== deterministic.checkpoint.observedAt) invalid();
  }
  for (const row of deterministic.dnsResolutions as unknown[]) {
    if (!isRecord(row) || row.branch !== expected.branch || row.checkpoint !== expected.checkpoint ||
        row.observedAt !== deterministic.checkpoint.observedAt) invalid();
  }
  for (const row of deterministic.tlsConnections as unknown[]) {
    if (!isRecord(row) || row.branch !== expected.branch || row.checkpoint !== expected.checkpoint ||
        row.observedPhase !== expected.phase || row.observedAt !== deterministic.checkpoint.observedAt) invalid();
  }
  const navigation = value.navigation;
  if (!isRecord(navigation.coverage) || navigation.coverage.branch !== expected.branch ||
      navigation.coverage.phase !== expected.phase || navigation.coverage.checkpoint !== expected.checkpoint ||
      !Array.isArray(navigation.events) || navigation.events.length > 400) invalid();
  for (const row of navigation.events as unknown[]) {
    if (!isRecord(row) || row.branch !== expected.branch || row.phase !== expected.phase ||
        row.checkpoint !== expected.checkpoint) invalid();
  }
  return value as unknown as PublicAuditCaptureCheckpointResultV2;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function exactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  let count = 0;
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string" || !expected.includes(key)) return false;
    count += 1;
  }
  return count === expected.length;
}
function validUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(value);
}
function isCanonicalHostname(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try { return normalizeHostname(value) === value; } catch { return false; }
}
function invalid(): never {
  throw new Error("public_audit_capture_checkpoints_v2_invalid");
}
