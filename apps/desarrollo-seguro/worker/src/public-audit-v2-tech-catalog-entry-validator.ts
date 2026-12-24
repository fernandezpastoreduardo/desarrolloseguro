/**
 * Validador fail-closed de una entrada del catálogo de tecnologías (pieza B). Comprueba todos los campos obligatorios,
 * rechaza campos desconocidos y devuelve la entrada tipada solo si no hay ningún error. No corrige ni rellena valores.
 */
import {
  TECH_CATALOG_CONFIDENCE_LEVELS,
  TECH_CATALOG_CONTEXT_ROLES,
  TECH_CATALOG_PURPOSES,
  TECH_CATALOG_SCOPES,
  TECH_CATALOG_STORAGE_TYPES,
  type TechCatalogContextEvidence,
  type TechCatalogEndpoint,
  type TechCatalogEntry,
  type TechCatalogStorageMatcher,
  type TechCatalogTcf,
  type TechCatalogValidationError,
} from "./public-audit-v2-tech-catalog-types.js";
import {
  checkCookieOrKeyName,
  checkEnum,
  checkHostname,
  checkHttpsUrl,
  checkIsoDate,
  checkKnownFields,
  checkList,
  checkPathPrefix,
  checkProviderId,
  checkRecord,
  checkRuleVersion,
  checkTcfPurposeId,
  checkTcfVendorId,
  checkText,
  ok,
  type CheckResult,
} from "./public-audit-v2-tech-catalog-primitives.js";

const ENTRY_FIELDS = [
  "providerId", "product", "storage", "scope", "hostnames", "endpoints", "contextEvidence", "purpose", "purposeDescription",
  "tcf", "primarySourceUrl", "legalBasis", "exceptions", "reviewedAt", "ruleVersion", "confidence",
] as const;

/** Resultado de validar una entrada: la entrada tipada o la lista completa de errores. */
export type EntryValidation = { ok: true; entry: TechCatalogEntry } | { ok: false; errors: TechCatalogValidationError[] };

/** Recoge errores de varios campos sin cortar en el primero. */
class FieldCollector {
  readonly errors: TechCatalogValidationError[] = [];

  take<T>(checked: CheckResult<T>): T | undefined {
    if (checked.ok) return checked.value;
    this.errors.push(...checked.errors);
    return undefined;
  }
}

export function validateTechCatalogEntry(path: string, value: unknown): EntryValidation {
  const record = checkRecord(path, value);
  if (!record.ok) return { ok: false, errors: record.errors };
  const fields = new FieldCollector();
  fields.errors.push(...checkKnownFields(path, record.value, ENTRY_FIELDS));
  const raw = record.value;

  const providerId = fields.take(checkProviderId(`${path}.providerId`, raw.providerId));
  const product = fields.take(checkText(`${path}.product`, raw.product, { min: 2, max: 80 }));
  const storage = fields.take(validateStorage(`${path}.storage`, raw.storage));
  const scope = fields.take(checkEnum(`${path}.scope`, raw.scope, TECH_CATALOG_SCOPES));
  const hostnames = fields.take(checkList(`${path}.hostnames`, raw.hostnames, { min: 1, max: 10 }, checkHostname));
  const endpoints = fields.take(validateEndpoints(`${path}.endpoints`, raw.endpoints, hostnames ?? []));
  const contextEvidence =
    raw.contextEvidence === undefined ? undefined : fields.take(validateContextEvidence(`${path}.contextEvidence`, raw.contextEvidence));
  const purpose = fields.take(checkEnum(`${path}.purpose`, raw.purpose, TECH_CATALOG_PURPOSES));
  const purposeDescription = fields.take(checkText(`${path}.purposeDescription`, raw.purposeDescription, { min: 10, max: 300 }));
  const tcf = fields.take(validateTcf(`${path}.tcf`, raw.tcf));
  const primarySourceUrl = fields.take(checkHttpsUrl(`${path}.primarySourceUrl`, raw.primarySourceUrl));
  const legalBasis = fields.take(checkText(`${path}.legalBasis`, raw.legalBasis, { min: 5, max: 300 }));
  const exceptions = fields.take(checkList(`${path}.exceptions`, raw.exceptions, { min: 0, max: 10 },
    (itemPath, item) => checkText(itemPath, item, { min: 5, max: 300 })));
  const reviewedAt = fields.take(checkIsoDate(`${path}.reviewedAt`, raw.reviewedAt));
  const ruleVersion = fields.take(checkRuleVersion(`${path}.ruleVersion`, raw.ruleVersion));
  const confidence = fields.take(checkEnum(`${path}.confidence`, raw.confidence, TECH_CATALOG_CONFIDENCE_LEVELS));

  const hasMatcher = (storage?.names.length ?? 0) > 0 || (endpoints?.length ?? 0) > 0;
  if (storage !== undefined && endpoints !== undefined && !hasMatcher) {
    fields.errors.push({ path, code: "invalid_value" });
  }
  if (fields.errors.length > 0) return { ok: false, errors: fields.errors };

  return {
    ok: true,
    entry: {
      providerId: providerId!,
      product: product!,
      storage: storage!,
      scope: scope!,
      hostnames: hostnames!,
      endpoints: endpoints!,
      ...(contextEvidence === undefined ? {} : { contextEvidence }),
      purpose: purpose!,
      purposeDescription: purposeDescription!,
      tcf: tcf!,
      primarySourceUrl: primarySourceUrl!,
      legalBasis: legalBasis!,
      exceptions: exceptions!,
      reviewedAt: reviewedAt!,
      ruleVersion: ruleVersion!,
      confidence: confidence!,
    },
  };
}

