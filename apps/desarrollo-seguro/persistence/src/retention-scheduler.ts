import { readFileSync } from "node:fs";
import { X509Certificate } from "node:crypto";
import { checkServerIdentity } from "node:tls";
import { pathToFileURL } from "node:url";
import { Pool, type PoolConfig } from "pg";
import { decodeUriComponentOrThrow } from "./database-uri-component.js";
import { emitSchedulerNotification } from "./scheduler-notification.js";

export const RETENTION_WINDOW_MS = 90 * 24 * 60 * 60 * 1_000;
export const PUBLIC_INACTIVITY_WINDOW_MS = 30 * 24 * 60 * 60 * 1_000;
export const RETENTION_INTERVAL_MS = 24 * 60 * 60 * 1_000;
const RETENTION_FAILURE = "retention_cycle_failed";
const RETENTION_RESULT_INVALID = "report_retention_result_invalid";
const RETENTION_CONFIGURATION_INVALID = "retention_configuration_invalid";
const RETENTION_DATABASE_URL_FILE = "DS_RETENTION_DATABASE_URL_FILE";
const RETENTION_TLS_CA_FILE = "DS_RETENTION_DATABASE_TLS_CA_FILE";
const RETENTION_HOST = "development-security-database";
const RETENTION_DATABASE = "desarrollo_seguro";
const RETENTION_ROLE = "ds_retention";
const PRODUCTION_ENVIRONMENT = "production";
const PEM_CERTIFICATE_PATTERN =
  /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/gu;

export function resolveRetentionPoolConfig(
  environment: NodeJS.ProcessEnv,
): PoolConfig {
  const databaseUrl = readSecretFile(environment[RETENTION_DATABASE_URL_FILE]);
  const caFilePath = environment[RETENTION_TLS_CA_FILE];
  if (environment.NODE_ENV === PRODUCTION_ENVIRONMENT && !caFilePath) {
    throw new Error(RETENTION_CONFIGURATION_INVALID);
  }
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(databaseUrl);
  } catch {
    throw new Error(RETENTION_CONFIGURATION_INVALID);
  }
  const username = decodeUriComponentOrThrow(
    parsedUrl.username,
    RETENTION_CONFIGURATION_INVALID,
  );
  decodeUriComponentOrThrow(parsedUrl.password, RETENTION_CONFIGURATION_INVALID);
  if (
    (parsedUrl.protocol !== "postgres:" &&
      parsedUrl.protocol !== "postgresql:") ||
    parsedUrl.hostname !== RETENTION_HOST ||
    parsedUrl.port !== "5432" ||
    parsedUrl.pathname !== `/${RETENTION_DATABASE}` ||
    username !== RETENTION_ROLE ||
    !parsedUrl.password ||
    parsedUrl.search ||
    parsedUrl.hash
  ) {
    throw new Error(RETENTION_CONFIGURATION_INVALID);
  }
  const config: PoolConfig = {
    connectionString: databaseUrl,
    max: 1,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 10_000,
    application_name: "desarrollo-seguro-retention",
  };
  if (caFilePath) {
    config.ssl = {
      ca: readCertificateAuthority(caFilePath),
      checkServerIdentity,
      minVersion: "TLSv1.2",
      rejectUnauthorized: true,
    };
  }
  return config;
}

export async function runRetentionCycle(
  pool: Pick<Pool, "query">,
  now: () => Date = () => new Date(),
): Promise<number> {
  const cutoff = new Date(now().getTime() - RETENTION_WINDOW_MS);
  const result = await pool.query<{ deleted_rows: unknown }>(
    "SELECT public.ds_purge_expired_reports($1) AS deleted_rows",
    [cutoff],
  );
  const deletedRows = result.rows[0]?.deleted_rows;
  if (
    typeof deletedRows !== "number" ||
    !Number.isSafeInteger(deletedRows) ||
    deletedRows < 0
  ) {
    throw new Error(RETENTION_RESULT_INVALID);
  }
  return deletedRows;
}

export async function runInactivePublicReportCleanup(
  pool: Pick<Pool, "query">,
  now: () => Date = () => new Date(),
): Promise<number> {
  const cutoff = new Date(now().getTime() - PUBLIC_INACTIVITY_WINDOW_MS);
  const result = await pool.query<{ deleted_rows: unknown }>(
    "SELECT public.ds_purge_inactive_public_reports($1) AS deleted_rows",
    [cutoff],
  );
  const deletedRows = result.rows[0]?.deleted_rows;
  if (
    typeof deletedRows !== "number" ||
    !Number.isSafeInteger(deletedRows) ||
    deletedRows < 0
  ) {
    throw new Error(RETENTION_RESULT_INVALID);
  }
  return deletedRows;
}

