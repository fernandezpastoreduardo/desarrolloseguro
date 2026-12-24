import { describe, expect, it } from "vitest";
import {
  DevelopmentProvisioningError,
  describeProvisioningFailure,
  provisionDevelopmentSecurityDatabase,
  toProvisioningError,
  type ProvisioningSettings,
} from "./provision-database.js";

const SECRET = "unsafe-pass-7f3a";
const SAFE_CODE = "development_security_database_provisioning_failed";

// Puerto de bucle invertido sin servicio: la conexión se rechaza de inmediato
// con el código de sistema ECONNREFUSED.
const SETTINGS: ProvisioningSettings = {
  adminUrl: `postgres://postgres:${SECRET}@127.0.0.1:1/development_security_test_admin`,
  databaseName: "development_security_test_provisioned",
  migratorPassword: "migrator-local-only",
  apiPassword: "api-local-only",
  workerPassword: "worker-local-only",
  isolatedTestOptIn: "1",
};

describe("Development Security provisioning failures keep a safe cause", () => {
  it("rejects with a typed error whose safe cause is the system code", async () => {
    const error: unknown = await provisionDevelopmentSecurityDatabase(
      SETTINGS,
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(DevelopmentProvisioningError);
    const failure = error as DevelopmentProvisioningError;
    expect(failure.code).toBe(SAFE_CODE);
    expect(failure.safeCause).toBe("ECONNREFUSED");
  });

  it("formats the failure line without URI, user, password or host", async () => {
    const error: unknown = await provisionDevelopmentSecurityDatabase(
      SETTINGS,
    ).catch((caught: unknown) => caught);

    const line = describeProvisioningFailure(error);
    expect(line).toBe(`${SAFE_CODE} cause=ECONNREFUSED`);
    expect(line).not.toContain(SECRET);
    expect(line).not.toContain("postgres://");
    expect(line).not.toContain("127.0.0.1");
  });

  it("keeps a SQLSTATE from a PostgreSQL error and drops its raw message", () => {
    const pgError = Object.assign(
      new Error(`password authentication failed for user "postgres" ${SECRET}`),
      { code: "28P01" },
    );

    const failure = toProvisioningError(pgError);

    expect(failure.code).toBe(SAFE_CODE);
    expect(failure.safeCause).toBe("28P01");
    expect(describeProvisioningFailure(failure)).not.toContain(SECRET);
  });

  it("drops the raw message and any cause of a malformed URI error", () => {
    const failure = toProvisioningError(new URIError(`URI malformed ${SECRET}`));

    expect(failure.code).toBe(SAFE_CODE);
    expect(failure.safeCause).toBeUndefined();
    expect(describeProvisioningFailure(failure)).toBe(SAFE_CODE);
  });
});
