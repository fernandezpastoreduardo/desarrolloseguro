import { describe, expect, it } from "vitest";
import type {
  PublicAuditCaptureCookieFactV2,
  PublicAuditCaptureThirdPartyRequestFactV2,
} from "./public-audit-browser-before-choice-facts-v2.js";
import {
  parsePublicAuditCaptureDeterministicFactsV2,
  type PublicAuditCaptureDeterministicFactsV2,
  type PublicAuditCapturePhaseFactsV2,
} from "./public-audit-capture-deterministic-facts-v2.js";

const ANALYSIS_ID = "123e4567-e89b-42d3-a456-426614174220";
const RUN_ID = "123e4567-e89b-42d3-a456-426614174221";
const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174222";
const BASE_TIME = "2026-12-11T10:00:00.000Z";

describe("public audit capture deterministic facts v2", () => {
  it("parses an exact two-branch capture with separated baselines and checkpoint-linked timestamps", () => {
    const input = validFacts();

    expect(parsePublicAuditCaptureDeterministicFactsV2(input)).toEqual(input);
  });

  it.each([
    { contractVersion: 1 },
    { analysisId: "not-a-uuid" },
    { runId: ANALYSIS_ID },
    { requestId: RUN_ID },
    { requestedHostname: "https://example.org/path" },
    { requestedHostname: "127.1" },
    { unexpectedPayload: "cookie=secret" },
    { captureComplete: true, captureCauseCode: "capture_timeout" },
    { captureComplete: false, captureCauseCode: null },
  ])("rejects malformed, crossed, or sensitive root data: %o", (override) => {
    expect(() => parsePublicAuditCaptureDeterministicFactsV2({ ...validFacts(), ...override }))
      .toThrow("public_audit_capture_deterministic_facts_v2_invalid");
  });

  it("requires both branches in their fixed order and rejects crossed phases", () => {
    const missingBranch = validFacts();
    missingBranch.branches.pop();
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(missingBranch)).toThrow();

    const duplicateBranch = validFacts();
    duplicateBranch.branches[1] = { ...duplicateBranch.branches[0] } as unknown as typeof duplicateBranch.branches[1];
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(duplicateBranch)).toThrow();

    const crossedPhase = validFacts();
    crossedPhase.branches[0].phases.push(emptyPhase("accepted", "10:00:09.000Z", "10:00:10.000Z"));
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(crossedPhase)).toThrow();
  });

  it("requires each branch's exact phase and checkpoint matrix", () => {
    const omittedCheckpoint = validFacts();
    omittedCheckpoint.branches[1].phases[2]!.checkpoints.pop();
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(omittedCheckpoint)).toThrow();

    const wrongCheckpoint = validFacts();
    wrongCheckpoint.branches[0].phases[1]!.checkpoints[0]!.checkpoint = "after_reload";
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(wrongCheckpoint)).toThrow();

    const otherBranchPlaceholder = validFacts();
    otherBranchPlaceholder.branches[0].phases.push(emptyPhase("after_withdrawal", "10:00:09.000Z", "10:00:10.000Z"));
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(otherBranchPlaceholder)).toThrow();
  });

  describe("browser load completeness of a phase", () => {
    it("rejects a pending third-party request when the browser load is complete", () => {
      const facts = validFacts();
      const before = facts.branches[0].phases[0]!;
      before.thirdPartyRequests = [{
        hostname: "ads.example.net", resourceType: "script", statusCode: null, outcome: "pending",
        hasIdentifierParam: false, recognition: null, observedAt: before.checkpoints[0]!.observedAt!,
      }];
      expect(() => parsePublicAuditCaptureDeterministicFactsV2(facts)).toThrow("public_audit_capture_deterministic_facts_v2_invalid");
    });

    it("accepts a pending third-party request when the browser load is incomplete and publishes the flag", () => {
      const facts = validFacts();
      const before = facts.branches[0].phases[0]!;
      before.browserLoadComplete = false;
      before.thirdPartyRequests = [{
        hostname: "ads.example.net", resourceType: "script", statusCode: null, outcome: "pending",
        hasIdentifierParam: false, recognition: null, observedAt: before.checkpoints[0]!.observedAt!,
      }];
      const parsed = parsePublicAuditCaptureDeterministicFactsV2(facts);
      expect(parsed.branches[0].phases[0]!.browserLoadComplete).toBe(false);
      expect(parsed.branches[0].phases[0]!.thirdPartyRequests[0]!.outcome).toBe("pending");
    });

    it("treats a bundle without the field as complete, so pending facts stay rejected", () => {
      const facts = validFacts();
      const before = facts.branches[0].phases[0]! as Partial<PublicAuditCapturePhaseFactsV2>;
      delete before.browserLoadComplete;
      before.thirdPartyRequests = [{
        hostname: "ads.example.net", resourceType: "script", statusCode: null, outcome: "pending",
        hasIdentifierParam: false, recognition: null, observedAt: facts.branches[0].phases[0]!.checkpoints[0]!.observedAt!,
      }];
      expect(() => parsePublicAuditCaptureDeterministicFactsV2(facts)).toThrow("public_audit_capture_deterministic_facts_v2_invalid");
      const withoutPending = validFacts();
      delete (withoutPending.branches[0].phases[0] as Partial<PublicAuditCapturePhaseFactsV2>).browserLoadComplete;
      expect(parsePublicAuditCaptureDeterministicFactsV2(withoutPending).branches[0].phases[0]!.browserLoadComplete).toBe(true);
    });

    it("rejects a non-boolean flag", () => {
      const facts = validFacts();
      (facts.branches[0].phases[0] as unknown as { browserLoadComplete: unknown }).browserLoadComplete = "false";
      expect(() => parsePublicAuditCaptureDeterministicFactsV2(facts)).toThrow("public_audit_capture_deterministic_facts_v2_invalid");
    });
  });

  it("requires canonical timestamps and a nondecreasing sequential timeline", () => {
    const invalidDate = validFacts();
    invalidDate.branches[0].phases[0]!.checkpoints[0]!.observedAt = "2026-02-31T10:00:00.000Z";
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(invalidDate)).toThrow();

    const reversedWithinBranch = validFacts();
    // Inside accept_withdraw: the accepted after_action is earlier than the before_consent initial that precedes it.
    reversedWithinBranch.branches[1].phases[1]!.checkpoints[0]!.observedAt = "2026-12-11T09:00:00.000Z";
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(reversedWithinBranch)).toThrow();

    const sameSnapshotEvents = validFacts();
    sameSnapshotEvents.branches[0].phases[0]!.events = [networkEvent(1), networkEvent(2)];
    expect(parsePublicAuditCaptureDeterministicFactsV2(sameSnapshotEvents).branches[0].phases[0]!.events)
      .toHaveLength(2);
  });

  it("keeps the timeline inside each branch: within-branch decreasing order is invalid", () => {
    const decreasingInsideReject = validFacts();
    decreasingInsideReject.branches[0].phases[1]!.checkpoints[0]!.observedAt = "2026-12-11T09:59:59.000Z";
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(decreasingInsideReject)).toThrow();
  });

  it("accepts a reject after_action later than the accept_withdraw baseline it shares (no cross-branch order)", () => {
    // The accept_withdraw branch reuses the single baseline observation (10:00:02), taken before the click (10:00:05).
    const sharedBaselineBeforeClick = validFacts();
    sharedBaselineBeforeClick.branches[0].phases[1]!.checkpoints[0]!.observedAt = "2026-12-11T10:00:05.000Z";
    const parsed = parsePublicAuditCaptureDeterministicFactsV2(sharedBaselineBeforeClick);
    expect(parsed.branches[0].phases[1]!.checkpoints[0]!.observedAt).toBe("2026-12-11T10:00:05.000Z");
    expect(parsed.branches[1].phases[0]!.checkpoints[0]!.observedAt).toBe("2026-12-11T10:00:02.000Z");
  });

  it("binds events, DNS and TLS evidence to the enclosing branch, phase, checkpoint, and time", () => {
    const wrongBranchEvent = validFacts();
    wrongBranchEvent.branches[0].phases[0]!.events = [{ ...networkEvent(1), branch: "accept_withdraw" }];
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(wrongBranchEvent)).toThrow();

    const wrongPhaseEvent = validFacts();
    wrongPhaseEvent.branches[0].phases[0]!.events = [{ ...networkEvent(1), phaseAtStart: "accepted" }];
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(wrongPhaseEvent)).toThrow();

    const wrongTimeEvent = validFacts();
    wrongTimeEvent.branches[0].phases[0]!.events = [{ ...networkEvent(1), observedAt: "2026-12-11T10:00:00.001Z" }];
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(wrongTimeEvent)).toThrow();

    const wrongDnsTime = validFacts();
    wrongDnsTime.branches[0].phases[0]!.dnsResolutions = [{ ...dnsFact(1), observedAt: "2026-12-11T10:00:00.001Z" }];
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(wrongDnsTime)).toThrow();

    const wrongTlsCheckpoint = validFacts();
    wrongTlsCheckpoint.branches[0].phases[0]!.tlsConnections = [{ ...tlsFact(1), checkpoint: "after_action" }];
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(wrongTlsCheckpoint)).toThrow();
  });

  it("requires a closed normalized HTTP method on every network fact", () => {
    const missingMethod = validFacts();
    const event: Partial<ReturnType<typeof networkEvent>> = { ...networkEvent(1) };
    delete event.method;
    missingMethod.branches[0].phases[0]!.events = [event as never];
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(missingMethod)).toThrow();

    const invalidMethod = validFacts();
    invalidMethod.branches[0].phases[0]!.events = [{ ...networkEvent(1), method: "POST /secret?x=1" } as never];
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(invalidMethod)).toThrow();

    const otherMethod = validFacts();
    otherMethod.branches[0].phases[0]!.events = [{ ...networkEvent(1), method: "OTHER" }];
    expect(parsePublicAuditCaptureDeterministicFactsV2(otherMethod)
      .branches[0].phases[0]!.events[0]?.method).toBe("OTHER");
  });

  it("retains source-specific TLS evidence from an incomplete checkpoint when its timestamp is known", () => {
    const input = validFacts();
    const baseline = input.branches[0].phases[0]!;
    baseline.tlsConnections = [tlsFact(1)];
    baseline.checkpoints[0] = {
      checkpoint: "initial", status: "incomplete", observedAt: BASE_TIME,
      causeCode: "capture_observation_incomplete",
      sourceCauses: { network: "http_metadata_unavailable", dns: null, tls: null, headers: null },
    };
    baseline.sources.network = "incomplete";
    baseline.causes.network = "http_metadata_unavailable";
    input.captureComplete = false;
    input.captureCauseCode = "capture_observation_incomplete";

    const parsed = parsePublicAuditCaptureDeterministicFactsV2(input);
    expect(parsed.branches[0].phases[0]!.tlsConnections).toHaveLength(1);
    expect(parsed.branches[0].phases[0]!.checkpoints[0]!.status).toBe("incomplete");
  });

  it("allows a delayed response only in the same or a later phase of its branch", () => {
    const laterResponse = validFacts();
    laterResponse.branches[1].phases[1]!.events = [{
      ...networkEvent(1),
      branch: "accept_withdraw",
      phaseAtStart: "accepted",
      checkpoint: "after_action",
      responsePhase: "after_withdrawal",
      observedAt: "2026-12-11T10:00:03.000Z",
    }];
    expect(parsePublicAuditCaptureDeterministicFactsV2(laterResponse).branches[1].phases[1]!.events)
      .toHaveLength(1);

    const wrongBranchPhase = validFacts();
    wrongBranchPhase.branches[0].phases[0]!.events = [{
      ...networkEvent(1), responsePhase: "after_withdrawal",
    }];
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(wrongBranchPhase)).toThrow();

    const earlierPhase = validFacts();
    earlierPhase.branches[1].phases[2]!.events = [{
      ...networkEvent(1, "rejected", "after_action"),
      branch: "accept_withdraw",
      phaseAtStart: "after_withdrawal",
      responsePhase: "accepted",
      observedAt: "2026-12-11T10:00:05.000Z",
    }];
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(earlierPhase)).toThrow();
  });

  it("enforces branch-wide source caps and strictly increasing sequences per checkpoint", () => {
    const duplicateNetworkSequence = validFacts();
    duplicateNetworkSequence.branches[0].phases[0]!.events = [networkEvent(1), networkEvent(1)];
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(duplicateNetworkSequence)).toThrow();

    const resetNetworkSequence = validFacts();
    resetNetworkSequence.branches[0].phases[0]!.events = [networkEvent(1)];
    resetNetworkSequence.branches[0].phases[1]!.events = [networkEvent(1, "rejected", "after_action")];
    expect(parsePublicAuditCaptureDeterministicFactsV2(resetNetworkSequence).branches[0].phases
      .flatMap(({ events }) => events).map(({ sequence }) => sequence)).toEqual([1, 1]);

    const resetAcrossCheckpoints = validFacts();
    const accepted = resetAcrossCheckpoints.branches[1].phases[1]!;
    accepted.events = [
      { ...networkEvent(1), branch: "accept_withdraw", phaseAtStart: "accepted", responsePhase: "accepted",
        checkpoint: "after_action", observedAt: "2026-12-11T10:00:03.000Z" },
      { ...networkEvent(1), branch: "accept_withdraw", phaseAtStart: "accepted", responsePhase: "accepted",
        checkpoint: "after_reload", observedAt: "2026-12-11T10:00:04.000Z" },
    ];
    expect(parsePublicAuditCaptureDeterministicFactsV2(resetAcrossCheckpoints).branches[1].phases[1]!.events
      .map(({ sequence, documentSequence, connectionSequence }) => [sequence, documentSequence, connectionSequence]))
      .toEqual([[1, 1, 1], [1, 1, 1]]);

    const duplicateDnsSequence = validFacts();
    duplicateDnsSequence.branches[0].phases[0]!.dnsResolutions = [dnsFact(3), dnsFact(3)];
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(duplicateDnsSequence)).toThrow();

    const resetDnsSequence = validFacts();
    resetDnsSequence.branches[0].phases[0]!.dnsResolutions = [dnsFact(1)];
    resetDnsSequence.branches[0].phases[1]!.dnsResolutions = [{
      ...dnsFact(1), checkpoint: "after_action", observedAt: "2026-12-11T10:00:01.000Z",
    }];
    expect(parsePublicAuditCaptureDeterministicFactsV2(resetDnsSequence).branches[0].phases
      .flatMap(({ dnsResolutions }) => dnsResolutions).map(({ sequence }) => sequence)).toEqual([1, 1]);

    const overBudget = validFacts();
    overBudget.branches[0].phases[0]!.events = Array.from({ length: 401 }, (_, index) => networkEvent(index + 1));
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(overBudget)).toThrow();
  });

  it("validates DNS answer bounds and failure nullability", () => {
    const noAddresses = validFacts();
    noAddresses.branches[0].phases[0]!.dnsResolutions = [{ ...dnsFact(1), aRecordCount: 0, aaaaRecordCount: 0 }];
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(noAddresses)).toThrow();

    const oversizedAnswers = validFacts();
    oversizedAnswers.branches[0].phases[0]!.dnsResolutions = [{ ...dnsFact(1), aRecordCount: 33 }];
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(oversizedAnswers)).toThrow();

    const failedWithCounts = validFacts();
    failedWithCounts.branches[0].phases[0]!.dnsResolutions = [{
      ...dnsFact(1), status: "resolution_failed", aRecordCount: 1, aaaaRecordCount: 0,
      addressClass: "unknown", authorization: "blocked",
    }];
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(failedWithCounts)).toThrow();
  });

  it("rejects unsupported status codes, malformed redirects, and sensitive fields or values", () => {
    const badStatus = validFacts();
    badStatus.branches[0].phases[0]!.events = [{ ...networkEvent(1), statusCode: 99 }];
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(badStatus)).toThrow();

    const badRedirect = validFacts();
    badRedirect.branches[0].phases[0]!.events = [{
      ...networkEvent(1), statusCode: 302,
      redirect: { toHostname: "example.net", toScheme: "https", followed: true, location: "/?token=x" },
    } as never];
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(badRedirect)).toThrow();

    const rawPayload = validFacts();
    rawPayload.branches[0].phases[0]!.events = [{ ...networkEvent(1), body: "cookie=secret" } as never];
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(rawPayload)).toThrow();

    const urlInHostname = validFacts();
    urlInHostname.branches[0].phases[0]!.events = [{ ...networkEvent(1), hostname: "example.org/path" }];
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(urlInHostname)).toThrow();
  });

  it("accepts source-incomplete coverage with an allowlisted cause but never a free-form cause", () => {
    const incomplete = validFacts();
    incomplete.captureComplete = false;
    incomplete.captureCauseCode = "capture_budget_exceeded";
    incomplete.branches[0].phases[0]!.checkpoints[0] = {
      checkpoint: "initial", status: "incomplete", observedAt: null, causeCode: "capture_budget_exceeded",
      sourceCauses: { network: "capture_budget_exceeded", dns: null, tls: null, headers: null },
    };
    incomplete.branches[0].phases[0]!.sources.network = "incomplete";
    incomplete.branches[0].phases[0]!.causes.network = "capture_budget_exceeded";
    expect(parsePublicAuditCaptureDeterministicFactsV2(incomplete).captureComplete).toBe(false);

    incomplete.branches[0].phases[0]!.causes.network = "capture failed: body contained token" as never;
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(incomplete)).toThrow();
  });

  it("preserves distinct per-checkpoint source causes and validates the generic phase summary", () => {
    const facts = validFacts();
    const accepted = facts.branches[1].phases[1]!;
    accepted.checkpoints[0]!.sourceCauses.dns = "dns_metadata_unavailable";
    accepted.checkpoints[1]!.sourceCauses.dns = "dns_observation_limit_exceeded";
    accepted.sources.dns = "incomplete";
    accepted.causes.dns = "capture_observation_incomplete";
    facts.captureComplete = false;
    facts.captureCauseCode = "capture_observation_incomplete";

    const parsed = parsePublicAuditCaptureDeterministicFactsV2(facts);
    expect(parsed.branches[1].phases[1]?.checkpoints.map(({ sourceCauses }) => sourceCauses.dns)).toEqual([
      "dns_metadata_unavailable", "dns_observation_limit_exceeded",
    ]);
    expect(parsed.branches[1].phases[1]?.causes.dns).toBe("capture_observation_incomplete");

    accepted.causes.dns = "dns_metadata_unavailable";
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(facts)).toThrow();
  });

  it("accepts a headers observation cause only in the headers source and keeps the legacy headers cause", () => {
    const facts = validFacts();
    const phase = facts.branches[0].phases[0]!;
    phase.checkpoints[0] = {
      checkpoint: "initial", status: "incomplete", observedAt: null, causeCode: "capture_observation_incomplete",
      sourceCauses: { network: null, dns: null, tls: null, headers: "headers_redirect_path_not_observed" },
    };
    phase.sources.headers = "incomplete";
    phase.causes.headers = "headers_redirect_path_not_observed";
    facts.captureComplete = false;
    facts.captureCauseCode = "capture_observation_incomplete";
    expect(parsePublicAuditCaptureDeterministicFactsV2(facts).branches[0].phases[0]?.causes.headers)
      .toBe("headers_redirect_path_not_observed");

    phase.checkpoints[0]!.sourceCauses = { network: null, dns: null, tls: null, headers: "headers_metadata_unavailable" };
    phase.causes.headers = "headers_metadata_unavailable";
    expect(parsePublicAuditCaptureDeterministicFactsV2(facts).branches[0].phases[0]?.causes.headers)
      .toBe("headers_metadata_unavailable");

    const misplaced = (cause: string) => {
      const crossed = validFacts();
      crossed.captureComplete = false;
      crossed.captureCauseCode = "capture_observation_incomplete";
      const crossedPhase = crossed.branches[0].phases[0]!;
      crossedPhase.checkpoints[0] = {
        checkpoint: "initial", status: "incomplete", observedAt: null, causeCode: "capture_observation_incomplete",
        sourceCauses: { network: null, dns: null, tls: cause as never, headers: null },
      };
      crossedPhase.sources.tls = "incomplete";
      crossedPhase.causes.tls = cause as never;
      return crossed;
    };
    expect(parsePublicAuditCaptureDeterministicFactsV2(misplaced("tls_validation_failed")).captureComplete).toBe(false);
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(misplaced("headers_tls_handshake_failed"))).toThrow();
  });

  it("carries before-choice browser facts only in the initial before_consent phase of each branch", () => {
    const facts = validFacts();
    facts.branches[0].phases[0]!.cookies = [{
      name: "session_pref", domain: "example.org", secure: true, httpOnly: false, sameSite: "lax",
      session: false, setBy: "http_response", firstParty: true, recognition: null, observedAt: BASE_TIME,
    }];
    facts.branches[0].phases[0]!.thirdPartyRequests = [{
      hostname: "cdn.example.net", resourceType: "script", statusCode: 200, outcome: "completed",
      hasIdentifierParam: true, recognition: { catalogVersion: "2026.12.01", origin: "seed", providerId: null, category: "unclassified_tracker" },
      observedAt: BASE_TIME,
    }];
    const parsed = parsePublicAuditCaptureDeterministicFactsV2(facts);
    expect(parsed.branches[0].phases[0]!.cookies).toHaveLength(1);
    expect(parsed.branches[0].phases[0]!.thirdPartyRequests[0]?.hasIdentifierParam).toBe(true);

    const acceptedPhase = validFacts();
    acceptedPhase.branches[1].phases[1]!.webStorage = [{
      storageKind: "local_storage", keyName: "theme", hostname: "example.org", recognition: null, observedAt: "2026-12-11T10:00:03.000Z",
    }];
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(acceptedPhase)).toThrow();

    const missingList = validFacts() as unknown as { branches: Array<{ phases: Array<Record<string, unknown>> }> };
    delete missingList.branches[0]!.phases[0]!.webStorage;
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(missingList)).toThrow();
  });

  it("carries browser facts in the rejected phase only at its after_action timestamp, with its own load flag", () => {
    const rejectedCookie = (observedAt: string): PublicAuditCaptureCookieFactV2 => ({
      name: "session_pref", domain: "example.org", secure: true, httpOnly: false, sameSite: "lax",
      session: false, setBy: "http_response", firstParty: true, recognition: null, observedAt,
    });
    const pendingThird = (observedAt: string): PublicAuditCaptureThirdPartyRequestFactV2 => ({
      hostname: "cdn.example.net", resourceType: "script", statusCode: null, outcome: "pending",
      hasIdentifierParam: false, recognition: null, observedAt,
    });

    const valid = validFacts();
    valid.branches[0].phases[1]!.cookies = [rejectedCookie("2026-12-11T10:00:01.000Z")];
    const parsed = parsePublicAuditCaptureDeterministicFactsV2(valid);
    expect(parsed.branches[0].phases[1]!.cookies).toHaveLength(1);

    const wrongTime = validFacts();
    wrongTime.branches[0].phases[1]!.cookies = [rejectedCookie(BASE_TIME)];
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(wrongTime)).toThrow();

    const pendingComplete = validFacts();
    pendingComplete.branches[0].phases[1]!.thirdPartyRequests = [pendingThird("2026-12-11T10:00:01.000Z")];
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(pendingComplete)).toThrow();

    const pendingIncomplete = validFacts();
    pendingIncomplete.branches[0].phases[1]!.thirdPartyRequests = [pendingThird("2026-12-11T10:00:01.000Z")];
    pendingIncomplete.branches[0].phases[1]!.browserLoadComplete = false;
    expect(parsePublicAuditCaptureDeterministicFactsV2(pendingIncomplete).branches[0].phases[1]!.thirdPartyRequests).toHaveLength(1);

    const acceptedAfterAction = validFacts();
    acceptedAfterAction.branches[1].phases[1]!.cookies = [rejectedCookie("2026-12-11T10:00:03.000Z")];
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(acceptedAfterAction)).toThrow();
  });
});

