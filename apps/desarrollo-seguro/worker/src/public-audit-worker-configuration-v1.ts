import { readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { X509Certificate } from "node:crypto";
import { checkServerIdentity } from "node:tls";
import type { PoolConfig } from "pg";

const ENABLED = "DS_PUBLIC_AUDIT_WORKER_ENABLED";
const DATABASE_URL_FILE = "DS_PUBLIC_WORKER_DATABASE_URL_FILE";
const DATABASE_TLS_CA_FILE = "DS_PUBLIC_WORKER_DATABASE_TLS_CA_FILE";
const OPENAI_API_KEY_FILE = "DS_PUBLIC_WORKER_OPENAI_API_KEY_FILE";
const IDLE_DELAY = "DS_PUBLIC_WORKER_IDLE_DELAY_MS";
const ERROR_DELAY = "DS_PUBLIC_WORKER_ERROR_DELAY_MS";
const PRODUCTION_DATABASE_HOST = "development-security-database";
const DATABASE_NAME = "desarrollo_seguro";
const DATABASE_ROLE = "ds_public_worker_login";
const CONFIGURATION_ERROR = "public_audit_worker_configuration_invalid";
const DATABASE_ERROR = "public_audit_worker_database_configuration_invalid";
const MAX_WORKER_DELAY_MS = 600_000;
const DEFAULT_IDLE_DELAY_MS = 1_000;
const DEFAULT_ERROR_DELAY_MS = 5_000;
const PEM_CERTIFICATE_PATTERN = /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/gu;

export type PublicAuditWorkerConfigurationV1 =
  | { status: "disabled" }
  | {
    status: "enabled";
    databaseUrlFile: string;
    databaseTlsCaFile: string | undefined;
    openAiApiKeyFile: string;
    idleDelayMs: number;
    errorDelayMs: number;
    production: boolean;
  };

/** Resolves public-worker settings without opening secret files or resources. */
export function resolvePublicAuditWorkerConfigurationV1(
  environment: NodeJS.ProcessEnv,
): PublicAuditWorkerConfigurationV1 {
  if (environment.OPENAI_API_KEY !== undefined) throw new Error(CONFIGURATION_ERROR);
  const enabled = environment[ENABLED];
  if (enabled === undefined || enabled === "false") return { status: "disabled" };
  if (enabled !== "true") throw new Error(CONFIGURATION_ERROR);

  const databaseUrlFile = environment[DATABASE_URL_FILE];
  const databaseTlsCaFile = environment[DATABASE_TLS_CA_FILE];
  const openAiApiKeyFile = environment[OPENAI_API_KEY_FILE];
  const idleDelayMs = parseDelay(environment[IDLE_DELAY], DEFAULT_IDLE_DELAY_MS);
  const errorDelayMs = parseDelay(environment[ERROR_DELAY], DEFAULT_ERROR_DELAY_MS);
  if (
    typeof databaseUrlFile !== "string" || !isAbsolute(databaseUrlFile) ||
    databaseTlsCaFile !== undefined && !isAbsolute(databaseTlsCaFile) ||
    typeof openAiApiKeyFile !== "string" || !isAbsolute(openAiApiKeyFile) ||
    idleDelayMs === null || errorDelayMs === null ||
    environment.DS_PUBLIC_WORKER_DATABASE_URL !== undefined ||
    environment.DS_WORKER_DATABASE_URL !== undefined ||
    environment.DS_WORKER_DATABASE_URL_FILE !== undefined
  ) {
    throw new Error(CONFIGURATION_ERROR);
  }

  return {
    status: "enabled",
    databaseUrlFile,
    databaseTlsCaFile,
    openAiApiKeyFile,
    idleDelayMs,
    errorDelayMs,
    production: environment.NODE_ENV === "production",
  };
}

/** Builds a least-privilege PostgreSQL pool config from the dedicated public secret. */
export function resolvePublicAuditWorkerPoolConfigV1(
  configuration: Extract<PublicAuditWorkerConfigurationV1, { status: "enabled" }>,
): PoolConfig {
  if (!configuration || configuration.status !== "enabled") throw new Error(DATABASE_ERROR);
  try {
    if (configuration.databaseTlsCaFile !== undefined && !isAbsolute(configuration.databaseTlsCaFile)) {
      throw new Error(DATABASE_ERROR);
    }
    if (configuration.production && !configuration.databaseTlsCaFile) throw new Error(DATABASE_ERROR);
    const connectionString = readPublicWorkerDatabaseUrl(configuration.databaseUrlFile, configuration.production);
    const poolConfig: PoolConfig = {
      connectionString,
      max: 1,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 10_000,
      application_name: "desarrollo-seguro-public-audit-worker",
    };
    if (configuration.databaseTlsCaFile) {
      poolConfig.ssl = {
        ca: readVerifiedCa(configuration.databaseTlsCaFile),
        checkServerIdentity,
        minVersion: "TLSv1.2",
        rejectUnauthorized: true,
      };
    }
    return poolConfig;
  } catch {
    throw new Error(DATABASE_ERROR);
  }
}

function readPublicWorkerDatabaseUrl(path: string, production: boolean): string {
  let connectionString: string;
  try {
    const contents = readFileSync(path, "utf8");
    connectionString = contents.replace(/\r?\n$/u, "");
  } catch {
    throw new Error(DATABASE_ERROR);
  }
  if (!connectionString || connectionString.trim() !== connectionString || /[\r\n]/u.test(connectionString)) {
    throw new Error(DATABASE_ERROR);
  }

  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error(DATABASE_ERROR);
  }
  let username: string;
  try {
    username = decodeURIComponent(url.username);
  } catch {
    throw new Error(DATABASE_ERROR);
  }
  const host = url.hostname.replace(/^\[|\]$/gu, "").toLowerCase();
  if (
    (url.protocol !== "postgres:" && url.protocol !== "postgresql:") ||
    username !== DATABASE_ROLE || !url.password ||
    url.pathname !== `/${DATABASE_NAME}` || url.search || url.hash ||
    !host || production && (host !== PRODUCTION_DATABASE_HOST || url.port !== "5432")
  ) {
    throw new Error(DATABASE_ERROR);
  }
  return connectionString;
}

function readVerifiedCa(path: string): string {
  let ca: string;
  try {
    ca = readFileSync(path, "utf8");
  } catch {
    throw new Error(DATABASE_ERROR);
  }
  const certificates = [...ca.matchAll(PEM_CERTIFICATE_PATTERN)].map(([certificate]) => certificate);
  if (certificates.length === 0 || ca.replace(PEM_CERTIFICATE_PATTERN, "").trim().length > 0) {
    throw new Error(DATABASE_ERROR);
  }
  try {
    if (certificates.some((certificate) => !new X509Certificate(certificate).ca)) {
      throw new Error(DATABASE_ERROR);
    }
  } catch {
    throw new Error(DATABASE_ERROR);
  }
  return ca;
}

function parseDelay(value: string | undefined, fallback: number): number | null {
  if (value === undefined) return fallback;
  if (!/^(0|[1-9]\d*)$/u.test(value)) return null;
  const delay = Number(value);
  return Number.isSafeInteger(delay) && delay > 0 && delay <= MAX_WORKER_DELAY_MS ? delay : null;
}
