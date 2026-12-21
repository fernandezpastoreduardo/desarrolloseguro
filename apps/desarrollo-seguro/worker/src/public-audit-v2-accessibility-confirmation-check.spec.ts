import { describe, expect, it } from "vitest";
import type { PublicAuditAccessibilityLoadStateV1 } from "@desarrolloseguro/core";
import { confirmAccessibilityCheckV1 } from "./public-audit-v2-accessibility-confirmation-check.js";

const P = "evaluated_pass";
const I = "evaluated_issue";
const N = "not_evaluable";
const E = "error";

type State = PublicAuditAccessibilityLoadStateV1;

function confirm(first: State, second: State, third: State | null = null) {
  return confirmAccessibilityCheckV1("page_title_missing", { 1: first, 2: second, 3: third });
}

describe("confirmAccessibilityCheckV1 with two loads", () => {
  it.each<[State, State, string]>([
    [P, P, "no_issue"],
    [P, I, "unconfirmed_issue"],
    [I, P, "unconfirmed_issue"],
    [I, I, "confirmed_issue"],
    [P, N, "not_evaluated"],
    [N, P, "not_evaluated"],
    [P, E, "not_evaluated"],
    [E, P, "not_evaluated"],
    [N, N, "not_evaluated"],
    [I, N, "not_evaluated"],
    [N, I, "not_evaluated"],
    [I, E, "not_evaluated"],
    [E, I, "not_evaluated"],
    [N, E, "not_evaluated"],
    [E, E, "not_evaluated"],
  ])("first=%s second=%s gives %s", (first, second, expected) => {
    expect(confirm(first, second).confirmation).toBe(expected);
  });
});

describe("confirmAccessibilityCheckV1 with a third load", () => {
  it.each<[State, State, State, string]>([
    [I, P, I, "confirmed_issue"],
    [I, P, P, "unconfirmed_issue"],
    [I, P, N, "not_evaluated"],
    [I, P, E, "not_evaluated"],
    [I, N, I, "confirmed_issue"],
    [I, N, P, "not_evaluated"],
    [I, N, E, "not_evaluated"],
    [I, E, I, "confirmed_issue"],
    [I, E, P, "not_evaluated"],
    [N, I, I, "confirmed_issue"],
    [N, I, P, "not_evaluated"],
    [E, I, I, "confirmed_issue"],
    [E, I, N, "not_evaluated"],
    [P, I, I, "confirmed_issue"],
    [P, I, P, "unconfirmed_issue"],
    [P, I, N, "not_evaluated"],
    [I, I, N, "confirmed_issue"],
    [I, I, E, "confirmed_issue"],
    [I, I, P, "confirmed_issue"],
  ])("first=%s second=%s third=%s gives %s", (first, second, third, expected) => {
    expect(confirm(first, second, third).confirmation).toBe(expected);
  });

  it("lists the loads that detect the issue, in order", () => {
    const result = confirm(I, P, I);
    expect(result.issueLoadNumbers).toEqual([1, 3]);
    expect(result.confirmation).toBe("confirmed_issue");
  });

  it("keeps the load states it was given, including the absent third load", () => {
    const result = confirm(P, P);
    expect(result.loadStates).toEqual({ 1: P, 2: P, 3: null });
    expect(result.code).toBe("page_title_missing");
  });
});
