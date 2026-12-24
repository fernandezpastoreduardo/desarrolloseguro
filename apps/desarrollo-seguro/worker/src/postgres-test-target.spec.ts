import { describe, expect, it } from "vitest";
import { hasSafeTestTarget } from "./postgres-test-target.js";

const LOCAL_TEST_URL = (path: string) => `postgres://postgres:local-only@127.0.0.1${path}`;

function capturedCode(action: () => unknown): unknown {
  try {
    action();
  } catch (error) {
    return (error as { code?: unknown }).code;
  }
  throw new Error("expected_action_to_throw");
}

describe("worker postgres test target", () => {
  it("accepts a loopback isolated database name, as pg reads it", () => {
    expect(hasSafeTestTarget("1", LOCAL_TEST_URL("/development_security_test_a%2Fb"))).toBe(true);
  });

  it("does not run without the opt-in, without throwing", () => {
    expect(hasSafeTestTarget(undefined, LOCAL_TEST_URL("/development_security_test_x"))).toBe(false);
  });

  it("reports a malformed percent-escape in the database name with its typed code", () => {
    const code = capturedCode(() =>
      hasSafeTestTarget("1", LOCAL_TEST_URL("/development_security_test_%E0%A4%A")),
    );
    expect(code).toBe("DS_TEST_DATABASE_URL_name_malformed");
  });
});
