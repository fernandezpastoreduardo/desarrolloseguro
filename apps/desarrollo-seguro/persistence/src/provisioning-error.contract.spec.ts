import { describe, expect, it } from "vitest";
import { PostgresTestTargetError } from "./postgres-test-safety.js";
import {
  DevelopmentProvisioningError,
  describeProvisioningFailure,
  PROVISIONING_CATALOG_CODES,
  ProductionProvisioningError,
  ProvisioningError,
  toProvisioningError,
} from "./provisioning-error.js";

// Contrato unificado (D14): una sola clase de error y un solo catálogo para
// los aprovisionadores de producción (D13) y de desarrollo (D5c). Los códigos
// y mensajes listados aquí son los estables y no pueden cambiar.

const SECRET = "d14-secret-must-not-leak";
const PRODUCTION_FALLBACK =
  "development_security_production_database_setup_failed";
const DEVELOPMENT_FALLBACK = "development_security_database_provisioning_failed";

describe("unified provisioning error contract", () => {
  it("returns an already typed error unchanged", () => {
    const typed = new ProvisioningError("DS_PRODUCTION_ADMIN_URL_invalid", undefined);

    expect(toProvisioningError(typed, PRODUCTION_FALLBACK)).toBe(typed);
  });

  it("keeps a catalogued code carried in the message and drops the cause", () => {
    const failure = toProvisioningError(
      new Error("DS_PRODUCTION_ROLE_MEMBERSHIP_mismatch"),
      PRODUCTION_FALLBACK,
    );

    expect(failure.code).toBe("DS_PRODUCTION_ROLE_MEMBERSHIP_mismatch");
    expect(failure.safeCause).toBeUndefined();
    expect(failure.message).toBe("DS_PRODUCTION_ROLE_MEMBERSHIP_mismatch");
  });

  it("keeps the DS_TEST_ code of a PostgresTestTargetError without a cause", () => {
    const failure = toProvisioningError(
      new PostgresTestTargetError("DS_TEST_DATABASE_URL_must_use_loopback"),
      DEVELOPMENT_FALLBACK,
    );

    expect(failure.code).toBe("DS_TEST_DATABASE_URL_must_use_loopback");
    expect(failure.safeCause).toBeUndefined();
  });

  it("uses the module fallback for an uncatalogued message and drops it", () => {
    const failure = toProvisioningError(
      new Error(`password authentication failed ${SECRET}`),
      PRODUCTION_FALLBACK,
    );

    expect(failure.code).toBe(PRODUCTION_FALLBACK);
    expect(failure.safeCause).toBeUndefined();
    expect(failure.message).not.toContain(SECRET);
  });

  it("keeps a SQLSTATE as safe cause", () => {
    const failure = toProvisioningError(
      Object.assign(new Error(`auth failed ${SECRET}`), { code: "28P01" }),
      DEVELOPMENT_FALLBACK,
    );

    expect(failure.code).toBe(DEVELOPMENT_FALLBACK);
    expect(failure.safeCause).toBe("28P01");
  });

  it("keeps a system code such as ECONNREFUSED as safe cause", () => {
    const failure = toProvisioningError(
      Object.assign(new Error("connect failed"), { code: "ECONNREFUSED" }),
      PRODUCTION_FALLBACK,
    );

    expect(failure.safeCause).toBe("ECONNREFUSED");
  });

  it("drops the raw message and any cause of a malformed URI error", () => {
    const failure = toProvisioningError(
      new URIError(`URI malformed ${SECRET}`),
      DEVELOPMENT_FALLBACK,
    );

    expect(failure.code).toBe(DEVELOPMENT_FALLBACK);
    expect(failure.safeCause).toBeUndefined();
    expect(describeProvisioningFailure(failure, DEVELOPMENT_FALLBACK)).toBe(
      DEVELOPMENT_FALLBACK,
    );
  });

  it("formats the CLI line as code or code plus cause, never the raw message", () => {
    const withCause = Object.assign(new Error(`x ${SECRET}`), { code: "28P01" });

    expect(describeProvisioningFailure(withCause, PRODUCTION_FALLBACK)).toBe(
      `${PRODUCTION_FALLBACK} cause=28P01`,
    );
    expect(
      describeProvisioningFailure(new Error("DS_PRODUCTION_TLS_CA_invalid"), PRODUCTION_FALLBACK),
    ).toBe("DS_PRODUCTION_TLS_CA_invalid");
  });

  it("gives each module its own stable fallback code and error name", () => {
    const production = toProvisioningError(new Error(SECRET), PRODUCTION_FALLBACK);
    const development = toProvisioningError(new Error(SECRET), DEVELOPMENT_FALLBACK);

    expect(production.code).toBe(PRODUCTION_FALLBACK);
    expect(development.code).toBe(DEVELOPMENT_FALLBACK);
    expect(new ProductionProvisioningError("DS_PRODUCTION_TLS_CA_invalid", undefined)).toMatchObject({
      name: "ProductionProvisioningError",
    });
    expect(new DevelopmentProvisioningError("DS_PROVISION_SETTINGS_INVALID", undefined)).toMatchObject({
      name: "DevelopmentProvisioningError",
    });
    expect(
      new ProductionProvisioningError("DS_PRODUCTION_TLS_CA_invalid", undefined),
    ).toBeInstanceOf(ProvisioningError);
  });

  it("catalogue contains every stable code of both provisioners and the tests' DS_TEST codes", () => {
    expect(PROVISIONING_CATALOG_CODES).toEqual(
      expect.arrayContaining([
        // D13: producción
        "DS_PRODUCTION_BOOTSTRAP_ENABLED_required",
        "DS_PRODUCTION_PROVISION_SETTINGS_invalid",
        "DS_PRODUCTION_DATABASE_NAME_must_match_dedicated_database",
        "DS_PRODUCTION_ADMIN_URL_invalid",
        "DS_PRODUCTION_TLS_CA_invalid",
        "DS_PRODUCTION_API_DATABASE_URL_invalid",
        "DS_PRODUCTION_WORKER_DATABASE_URL_invalid",
        "DS_PRODUCTION_RETENTION_DATABASE_URL_invalid",
        "DS_PRODUCTION_MANAGED_ROLE_COLLISION",
        "DS_PRODUCTION_ROLE_MEMBERSHIP_mismatch",
        "DS_PRODUCTION_DATABASE_OWNER_mismatch",
        "development_security_production_database_setup_failed",
        // D5c: desarrollo
        "DS_PROVISION_SETTINGS_INVALID",
        "DS_PROVISION_DATABASE_NAME_must_target_isolated_test_database",
        "development_security_database_name_invalid",
        "development_security_admin_database_name_invalid",
        "development_security_settings_missing",
        "development_security_role_name_collision",
        "development_security_role_password_missing",
        "development_security_role_membership_mismatch",
        "development_security_database_owner_mismatch",
        "development_security_database_provisioning_failed",
        // postgres-test-safety
        "DS_TEST_POSTGRES_ISOLATED_opt_in_required",
        "DS_TEST_DATABASE_URL_required",
        "DS_TEST_DATABASE_URL_invalid",
        "DS_TEST_DATABASE_URL_must_use_postgres",
        "DS_TEST_DATABASE_URL_must_use_loopback",
        "DS_TEST_DATABASE_URL_overrides_forbidden",
        "DS_TEST_DATABASE_URL_name_malformed",
        "DS_TEST_DATABASE_URL_must_target_isolated_database",
      ]),
    );
  });
});
