import { describe, expect, it, vi } from "vitest";
import type { PublicAuditCaptureSessionSnapshotV1 } from "./public-audit-capture-session-protocol-v1.js";
import type { PublicAuditConsentRejectionActionResultV1 } from "./public-audit-consent-rejection-action-v1.js";
import type { PublicAuditConsentAcceptanceActionResultV1 } from "./public-audit-consent-acceptance-action-v1.js";
import { runPublicAuditCaptureSessionEntrypointV1 } from "./public-audit-capture-session-entrypoint-v1.js";
import type { PublicAuditCaptureSessionDriverV1 } from "./public-audit-capture-session-runner-v1.js";

const request = {
  protocolVersion: 1,
  requestId: "123e4567-e89b-42d3-a456-426614174000",
  hostname: "example.org",
  targetUrl: "https://example.org/",
};
const snapshot: PublicAuditCaptureSessionSnapshotV1 = {
  protocolVersion: 1,
  kind: "snapshot",
  requestId: request.requestId,
  turnId: 1,
  snapshotId: "123e4567-e89b-42d3-a456-426614174001",
  phase: "before_consent",
  navigation: {
    status: "complete",
    causeCode: null,
    hostname: "example.org",
    finalHostname: "example.org",
    redirectChain: [],
    timeline: { events: [], complete: true, causeCode: null },
  },
  consentUi: {
    status: "complete",
    causeCode: null,
    phase: "before_consent",
    viewport: { width: 1280, height: 800 },
    screenshotBase64: "iVBORw0KGgo=",
    nodes: [],
  },
} as const;

function input(...frames: string[]): AsyncIterable<Uint8Array> {
  return { async *[Symbol.asyncIterator]() { for (const frame of frames) yield Buffer.from(`${frame}\n`); } };
}

function writer() {
  const lines: string[] = [];
  return {
    lines,
    write(value: string, callback?: (error?: Error | null) => void) {
      lines.push(value);
      callback?.();
      return true;
    },
  };
}

function fakeDriver() {
  const driver: PublicAuditCaptureSessionDriverV1 = {
    navigate: vi.fn(async () => snapshot),
    reject: vi.fn(async (): Promise<PublicAuditConsentRejectionActionResultV1> => ({
      status: "applied", phase: "rejected", causeCode: null,
    })),
    accept: vi.fn(async (): Promise<PublicAuditConsentAcceptanceActionResultV1> => ({
      status: "applied", phase: "accepted", causeCode: null,
    })),
    setRejectedPhase: vi.fn(),
    rejectedSnapshot: vi.fn(async (): Promise<PublicAuditCaptureSessionSnapshotV1> => ({
      ...snapshot,
      turnId: 2,
      phase: "rejected",
      snapshotId: "123e4567-e89b-42d3-a456-426614174002",
      consentUi: { ...snapshot.consentUi, phase: "rejected" },
    })),
    setAcceptedPhase: vi.fn(),
    acceptedSnapshot: vi.fn(async (): Promise<PublicAuditCaptureSessionSnapshotV1> => ({
      ...snapshot,
      turnId: 2,
      phase: "accepted",
      snapshotId: "123e4567-e89b-42d3-a456-426614174003",
      consentUi: { ...snapshot.consentUi, phase: "accepted" },
    })),
    reloadAfterAccept: vi.fn(async (): Promise<PublicAuditCaptureSessionSnapshotV1> => ({
      ...snapshot,
      turnId: 3,
      phase: "accepted",
      snapshotId: "123e4567-e89b-42d3-a456-426614174004",
      consentUi: { ...snapshot.consentUi, phase: "accepted" },
    })),
    withdraw: vi.fn(async () => ({ status: "applied" as const, causeCode: null })),
    setWithdrawnPhase: vi.fn(),
    withdrawnSnapshot: vi.fn(async (): Promise<PublicAuditCaptureSessionSnapshotV1> => ({
      ...snapshot,
      turnId: 4,
      phase: "after_withdrawal",
      snapshotId: "123e4567-e89b-42d3-a456-426614174005",
      consentUi: { ...snapshot.consentUi, phase: "after_withdrawal" },
    })),
    reloadAfterWithdrawal: vi.fn(async (): Promise<PublicAuditCaptureSessionSnapshotV1> => ({
      ...snapshot,
      turnId: 5,
      phase: "after_withdrawal_reload",
      snapshotId: "123e4567-e89b-42d3-a456-426614174007",
      consentUi: { ...snapshot.consentUi, phase: "after_withdrawal_reload" },
    })),
    close: vi.fn(),
  };
  return driver;
}

describe("public audit capture session entrypoint v1", () => {
  it("writes only JSON output lines and closes a session on a close command", async () => {
    const stdout = writer();
    const stderr = writer();
    const driver = fakeDriver();
    const openDriver = vi.fn(async () => driver);
    await expect(runPublicAuditCaptureSessionEntrypointV1({
      input: input(JSON.stringify({ protocolVersion: 1, kind: "start", request }),
        JSON.stringify({ protocolVersion: 1, kind: "close", requestId: request.requestId, turnId: 2 })),
      stdout,
      stderr,
      proxyUrl: "http://public-capture-proxy:3128",
      openDriver,
      signal: new AbortController().signal,
    })).resolves.toEqual({ status: "closed" });

    expect(stdout.lines).toEqual([`${JSON.stringify(snapshot)}\n`]);
    expect(stderr.lines).toEqual([]);
    expect(openDriver).toHaveBeenCalledOnce();
    expect(driver.close).toHaveBeenCalledOnce();
  });

  it("does not open a browser for an invalid start and writes a safe diagnostic", async () => {
    const stdout = writer();
    const stderr = writer();
    const openDriver = vi.fn();
    await expect(runPublicAuditCaptureSessionEntrypointV1({
      input: input("{invalid-json"), stdout, stderr,
      proxyUrl: "http://public-capture-proxy:3128",
      openDriver: openDriver as never,
      signal: new AbortController().signal,
    })).rejects.toThrow("public_audit_capture_session_protocol_invalid");

    expect(stdout.lines).toEqual([]);
    expect(stderr.lines).toEqual(["public_audit_capture_session_protocol_invalid\n"]);
    expect(openDriver).not.toHaveBeenCalled();
  });

  it("reports cleanup failure without writing a publishable result", async () => {
    const stdout = writer();
    const stderr = writer();
    const driver = fakeDriver();
    driver.close = vi.fn(async () => { throw new Error("host path, URL, and secret must not escape"); });
    await expect(runPublicAuditCaptureSessionEntrypointV1({
      input: input(JSON.stringify({ protocolVersion: 1, kind: "start", request }),
        JSON.stringify({ protocolVersion: 1, kind: "close", requestId: request.requestId, turnId: 2 })),
      stdout, stderr,
      proxyUrl: "http://public-capture-proxy:3128",
      openDriver: async () => driver,
      signal: new AbortController().signal,
    })).rejects.toThrow("public_audit_capture_session_cleanup_failed");

    expect(stdout.lines).toEqual([`${JSON.stringify(snapshot)}\n`]);
    expect(stderr.lines).toEqual(["public_audit_capture_session_cleanup_failed\n"]);
    expect(stderr.lines.join()).not.toContain("secret");
  });
});
