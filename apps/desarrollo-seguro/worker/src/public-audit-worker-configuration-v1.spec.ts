import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkServerIdentity } from "node:tls";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  resolvePublicAuditWorkerConfigurationV1,
  resolvePublicAuditWorkerPoolConfigV1,
} from "./public-audit-worker-configuration-v1.js";
import { createPublicAuditWorkerPoolV1 } from "./public-audit-worker-pool-v1.js";

const PUBLIC_DATABASE_URL = "postgresql://ds_public_worker_login:public-secret@development-security-database:5432/desarrollo_seguro";
const ERROR_CODE = "public_audit_worker_database_configuration_invalid";
let temporaryDirectory: string | undefined;

afterEach(() => {
  if (!temporaryDirectory) return;
  rmSync(temporaryDirectory, { recursive: true, force: true });
  temporaryDirectory = undefined;
});

describe("resolvePublicAuditWorkerConfigurationV1", () => {
  it("stays off by default without reading configured secrets or constructing a pool", () => {
    const createPool = vi.fn();
    const environment = {
      DS_PUBLIC_WORKER_DATABASE_URL_FILE: "/missing/public-worker-url",
      DS_PUBLIC_WORKER_DATABASE_TLS_CA_FILE: "/missing/ca.pem",
      DS_PUBLIC_WORKER_OPENAI_API_KEY_FILE: "/missing/openai-key",
    };

    expect(resolvePublicAuditWorkerConfigurationV1(environment)).toEqual({ status: "disabled" });
    expect(createPublicAuditWorkerPoolV1(environment, createPool)).toEqual({ status: "disabled" });
    expect(createPool).not.toHaveBeenCalled();
  });

  it("requires the exact opt-in literal and all public-only paths when enabled", () => {
    expect(() => resolvePublicAuditWorkerConfigurationV1({ DS_PUBLIC_AUDIT_WORKER_ENABLED: "yes" }))
      .toThrow("public_audit_worker_configuration_invalid");
    expect(() => resolvePublicAuditWorkerConfigurationV1({
      DS_PUBLIC_AUDIT_WORKER_ENABLED: "true",
      DS_PUBLIC_WORKER_DATABASE_URL: PUBLIC_DATABASE_URL,
    })).toThrow("public_audit_worker_configuration_invalid");
    expect(() => resolvePublicAuditWorkerConfigurationV1({
      ...enabledEnvironment(),
      DS_WORKER_DATABASE_URL_FILE: "/run/private/worker-database-url",
    })).toThrow("public_audit_worker_configuration_invalid");
    expect(() => resolvePublicAuditWorkerConfigurationV1({
      ...enabledEnvironment(),
      DS_PUBLIC_WORKER_DATABASE_URL_FILE: "relative/url",
    })).toThrow("public_audit_worker_configuration_invalid");
  });

  it("rejects an inherited OpenAI API key without exposing its value", () => {
    const secretMarker = "must-not-appear-in-errors";
    const environments = [
      {
        ...enabledEnvironment(),
        OPENAI_API_KEY: secretMarker,
      },
      { DS_PUBLIC_AUDIT_WORKER_ENABLED: "false", OPENAI_API_KEY: secretMarker },
      { OPENAI_API_KEY: secretMarker },
    ];
    for (const environment of environments) {
      try {
        resolvePublicAuditWorkerConfigurationV1(environment);
        throw new Error("expected inherited key to be rejected");
      } catch (error) {
        expect(error).toHaveProperty("message", "public_audit_worker_configuration_invalid");
        expect(String(error)).not.toContain(secretMarker);
      }
    }
  });

  it("returns only dedicated public worker settings", () => {
    expect(resolvePublicAuditWorkerConfigurationV1(enabledEnvironment())).toEqual({
      status: "enabled",
      databaseUrlFile: "/run/development-security-secrets/public-worker-database-url",
      databaseTlsCaFile: undefined,
      openAiApiKeyFile: "/run/development-security-secrets/openai-api-key",
      production: false,
      idleDelayMs: 1_000,
      errorDelayMs: 5_000,
    });
  });

  it("rejects malformed or out-of-range loop delays", () => {
    for (const delay of ["0", "-1", "600001", "many"]) {
      expect(() => resolvePublicAuditWorkerConfigurationV1({
        ...enabledEnvironment(),
        DS_PUBLIC_WORKER_IDLE_DELAY_MS: delay,
      })).toThrow("public_audit_worker_configuration_invalid");
    }
  });
});

