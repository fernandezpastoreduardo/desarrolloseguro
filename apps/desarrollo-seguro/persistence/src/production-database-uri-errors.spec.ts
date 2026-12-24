import { describe, expect, it } from "vitest";
import {
  assertSafeProductionProvisioningTarget,
  type ProductionProvisioningSettings,
} from "./production-provision-database.js";

// Certificado de prueba autofirmado; solo se usa para pasar la validación de CA.
const SAFE_CA = `-----BEGIN CERTIFICATE-----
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

const SAFE_SETTINGS: ProductionProvisioningSettings = {
  adminUrl:
    "postgresql://ds_bootstrap:local-only@development-security-database:5432/postgres",
  apiDatabaseUrl:
    "postgresql://ds_api:local-api-only@development-security-database:5432/desarrollo_seguro",
  workerDatabaseUrl:
    "postgresql://ds_worker:local-worker-only@development-security-database:5432/desarrollo_seguro",
  retentionDatabaseUrl:
    "postgresql://ds_retention:local-retention-only@development-security-database:5432/desarrollo_seguro",
  databaseName: "desarrollo_seguro",
  migratorPassword: "local-migrator-only",
  tlsCa: SAFE_CA,
  bootstrapEnabled: "1",
  testPostgresIsolated: undefined,
};

// %E0%A4%A es una secuencia de escape UTF-8 truncada: decodeURIComponent lanza URIError.
const MALFORMED_ESCAPE = "%E0%A4%A";
const SECRET = "s3cr3t-pass";

function captureError(action: () => unknown): Error {
  try {
    action();
  } catch (error) {
    return error as Error;
  }
  throw new Error("expected_action_to_throw");
}

describe("production provisioning: malformed percent-encoding in database URIs", () => {
  it("reports a malformed admin username as the admin URL code, not a bare URIError", () => {
    const error = captureError(() =>
      assertSafeProductionProvisioningTarget({
        ...SAFE_SETTINGS,
        adminUrl: `postgresql://ds_bootstrap${MALFORMED_ESCAPE}:${SECRET}@development-security-database:5432/postgres`,
      }),
    );
    expect(error).not.toBeInstanceOf(URIError);
    expect(error.message).toBe("DS_PRODUCTION_ADMIN_URL_invalid");
  });

  it("reports a malformed admin username in test mode with the admin URL code", () => {
    const error = captureError(() =>
      assertSafeProductionProvisioningTarget({
        ...SAFE_SETTINGS,
        adminUrl: `postgresql://${MALFORMED_ESCAPE}:${SECRET}@127.0.0.1:5432/development_security_test_admin`,
        apiDatabaseUrl:
          "postgresql://ds_api:local-only@127.0.0.1:5432/development_security_test_production_bootstrap",
        workerDatabaseUrl:
          "postgresql://ds_worker:local-only@127.0.0.1:5432/development_security_test_production_bootstrap",
        retentionDatabaseUrl:
          "postgresql://ds_retention:local-only@127.0.0.1:5432/development_security_test_production_bootstrap",
        databaseName: "development_security_test_production_bootstrap",
        testPostgresIsolated: "1",
      }),
    );
    expect(error).not.toBeInstanceOf(URIError);
    expect(error.message).toBe("DS_PRODUCTION_ADMIN_URL_invalid");
  });

  it("reports a malformed runtime username with that runtime URL's code", () => {
    const error = captureError(() =>
      assertSafeProductionProvisioningTarget({
        ...SAFE_SETTINGS,
        apiDatabaseUrl: `postgresql://ds_api${MALFORMED_ESCAPE}:${SECRET}@development-security-database:5432/desarrollo_seguro`,
      }),
    );
    expect(error).not.toBeInstanceOf(URIError);
    expect(error.message).toBe("DS_PRODUCTION_API_DATABASE_URL_invalid");
  });

  it("reports a malformed runtime password at validation time, not during provisioning", () => {
    const error = captureError(() =>
      assertSafeProductionProvisioningTarget({
        ...SAFE_SETTINGS,
        workerDatabaseUrl: `postgresql://ds_worker:${MALFORMED_ESCAPE}@development-security-database:5432/desarrollo_seguro`,
      }),
    );
    expect(error).not.toBeInstanceOf(URIError);
    expect(error.message).toBe("DS_PRODUCTION_WORKER_DATABASE_URL_invalid");
  });

  it.each([
    ["admin", { adminUrl: `postgresql://ds_bootstrap${MALFORMED_ESCAPE}:${SECRET}@development-security-database:5432/postgres` }],
    ["api", { apiDatabaseUrl: `postgresql://ds_api${MALFORMED_ESCAPE}:${SECRET}@development-security-database:5432/desarrollo_seguro` }],
    ["worker", { workerDatabaseUrl: `postgresql://ds_worker:${MALFORMED_ESCAPE}${SECRET}@development-security-database:5432/desarrollo_seguro` }],
  ])("never includes the URI or password in the %s error", (_label, override) => {
    const error = captureError(() =>
      assertSafeProductionProvisioningTarget({ ...SAFE_SETTINGS, ...override }),
    );
    expect(error.message).not.toContain(SECRET);
    expect(error.message).not.toContain("postgresql://");
    expect(error.message).not.toContain(MALFORMED_ESCAPE);
    expect(String(error.stack ?? "")).not.toContain(SECRET);
  });
});