function validateStorage(path: string, value: unknown): CheckResult<TechCatalogStorageMatcher> {
  const record = checkRecord(path, value);
  if (!record.ok) return record;
  const errors = checkKnownFields(path, record.value, ["type", "names"]);
  const type = checkEnum(`${path}.type`, record.value.type, TECH_CATALOG_STORAGE_TYPES);
  const names = checkList(`${path}.names`, record.value.names, { min: 0, max: 10 }, checkCookieOrKeyName);
  if (!type.ok) errors.push(...type.errors);
  if (!names.ok) errors.push(...names.errors);
  if (errors.length > 0) return { ok: false, errors };
  return ok({ type: type.ok ? type.value : "cookie", names: names.ok ? names.value : [] });
}

function validateEndpoints(
  path: string,
  value: unknown,
  hostnames: readonly string[],
): CheckResult<TechCatalogEndpoint[]> {
  return checkList(path, value, { min: 0, max: 10 }, (itemPath, item) => {
    const record = checkRecord(itemPath, item);
    if (!record.ok) return record;
    const errors = checkKnownFields(itemPath, record.value, ["hostname", "pathPrefix"]);
    const hostname = checkHostname(`${itemPath}.hostname`, record.value.hostname);
    const pathPrefix = checkPathPrefix(`${itemPath}.pathPrefix`, record.value.pathPrefix);
    if (!hostname.ok) errors.push(...hostname.errors);
    if (!pathPrefix.ok) errors.push(...pathPrefix.errors);
    if (hostname.ok && !hostnameBelongsTo(hostname.value, hostnames)) {
      // Un endpoint fuera de los dominios de la tecnología sería una atribución no declarada: se rechaza.
      errors.push({ path: `${itemPath}.hostname`, code: "invalid_value" });
    }
    if (errors.length > 0) return { ok: false, errors };
    return ok({ hostname: hostname.ok ? hostname.value : "", pathPrefix: pathPrefix.ok ? pathPrefix.value : "" });
  });
}

/** Pruebas de contexto: host y, si se indica, prefijo de ruta. Un host de prueba puede ser ajeno a los de la entrada. */
function validateContextEvidence(path: string, value: unknown): CheckResult<TechCatalogContextEvidence[]> {
  return checkList(path, value, { min: 1, max: 5 }, (itemPath, item) => {
    const record = checkRecord(itemPath, item);
    if (!record.ok) return record;
    const errors = checkKnownFields(itemPath, record.value, ["hostname", "pathPrefix", "role"]);
    const hostname = checkHostname(`${itemPath}.hostname`, record.value.hostname);
    if (!hostname.ok) errors.push(...hostname.errors);
    const role = checkEnum(`${itemPath}.role`, record.value.role, TECH_CATALOG_CONTEXT_ROLES);
    if (!role.ok) errors.push(...role.errors);
    const hasPath = record.value.pathPrefix !== undefined;
    const pathPrefix = hasPath ? checkPathPrefix(`${itemPath}.pathPrefix`, record.value.pathPrefix) : undefined;
    if (pathPrefix && !pathPrefix.ok) errors.push(...pathPrefix.errors);
    if (errors.length > 0 || !hostname.ok || !role.ok) return { ok: false, errors };
    if (pathPrefix?.ok) return ok({ hostname: hostname.value, pathPrefix: pathPrefix.value, role: role.value });
    return ok({ hostname: hostname.value, role: role.value });
  });
}

function hostnameBelongsTo(hostname: string, domains: readonly string[]): boolean {
  return domains.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
}

function validateTcf(path: string, value: unknown): CheckResult<TechCatalogTcf> {
  const record = checkRecord(path, value);
  if (!record.ok) return record;
  const errors = checkKnownFields(path, record.value, ["vendorId", "purposeIds"]);
  const vendorId = checkTcfVendorId(`${path}.vendorId`, record.value.vendorId);
  const purposeIds = checkList(`${path}.purposeIds`, record.value.purposeIds, { min: 0, max: 10 }, checkTcfPurposeId);
  if (!vendorId.ok) errors.push(...vendorId.errors);
  if (!purposeIds.ok) errors.push(...purposeIds.errors);
  if (purposeIds.ok && new Set(purposeIds.value).size !== purposeIds.value.length) {
    errors.push({ path: `${path}.purposeIds`, code: "duplicate" });
  }
  if (errors.length > 0) return { ok: false, errors };
  return ok({ vendorId: vendorId.ok ? vendorId.value : null, purposeIds: purposeIds.ok ? purposeIds.value : [] });
}
