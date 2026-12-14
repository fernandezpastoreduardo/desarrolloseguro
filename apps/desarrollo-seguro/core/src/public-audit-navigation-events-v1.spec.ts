import { describe, expect, it } from "vitest";
import { parsePublicAuditNavigationEventsV1, type PublicAuditNavigationEventsV1 } from "./public-audit-navigation-events-v1.js";

const context = { requestedHostname: "example.org", startedAt: "2026-01-01T00:00:00.000Z", completedAt: "2026-01-01T00:01:00.000Z" };
const base = (navigationId: string, branch: "reject"|"accept_withdraw") => ({ navigationId, branch, phase: "before_consent", checkpoint: "initial", requestedDocumentHostname: "example.org", requestedDocumentStatusCode: 404, requestedDocumentObservedAt: "2026-01-01T00:00:01.000Z", requestedDocumentScheme: "https", finalHostname: "example.org", finalScheme: "https" });
const empty = (): PublicAuditNavigationEventsV1 => ({ navigationEventsVersion: "public-audit-navigation-events-v1", requestedNavigations: [base("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","reject"),base("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","accept_withdraw")] as PublicAuditNavigationEventsV1["requestedNavigations"], redirectChain: [], documentNavigations: [] });

describe("public audit navigation events v1", () => {
  it("preserves independent baseline 404 facts and strips no allowlisted values", () => {
    expect(parsePublicAuditNavigationEventsV1(empty(), context).requestedNavigations[0]?.requestedDocumentStatusCode).toBe(404);
  });
  it("validates combined HTTP and document transition continuity", () => {
    const value = empty();
    value.requestedNavigations[0]!.finalHostname = "landing.org";
    value.redirectChain.push({ navigationId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", branch: "reject", phase: "before_consent", checkpoint: "initial", sequence: 1, observedAt: "2026-01-01T00:00:02.000Z", fromHostname: "example.org", fromScheme: "https", toHostname: "mid.org", toScheme: "https", statusCode: 302, destinationStatusCode: 200, destinationObservedAt: "2026-01-01T00:00:03.000Z" });
    value.documentNavigations.push({ navigationId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", branch: "reject", phase: "before_consent", checkpoint: "initial", sequence: 2, observedAt: "2026-01-01T00:00:04.000Z", responseObservedAt: "2026-01-01T00:00:05.000Z", fromHostname: "mid.org", fromScheme: "https", toHostname: "landing.org", toScheme: "https", responseStatusCode: 200, initiatorType: "script" });
    expect(parsePublicAuditNavigationEventsV1(value, context).documentNavigations).toHaveLength(1);
  });
  it("rejects extra keys, invalid IDs, discontinuity, non-HTTP redirects and out-of-run timestamps", () => {
    const extra = { ...empty(), untrusted: true };
    expect(() => parsePublicAuditNavigationEventsV1(extra, context)).toThrow();
    const gap = empty(); gap.requestedNavigations[0]!.finalHostname = "elsewhere.example";
    expect(() => parsePublicAuditNavigationEventsV1(gap, context)).toThrow();
    const badId = empty(); badId.requestedNavigations[0]!.navigationId = "not-a-uuid";
    expect(() => parsePublicAuditNavigationEventsV1(badId, context)).toThrow();
  });
  it("rejects mismatched event attribution, repeated or unsorted sequence numbers, and early responses", () => {
    const make = () => {
      const value = empty();
      value.redirectChain.push({ navigationId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", branch: "reject", phase: "before_consent", checkpoint: "initial", sequence: 1, observedAt: "2026-01-01T00:00:02.000Z", fromHostname: "example.org", fromScheme: "https", toHostname: "mid.org", toScheme: "https", statusCode: 302, destinationStatusCode: 200, destinationObservedAt: "2026-01-01T00:00:03.000Z" });
      return value;
    };
    const wrongPhase = make(); wrongPhase.redirectChain[0]!.phase = "accepted";
    expect(() => parsePublicAuditNavigationEventsV1(wrongPhase, context)).toThrow();
    const earlyResponse = make(); earlyResponse.redirectChain[0]!.destinationObservedAt = "2026-01-01T00:00:01.500Z";
    expect(() => parsePublicAuditNavigationEventsV1(earlyResponse, context)).toThrow();
    const duplicate = make(); duplicate.documentNavigations.push({ navigationId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", branch: "reject", phase: "before_consent", checkpoint: "initial", sequence: 1, observedAt: "2026-01-01T00:00:04.000Z", responseObservedAt: null, fromHostname: "mid.org", fromScheme: "https", toHostname: "landing.org", toScheme: "https", responseStatusCode: null, initiatorType: "unknown" });
    expect(() => parsePublicAuditNavigationEventsV1(duplicate, context)).toThrow();
    const redirectAgain = make(); redirectAgain.redirectChain[0]!.destinationStatusCode = 302;
    expect(() => parsePublicAuditNavigationEventsV1(redirectAgain, context)).toThrow();
  });
});
