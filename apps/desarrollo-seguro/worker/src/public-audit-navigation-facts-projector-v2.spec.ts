import { describe, expect, it } from "vitest";
import {
  parsePublicAuditNavigationEventsV1,
  type PublicAuditNavigationEventsV1,
} from "@desarrolloseguro/core";
import { projectPublicAuditNavigationFactsToEventsV1 } from "./public-audit-navigation-facts-projector-v2.js";
import type { PublicAuditNavigationFactsV2 } from "./public-audit-navigation-facts-capture-v2.js";

const STARTED_AT = "2026-12-11T10:00:00.000Z";
const COMPLETED_AT = "2026-12-11T10:01:00.000Z";
const IDENTITY = {
  contractVersion: 2 as const,
  analysisId: "123e4567-e89b-42d3-a456-426614174030",
  runId: "123e4567-e89b-42d3-a456-426614174031",
  requestId: "123e4567-e89b-42d3-a456-426614174032",
  requestedHostname: "example.org",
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

describe("public audit navigation facts v2 projector", () => {
  it("projects two independent baselines, a followed redirect, a JS navigation and 404/5xx responses", () => {
    const facts = completeFacts();
    const baseline = facts.events.find((event) => event.branch === "reject" && event.kind === "requested_document");
    const baseTime = baseline?.observedAt;
    if (!baseline || baseline.kind !== "requested_document" || !baseTime) throw new Error("fixture_baseline_missing");
    baseline.statusCode = 302;
    baseline.responseObservedAt = addMilliseconds(baseTime, 2);
    facts.events.push(
      {
        ...attribution("reject", "before_consent", "initial"), sequence: 2, kind: "http_redirect",
        observedAt: addMilliseconds(baseTime, 3), responseObservedAt: addMilliseconds(baseTime, 3),
        destinationStatusCode: 404, destinationObservedAt: addMilliseconds(baseTime, 8),
        fromHostname: "example.org", fromScheme: "https", toHostname: "landing.example.net", toScheme: "https",
        statusCode: 302, initiatorType: null, sourceSequence: 1, destinationSequence: 2,
      },
      {
        ...attribution("reject", "before_consent", "initial"), sequence: 3, kind: "document_navigation",
        observedAt: addMilliseconds(baseTime, 10), responseObservedAt: addMilliseconds(baseTime, 12),
        destinationStatusCode: null, destinationObservedAt: null,
        fromHostname: "landing.example.net", fromScheme: "https", toHostname: "script.example.org", toScheme: "https",
        statusCode: 503, initiatorType: "script", sourceSequence: 2, destinationSequence: 3,
      },
    );
    facts.coverage = facts.coverage.map((row) => row.branch === "reject" && row.phase === "before_consent"
      ? { ...row, status: "complete", causeCode: null }
      : row);
    const ids = idsFrom(1);

    const result = projectPublicAuditNavigationFactsToEventsV1({
      facts,
      startedAt: STARTED_AT,
      completedAt: COMPLETED_AT,
      createId: ids,
    });

    expect(result.requestedNavigations).toHaveLength(7);
    const reject = result.requestedNavigations.find((row) => row.branch === "reject");
    const accepted = result.requestedNavigations.find((row) => row.branch === "accept_withdraw");
    expect(reject).toMatchObject({
      requestedDocumentHostname: "example.org", requestedDocumentStatusCode: 302,
      requestedDocumentObservedAt: addMilliseconds(baseTime, 2), requestedDocumentScheme: "https",
      finalHostname: "script.example.org", finalScheme: "https",
    });
    expect(accepted).toMatchObject({ requestedDocumentHostname: "example.org", requestedDocumentStatusCode: 200 });
    expect(result.redirectChain).toEqual([expect.objectContaining({
      navigationId: reject?.navigationId, sequence: 2, fromHostname: "example.org", toHostname: "landing.example.net",
      statusCode: 302, destinationStatusCode: 404, destinationObservedAt: addMilliseconds(baseTime, 8),
    })]);
    expect(result.documentNavigations).toEqual([expect.objectContaining({
      navigationId: reject?.navigationId, sequence: 3, fromHostname: "landing.example.net", toHostname: "script.example.org",
      responseStatusCode: 503, initiatorType: "script", observedAt: addMilliseconds(baseTime, 10),
    })]);
    expect(parsePublicAuditNavigationEventsV1(result, { requestedHostname: "example.org", startedAt: STARTED_AT, completedAt: COMPLETED_AT }))
      .toEqual(result);
  });

  it("keeps a redirect with no destination response unresolved and does not infer a final host", () => {
    const facts = completeFacts();
    const first = requireEvent(facts, "reject", "before_consent", "initial");
    const time = first.observedAt;
    first.statusCode = 302;
    first.responseObservedAt = addMilliseconds(time, 2);
    facts.events.push({
      ...attribution("reject", "before_consent", "initial"), sequence: 2, kind: "http_redirect",
      observedAt: addMilliseconds(time, 3), responseObservedAt: addMilliseconds(time, 3),
      destinationStatusCode: null, destinationObservedAt: null,
      fromHostname: "example.org", fromScheme: "https", toHostname: "unanswered.example.net", toScheme: "https",
      statusCode: 302, initiatorType: null, sourceSequence: 1, destinationSequence: 2,
    });
    facts.coverage = facts.coverage.map((row) => row.branch === "reject" && row.phase === "before_consent"
      ? { ...row, status: "incomplete", causeCode: "capture_observation_incomplete" }
      : row);

    const result = project(facts);
    const reject = result.requestedNavigations.find((row) => row.branch === "reject")!;
    expect(reject.finalHostname).toBeNull();
    expect(reject.finalScheme).toBeNull();
    expect(result.redirectChain[0]).toMatchObject({
      toHostname: "unanswered.example.net", destinationStatusCode: null, destinationObservedAt: null,
    });
    expect(parsePublicAuditNavigationEventsV1(result, { requestedHostname: "example.org", startedAt: STARTED_AT, completedAt: COMPLETED_AT }))
      .toEqual(result);
  });

  it("preserves mandatory baseline attempts as unanswered when their CDP event is absent", () => {
    const facts = emptyFacts();
    const result = project(facts);
    expect(result.requestedNavigations).toEqual([
      expect.objectContaining({ branch: "reject", phase: "before_consent", checkpoint: "initial",
        requestedDocumentHostname: "example.org", requestedDocumentScheme: "https",
        requestedDocumentStatusCode: null, requestedDocumentObservedAt: null, finalHostname: null, finalScheme: null }),
      expect.objectContaining({ branch: "accept_withdraw", phase: "before_consent", checkpoint: "initial",
        requestedDocumentHostname: "example.org", requestedDocumentScheme: "https",
        requestedDocumentStatusCode: null, requestedDocumentObservedAt: null, finalHostname: null, finalScheme: null }),
    ]);
    expect(result.redirectChain).toEqual([]);
    expect(result.documentNavigations).toEqual([]);
  });

  it("does not create a navigation for an incomplete later checkpoint with no document request", () => {
    const facts = completeFacts();
    facts.coverage = facts.coverage.map((row) => row.branch === "reject" && row.phase === "rejected"
      ? { ...row, status: "incomplete", causeCode: "capture_observation_incomplete" }
      : row);
    facts.events = facts.events.filter((row) => !(row.branch === "reject" && row.phase === "rejected"));
    const result = project(facts);
    expect(result.requestedNavigations).toHaveLength(6);
    expect(result.requestedNavigations.some(({ phase }) => phase === "rejected")).toBe(false);
  });

  it("rejects transitions whose source sequence cannot be represented by the previous transition", () => {
    const facts = completeFacts();
    const first = requireEvent(facts, "reject", "before_consent", "initial");
    first.statusCode = 302;
    first.responseObservedAt = addMilliseconds(first.observedAt, 2);
    facts.events.push({
      ...attribution("reject", "before_consent", "initial"), sequence: 2, kind: "document_navigation",
      observedAt: addMilliseconds(first.observedAt, 3), responseObservedAt: addMilliseconds(first.observedAt, 4),
      destinationStatusCode: null, destinationObservedAt: null,
      fromHostname: "example.org", fromScheme: "https", toHostname: "other.example.net", toScheme: "https",
      statusCode: 200, initiatorType: "unknown", sourceSequence: 77, destinationSequence: 2,
    });
    expect(() => project(facts)).toThrow("public_audit_navigation_facts_projector_v2_invalid");
  });

  it("fails closed on invalid generated IDs, out-of-run timestamps, and unrepresentable raw fields", () => {
    const invalidId = projectOptions(completeFacts(), () => "not-a-uuid");
    expect(() => projectPublicAuditNavigationFactsToEventsV1(invalidId)).toThrow("public_audit_navigation_facts_projector_v2_invalid");

    const outOfRun = completeFacts();
    outOfRun.events[0]!.observedAt = "2026-12-11T08:59:00.000Z";
    outOfRun.events[0]!.responseObservedAt = "2026-12-11T09:00:00.000Z";
    expect(() => project(outOfRun)).toThrow("public_audit_navigation_facts_projector_v2_invalid");

    const raw = completeFacts() as unknown as Record<string, unknown>;
    raw.secret = "https://example.org/path?token=secret";
    expect(() => project(raw as unknown as PublicAuditNavigationFactsV2)).toThrow("public_audit_navigation_facts_projector_v2_invalid");
  });

  it("never exposes source URLs, CDP identifiers, or extra input fields", () => {
    const facts = completeFacts();
    const result = project(facts);
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain("requestId");
    expect(serialized).not.toContain("path");
    expect(serialized).not.toContain("secret");
    expect(Object.keys(result)).toEqual(["navigationEventsVersion", "requestedNavigations", "redirectChain", "documentNavigations"]);
  });
});

function project(facts: PublicAuditNavigationFactsV2): PublicAuditNavigationEventsV1 {
  return projectPublicAuditNavigationFactsToEventsV1(projectOptions(facts, idsFrom(1)));
}

function projectOptions(facts: PublicAuditNavigationFactsV2, createId: () => string) {
  return { facts, startedAt: STARTED_AT, completedAt: COMPLETED_AT, createId };
}

function idsFrom(start: number): () => string {
  let next = start;
  return () => `123e4567-e89b-42d3-a456-${String(next++).padStart(12, "0")}`;
}

function emptyFacts(): PublicAuditNavigationFactsV2 {
  return {
    ...IDENTITY,
    coverage: ATTRIBUTIONS.map((row) => ({ ...row, status: "incomplete" as const, causeCode: "capture_observation_incomplete" as const })),
    events: [],
  };
}

function completeFacts(): PublicAuditNavigationFactsV2 {
  const facts = emptyFacts();
  facts.coverage = facts.coverage.map((row) => ({ ...row, status: "complete", causeCode: null }));
  facts.events = ATTRIBUTIONS.map((row, index) => ({
    ...row,
    sequence: 1,
    kind: "requested_document" as const,
    observedAt: new Date(Date.parse(STARTED_AT) + index * 100).toISOString(),
    responseObservedAt: new Date(Date.parse(STARTED_AT) + index * 100 + 5).toISOString(),
    destinationStatusCode: null,
    destinationObservedAt: null,
    fromHostname: IDENTITY.requestedHostname,
    fromScheme: "https" as const,
    toHostname: null,
    toScheme: null,
    statusCode: 200,
    initiatorType: null,
    sourceSequence: null,
    destinationSequence: null,
  }));
  return facts;
}

function attribution(
  branch: "reject" | "accept_withdraw",
  phase: "before_consent" | "rejected" | "accepted" | "after_withdrawal",
  checkpoint: "initial" | "after_action" | "after_reload",
) {
  return { branch, phase, checkpoint };
}

function requireEvent(
  facts: PublicAuditNavigationFactsV2,
  branch: "reject" | "accept_withdraw",
  phase: "before_consent" | "rejected" | "accepted" | "after_withdrawal",
  checkpoint: "initial" | "after_action" | "after_reload",
) {
  const event = facts.events.find((row) => row.branch === branch && row.phase === phase && row.checkpoint === checkpoint);
  if (!event || event.kind !== "requested_document") throw new Error("fixture_requested_document_missing");
  return event;
}

function addMilliseconds(timestamp: string, milliseconds: number): string {
  return new Date(Date.parse(timestamp) + milliseconds).toISOString();
}
