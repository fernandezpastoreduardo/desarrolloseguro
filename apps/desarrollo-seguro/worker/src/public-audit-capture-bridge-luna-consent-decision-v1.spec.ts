import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { PublicAuditConsentUiInterpretationV1 } from "@desarrolloseguro/core";
import {
  createPublicAuditCaptureBridgeLunaConsentDecisionV1,
  type PublicAuditCaptureBridgeLunaConsentDecisionDependenciesV1,
} from "./public-audit-capture-bridge-luna-consent-decision-v1.js";
import type { PublicAuditCaptureBridgeSnapshotV1 } from "./public-audit-capture-bridge-protocol-v1.js";

const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 1, 2, 3]);
const ids = {
  analysisId: "00000000-0000-4000-8000-000000000001",
  runId: "00000000-0000-4000-8000-000000000002",
  requestId: "00000000-0000-4000-8000-000000000003",
  snapshotId: "00000000-0000-4000-8000-000000000004",
};

function makeSnapshot(
  phase: PublicAuditCaptureBridgeSnapshotV1["phase"],
  turnId: PublicAuditCaptureBridgeSnapshotV1["turnId"],
  label: string,
): PublicAuditCaptureBridgeSnapshotV1 {
  return {
    protocolVersion: 1,
    kind: "snapshot",
    analysisId: ids.analysisId,
    runId: ids.runId,
    requestId: ids.requestId,
    turnId,
    snapshotId: ids.snapshotId,
    phase,
    viewport: { width: 1280, height: 800 },
    nodes: [{ role: "button", text: label, states: {} }],
    screenshotBytes: png.byteLength,
    screenshotSha256: createHash("sha256").update(png).digest("hex"),
  };
}

function interpretation(intent: string, label: string): PublicAuditConsentUiInterpretationV1 {
  return {
    policyVersion: "public-audit-consent-ui-interpretation-v1",
    bannerPresence: "visible",
    certainty: "confirmed",
    controls: [{ intent, role: "button", label, nodeIndex: 0, certainty: "confirmed" }],
  } as PublicAuditConsentUiInterpretationV1;
}

function makeAdapter(
  interpret: PublicAuditCaptureBridgeLunaConsentDecisionDependenciesV1["interpret"],
) {
  return createPublicAuditCaptureBridgeLunaConsentDecisionV1({ interpret });
}

describe("public audit bridge Luna consent decision v1", () => {
  it.each([
    ["reject", "before_consent", 1, "Reject optional", "reject_optional", "reject"],
    ["accept_withdraw", "before_consent", 1, "Accept all", "accept_all", "accept"],
    ["accept_withdraw", "accepted", 3, "Withdraw consent", "withdraw", "withdraw"],
  ] as const)("authorizes only the policy-approved %s command", async (scenario, phase, turnId, label, intent, commandKind) => {
    const interpret = vi.fn().mockResolvedValue(interpretation(intent, label));
    const adapter = makeAdapter(interpret);
    const result = await adapter.decide(scenario, makeSnapshot(phase, turnId, label), png, new AbortController().signal);

    expect(result).toMatchObject({ kind: "decision", command: { kind: commandKind } });
    expect(interpret).toHaveBeenCalledOnce();
    expect(interpret.mock.calls[0]?.[0]).toMatchObject({
      status: "complete",
      phase: phase === "accepted" ? "accepted" : "before_consent",
      viewport: { width: 1280, height: 800 },
      nodes: [{ text: label }],
    });
    expect(JSON.stringify(result)).not.toContain("screenshot");
  });

  it.each([
    ["reject", "accepted", 3, "Withdraw"],
    ["accept_withdraw", "rejected", 2, "Accept"],
    ["accept_withdraw", "after_withdrawal", 4, "Withdraw"],
    ["accept_withdraw", "after_withdrawal_reload", 5, "Withdraw"],
  ] as const)("closes without asking Luna for invalid point %s/%s/%s", async (scenario, phase, turnId, label) => {
    const interpret = vi.fn();
    const result = await makeAdapter(interpret).decide(
      scenario,
      makeSnapshot(phase, turnId, label),
      png,
      new AbortController().signal,
    );
    expect(result).toMatchObject({ kind: "close" });
    expect(interpret).not.toHaveBeenCalled();
  });

  it("closes when the capture bytes do not match the snapshot digest", async () => {
    const interpret = vi.fn();
    const result = await makeAdapter(interpret).decide(
      "reject",
      makeSnapshot("before_consent", 1, "Reject"),
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      new AbortController().signal,
    );
    expect(result).toMatchObject({ kind: "close" });
    expect(interpret).not.toHaveBeenCalled();
  });

  it("closes on cancellation, provider failure, and policy refusal without emitting a click", async () => {
    const snapshot = makeSnapshot("before_consent", 1, "Reject");
    const alreadyAborted = new AbortController();
    alreadyAborted.abort();
    const cancelledInterpret = vi.fn();
    await expect(makeAdapter(cancelledInterpret).decide("reject", snapshot, png, alreadyAborted.signal))
      .resolves.toMatchObject({ kind: "close" });
    expect(cancelledInterpret).not.toHaveBeenCalled();

    await expect(makeAdapter(vi.fn().mockRejectedValue(new Error("provider error")))
      .decide("reject", snapshot, png, new AbortController().signal)).resolves.toMatchObject({ kind: "close" });

    const refusal = interpretation("reject_optional", "different node");
    await expect(makeAdapter(vi.fn().mockResolvedValue(refusal))
      .decide("reject", snapshot, png, new AbortController().signal)).resolves.toMatchObject({ kind: "close" });
  });

  it("uses deterministic exact-node policy and never turns Luna text into an arbitrary command", async () => {
    const ambiguous = {
      ...interpretation("reject_all", "Reject optional"),
      controls: [
        { intent: "reject_all" as const, role: "button" as const, label: "Reject optional", nodeIndex: 0, certainty: "confirmed" as const },
        { intent: "reject_optional" as const, role: "button" as const, label: "Reject optional", nodeIndex: 0, certainty: "confirmed" as const },
      ],
    };
    const result = await makeAdapter(vi.fn().mockResolvedValue(ambiguous))
      .decide("reject", makeSnapshot("before_consent", 1, "Reject optional"), png, new AbortController().signal);
    expect(result).toMatchObject({ kind: "close" });
    expect(result).not.toHaveProperty("command", expect.objectContaining({ kind: "execute_script" }));
  });
});
