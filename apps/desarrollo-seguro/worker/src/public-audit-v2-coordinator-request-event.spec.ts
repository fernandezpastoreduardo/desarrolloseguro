import { describe, expect, it, vi } from "vitest";
import {
  createPublicAuditV2CoordinatorRequestWriter,
  serializePublicAuditV2CoordinatorRequestEvent,
} from "./public-audit-v2-coordinator-request-event.js";

const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174000";
const JOB_ID = "0b6f2a4e-1c3d-4e5f-8a9b-0c1d2e3f4a5b";

const event = (changes: Record<string, unknown> = {}) => ({
  type: "public_audit_v2_coordinator_request",
  requestId: REQUEST_ID,
  jobId: JOB_ID,
  exitCode: 0,
  networkSetupMs: 1200,
  browserRunMs: 8400,
  cleanupMs: 300,
  stdoutBytes: 5467,
  stderrBytes: 0,
  maxBytes: 2 * 1024 * 1024,
  parseCode: "ok",
  outcome: "observed",
  ...changes,
});

describe("serializePublicAuditV2CoordinatorRequestEvent", () => {
  it("writes exactly the closed fields of the request event", () => {
    const line = serializePublicAuditV2CoordinatorRequestEvent(event());
    expect(line).not.toBeNull();
    expect(JSON.parse(line!)).toEqual(event());
    expect(line!.endsWith("\n")).toBe(true);
  });

  it("writes the closed request kind and rejects one outside the vocabulary", () => {
    const line = serializePublicAuditV2CoordinatorRequestEvent(event({ kind: "performance" }));
    expect(JSON.parse(line!)).toEqual(event({ kind: "performance" }));
    expect(serializePublicAuditV2CoordinatorRequestEvent(event({ kind: "https://example.test" }))).toBeNull();
  });

  it("omits jobId when the request did not carry one", () => {
    const withoutJob: Record<string, unknown> = { ...event() };
    delete withoutJob.jobId;
    const line = serializePublicAuditV2CoordinatorRequestEvent(withoutJob);
    expect(line).not.toBeNull();
    expect(JSON.parse(line!)).not.toHaveProperty("jobId");
  });

  it("accepts a null exit code for a process that ended by signal or never ran", () => {
    expect(serializePublicAuditV2CoordinatorRequestEvent(event({ exitCode: null, parseCode: "runtime_error", outcome: "failed" })))
      .not.toBeNull();
  });

  it("accepts a contract issue as parse code", () => {
    expect(serializePublicAuditV2CoordinatorRequestEvent(event({ parseCode: "json_invalid", outcome: "failed" }))).not.toBeNull();
  });

  it("drops the whole event on an extra key, a malformed identifier, an unknown code or a negative count", () => {
    expect(serializePublicAuditV2CoordinatorRequestEvent(event({ url: "https://example.org/" }))).toBeNull();
    expect(serializePublicAuditV2CoordinatorRequestEvent(event({ requestId: "no-uuid" }))).toBeNull();
    expect(serializePublicAuditV2CoordinatorRequestEvent(event({ jobId: "trabajo" }))).toBeNull();
    expect(serializePublicAuditV2CoordinatorRequestEvent(event({ parseCode: "secret text" }))).toBeNull();
    expect(serializePublicAuditV2CoordinatorRequestEvent(event({ stdoutBytes: -1 }))).toBeNull();
    expect(serializePublicAuditV2CoordinatorRequestEvent(event({ browserRunMs: 1.5 }))).toBeNull();
    expect(serializePublicAuditV2CoordinatorRequestEvent(event({ outcome: "ok" }))).toBeNull();
  });
});

describe("createPublicAuditV2CoordinatorRequestWriter", () => {
  it("writes valid events and never throws into the request path", () => {
    const write = vi.fn();
    const emit = createPublicAuditV2CoordinatorRequestWriter(write);
    emit(event() as never);
    emit(event({ requestId: "x" }) as never);
    expect(write).toHaveBeenCalledOnce();

    const failing = createPublicAuditV2CoordinatorRequestWriter(() => { throw new Error("disk full"); });
    expect(() => failing(event() as never)).not.toThrow();
  });
});