describe("resolvePublicAuditWorkerPoolConfigV1", () => {
  it("uses the dedicated public database identity and bounded pool settings", () => {
    temporaryDirectory = mkdtempSync(join(tmpdir(), "ds-public-worker-pool-"));
    const { configuration } = createEnabledConfiguration(temporaryDirectory);

    expect(resolvePublicAuditWorkerPoolConfigV1(configuration)).toEqual({
      connectionString: PUBLIC_DATABASE_URL,
      max: 1,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 10_000,
      application_name: "desarrollo-seguro-public-audit-worker",
    });
  });

  it.each([
    "postgresql://ds_worker:private-secret@development-security-database:5432/desarrollo_seguro",
    "postgresql://ds_api:secret@development-security-database:5432/desarrollo_seguro",
    "postgresql://ds_public_worker_login@development-security-database:5432/desarrollo_seguro",
    "postgresql://ds_public_worker_login:secret@development-security-database:5432/other_db",
    "postgresql://ds_public_worker_login:secret@development-security-database:5432/desarrollo_seguro?host=localhost",
    "postgresql://ds_public_worker_login:secret@development-security-database:5432/desarrollo_seguro#fragment",
  ])("rejects non-public or malformed database URL: %s", (databaseUrl) => {
    temporaryDirectory = mkdtempSync(join(tmpdir(), "ds-public-worker-pool-"));
    const { configuration, databaseUrlFile } = createEnabledConfiguration(temporaryDirectory);
    writeFileSync(databaseUrlFile, databaseUrl, { mode: 0o600 });
    expect(() => resolvePublicAuditWorkerPoolConfigV1(configuration)).toThrow(ERROR_CODE);
  });

  it.each([
    "postgresql://ds_public_worker_login:secret@other-db:5432/desarrollo_seguro",
    "postgresql://ds_public_worker_login:secret@development-security-database:5433/desarrollo_seguro",
  ])("rejects a non-production DB host/port in production: %s", (databaseUrl) => {
    temporaryDirectory = mkdtempSync(join(tmpdir(), "ds-public-worker-pool-"));
    const { configuration, databaseUrlFile } = createEnabledConfiguration(temporaryDirectory);
    writeFileSync(databaseUrlFile, databaseUrl, { mode: 0o600 });
    expect(() => resolvePublicAuditWorkerPoolConfigV1({ ...configuration, production: true })).toThrow(ERROR_CODE);
  });

  it("requires a valid CA-verified TLS configuration in production", () => {
    temporaryDirectory = mkdtempSync(join(tmpdir(), "ds-public-worker-pool-"));
    const { configuration } = createEnabledConfiguration(temporaryDirectory);
    const production = { ...configuration, production: true } as const;
    expect(() => resolvePublicAuditWorkerPoolConfigV1(production)).toThrow(ERROR_CODE);

    const caPath = join(temporaryDirectory, "database-ca.crt");
    generateCertificateAuthority(caPath);
    const ca = readFileSync(caPath, "utf8");
    expect(resolvePublicAuditWorkerPoolConfigV1({ ...production, databaseTlsCaFile: caPath })).toEqual({
      connectionString: PUBLIC_DATABASE_URL,
      max: 1,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 10_000,
      application_name: "desarrollo-seguro-public-audit-worker",
      ssl: {
        ca,
        checkServerIdentity,
        minVersion: "TLSv1.2",
        rejectUnauthorized: true,
      },
    });
  });

  it("rejects relative, missing, unreadable, malformed, and non-CA certificates in production", () => {
    temporaryDirectory = mkdtempSync(join(tmpdir(), "ds-public-worker-pool-"));
    const { configuration } = createEnabledConfiguration(temporaryDirectory);
    const production = { ...configuration, production: true } as const;

    const relativeCaPath = ".public-worker-relative-ca-test.pem";
    const relativeCaAbsolutePath = join(process.cwd(), relativeCaPath);
    generateCertificateAuthority(relativeCaAbsolutePath);
    try {
      expect(() => resolvePublicAuditWorkerPoolConfigV1({
        ...production,
        databaseTlsCaFile: relativeCaPath,
      })).toThrow(ERROR_CODE);
    } finally {
      rmSync(relativeCaAbsolutePath, { force: true });
    }
    expect(() => resolvePublicAuditWorkerPoolConfigV1({
      ...production,
      databaseTlsCaFile: join(temporaryDirectory!, "missing-ca.pem"),
    })).toThrow(ERROR_CODE);

    const unreadableCaPath = join(temporaryDirectory, "ca-directory");
    mkdirSync(unreadableCaPath);
    expect(() => resolvePublicAuditWorkerPoolConfigV1({
      ...production,
      databaseTlsCaFile: unreadableCaPath,
    })).toThrow(ERROR_CODE);

    const malformedCaPath = join(temporaryDirectory, "malformed-ca.pem");
    writeFileSync(malformedCaPath, "private-ca-secret-marker");
    expect(() => resolvePublicAuditWorkerPoolConfigV1({
      ...production,
      databaseTlsCaFile: malformedCaPath,
    })).toThrow(ERROR_CODE);

    const nonCaPath = join(temporaryDirectory, "non-ca.crt");
    generateCertificate(nonCaPath, false);
    expect(() => resolvePublicAuditWorkerPoolConfigV1({
      ...production,
      databaseTlsCaFile: nonCaPath,
    })).toThrow(ERROR_CODE);
  });

  it("keeps TLS file read and validation failures categorical and secret-free", () => {
    temporaryDirectory = mkdtempSync(join(tmpdir(), "ds-public-worker-pool-"));
    const { configuration } = createEnabledConfiguration(temporaryDirectory);
    const production = { ...configuration, production: true } as const;
    const caPath = join(temporaryDirectory, "secret-bearing-ca.pem");
    const secretMarker = "private-ca-secret-marker";
    writeFileSync(caPath, secretMarker);

    try {
      resolvePublicAuditWorkerPoolConfigV1({ ...production, databaseTlsCaFile: caPath });
      throw new Error("expected invalid CA failure");
    } catch (error) {
      expect(error).toHaveProperty("message", ERROR_CODE);
      expect(String(error)).not.toContain(secretMarker);
    }

    try {
      resolvePublicAuditWorkerPoolConfigV1({
        ...production,
        databaseTlsCaFile: join(temporaryDirectory, "missing-secret-ca.pem"),
      });
      throw new Error("expected unreadable CA failure");
    } catch (error) {
      expect(error).toHaveProperty("message", ERROR_CODE);
      expect(String(error)).not.toContain("missing-secret-ca");
    }
  });

  it("uses verified TLS outside production whenever a CA is configured", () => {
    temporaryDirectory = mkdtempSync(join(tmpdir(), "ds-public-worker-pool-"));
    const { configuration } = createEnabledConfiguration(temporaryDirectory);
    const caPath = join(temporaryDirectory, "database-ca.crt");
    generateCertificateAuthority(caPath);

    expect(resolvePublicAuditWorkerPoolConfigV1({ ...configuration, databaseTlsCaFile: caPath }).ssl)
      .toMatchObject({ checkServerIdentity, minVersion: "TLSv1.2", rejectUnauthorized: true });
  });

  it("does not expose secret content in read or validation errors", () => {
    temporaryDirectory = mkdtempSync(join(tmpdir(), "ds-public-worker-pool-"));
    const { configuration, databaseUrlFile } = createEnabledConfiguration(temporaryDirectory);
    writeFileSync(databaseUrlFile, "private-secret-marker", { mode: 0o600 });
    try {
      resolvePublicAuditWorkerPoolConfigV1(configuration);
      throw new Error("expected URL validation failure");
    } catch (error) {
      expect(error).toHaveProperty("message", ERROR_CODE);
      expect(String(error)).not.toContain("private-secret-marker");
    }

    expect(() => resolvePublicAuditWorkerPoolConfigV1({
      ...configuration,
      databaseUrlFile: `${configuration.databaseUrlFile}.missing`,
    })).toThrow(ERROR_CODE);
  });
});

