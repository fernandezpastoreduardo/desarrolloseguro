import { describe, expect, it } from "vitest";
import { computeTransferredWeightBytes } from "./public-audit-v2-performance-metrics-weight.js";

describe("computeTransferredWeightBytes", () => {
  it("sums the received bytes (headers and body) of the finished requests", () => {
    expect(computeTransferredWeightBytes([{ receivedBytes: 1_200 }, { receivedBytes: 4_096 }, { receivedBytes: 0 }]))
      .toBe(5_296);
  });

  it("returns null with no finished requests, since the document itself is always one", () => {
    expect(computeTransferredWeightBytes([])).toBeNull();
  });

  it("fails closed on non-integer, negative, NaN or unsafe values", () => {
    expect(computeTransferredWeightBytes([{ receivedBytes: 10.5 }])).toBeNull();
    expect(computeTransferredWeightBytes([{ receivedBytes: -1 }])).toBeNull();
    expect(computeTransferredWeightBytes([{ receivedBytes: Number.NaN }])).toBeNull();
    expect(computeTransferredWeightBytes([{ receivedBytes: Number.MAX_SAFE_INTEGER }, { receivedBytes: 10 }])).toBeNull();
  });

  it("does not depend on the order of the requests", () => {
    const requests = [{ receivedBytes: 10 }, { receivedBytes: 20 }, { receivedBytes: 30 }];
    expect(computeTransferredWeightBytes([...requests].reverse())).toBe(60);
  });
});