function validFacts(): PublicAuditCaptureDeterministicFactsV2 {
  const rejectPhases = [
    emptyPhase("before_consent", BASE_TIME, BASE_TIME),
    emptyPhase("rejected", "2026-12-11T10:00:01.000Z", "2026-12-11T10:00:01.000Z"),
  ];
  const acceptWithdrawPhases = [
    emptyPhase("before_consent", "2026-12-11T10:00:02.000Z", "2026-12-11T10:00:02.000Z"),
    emptyPhase("accepted", "2026-12-11T10:00:03.000Z", "2026-12-11T10:00:04.000Z"),
    emptyPhase("after_withdrawal", "2026-12-11T10:00:05.000Z", "2026-12-11T10:00:06.000Z"),
  ];
  return {
    contractVersion: 2,
    analysisId: ANALYSIS_ID,
    runId: RUN_ID,
    requestId: REQUEST_ID,
    requestedHostname: "example.org",
    captureComplete: true,
    captureCauseCode: null,
    branches: [
      { branch: "reject", phases: rejectPhases },
      { branch: "accept_withdraw", phases: acceptWithdrawPhases },
    ],
  };
}

function emptyPhase(
  phase: PublicAuditCaptureDeterministicFactsV2["branches"][number]["phases"][number]["phase"],
  ...times: string[]
): PublicAuditCapturePhaseFactsV2 {
  const checkpointNames: readonly PublicAuditCapturePhaseFactsV2["checkpoints"][number]["checkpoint"][] = phase === "before_consent" ? ["initial"]
    : phase === "rejected" ? ["after_action"]
      : ["after_action", "after_reload"];
  return {
    phase,
    checkpoints: checkpointNames.map((checkpoint, index) => ({
      checkpoint,
      status: "complete" as const,
      observedAt: times[index]!,
      causeCode: null,
      sourceCauses: { network: null, dns: null, tls: null, headers: null },
    })),
    sources: { network: "complete" as const, dns: "complete" as const, tls: "complete" as const, headers: "complete" as const },
    causes: { network: null, dns: null, tls: null, headers: null },
    browserLoadComplete: true,
    events: [],
    dnsResolutions: [],
    tlsConnections: [],
    cookies: [],
    webStorage: [],
    thirdPartyRequests: [],
  };
}

