import { describe, expect, it } from "vitest";
import {
  assertSafePostgresTestTarget,
  PostgresTestTargetError,
  postgresTestDatabaseName,
  POSTGRES_TEST_OPT_IN_VALUE,
} from "./postgres-test-safety.js";

const LOCAL_TEST_URL = (path: string, userinfo = "postgres:local-only") =>
  `postgres://${userinfo}@127.0.0.1${path}`;

function captureError(action: () => unknown): unknown {
  try {
    action();
  } catch (error) {
    return error;
  }
  throw new Error("expected_action_to_throw");
}

describe("postgres test target: database name as pg-connection-string reads it", () => {
  // pg-connection-string index.js:67 -> config.database = decodeURI(pathname.slice(1))
  it("keeps escaped reserved characters encoded, as decodeURI does", () => {
    const url = assertSafePostgresTestTarget(
      LOCAL_TEST_URL("/development_security_test_a%2Fb"),
      POSTGRES_TEST_OPT_IN_VALUE,
    );
    expect(postgresTestDatabaseName(url)).toBe("development_security_test_a%2Fb");
  });

  it("decodes ordinary percent-escapes, as decodeURI does", () => {
    const url = assertSafePostgresTestTarget(
      LOCAL_TEST_URL("/development_security_test_%41"),
      POSTGRES_TEST_OPT_IN_VALUE,
    );
    expect(postgresTestDatabaseName(url)).toBe("development_security_test_A");
  });
});

describe("postgres test target: malformed URI is a typed, coded error", () => {
  it("reports malformed percent-encoding in the database name with a code", () => {
    const error = captureError(() =>
      assertSafePostgresTestTarget(
        LOCAL_TEST_URL("/development_security_test_%E0%A4%A"),
        POSTGRES_TEST_OPT_IN_VALUE,
      ),
    );
    expect(error).toBeInstanceOf(PostgresTestTargetError);
    expect((error as PostgresTestTargetError).code).toBe(
      "DS_TEST_DATABASE_URL_name_malformed",
    );
    expect((error as Error).message).toBe("DS_TEST_DATABASE_URL_name_malformed");
  });

  it("never includes the password in the error", () => {
    const error = captureError(() =>
      assertSafePostgresTestTarget(
        LOCAL_TEST_URL("/development_security_test_%E0%A4%A", "postgres:s3cr3t-pass"),
        POSTGRES_TEST_OPT_IN_VALUE,
      ),
    );
    expect(String((error as Error).message)).not.toContain("s3cr3t-pass");
    expect(String((error as Error).stack ?? "")).not.toContain("s3cr3t-pass");
  });

  it("maps an unparseable URL to its existing code", () => {
    const error = captureError(() =>
      assertSafePostgresTestTarget("postgres://[bad", POSTGRES_TEST_OPT_IN_VALUE),
    );
    expect((error as PostgresTestTargetError).code).toBe("DS_TEST_DATABASE_URL_invalid");
  });
});