describe("createPublicAuditWorkerPoolV1", () => {
  it("constructs a dedicated pool and closes it idempotently", async () => {
    temporaryDirectory = mkdtempSync(join(tmpdir(), "ds-public-worker-pool-"));
    const { environment } = createEnabledConfiguration(temporaryDirectory);
    const pool = { end: vi.fn().mockResolvedValue(undefined), query: vi.fn() };
    const createPool = vi.fn(() => pool);
    const created = createPublicAuditWorkerPoolV1(environment, createPool);
    if (created.status !== "enabled") throw new Error("expected enabled pool");

    expect(createPool).toHaveBeenCalledWith(expect.objectContaining({
      connectionString: PUBLIC_DATABASE_URL,
      max: 1,
      application_name: "desarrollo-seguro-public-audit-worker",
    }));
    await created.close();
    await created.close();
    expect(pool.end).toHaveBeenCalledOnce();
  });

  it("wraps pool construction and cleanup errors in safe codes", async () => {
    temporaryDirectory = mkdtempSync(join(tmpdir(), "ds-public-worker-pool-"));
    const { environment } = createEnabledConfiguration(temporaryDirectory);
    expect(() => createPublicAuditWorkerPoolV1(environment, () => { throw new Error("secret-bearing database error"); }))
      .toThrow("public_audit_worker_pool_creation_failed");
    const pool = { end: vi.fn().mockRejectedValue(new Error("secret-bearing database error")), query: vi.fn() };
    const created = createPublicAuditWorkerPoolV1(environment, () => pool);
    if (created.status !== "enabled") throw new Error("expected enabled pool");
    await expect(created.close()).rejects.toThrow("public_audit_worker_pool_close_failed");
    await expect(created.close()).rejects.toThrow("public_audit_worker_pool_close_failed");
    expect(pool.end).toHaveBeenCalledOnce();
  });
});