function networkEvent(
  sequence: number,
  phaseAtStart: "before_consent" | "rejected" = "before_consent",
  checkpoint: "initial" | "after_action" = "initial",
) {
  return {
    branch: "reject" as const,
    sequence,
    documentSequence: sequence,
    connectionSequence: 1,
    phaseAtStart,
    checkpoint,
    responsePhase: phaseAtStart,
    hostname: "example.org",
    scheme: "https" as const,
    method: "GET" as const,
    resourceType: "document" as const,
    isMainDocument: true,
    outcome: "completed" as const,
    statusCode: 200,
    redirect: null,
    securityHeaders: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: true },
    observedAt: phaseAtStart === "before_consent" ? BASE_TIME : "2026-12-11T10:00:01.000Z",
  };
}

function dnsFact(sequence: number) {
  return {
    branch: "reject" as const,
    sequence,
    checkpoint: "initial" as const,
    hostname: "example.org",
    status: "resolved" as const,
    aRecordCount: 1,
    aaaaRecordCount: 0,
    addressClass: "all_public" as const,
    authorization: "authorized" as const,
    observedAt: BASE_TIME,
  };
}

function tlsFact(connectionSequence: number) {
  return {
    branch: "reject" as const,
    connectionSequence,
    hostname: "example.org",
    observedPhase: "before_consent" as const,
    checkpoint: "initial" as const,
    protocol: "TLSv1.3" as const,
    certificate: "valid" as const,
    hostnameMatch: "match" as const,
    observedAt: BASE_TIME,
  };
}
