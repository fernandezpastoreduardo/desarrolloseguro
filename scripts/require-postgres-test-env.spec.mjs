import assert from "node:assert/strict";
import { test } from "node:test";
import { validatePostgresTestEnvironment } from "./require-postgres-test-env.mjs";

const valid = {
  DS_TEST_POSTGRES_ISOLATED: "1",
  DS_TEST_DATABASE_URL:
    "postgresql://postgres:password@127.0.0.1:5432/development_security_test_admin",
};

test("accepts an explicitly isolated loopback test database", () => {
  assert.equal(validatePostgresTestEnvironment(valid), true);
});

test("rejects a missing isolation opt-in", () => {
  assert.throws(
    () => validatePostgresTestEnvironment({ ...valid, DS_TEST_POSTGRES_ISOLATED: undefined }),
    { message: "postgres_test_isolation_opt_in_required" },
  );
});

test("rejects a non-loopback database host", () => {
  assert.throws(
    () => validatePostgresTestEnvironment({
      ...valid,
      DS_TEST_DATABASE_URL: valid.DS_TEST_DATABASE_URL.replace("127.0.0.1", "db.internal"),
    }),
    { message: "postgres_test_database_url_host_invalid" },
  );
});

test("rejects a production-looking database name", () => {
  assert.throws(
    () => validatePostgresTestEnvironment({
      ...valid,
      DS_TEST_DATABASE_URL: valid.DS_TEST_DATABASE_URL.replace(
        "development_security_test_admin",
        "desarrollo_seguro",
      ),
    }),
    { message: "postgres_test_database_name_invalid" },
  );
});

test("rejects a database outside the isolated test prefix", () => {
  assert.throws(
    () => validatePostgresTestEnvironment({
      ...valid,
      DS_TEST_DATABASE_URL: valid.DS_TEST_DATABASE_URL.replace(
        "development_security_test_admin",
        "legacy_test",
      ),
    }),
    { message: "postgres_test_database_name_invalid" },
  );
});

test("rejects connection parameters that can override the database target", () => {
  assert.throws(
    () => validatePostgresTestEnvironment({
      ...valid,
      DS_TEST_DATABASE_URL: `${valid.DS_TEST_DATABASE_URL}?host=db.internal`,
    }),
    { message: "postgres_test_database_url_overrides_forbidden" },
  );
});

test("rejects URL fragments that can alter the parsed test target", () => {
  assert.throws(
    () => validatePostgresTestEnvironment({
      ...valid,
      DS_TEST_DATABASE_URL: `${valid.DS_TEST_DATABASE_URL}#remote-target`,
    }),
    { message: "postgres_test_database_url_overrides_forbidden" },
  );
});

test("accepts IPv6 loopback when URL.hostname includes brackets", () => {
  assert.equal(validatePostgresTestEnvironment({
    ...valid,
    DS_TEST_DATABASE_URL:
      "postgresql://postgres:password@[::1]:5432/development_security_test_admin",
  }), true);
});

test("reports a malformed percent-encoded database name with its own code, without the URL", () => {
  assert.throws(
    () => validatePostgresTestEnvironment({
      ...valid,
      DS_TEST_DATABASE_URL:
        "postgresql://postgres:s3cr3t-pass@127.0.0.1:5432/development_security_test_%E0%A4%A",
    }),
    (error) => {
      assert.equal(error.message, "postgres_test_database_name_malformed");
      assert.equal(String(error.stack ?? "").includes("s3cr3t-pass"), false);
      return true;
    },
  );
});

test("accepts an escaped reserved character in the database name as pg keeps it", () => {
  assert.equal(validatePostgresTestEnvironment({
    ...valid,
    DS_TEST_DATABASE_URL: "postgresql://postgres:password@127.0.0.1/development_security_test_a%2Fb",
  }), true);
});
