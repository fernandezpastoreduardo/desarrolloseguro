import { Buffer } from "node:buffer";
import { writeSync } from "node:fs";
import process from "node:process";
import { createPublicAuditCaptureExecutorSyncStdioV2 } from "../dist/public-audit-capture-executor-sync-stdio-v2.js";

try {
  const attribution = Object.freeze({ branch: "reject", phase: "before_consent", checkpoint: "initial" });
  const io = createPublicAuditCaptureExecutorSyncStdioV2();
  const start = io.readFrame();
  if (!start || start.kind !== "start" || process.stdin.listenerCount("data") !== 0 ||
      process.stdin.listenerCount("readable") !== 0) throw new Error("capture_protocol_failed");

  io.writeFrame("ready", null, {});
  io.reserve(8, attribution);
  const payload = Buffer.from('{"ok":true}', "utf8");
  io.writeFrame("checkpoint_fact", attribution, { source: "consent", factSequence: 1 }, payload);
  process.exitCode = 0;
} catch (error) {
  const message = error instanceof Error ? error.message : "";
  const code = ["capture_protocol_failed", "capture_budget_exceeded", "capture_timeout", "capture_cancelled"]
    .includes(message) ? message : "capture_protocol_failed";
  writeSync(2, code);
  process.exitCode = 1;
}
