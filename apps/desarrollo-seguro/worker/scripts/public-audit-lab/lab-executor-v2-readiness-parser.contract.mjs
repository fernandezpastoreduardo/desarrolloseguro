import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import test from "node:test";
import { createLabExecutorV2ReadinessMarkerParser } from "./lab-executor-v2-readiness-parser.mjs";

const RUN_ID = "7f2e9120-4b6f-4f92-9b25-2b0a1cb4a8f1";
const INVALID = { message: "lab_executor_v2_readiness_marker_invalid" };
const MARKERS = Object.freeze({
  fixture: `DS_LAB_V2_FIXTURE_READY ${RUN_ID}\n`,
  proxy: `DS_LAB_V2_PROXY_READY ${RUN_ID}\n`,
});

for (const role of ["fixture", "proxy"]) {
  test(`${role} readiness parser accepts exact marker across every chunk boundary`, () => {
    const bytes = Buffer.from(MARKERS[role], "ascii");
    for (let split = 1; split < bytes.length; split += 1) {
      const parser = createLabExecutorV2ReadinessMarkerParser({ role, runId: RUN_ID });
      assert.equal(parser.push(bytes.subarray(0, split)), "pending");
      assert.equal(parser.push(Buffer.alloc(0)), "pending");
      assert.equal(parser.push(bytes.subarray(split)), "ready");
      assert.equal(parser.finish(), undefined);
    }
  });

  test(`${role} readiness parser accepts one complete marker and empty chunks`, () => {
    const parser = createLabExecutorV2ReadinessMarkerParser({ role, runId: RUN_ID });
    assert.equal(parser.push(Buffer.alloc(0)), "pending");
    assert.equal(parser.push(Buffer.from(MARKERS[role], "ascii")), "ready");
    assert.equal(parser.push(Buffer.alloc(0)), "ready");
    assert.equal(parser.finish(), undefined);
    assert.equal(parser.finish(), undefined);
    assert.throws(() => parser.push(Buffer.alloc(0)), INVALID);
  });
}

test("readiness parser rejects invalid role and noncanonical UUID", () => {
  for (const input of [{ role: "executor", runId: RUN_ID }, { role: "fixture", runId: RUN_ID.toUpperCase() },
    { role: "fixture", runId: "../run" }]) {
    assert.throws(() => createLabExecutorV2ReadinessMarkerParser(input), INVALID);
  }
});

test("readiness parser accepts only byte chunks", () => {
  for (const chunk of ["DS_LAB_V2_FIXTURE_READY", null, {}, new DataView(new ArrayBuffer(4))]) {
    const parser = createLabExecutorV2ReadinessMarkerParser({ role: "fixture", runId: RUN_ID });
    assert.throws(() => parser.push(chunk), INVALID);
  }
});

test("readiness parser rejects wrong role/run, CRLF, early LF, non-ASCII and arbitrary prefixes", () => {
  const invalidMarkers = [
    `DS_LAB_V2_PROXY_READY ${RUN_ID}\n`,
    `DS_LAB_V2_FIXTURE_READY ${RUN_ID.toUpperCase()}\n`,
    `DS_LAB_V2_FIXTURE_READY ${RUN_ID}\r\n`,
    `DS_LAB_V2_FIXTURE_READY\n${RUN_ID}\n`,
    `xDS_LAB_V2_FIXTURE_READY ${RUN_ID}\n`,
  ];
  for (const marker of invalidMarkers) {
    const parser = createLabExecutorV2ReadinessMarkerParser({ role: "fixture", runId: RUN_ID });
    assert.throws(() => parser.push(Buffer.from(marker)), INVALID);
  }
  const nonAscii = Buffer.concat([Buffer.from("DS_LAB_V2_FIXTURE_READY "), Buffer.from([0xff])]);
  assert.throws(() => createLabExecutorV2ReadinessMarkerParser({ role: "fixture", runId: RUN_ID }).push(nonAscii), INVALID);
});

test("readiness parser rejects suffixes, duplicated and post-marker bytes", () => {
  for (const marker of [`${MARKERS.fixture}extra`, `${MARKERS.fixture}${MARKERS.fixture}`]) {
    const parser = createLabExecutorV2ReadinessMarkerParser({ role: "fixture", runId: RUN_ID });
    assert.throws(() => parser.push(Buffer.from(marker)), INVALID);
  }
  const parser = createLabExecutorV2ReadinessMarkerParser({ role: "fixture", runId: RUN_ID });
  assert.equal(parser.push(Buffer.from(MARKERS.fixture)), "ready");
  assert.throws(() => parser.push(Buffer.from("unexpected")), INVALID);
});

test("readiness parser rejects output beyond the remaining marker length and incomplete EOF", () => {
  const parser = createLabExecutorV2ReadinessMarkerParser({ role: "proxy", runId: RUN_ID });
  assert.throws(() => parser.push(Buffer.alloc(65, 0x41)), INVALID);
  for (const data of [Buffer.alloc(0), Buffer.from("DS_LAB_V2_PROXY_READY ")]) {
    const partial = createLabExecutorV2ReadinessMarkerParser({ role: "proxy", runId: RUN_ID });
    if (data.length) assert.equal(partial.push(data), "pending");
    assert.throws(() => partial.finish(), INVALID);
  }
});
