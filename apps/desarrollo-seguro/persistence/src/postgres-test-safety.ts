export const POSTGRES_TEST_OPT_IN = "DS_TEST_POSTGRES_ISOLATED";
export const POSTGRES_TEST_OPT_IN_VALUE = "1";

export const SAFE_POSTGRES_TEST_DATABASE_PREFIX = "development_security_test_";
const LOOPBACK_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1"]);

export const POSTGRES_TEST_TARGET_ERROR_CODES = [
  "DS_TEST_POSTGRES_ISOLATED_opt_in_required",
  "DS_TEST_DATABASE_URL_required",
  "DS_TEST_DATABASE_URL_invalid",
  "DS_TEST_DATABASE_URL_must_use_postgres",
  "DS_TEST_DATABASE_URL_must_use_loopback",
  "DS_TEST_DATABASE_URL_overrides_forbidden",
  "DS_TEST_DATABASE_URL_name_malformed",
  "DS_TEST_DATABASE_URL_must_target_isolated_database",
] as const;

export type PostgresTestTargetErrorCode =
  (typeof POSTGRES_TEST_TARGET_ERROR_CODES)[number];

// El mensaje es el código: los llamadores y las pruebas comparan por código y
// nunca reciben la URI, para no filtrar credenciales.
export class PostgresTestTargetError extends Error {
  constructor(readonly code: PostgresTestTargetErrorCode) {
    super(code);
    this.name = "PostgresTestTargetError";
  }
}

export function assertSafePostgresTestTarget(
  databaseUrl: string | undefined,
  optIn: string | undefined,
): URL {
  if (optIn !== POSTGRES_TEST_OPT_IN_VALUE) {
    throw new PostgresTestTargetError("DS_TEST_POSTGRES_ISOLATED_opt_in_required");
  }
  if (!databaseUrl) {
    throw new PostgresTestTargetError("DS_TEST_DATABASE_URL_required");
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(databaseUrl);
  } catch {
    throw new PostgresTestTargetError("DS_TEST_DATABASE_URL_invalid");
  }

  const hostname = parsedUrl.hostname.replace(/^\[|\]$/gu, "").toLowerCase();
  if (
    parsedUrl.protocol !== "postgres:" &&
    parsedUrl.protocol !== "postgresql:"
  ) {
    throw new PostgresTestTargetError("DS_TEST_DATABASE_URL_must_use_postgres");
  }
  if (!LOOPBACK_HOSTNAMES.has(hostname)) {
    throw new PostgresTestTargetError("DS_TEST_DATABASE_URL_must_use_loopback");
  }
  if (parsedUrl.searchParams.size > 0 || parsedUrl.hash.length > 0) {
    throw new PostgresTestTargetError("DS_TEST_DATABASE_URL_overrides_forbidden");
  }

  const databaseName = postgresTestDatabaseName(parsedUrl);
  if (!databaseName.startsWith(SAFE_POSTGRES_TEST_DATABASE_PREFIX)) {
    throw new PostgresTestTargetError(
      "DS_TEST_DATABASE_URL_must_target_isolated_database",
    );
  }

  return parsedUrl;
}

// Nombre de base tal como lo usa pg: pg-connection-string (index.js:67)
// hace config.database = decodeURI(pathname.slice(1)). decodeURI, a diferencia
// de decodeURIComponent, deja literales los escapes de caracteres reservados
// (%2F, %23, %3F...). Un escape mal formado lanza URIError; se convierte en
// error tipado para que no escape sin código.
export function postgresTestDatabaseName(url: URL): string {
  try {
    return decodeURI(url.pathname.slice(1));
  } catch {
    throw new PostgresTestTargetError("DS_TEST_DATABASE_URL_name_malformed");
  }
}

export function isSafePostgresTestTarget(
  databaseUrl: string | undefined,
  optIn: string | undefined,
): boolean {
  try {
    assertSafePostgresTestTarget(databaseUrl, optIn);
    return true;
  } catch {
    return false;
  }
}
