import { describe, expect, it } from "vitest";
import {
  resolvePrivacyObservationStatus,
  type PrivacyFlowStatus,
  type PrivacyObservationStatusInput,
} from "./privacy-observation-status.js";

const flowStatuses: readonly PrivacyFlowStatus[] = ["evaluated", "not_applicable", "unknown"];
const completeFlowSets = [
  ["evaluated", "evaluated", "evaluated"],
  ["evaluated", "evaluated", "not_applicable"],
  ["evaluated", "not_applicable", "evaluated"],
  ["evaluated", "not_applicable", "not_applicable"],
  ["not_applicable", "evaluated", "evaluated"],
  ["not_applicable", "evaluated", "not_applicable"],
  ["not_applicable", "not_applicable", "evaluated"],
  ["not_applicable", "not_applicable", "not_applicable"],
] as const;

function makeInput(overrides: Partial<PrivacyObservationStatusInput> = {}): PrivacyObservationStatusInput {
  return {
    flows: completeFlowSets[0]!.map((status) => ({ status })),
    requestCount: 1,
    budgetExceeded: false,
    overflow: false,
    ...overrides,
  };
}

describe("resolvePrivacyObservationStatus", () => {
  it("completes every evaluated/not-applicable three-flow combination when all optional gates allow it", () => {
    for (const statuses of completeFlowSets) {
      for (const requestCount of [0, 1]) {
        for (const vendorControlsComplete of [undefined, true]) {
          for (const policyLinkVisitComplete of [undefined, true]) {
            expect(resolvePrivacyObservationStatus(makeInput({
              flows: statuses.map((status) => ({ status })),
              requestCount,
              vendorControlsComplete,
              policyLinkVisitComplete,
            }))).toBe("complete");
          }
        }
      }
    }
  });

  it("returns partial only when requests exist and a flow set or completion gate is incomplete", () => {
    for (const statuses of flowStatuses.flatMap((first) => flowStatuses.flatMap((second) =>
      flowStatuses.map((third) => [first, second, third] as const)))) {
      const flows = statuses.map((status) => ({ status }));
      const complete = statuses.every((status) => status !== "unknown");
      expect(resolvePrivacyObservationStatus(makeInput({ flows, requestCount: 1 })))
        .toBe(complete ? "complete" : "partial");
      expect(resolvePrivacyObservationStatus(makeInput({ flows, requestCount: 0 })))
        .toBe(complete ? "complete" : "unknown");
    }

    for (const optionalGate of ["vendorControlsComplete", "policyLinkVisitComplete"] as const) {
      for (const flag of [false, true, undefined]) {
        const status = resolvePrivacyObservationStatus(makeInput({
          [optionalGate]: flag,
          requestCount: 1,
        }));
        expect(status).toBe(flag === false ? "partial" : "complete");
      }
    }
  });

  it("keeps a detected informational notice inside the observation completion gate", () => {
    expect(resolvePrivacyObservationStatus(makeInput({
      informationNoticeAcknowledgement: { status: "unknown" },
      requestCount: 0,
    }))).toBe("unknown");
    expect(resolvePrivacyObservationStatus(makeInput({
      informationNoticeAcknowledgement: { status: "unknown" },
      requestCount: 1,
    }))).toBe("partial");
    expect(resolvePrivacyObservationStatus(makeInput({
      informationNoticeAcknowledgement: { status: "evaluated" },
      requestCount: 1,
    }))).toBe("complete");
  });

  it("requires a verifiable consent-withdrawal result for a complete public observation", () => {
    expect(resolvePrivacyObservationStatus(makeInput({
      flows: [{ status: "evaluated" }, { status: "evaluated", withdrawal: { status: "unknown" } }, { status: "evaluated" }],
      requestCount: 1,
    }))).toBe("partial");
    expect(resolvePrivacyObservationStatus(makeInput({
      flows: [{ status: "evaluated" }, { status: "evaluated", withdrawal: { status: "not_applicable" } }, { status: "evaluated" }],
      requestCount: 1,
    }))).toBe("complete");
  });

  it("keeps budget exhaustion and overflow from reporting complete", () => {
    for (const flag of ["budgetExceeded", "overflow"] as const) {
      expect(resolvePrivacyObservationStatus(makeInput({ [flag]: true, requestCount: 4 }))).toBe("partial");
      expect(resolvePrivacyObservationStatus(makeInput({ [flag]: true, requestCount: 0 }))).toBe("unknown");
    }
  });

  it("returns unknown for unsafe or negative request counts regardless of otherwise complete evidence", () => {
    for (const requestCount of [-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
      expect(resolvePrivacyObservationStatus(makeInput({ requestCount }))).toBe("unknown");
    }
  });

  it("requires exactly three flows", () => {
    for (const count of [0, 1, 2, 4]) {
      const flows = Array.from({ length: count }, () => ({ status: "evaluated" as const }));
      expect(resolvePrivacyObservationStatus(makeInput({ flows, requestCount: 1 }))).toBe("partial");
      expect(resolvePrivacyObservationStatus(makeInput({ flows, requestCount: 0 }))).toBe("unknown");
    }
  });
});
