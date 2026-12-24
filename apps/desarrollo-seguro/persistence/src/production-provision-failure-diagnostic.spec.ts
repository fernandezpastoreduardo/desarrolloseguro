import { createServer } from "node:net";
import { describe, expect, it } from "vitest";
import {
  describeProductionProvisioningFailure,
  provisionProductionDevelopmentSecurityDatabase,
  type ProductionProvisioningSettings,
} from "./production-provision-database.js";

const PRODUCTION_FAILED =
  "development_security_production_database_setup_failed";
const ADMIN_PASSWORD = "d13-admin-password-must-not-leak";
const EPHEMERAL_PORT = process.env.DS_D13_PG_PORT;
const TEST_CA = `-----BEGIN CERTIFICATE-----
MIICujCCAaKgAwIBAgIJAOGFXHsIB3TxMA0GCSqGSIb3DQEBCwUAMBIxEDAOBgNV
BAMMB3Rlc3QtY2EwHhcNMjYxMTAzMTUwOTEyWhcNMjYxMTA0MTUwOTEyWjASMRAw
DgYDVQQDDAd0ZXN0LWNhMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA
ojMIj8DAFjkrrJe624wS2RSImcB9gVkzcYlZwqD0iTclLmfPyxMjxdhrGjcefRvv
45Qydbzolmbq19N5CDu5HhKv7dqrJ+yEqKgDHIHznlaSTvALGtHm03OlHH2WnDoK
8DDqiFqxiM5STFvrArxpJ4iRAr4ZF6wOQ5g2KSZ3un/LqfbdCcCzpJU0oK3I5WIB
JWI0wmvMwdHo136+uiPiAgOVoNvTk/mdJLPw0RQ08QpHNQFLhOIVUpnawefR8Ev6
M4TH900LGvPwjh7YWNDv+ZmN8r/p9vWYj1F4qtAoBTtVrf44boqfaW1Z4IjQTA7I
2O8oe8UZu5NapP2XyUyEaQIDAQABoxMwETAPBgNVHRMBAf8EBTADAQH/MA0GCSqG
SIb3DQEBCwUAA4IBAQB4ocB5Hx0xrVuqFu264mvMsIecNgWv3n6MPhqnLNdrzr6v
K3XdrPOZdK/Ai0mKhlmBsnsGbTimDBxlCB2KDkZz6X1Yoa0+BL63SL6uvhWFgzMe
ucYaYJLjWIfAoR4Gp4qnffVLzn1Gfc1oChOlcfrRmHabjSynZrL7sidNde0UJHoH
PpiuO05GSgU4ndXB6DjDh38PYBNEZnvozBkDlNYPhmL/GpFoUMxE7Cx5zbO+t6wi
/6T0YbN8gHlY4HfJcQfDdyB+2yCIWmJ5+EdAjFvhnUUcBt/P7to/bfmZnNjibdwT
3eN1E5F/aRzIfFnwl37sKEea5fdnfJ55/7cCbpAp
-----END CERTIFICATE-----
`;

function testSettings(
  port: number,
  adminPassword: string,
  adminUser = "postgres",
): ProductionProvisioningSettings {
  const host = `127.0.0.1:${port}`;
  return {
    adminUrl: `postgres://${adminUser}:${adminPassword}@${host}/development_security_test_admin`,
    apiDatabaseUrl: `postgres://ds_api:d13-api-password@${host}/development_security_test_app`,
    workerDatabaseUrl: `postgres://ds_worker:d13-worker-password@${host}/development_security_test_app`,
    retentionDatabaseUrl: `postgres://ds_retention:d13-retention-password@${host}/development_security_test_app`,
    databaseName: "development_security_test_app",
    migratorPassword: "d13-migrator-password",
    tlsCa: TEST_CA,
    bootstrapEnabled: "1",
    testPostgresIsolated: "1",
  };
}

async function closedLoopbackPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address !== null ? address.port : 0;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error("expected provisioning to reject");
    },
    (error: unknown) => error,
  );
}

describe("production provisioning failure diagnostics", () => {
  it("keeps the catalogued settings code when the admin role is not the bootstrap role", async () => {
    const settings = testSettings(1, ADMIN_PASSWORD, "ds_bootstrap");
    await expect(
      provisionProductionDevelopmentSecurityDatabase(settings),
    ).rejects.toMatchObject({ code: "DS_PRODUCTION_ADMIN_URL_invalid" });
  });

  it("reports a refused connection with a system code and without credentials", async () => {
    const port = await closedLoopbackPort();
    const error = await rejectionOf(
      provisionProductionDevelopmentSecurityDatabase(
        testSettings(port, ADMIN_PASSWORD),
      ),
    );
    expect(error).toMatchObject({
      code: PRODUCTION_FAILED,
      safeCause: "ECONNREFUSED",
    });
    expect(String((error as Error).message)).not.toContain(ADMIN_PASSWORD);
  });

  it("describes failures as catalogued code plus safe cause for the CLI", () => {
    expect(
      describeProductionProvisioningFailure(
        new Error("DS_PRODUCTION_ROLE_MEMBERSHIP_mismatch"),
      ),
    ).toBe("DS_PRODUCTION_ROLE_MEMBERSHIP_mismatch");
    expect(
      describeProductionProvisioningFailure(
        Object.assign(new Error("connect failed"), { code: "28P01" }),
      ),
    ).toBe(`${PRODUCTION_FAILED} cause=28P01`);
    expect(
      describeProductionProvisioningFailure(
        new Error(`password authentication failed postgres://u:${ADMIN_PASSWORD}@h/d`),
      ),
    ).toBe(PRODUCTION_FAILED);
  });

  describe.skipIf(!EPHEMERAL_PORT)(
    "against the ephemeral PostgreSQL container",
    () => {
      it("reports the SQLSTATE of a rejected admin password without the password", async () => {
        const error = await rejectionOf(
          provisionProductionDevelopmentSecurityDatabase(
            testSettings(Number(EPHEMERAL_PORT), "d13-wrong-password"),
          ),
        );
        expect(error).toMatchObject({ code: PRODUCTION_FAILED, safeCause: "28P01" });
        expect(describeProductionProvisioningFailure(error)).toBe(
          `${PRODUCTION_FAILED} cause=28P01`,
        );
        expect(String((error as Error).message)).not.toContain("d13-wrong-password");
      });
    },
  );
});
