import { Buffer } from "node:buffer";

const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const MAX_READY_MARKER_BYTES = 64;
const INVALID_MARKER = "lab_executor_v2_readiness_marker_invalid";

/** Parses one exact run-scoped ASCII readiness marker without retaining stdout. */
export function createLabExecutorV2ReadinessMarkerParser({ role, runId } = {}) {
  if ((role !== "fixture" && role !== "proxy") || typeof runId !== "string" || !UUID_V4_PATTERN.test(runId)) {
    throw new Error(INVALID_MARKER);
  }
  const marker = Buffer.from(`DS_LAB_V2_${role.toUpperCase()}_READY ${runId}\n`, "ascii");
  if (marker.byteLength > MAX_READY_MARKER_BYTES) throw new Error(INVALID_MARKER);
  let receivedBytes = 0;
  let ready = false;
  let finished = false;
  let failed = false;

  const fail = () => {
    failed = true;
    throw new Error(INVALID_MARKER);
  };

  return Object.freeze({
    push(chunk) {
      if (failed) throw new Error(INVALID_MARKER);
      if (finished) fail();
      if (!(chunk instanceof Uint8Array)) fail();
      if (ready) {
        if (chunk.byteLength !== 0) fail();
        return "ready";
      }
      if (chunk.byteLength > marker.byteLength - receivedBytes) fail();
      for (let index = 0; index < chunk.byteLength; index += 1) {
        if (chunk[index] !== marker[receivedBytes]) fail();
        receivedBytes += 1;
      }
      if (receivedBytes === marker.byteLength) {
        ready = true;
        return "ready";
      }
      return "pending";
    },
    finish() {
      if (failed) throw new Error(INVALID_MARKER);
      if (finished) return;
      if (!ready) fail();
      finished = true;
    },
  });
}
