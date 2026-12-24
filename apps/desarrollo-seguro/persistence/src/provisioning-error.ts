import { POSTGRES_TEST_TARGET_ERROR_CODES } from "./postgres-test-safety.js";

// Error tipado del aprovisionamiento de producción y de desarrollo. Un solo
// módulo define la clase base, el catálogo de códigos estables y el mapeador,
// para que los dos aprovisionadores no puedan divergir. `code` pertenece al
// catálogo y `safeCause` es un SQLSTATE o un código de sistema. Nunca lleva la
// URI, el usuario, la contraseña ni el mensaje crudo de la librería.

export const PRODUCTION_SETUP_FAILED =
  "development_security_production_database_setup_failed";
export const DEVELOPMENT_PROVISIONING_FAILED =
  "development_security_database_provisioning_failed";

// Catálogo de códigos estables. Documenta y fija el contrato; la validación de
// un mensaje sigue siendo por patrón (CATALOG_CODE_PATTERN).
export const PROVISIONING_CATALOG_CODES = [
  // Producción (production-provision-database.ts)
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
  PRODUCTION_SETUP_FAILED,
  // Desarrollo (provision-database.ts)
  "DS_PROVISION_SETTINGS_INVALID",
  "DS_PROVISION_DATABASE_NAME_must_target_isolated_test_database",
  "development_security_database_name_invalid",
  "development_security_admin_database_name_invalid",
  "development_security_settings_missing",
  "development_security_role_name_collision",
  "development_security_role_password_missing",
  "development_security_role_membership_mismatch",
  "development_security_database_owner_mismatch",
  DEVELOPMENT_PROVISIONING_FAILED,
  // Destino de prueba (postgres-test-safety.ts)
  ...POSTGRES_TEST_TARGET_ERROR_CODES,
] as const;

const CATALOG_CODE_PATTERN = /^(DS_[A-Za-z0-9_]+|development_security_[a-z0-9_]+)$/u;
const SQLSTATE_PATTERN = /^[0-9A-Z]{5}$/u;
const SYSTEM_CODE_PATTERN = /^E[A-Z0-9_]{2,30}$/u;

export class ProvisioningError extends Error {
  constructor(
    readonly code: string,
    readonly safeCause: string | undefined,
  ) {
    super(code);
    this.name = "ProvisioningError";
  }
}

export class ProductionProvisioningError extends ProvisioningError {
  constructor(code: string, safeCause: string | undefined) {
    super(code, safeCause);
    this.name = "ProductionProvisioningError";
  }
}

export class DevelopmentProvisioningError extends ProvisioningError {
  constructor(code: string, safeCause: string | undefined) {
    super(code, safeCause);
    this.name = "DevelopmentProvisioningError";
  }
}

type ProvisioningErrorBuilder<T extends ProvisioningError> = (
  code: string,
  safeCause: string | undefined,
) => T;

// Un error ya tipado se devuelve tal cual; cualquier otro error se reduce a
// código de catálogo (o `fallbackCode`) y, si procede, a una causa segura.
function toCatalogedProvisioningError<T extends ProvisioningError>(
  error: unknown,
  fallbackCode: string,
  build: ProvisioningErrorBuilder<T>,
): ProvisioningError | T {
  if (error instanceof ProvisioningError) return error;
  const rawCode =
    typeof error === "object" && error !== null && "code" in error
      ? error.code
      : undefined;
  const safeCause =
    typeof rawCode === "string" &&
    (SQLSTATE_PATTERN.test(rawCode) || SYSTEM_CODE_PATTERN.test(rawCode))
      ? rawCode
      : undefined;
  const code =
    error instanceof Error && CATALOG_CODE_PATTERN.test(error.message)
      ? error.message
      : fallbackCode;
  return build(code, safeCause);
}

function formatProvisioningFailure(failure: ProvisioningError): string {
  return failure.safeCause === undefined
    ? failure.code
    : `${failure.code} cause=${failure.safeCause}`;
}

export function toProvisioningError(
  error: unknown,
  fallbackCode: string,
): ProvisioningError {
  return toCatalogedProvisioningError(
    error,
    fallbackCode,
    (code, safeCause) => new ProvisioningError(code, safeCause),
  );
}

export function describeProvisioningFailure(
  error: unknown,
  fallbackCode: string,
): string {
  return formatProvisioningFailure(toProvisioningError(error, fallbackCode));
}

// Fábrica para cada aprovisionador: fija su código de respaldo y su subclase.
export function createProvisioningErrorMapper<T extends ProvisioningError>(
  fallbackCode: string,
  build: ProvisioningErrorBuilder<T>,
): {
  toError(error: unknown): ProvisioningError | T;
  describe(error: unknown): string;
} {
  return {
    toError: (error) => toCatalogedProvisioningError(error, fallbackCode, build),
    describe: (error) =>
      formatProvisioningFailure(
        toCatalogedProvisioningError(error, fallbackCode, build),
      ),
  };
}
