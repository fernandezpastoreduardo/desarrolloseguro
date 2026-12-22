import { describe, expect, it } from "vitest";
import type { PublicAuditV2NetworkPhaseEvent } from "./public-audit-v2-network-progress-line.js";
import { createNetworkPhaseTracker, type NetworkPhaseTracker } from "./transport-v1-network-phase-tracker.js";
import type { TransportV1ProbeResult } from "./transport-v1-executor.js";
import type { NetworkProbeOperation } from "./transport-v1-probe-failure-contract.js";

const WITH_EVIDENCE: TransportV1ProbeResult = { evidence: { observed: true }, requestsCount: 1, bytesCount: 1 };
const WITHOUT_EVIDENCE: TransportV1ProbeResult = { evidence: {}, requestsCount: 0, bytesCount: 0 };

function tracker(): { phases: PublicAuditV2NetworkPhaseEvent[]; tracker: NetworkPhaseTracker } {
  const phases: PublicAuditV2NetworkPhaseEvent[] = [];
  return { phases, tracker: createNetworkPhaseTracker((event) => phases.push(event)) };
}

const VISIT: NetworkProbeOperation[] = ["tls", "http-head", "http-get", "headers"];

describe("network phase tracker", () => {
  it("closes Localizar with DNS evidence and opens Visitar at that moment, before the visit probes end", () => {
    const { phases, tracker: t } = tracker();

    t.settle("dns", WITH_EVIDENCE);
    expect(phases).toEqual([
      { stage: "target_resolution", code: "completed" },
      { stage: "navigation", code: "started" },
    ]);

    for (const operation of VISIT.slice(0, -1)) t.settle(operation, WITH_EVIDENCE);
    expect(phases).toHaveLength(2);

    t.settle("headers", WITH_EVIDENCE);
    t.finish();
    expect(phases.slice(2)).toEqual([{ stage: "navigation", code: "completed" }]);
  });

  it("opens Visitar when Localizar closes, even if the visit probes finished earlier", () => {
    const { phases, tracker: t } = tracker();

    t.settle("tls", WITH_EVIDENCE);
    t.settle("http-head", WITH_EVIDENCE);
    t.settle("http-get", WITH_EVIDENCE);
    t.settle("headers", WITH_EVIDENCE);
    expect(phases).toEqual([]);

    t.settle("dns", WITH_EVIDENCE);
    t.finish();
    expect(phases).toEqual([
      { stage: "target_resolution", code: "completed" },
      { stage: "navigation", code: "started" },
      { stage: "navigation", code: "completed" },
    ]);
  });

  it("closes Visitar as partial when some visit probes lack evidence, and as failed when none has it", () => {
    const partial = tracker();
    partial.tracker.settle("dns", WITH_EVIDENCE);
    partial.tracker.settle("tls", WITH_EVIDENCE);
    partial.tracker.settle("http-head", WITHOUT_EVIDENCE);
    partial.tracker.settle("http-get", WITH_EVIDENCE);
    partial.tracker.settle("headers", WITH_EVIDENCE);
    partial.tracker.finish();
    expect(partial.phases.at(-1)).toEqual({ stage: "navigation", code: "partial" });

    const failed = tracker();
    failed.tracker.settle("dns", WITH_EVIDENCE);
    for (const operation of VISIT) failed.tracker.settle(operation, undefined);
    failed.tracker.finish();
    expect(failed.phases).toEqual([
      { stage: "target_resolution", code: "completed" },
      { stage: "navigation", code: "started" },
      { stage: "navigation", code: "failed" },
    ]);
  });

  it("defers a DNS failure to the end of the run and closes Localizar as partial when another probe has evidence", () => {
    const { phases, tracker: t } = tracker();

    t.settle("dns", undefined);
    t.settle("tls", WITH_EVIDENCE);
    t.settle("http-head", WITHOUT_EVIDENCE);
    t.settle("http-get", WITHOUT_EVIDENCE);
    t.settle("headers", WITHOUT_EVIDENCE);
    expect(phases).toEqual([]);

    t.finish();
    expect(phases).toEqual([
      { stage: "target_resolution", code: "partial" },
      { stage: "navigation", code: "started" },
      { stage: "navigation", code: "partial" },
    ]);
  });

  it("emits nothing at the end when no probe has evidence, so the run fails as before", () => {
    const { phases, tracker: t } = tracker();

    t.settle("dns", undefined);
    for (const operation of VISIT) t.settle(operation, WITHOUT_EVIDENCE);
    t.finish();

    expect(phases).toEqual([]);
  });

  it("never opens Visitar twice and never closes Localizar twice", () => {
    const { phases, tracker: t } = tracker();

    t.settle("dns", WITH_EVIDENCE);
    t.finish();
    t.finish();
    for (const operation of VISIT) t.settle(operation, WITH_EVIDENCE);
    t.finish();

    expect(phases.filter((event) => event.stage === "target_resolution")).toHaveLength(1);
    expect(phases.filter(({ stage, code }) => stage === "navigation" && code === "started")).toHaveLength(1);
  });
});