function enabledEnvironment(): NodeJS.ProcessEnv {
  return {
    DS_PUBLIC_AUDIT_WORKER_ENABLED: "true",
    DS_PUBLIC_WORKER_DATABASE_URL_FILE: "/run/development-security-secrets/public-worker-database-url",
    DS_PUBLIC_WORKER_OPENAI_API_KEY_FILE: "/run/development-security-secrets/openai-api-key",
  };
}

function createEnabledConfiguration(directory: string) {
  const databaseUrlFile = join(directory, "public-worker-database-url");
  writeFileSync(databaseUrlFile, `${PUBLIC_DATABASE_URL}\n`, { mode: 0o600 });
  const environment = {
    ...enabledEnvironment(),
    DS_PUBLIC_WORKER_DATABASE_URL_FILE: databaseUrlFile,
  };
  const configuration = resolvePublicAuditWorkerConfigurationV1(environment);
  if (configuration.status !== "enabled") throw new Error("expected enabled configuration");
  return { configuration, databaseUrlFile, environment };
}

function generateCertificateAuthority(certificatePath: string): void {
  generateCertificate(certificatePath, true);
}

function generateCertificate(certificatePath: string, isCa: boolean): void {
  execFileSync("/usr/bin/openssl", [
    "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
    "-subj", "/CN=Development Security public worker test CA",
    "-addext", `basicConstraints=critical,CA:${isCa ? "TRUE" : "FALSE"}`,
    "-keyout", join(temporaryDirectory ?? tmpdir(), "public-worker-test-key.pem"),
    "-out", certificatePath,
  ], { stdio: "ignore" });
}