// Margen frente a la frontera SQL: la función compara el corte con now() de la base de datos y rechaza cortes
// más recientes que 90 días. El reloj de la aplicación puede ir por delante, así que el corte se retrasa un minuto.
export const FAILED_CATEGORY_BOUNDARY_MARGIN_MS = 60_000;

// T7c: la categoría de fallo de un trabajo V2 se conserva como máximo 90 días (dictamen 27.9).
export async function runFailedJobCategoryPurge(
  pool: Pick<Pool, "query">,
  now: () => Date = () => new Date(),
): Promise<number> {
  const cutoff = new Date(now().getTime() - RETENTION_WINDOW_MS - FAILED_CATEGORY_BOUNDARY_MARGIN_MS);
  const result = await pool.query<{ cleared_rows: unknown }>(
    "SELECT public.ds_purge_failed_job_categories($1) AS cleared_rows",
    [cutoff],
  );
  const clearedRows = result.rows[0]?.cleared_rows;
  if (
    typeof clearedRows !== "number" ||
    !Number.isSafeInteger(clearedRows) ||
    clearedRows < 0
  ) {
    throw new Error(RETENTION_RESULT_INVALID);
  }
  return clearedRows;
}

// Evidencia visual: se borra a los 90 días salvo conservación activa (spec `public-audit-v2-visual-evidence.md` §6).
export async function runVisualEvidencePurge(
  pool: Pick<Pool, "query">,
  now: () => Date = () => new Date(),
): Promise<number> {
  const cutoff = new Date(now().getTime() - RETENTION_WINDOW_MS - FAILED_CATEGORY_BOUNDARY_MARGIN_MS);
  const result = await pool.query<{ deleted_rows: unknown }>(
    "SELECT public.ds_purge_public_audit_visual_evidence($1) AS deleted_rows",
    [cutoff],
  );
  const deletedRows = result.rows[0]?.deleted_rows;
  if (typeof deletedRows !== "number" || !Number.isSafeInteger(deletedRows) || deletedRows < 0) {
    throw new Error(RETENTION_RESULT_INVALID);
  }
  return deletedRows;
}

// Evidencia de Clarity: detalle a los 90 días y resumen a los 365, salvo conservación activa (dictamen 49 §4).
export const CLARITY_SUMMARY_WINDOW_MS = 365 * 24 * 60 * 60 * 1_000;

export async function runClarityEvidencePurge(
  pool: Pick<Pool, "query">,
  now: () => Date = () => new Date(),
): Promise<number> {
  const at = now().getTime() - FAILED_CATEGORY_BOUNDARY_MARGIN_MS;
  const result = await pool.query<{ deleted_rows: unknown }>(
    "SELECT public.ds_purge_public_audit_clarity_evidence($1, $2) AS deleted_rows",
    [new Date(at - RETENTION_WINDOW_MS), new Date(at - CLARITY_SUMMARY_WINDOW_MS)],
  );
  const deletedRows = result.rows[0]?.deleted_rows;
  if (typeof deletedRows !== "number" || !Number.isSafeInteger(deletedRows) || deletedRows < 0) {
    throw new Error(RETENTION_RESULT_INVALID);
  }
  return deletedRows;
}

// Dominios dados de alta por solicitud que a los 30 días siguen sin informe, trabajo ni análisis (p. ej. nombres inventados).
export const STALE_DOMAIN_WINDOW_MS = 30 * 24 * 60 * 60 * 1_000;
export const STALE_DOMAIN_BATCH = 500;
const STALE_DOMAIN_MAX_BATCHES_PER_CYCLE = 20;

export async function runStaleDomainPurge(
  pool: Pick<Pool, "query">,
  now: () => Date = () => new Date(),
): Promise<number> {
  const cutoff = new Date(now().getTime() - STALE_DOMAIN_WINDOW_MS - FAILED_CATEGORY_BOUNDARY_MARGIN_MS);
  let total = 0;
  for (let batch = 0; batch < STALE_DOMAIN_MAX_BATCHES_PER_CYCLE; batch += 1) {
    const result = await pool.query<{ deleted_rows: unknown }>(
      "SELECT public.ds_purge_stale_domains($1, $2) AS deleted_rows",
      [cutoff, STALE_DOMAIN_BATCH],
    );
    const deleted = result.rows[0]?.deleted_rows;
    if (typeof deleted !== "number" || !Number.isSafeInteger(deleted) || deleted < 0) {
      throw new Error(RETENTION_RESULT_INVALID);
    }
    total += deleted;
    if (deleted < STALE_DOMAIN_BATCH) break;
  }
  return total;
}

export async function runRetentionScheduler(
  pool: Pick<Pool, "query">,
  options: {
    signal: AbortSignal;
    now?: () => Date;
    intervalMs?: number;
    onError?: (category: string) => void;
    onSuccess?: (category: string, affectedCount: number) => void;
  },
): Promise<void> {
  const intervalMs = options.intervalMs ?? RETENTION_INTERVAL_MS;
  if (!Number.isSafeInteger(intervalMs) || intervalMs < 1_000) {
    throw new Error("retention_scheduler_interval_invalid");
  }

  while (!options.signal.aborted) {
    let failed = false;
    let affectedCount = 0;
    try {
      affectedCount += await runRetentionCycle(pool, options.now);
    } catch {
      failed = true;
    }
    try {
      affectedCount += await runInactivePublicReportCleanup(pool, options.now);
    } catch {
      failed = true;
    }
    try {
      affectedCount += await runFailedJobCategoryPurge(pool, options.now);
    } catch {
      failed = true;
    }
    try {
      affectedCount += await runVisualEvidencePurge(pool, options.now);
    } catch {
      failed = true;
    }
    try {
      affectedCount += await runClarityEvidencePurge(pool, options.now);
    } catch {
      failed = true;
    }
    try {
      affectedCount += await runStaleDomainPurge(pool, options.now);
    } catch {
      failed = true;
    }
    if (failed) {
      options.onError?.(RETENTION_FAILURE);
    } else {
      options.onSuccess?.("retention_cycle_completed", affectedCount);
    }
    if (options.signal.aborted) return;
    await waitForNextCycle(intervalMs, options.signal);
  }
}

function waitForNextCycle(
  intervalMs: number,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, intervalMs);
    signal.addEventListener("abort", finish, { once: true });
  });
}

function readSecretFile(path: string | undefined): string {
  if (!path) throw new Error(RETENTION_CONFIGURATION_INVALID);
  try {
    const value = readFileSync(path, "utf8").replace(/\r?\n$/u, "");
    if (!value || value.includes("\n") || value.includes("\r")) {
      throw new Error(RETENTION_CONFIGURATION_INVALID);
    }
    return value;
  } catch {
    throw new Error(RETENTION_CONFIGURATION_INVALID);
  }
}

function readCertificateAuthority(path: string): string {
  try {
    const ca = readFileSync(path, "utf8");
    const certificates = [...ca.matchAll(PEM_CERTIFICATE_PATTERN)].map(
      ([certificate]) => certificate,
    );
    if (
      certificates.length === 0 ||
      ca.replace(PEM_CERTIFICATE_PATTERN, "").trim().length > 0 ||
      certificates.some((certificate) => !new X509Certificate(certificate).ca)
    ) {
      throw new Error(RETENTION_CONFIGURATION_INVALID);
    }
    return ca;
  } catch {
    throw new Error(RETENTION_CONFIGURATION_INVALID);
  }
}

export async function runRetentionSchedulerEntry(
  environment: NodeJS.ProcessEnv,
  io: {
    signal: AbortSignal;
    stdout: (line: string) => void;
    stderr: (line: string) => void;
    createPool?: (config: PoolConfig) => Pick<Pool, "query" | "end">;
  },
): Promise<number> {
  let pool: Pick<Pool, "query" | "end"> | undefined;
  try {
    const createPool = io.createPool ?? ((config: PoolConfig) => new Pool(config));
    pool = createPool(resolveRetentionPoolConfig(environment));
    await runRetentionScheduler(pool, {
      signal: io.signal,
      onError: (category) => emitSchedulerNotification(category, io.stderr),
      onSuccess: (category, affectedCount) =>
        emitSchedulerNotification(category, io.stdout, undefined, affectedCount),
    });
    return 0;
  } catch {
    emitSchedulerNotification("retention_scheduler_failed", io.stderr);
    return 1;
  } finally {
    await pool?.end();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const controller = new AbortController();
  process.once("SIGINT", () => controller.abort());
  process.once("SIGTERM", () => controller.abort());
  process.exitCode = await runRetentionSchedulerEntry(process.env, {
    signal: controller.signal,
    stdout: (line) => process.stdout.write(line),
    stderr: (line) => process.stderr.write(line),
  });
}
